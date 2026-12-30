import { DISC_SCENARIOS } from '../data/discQuestions.ts';
import { createSeedState } from '../data/seedData.ts';
import type {
  CheckpointCycle,
  CheckpointEntry,
  DiscTrait,
  FocusId,
  IngestionReceipt,
  LeadershipAccessConfig,
  LegacyTaskStatus,
  OptionLetter,
  PersistedAppState,
  PublicDiscSubmissionRecord,
  RawDiscSubmissionInput,
  TaskReaction,
  TaskReviewType,
  TaskStatus,
  TeamMember,
  WeeklyTask,
} from '../types/toca.ts';
import {
  calculateDiscResult,
  getDateForCurrentWeekDay,
  getTodayIsoDate,
  getWeekdayFromIsoDate,
  upsertMemberFromAssessment,
} from '../utils/tocaLogic.ts';
import {
  INGESTION_QUEUE_STORAGE_KEY,
  buildRawSubmissionRecord,
  buildSupabaseIngestionPayload,
  decodePortableSubmissionCode,
  encodePortableSubmissionCode,
  submitPublicDiscSubmission,
} from './publicIngestion.ts';

export {
  INGESTION_QUEUE_STORAGE_KEY,
  buildRawSubmissionRecord,
  buildSupabaseIngestionPayload,
  decodePortableSubmissionCode,
  encodePortableSubmissionCode,
  submitPublicDiscSubmission,
};

export const STORAGE_KEY = 'toca_rpg_painel_lideranca_v1';
export const LEADERSHIP_ACCESS_STORAGE_KEY = 'toca_rpg_leadership_access_v1';
export const LEADERSHIP_SESSION_KEY = 'toca_rpg_leadership_unlocked_v1';
export const CURRENT_SCHEMA_VERSION = 4;

const VALID_NEW_STATUSES: ReadonlySet<TaskStatus> = new Set<TaskStatus>([
  'missao',
  'na_mochila',
  'em_missao',
  'crivo_conselho',
  'teste_percepcao',
  'falha_critica',
  'missao_cumprida',
]);

const LEGACY_STATUS_MAP: Record<LegacyTaskStatus, TaskStatus> = {
  a_fazer: 'missao',
  em_andamento: 'em_missao',
  bloqueado: 'falha_critica',
  concluido: 'missao_cumprida',
};

const VALID_REVIEW_TYPES: ReadonlySet<TaskReviewType> = new Set<TaskReviewType>([
  'nenhuma',
  'conselho',
  'percepcao',
  'ambas',
]);

const VALID_REACTIONS: ReadonlySet<TaskReaction> = new Set<TaskReaction>([
  '👀',
  '🎒',
  '⚔️',
  '🏁',
]);

const LEGACY_RADAR_KEY_MAP: Record<string, string> = {
  acolhimento: 'r1',
  eventos: 'r2',
  constancia: 'r3',
  organizacao: 'r4',
  narracao: 'r5',
  visual: 'r6',
  comunicacao: 'r7',
  mediacao: 'r8',
};

const LEGACY_CHECKPOINT_KEY_MAP: Record<string, string> = {
  presenca: 'c1',
  cultura: 'c2',
  comunicacao: 'c3',
  qualidade: 'c4',
  compliance: 'c5',
};

const LEGACY_FOCUS_MAP: Record<string, FocusId> = {
  FOCO_A: 'FOCO_A',
  FOCO_B: 'FOCO_B',
  FOCO_C: 'FOCO_C',
  'Comunidade & Eventos': 'FOCO_A',
  'Portaria & Compliance': 'FOCO_B',
  Mestres: 'FOCO_C',
  'Artesãos & Estúdio Toca': 'FOCO_C',
};

const LEGACY_ABCD_MAP: Record<number, Record<string, DiscTrait>> = {
  1: { A: 'I', B: 'C', C: 'D', D: 'S' },
  2: { A: 'S', B: 'D', C: 'C', D: 'I' },
  3: { A: 'C', B: 'S', C: 'I', D: 'D' },
  4: { A: 'D', B: 'I', C: 'S', D: 'C' },
  5: { A: 'S', B: 'C', C: 'I', D: 'D' },
  6: { A: 'C', B: 'D', C: 'S', D: 'I' },
  7: { A: 'I', B: 'S', C: 'D', D: 'C' },
  8: { A: 'D', B: 'C', C: 'I', D: 'S' },
  9: { A: 'S', B: 'I', C: 'C', D: 'D' },
  10: { A: 'I', B: 'D', C: 'S', D: 'C' },
  11: { A: 'C', B: 'S', C: 'D', D: 'I' },
  12: { A: 'D', B: 'I', C: 'C', D: 'S' },
  13: { A: 'S', B: 'C', C: 'D', D: 'I' },
  14: { A: 'I', B: 'D', C: 'S', D: 'C' },
  15: { A: 'C', B: 'S', C: 'I', D: 'D' },
  16: { A: 'D', B: 'I', C: 'S', D: 'C' },
};

export function migrateLegacyTaskStatus(
  rawStatus: string | undefined,
  completedFallback = false
): TaskStatus {
  if (rawStatus && VALID_NEW_STATUSES.has(rawStatus as TaskStatus)) {
    return rawStatus as TaskStatus;
  }
  if (rawStatus && rawStatus in LEGACY_STATUS_MAP) {
    return LEGACY_STATUS_MAP[rawStatus as LegacyTaskStatus];
  }
  return completedFallback ? 'missao_cumprida' : 'missao';
}

export function migrateRadarScores(rawRadar: Record<string, number> | undefined): Record<string, number> {
  const result: Record<string, number> = {
    r1: 3,
    r2: 3,
    r3: 3,
    r4: 3,
    r5: 3,
    r6: 3,
    r7: 3,
    r8: 3,
  };
  if (!rawRadar) return result;

  for (const [key, val] of Object.entries(rawRadar)) {
    const num = Number(val);
    if (!Number.isFinite(num) || num < 1 || num > 5) continue;
    if (/^r[1-8]$/.test(key)) {
      result[key] = num;
    } else if (key in LEGACY_RADAR_KEY_MAP) {
      result[LEGACY_RADAR_KEY_MAP[key]] = num;
    }
  }
  return result;
}

export function migrateCheckpointEntry(rawEntry: CheckpointEntry | undefined): CheckpointEntry {
  const scores: Record<string, number | null> = {
    c1: null,
    c2: null,
    c3: null,
    c4: null,
    c5: null,
  };
  if (rawEntry?.scores) {
    for (const [key, val] of Object.entries(rawEntry.scores)) {
      const normalizedVal = typeof val === 'number' && val >= 1 && val <= 4 ? val : null;
      if (/^c[1-5]$/.test(key)) {
        scores[key] = normalizedVal;
      } else if (key in LEGACY_CHECKPOINT_KEY_MAP) {
        scores[LEGACY_CHECKPOINT_KEY_MAP[key]] = normalizedVal;
      }
    }
  }
  return {
    scores,
    notes: rawEntry?.notes ?? '',
    updatedAt: rawEntry?.updatedAt ?? null,
  };
}

function normalizeRawAnswersToDisc(
  rawAnswers: Record<number, { mais: string; menos: string }>
): Record<number, { mais: OptionLetter; menos: OptionLetter }> {
  const validTraits = new Set(['D', 'I', 'S', 'C']);
  const out: Record<number, { mais: OptionLetter; menos: OptionLetter }> = {};
  for (let id = 1; id <= 16; id += 1) {
    const entry = rawAnswers[id] ?? rawAnswers[String(id) as unknown as number];
    if (!entry) continue;
    const mapOption = (letter: string): OptionLetter => {
      if (validTraits.has(letter)) return letter as OptionLetter;
      return LEGACY_ABCD_MAP[id]?.[letter] ?? 'D';
    };
    out[id] = {
      mais: mapOption(entry.mais),
      menos: mapOption(entry.menos),
    };
  }
  return out;
}

export interface RepositoryAdapterInfo {
  provider: 'localStorage' | 'supabase' | 'firebase';
  label: string;
  ingestionLabel: string;
  schemaVersion: number;
  readyForCloudMigration: boolean;
}

export interface TocaDataRepository {
  getAdapterInfo(): RepositoryAdapterInfo;
  loadState(): PersistedAppState;
  saveState(state: PersistedAppState): void;
  resetState(): PersistedAppState;
  saveMember(state: PersistedAppState, member: TeamMember): PersistedAppState;
  deleteMember(state: PersistedAppState, memberId: string): PersistedAppState;
  saveTask(state: PersistedAppState, task: WeeklyTask): PersistedAppState;
  deleteTask(state: PersistedAppState, taskId: string): PersistedAppState;

  submitPublicAssessment(
    input: RawDiscSubmissionInput
  ): Promise<{ record: PublicDiscSubmissionRecord; receipt: IngestionReceipt }>;
  listSubmissions(): PublicDiscSubmissionRecord[];
  listPendingSubmissions(): PublicDiscSubmissionRecord[];
  saveSubmissionsQueue(queue: PublicDiscSubmissionRecord[]): void;
  processSubmission(
    state: PersistedAppState,
    submissionId: string,
    mode?: 'isolate' | 'upsert'
  ): {
    state: PersistedAppState;
    queue: PublicDiscSubmissionRecord[];
    member: TeamMember | null;
    isUpdate: boolean;
  };
  processAllPendingSubmissions(
    state: PersistedAppState,
    mode?: 'isolate' | 'upsert'
  ): {
    state: PersistedAppState;
    queue: PublicDiscSubmissionRecord[];
    createdMembers: TeamMember[];
  };
  importPortableCode(
    state: PersistedAppState,
    code: string,
    mode?: 'isolate' | 'upsert'
  ): {
    state: PersistedAppState;
    queue: PublicDiscSubmissionRecord[];
    member: TeamMember;
    isUpdate: boolean;
  };
  discardSubmission(submissionId: string): PublicDiscSubmissionRecord[];

  getLeadershipAccessConfig(): LeadershipAccessConfig;
  setLeadershipPin(pin: string): LeadershipAccessConfig;
  clearLeadershipPin(): LeadershipAccessConfig;
  verifyLeadershipPin(pin: string): boolean;
  isLeadershipSessionUnlocked(): boolean;
  setLeadershipSessionUnlocked(unlocked: boolean): void;

  exportSnapshotJson(state: PersistedAppState): string;
}

export function hashLeadershipPin(pin: string): string {
  const input = `toca_rpg_guarda_alta::${pin.trim()}`;
  let hash = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `pin_${(hash >>> 0).toString(16).padStart(8, '0')}`;
}

function normalizeTask(
  raw: Partial<WeeklyTask> & { status?: string },
  referenceIsoDate: string
): WeeklyTask {
  const nowIso = new Date().toISOString();
  const fallbackDueDate =
    raw.dueDate && /^\d{4}-\d{2}-\d{2}$/.test(raw.dueDate)
      ? raw.dueDate
      : getDateForCurrentWeekDay(raw.day ?? 'Segunda', referenceIsoDate);

  const syncedDay = getWeekdayFromIsoDate(fallbackDueDate);
  const status = migrateLegacyTaskStatus(raw.status, Boolean(raw.completed));
  const completed = status === 'missao_cumprida';

  const completedDates = Array.isArray(raw.completedDates)
    ? raw.completedDates
    : completed
    ? [fallbackDueDate]
    : [];

  const reviewType: TaskReviewType =
    raw.reviewType && VALID_REVIEW_TYPES.has(raw.reviewType) ? raw.reviewType : 'nenhuma';

  const reactions: TaskReaction[] = Array.isArray(raw.reactions)
    ? raw.reactions.filter((r): r is TaskReaction => VALID_REACTIONS.has(r as TaskReaction))
    : [];

  return {
    id: raw.id ?? `task-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    title: raw.title ?? 'Tarefa sem título',
    day: syncedDay,
    dueDate: fallbackDueDate,
    category: raw.category ?? 'Gestão Geral',
    recurringWeekly: Boolean(raw.recurringWeekly),
    completed,
    completedDates,
    status,
    reviewType,
    reactions,
    priority: raw.priority ?? 'media',
    assignee: raw.assignee ?? 'Mestra Sawa',
    tags: Array.isArray(raw.tags) ? raw.tags : [],
    observations: Array.isArray(raw.observations) ? raw.observations : [],
    createdAt: raw.createdAt ?? nowIso,
    updatedAt: raw.updatedAt ?? nowIso,
  };
}

function normalizeMember(raw: TeamMember): TeamMember {
  const nowIso = new Date().toISOString();
  const cycles: CheckpointCycle[] = [30, 60, 90];
  const checkpoints = {} as Record<CheckpointCycle, CheckpointEntry>;
  for (const cycle of cycles) {
    checkpoints[cycle] = migrateCheckpointEntry(raw.checkpoints?.[cycle]);
  }

  const rawVert = raw.tAllocation?.verticalSpecialty as string | undefined;
  const migratedVertical: FocusId | '' =
    rawVert && rawVert in LEGACY_FOCUS_MAP ? LEGACY_FOCUS_MAP[rawVert] : '';

  const migratedHorizontal: FocusId[] = Array.from(
    new Set(
      (raw.tAllocation?.horizontalSupport ?? [])
        .map((item) => LEGACY_FOCUS_MAP[item as string])
        .filter((f): f is FocusId => Boolean(f) && f !== migratedVertical)
    )
  );

  return {
    ...raw,
    discord_id: raw.discord_id ?? null,
    ticket_id: raw.ticket_id ?? null,
    radar: migrateRadarScores(raw.radar),
    checkpoints,
    tAllocation: {
      verticalSpecialty: migratedVertical,
      horizontalSupport: migratedHorizontal,
      useManualOverride: Boolean(raw.tAllocation?.useManualOverride),
      notes: raw.tAllocation?.notes ?? '',
    },
    submissionSource: raw.submissionSource ?? 'seed',
    batchLabel: raw.batchLabel ?? '',
    createdAt: raw.createdAt ?? (raw.entryDate ? `${raw.entryDate}T12:00:00.000Z` : nowIso),
    updatedAt: raw.updatedAt ?? nowIso,
  };
}

export function migratePersistedState(
  raw: Partial<PersistedAppState> | null | undefined,
  referenceIsoDate: string = getTodayIsoDate()
): PersistedAppState {
  if (!raw || !Array.isArray(raw.members) || !Array.isArray(raw.tasks)) {
    return createSeedState(referenceIsoDate);
  }

  return {
    schemaVersion: CURRENT_SCHEMA_VERSION,
    members: raw.members.map((m) => normalizeMember(m)),
    tasks: raw.tasks.map((t) => normalizeTask(t, referenceIsoDate)),
    updatedAt: raw.updatedAt ?? new Date().toISOString(),
  };
}

export function processRawSubmissionRecord(
  members: TeamMember[],
  submission: PublicDiscSubmissionRecord,
  mode: 'isolate' | 'upsert' = 'isolate',
  processedAtIso: string = new Date().toISOString()
): {
  members: TeamMember[];
  member: TeamMember;
  isUpdate: boolean;
  processedSubmission: PublicDiscSubmissionRecord;
} {
  const normalizedAnswers = normalizeRawAnswersToDisc(submission.rawAnswers);
  const migratedRadar = migrateRadarScores(submission.radar);
  const disc = calculateDiscResult(normalizedAnswers, DISC_SCENARIOS);

  const upserted = upsertMemberFromAssessment(members, {
    candidateInput: submission.candidateInput,
    ageBracket: submission.ageBracket,
    assessmentDate: submission.assessmentDate,
    disc,
    radar: migratedRadar,
    mode,
    submissionSource:
      submission.source === 'public_link' ? 'link_compartilhado' : 'lideranca',
    batchLabel: submission.batchLabel,
    discord_id: submission.discord_id ?? null,
    ticket_id: submission.ticket_id ?? null,
  });

  const processedSubmission: PublicDiscSubmissionRecord = {
    ...submission,
    status: 'processed',
    processedAt: processedAtIso,
    processedMemberId: upserted.member.id,
  };

  return {
    members: upserted.members,
    member: upserted.member,
    isUpdate: upserted.isUpdate,
    processedSubmission,
  };
}

export class LocalStorageTocaRepository implements TocaDataRepository {
  private readonly storageKey: string;
  private readonly queueKey: string;
  private readonly accessKey: string;

  constructor(
    storageKey = STORAGE_KEY,
    queueKey = INGESTION_QUEUE_STORAGE_KEY,
    accessKey = LEADERSHIP_ACCESS_STORAGE_KEY
  ) {
    this.storageKey = storageKey;
    this.queueKey = queueKey;
    this.accessKey = accessKey;
  }

  getAdapterInfo(): RepositoryAdapterInfo {
    const env = (import.meta as ImportMeta & { env?: Record<string, string | undefined> }).env;
    const hasSupabase = Boolean(env?.VITE_SUPABASE_URL && env?.VITE_SUPABASE_ANON_KEY);
    return {
      provider: hasSupabase ? 'supabase' : 'localStorage',
      label: hasSupabase
        ? 'Supabase (INSERT anônimo + Triagem)'
        : 'LocalStorage v4 · Motor em "T" (pronto p/ Supabase)',
      ingestionLabel: hasSupabase
        ? env?.VITE_SUPABASE_INGESTION_MODE === 'supabase_edge_rpc'
          ? 'Edge Function / RPC'
          : 'Supabase INSERT anônimo'
        : 'LocalStorage + Comprovante Portátil (espelho Supabase)',
      schemaVersion: CURRENT_SCHEMA_VERSION,
      readyForCloudMigration: true,
    };
  }

  loadState(): PersistedAppState {
    try {
      const raw = window.localStorage.getItem(this.storageKey);
      if (!raw) {
        const seed = createSeedState();
        this.saveState(seed);
        return seed;
      }

      const parsed = JSON.parse(raw) as Partial<PersistedAppState>;
      const migrated = migratePersistedState(parsed);
      if ((parsed.schemaVersion ?? 1) < CURRENT_SCHEMA_VERSION) {
        this.saveState(migrated);
      }
      return migrated;
    } catch {
      return createSeedState();
    }
  }

  saveState(state: PersistedAppState): void {
    try {
      const payload: PersistedAppState = {
        ...state,
        schemaVersion: CURRENT_SCHEMA_VERSION,
        updatedAt: new Date().toISOString(),
      };
      window.localStorage.setItem(this.storageKey, JSON.stringify(payload));
    } catch {
      // Ignora erros de quota/navegação privada no MVP local
    }
  }

  resetState(): PersistedAppState {
    const fresh = createSeedState();
    this.saveState(fresh);
    this.saveSubmissionsQueue([]);
    return fresh;
  }

  saveMember(state: PersistedAppState, member: TeamMember): PersistedAppState {
    const stamped: TeamMember = {
      ...member,
      updatedAt: new Date().toISOString(),
    };
    const exists = state.members.some((m) => m.id === stamped.id);
    const nextMembers = exists
      ? state.members.map((m) => (m.id === stamped.id ? stamped : m))
      : [stamped, ...state.members];
    const nextState: PersistedAppState = {
      ...state,
      schemaVersion: CURRENT_SCHEMA_VERSION,
      members: nextMembers,
      updatedAt: new Date().toISOString(),
    };
    this.saveState(nextState);
    return nextState;
  }

  deleteMember(state: PersistedAppState, memberId: string): PersistedAppState {
    const nextState: PersistedAppState = {
      ...state,
      schemaVersion: CURRENT_SCHEMA_VERSION,
      members: state.members.filter((m) => m.id !== memberId),
      updatedAt: new Date().toISOString(),
    };
    this.saveState(nextState);
    return nextState;
  }

  saveTask(state: PersistedAppState, task: WeeklyTask): PersistedAppState {
    const synced: WeeklyTask = {
      ...task,
      day: getWeekdayFromIsoDate(task.dueDate),
      completed: task.status === 'missao_cumprida',
      updatedAt: new Date().toISOString(),
    };
    const exists = state.tasks.some((t) => t.id === synced.id);
    const nextTasks = exists
      ? state.tasks.map((t) => (t.id === synced.id ? synced : t))
      : [...state.tasks, synced];
    const nextState: PersistedAppState = {
      ...state,
      schemaVersion: CURRENT_SCHEMA_VERSION,
      tasks: nextTasks,
      updatedAt: new Date().toISOString(),
    };
    this.saveState(nextState);
    return nextState;
  }

  deleteTask(state: PersistedAppState, taskId: string): PersistedAppState {
    const nextState: PersistedAppState = {
      ...state,
      schemaVersion: CURRENT_SCHEMA_VERSION,
      tasks: state.tasks.filter((t) => t.id !== taskId),
      updatedAt: new Date().toISOString(),
    };
    this.saveState(nextState);
    return nextState;
  }

  async submitPublicAssessment(
    input: RawDiscSubmissionInput
  ): Promise<{ record: PublicDiscSubmissionRecord; receipt: IngestionReceipt }> {
    return submitPublicDiscSubmission(input);
  }

  listSubmissions(): PublicDiscSubmissionRecord[] {
    if (typeof window === 'undefined') return [];
    try {
      const raw = window.localStorage.getItem(this.queueKey);
      if (!raw) return [];
      const parsed = JSON.parse(raw) as unknown;
      return Array.isArray(parsed) ? (parsed as PublicDiscSubmissionRecord[]) : [];
    } catch {
      return [];
    }
  }

  listPendingSubmissions(): PublicDiscSubmissionRecord[] {
    return this.listSubmissions().filter((item) => item.status === 'pending_triage');
  }

  saveSubmissionsQueue(queue: PublicDiscSubmissionRecord[]): void {
    if (typeof window === 'undefined') return;
    try {
      window.localStorage.setItem(this.queueKey, JSON.stringify(queue));
    } catch {
      // Ignora erro de quota
    }
  }

  processSubmission(
    state: PersistedAppState,
    submissionId: string,
    mode: 'isolate' | 'upsert' = 'isolate'
  ): {
    state: PersistedAppState;
    queue: PublicDiscSubmissionRecord[];
    member: TeamMember | null;
    isUpdate: boolean;
  } {
    const queue = this.listSubmissions();
    const target = queue.find((item) => item.id === submissionId);
    if (!target || target.status === 'processed') {
      return { state, queue, member: null, isUpdate: false };
    }

    const result = processRawSubmissionRecord(state.members, target, mode);
    const nextState: PersistedAppState = {
      ...state,
      schemaVersion: CURRENT_SCHEMA_VERSION,
      members: result.members,
      updatedAt: new Date().toISOString(),
    };
    const nextQueue = queue.map((item) =>
      item.id === submissionId ? result.processedSubmission : item
    );

    this.saveState(nextState);
    this.saveSubmissionsQueue(nextQueue);

    return {
      state: nextState,
      queue: nextQueue,
      member: result.member,
      isUpdate: result.isUpdate,
    };
  }

  processAllPendingSubmissions(
    state: PersistedAppState,
    mode: 'isolate' | 'upsert' = 'isolate'
  ): {
    state: PersistedAppState;
    queue: PublicDiscSubmissionRecord[];
    createdMembers: TeamMember[];
  } {
    const queue = this.listSubmissions();
    const pendingChronological = [...queue]
      .filter((item) => item.status === 'pending_triage')
      .reverse();

    if (pendingChronological.length === 0) {
      return { state, queue, createdMembers: [] };
    }

    let members = state.members;
    const processedMap = new Map<string, PublicDiscSubmissionRecord>();
    const createdMembers: TeamMember[] = [];

    for (const item of pendingChronological) {
      const res = processRawSubmissionRecord(members, item, mode);
      members = res.members;
      processedMap.set(item.id, res.processedSubmission);
      createdMembers.push(res.member);
    }

    const nextQueue = queue.map((item) => processedMap.get(item.id) ?? item);
    const nextState: PersistedAppState = {
      ...state,
      schemaVersion: CURRENT_SCHEMA_VERSION,
      members,
      updatedAt: new Date().toISOString(),
    };

    this.saveState(nextState);
    this.saveSubmissionsQueue(nextQueue);

    return {
      state: nextState,
      queue: nextQueue,
      createdMembers,
    };
  }

  importPortableCode(
    state: PersistedAppState,
    code: string,
    mode: 'isolate' | 'upsert' = 'isolate'
  ): {
    state: PersistedAppState;
    queue: PublicDiscSubmissionRecord[];
    member: TeamMember;
    isUpdate: boolean;
  } {
    const decoded = decodePortableSubmissionCode(code);
    const result = processRawSubmissionRecord(state.members, decoded, mode);
    const nextState: PersistedAppState = {
      ...state,
      schemaVersion: CURRENT_SCHEMA_VERSION,
      members: result.members,
      updatedAt: new Date().toISOString(),
    };
    const nextQueue = [
      result.processedSubmission,
      ...this.listSubmissions().filter((item) => item.id !== decoded.id),
    ];

    this.saveState(nextState);
    this.saveSubmissionsQueue(nextQueue);

    return {
      state: nextState,
      queue: nextQueue,
      member: result.member,
      isUpdate: result.isUpdate,
    };
  }

  discardSubmission(submissionId: string): PublicDiscSubmissionRecord[] {
    const nextQueue = this.listSubmissions().filter((item) => item.id !== submissionId);
    this.saveSubmissionsQueue(nextQueue);
    return nextQueue;
  }

  getLeadershipAccessConfig(): LeadershipAccessConfig {
    const env = (import.meta as ImportMeta & { env?: Record<string, string | undefined> }).env;
    const envPin = env?.VITE_LEADERSHIP_PIN?.trim();
    if (envPin) {
      return {
        pinEnabled: true,
        pinHash: hashLeadershipPin(envPin),
        updatedAt: null,
      };
    }

    if (typeof window === 'undefined') {
      return { pinEnabled: false, pinHash: null, updatedAt: null };
    }

    try {
      const raw = window.localStorage.getItem(this.accessKey);
      if (!raw) return { pinEnabled: false, pinHash: null, updatedAt: null };
      const parsed = JSON.parse(raw) as Partial<LeadershipAccessConfig>;
      return {
        pinEnabled: Boolean(parsed.pinEnabled && parsed.pinHash),
        pinHash: parsed.pinHash ?? null,
        updatedAt: parsed.updatedAt ?? null,
      };
    } catch {
      return { pinEnabled: false, pinHash: null, updatedAt: null };
    }
  }

  setLeadershipPin(pin: string): LeadershipAccessConfig {
    const cleaned = pin.trim();
    if (cleaned.length < 4) {
      throw new Error('O PIN da Liderança deve ter pelo menos 4 caracteres.');
    }
    const config: LeadershipAccessConfig = {
      pinEnabled: true,
      pinHash: hashLeadershipPin(cleaned),
      updatedAt: new Date().toISOString(),
    };
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(this.accessKey, JSON.stringify(config));
    }
    return config;
  }

  clearLeadershipPin(): LeadershipAccessConfig {
    const config: LeadershipAccessConfig = {
      pinEnabled: false,
      pinHash: null,
      updatedAt: new Date().toISOString(),
    };
    if (typeof window !== 'undefined') {
      window.localStorage.removeItem(this.accessKey);
      window.sessionStorage.removeItem(LEADERSHIP_SESSION_KEY);
    }
    return config;
  }

  verifyLeadershipPin(pin: string): boolean {
    const config = this.getLeadershipAccessConfig();
    if (!config.pinEnabled || !config.pinHash) return true;
    return hashLeadershipPin(pin) === config.pinHash;
  }

  isLeadershipSessionUnlocked(): boolean {
    const config = this.getLeadershipAccessConfig();
    if (!config.pinEnabled) return true;
    if (typeof window === 'undefined') return false;
    return window.sessionStorage.getItem(LEADERSHIP_SESSION_KEY) === config.pinHash;
  }

  setLeadershipSessionUnlocked(unlocked: boolean): void {
    if (typeof window === 'undefined') return;
    const config = this.getLeadershipAccessConfig();
    if (unlocked && config.pinHash) {
      window.sessionStorage.setItem(LEADERSHIP_SESSION_KEY, config.pinHash);
    } else {
      window.sessionStorage.removeItem(LEADERSHIP_SESSION_KEY);
    }
  }

  exportSnapshotJson(state: PersistedAppState): string {
    return JSON.stringify(
      {
        exportedAt: new Date().toISOString(),
        adapter: this.getAdapterInfo(),
        collections: {
          public_disc_submissions: this.listSubmissions(),
          team_members: state.members,
          weekly_tasks: state.tasks,
        },
      },
      null,
      2
    );
  }
}

export const tocaRepository: TocaDataRepository = new LocalStorageTocaRepository();
