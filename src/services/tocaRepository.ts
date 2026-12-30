import { DISC_SCENARIOS } from '../data/discQuestions.ts';
import { createSeedMembers, createSeedTasks } from '../data/seedData.ts';
import type {
  CheckpointCycle,
  CheckpointEntry,
  DiscAnswer,
  DiscTrait,
  FocusId,
  IngestionReceipt,
  LeadershipAccessConfig,
  LeadershipAuthSession,
  LeadershipAuthUser,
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

export const STORAGE_KEY = 'toca_rpg_painel_lideranca_v1';
export const LEADERSHIP_ACCESS_STORAGE_KEY = 'toca_rpg_leadership_access_v1';
export const LEADERSHIP_SESSION_KEY = 'toca_rpg_leadership_session_unlocked_v1';
export const SUPABASE_AUTH_SESSION_KEY = 'toca_rpg_supabase_auth_session_v1';
export const CURRENT_SCHEMA_VERSION = 4;

export {
  INGESTION_QUEUE_STORAGE_KEY,
  buildRawSubmissionRecord,
  buildSupabaseIngestionPayload,
  decodePortableSubmissionCode,
  encodePortableSubmissionCode,
  submitPublicDiscSubmission,
};

export interface RepositoryAdapterInfo {
  provider: 'localStorage' | 'supabase' | 'firebase';
  label: string;
  ingestionLabel: string;
  schemaVersion: number;
  readyForCloudMigration: boolean;
  requiresSupabaseAuth: boolean;
}

export interface RepositorySyncResult {
  state: PersistedAppState;
  queue: PublicDiscSubmissionRecord[];
  createdMembers: TeamMember[];
  syncedAt: string;
}

export interface SupabaseRepositoryConfig {
  supabaseUrl: string;
  supabaseAnonKey: string;
  submissionsTable?: string;
  membersTable?: string;
  tasksTable?: string;
  ingestionMode?: 'supabase_anon_insert' | 'supabase_edge_rpc';
  edgeFunctionPath?: string;
  fetchImpl?: typeof fetch;
}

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
): Record<number, DiscAnswer> {
  const normalized: Record<number, DiscAnswer> = {};
  const validTraits = new Set<string>(['D', 'I', 'S', 'C']);

  const allValues = Object.values(rawAnswers).flatMap((v) => [v?.mais, v?.menos]);
  const isLegacyAbcd = allValues.some((v) => v === 'A' || v === 'B');

  for (const [rawId, ans] of Object.entries(rawAnswers)) {
    const id = Number(rawId);
    if (!ans) continue;
    if (isLegacyAbcd) {
      const map = LEGACY_ABCD_MAP[id];
      normalized[id] = {
        mais: (map?.[ans.mais] ?? null) as OptionLetter | null,
        menos: (map?.[ans.menos] ?? null) as OptionLetter | null,
      };
    } else {
      normalized[id] = {
        mais: validTraits.has(ans.mais) ? (ans.mais as OptionLetter) : null,
        menos: validTraits.has(ans.menos) ? (ans.menos as OptionLetter) : null,
      };
    }
  }
  return normalized;
}

function createSeedState(referenceIsoDate: string = getTodayIsoDate()): PersistedAppState {
  return {
    schemaVersion: CURRENT_SCHEMA_VERSION,
    members: createSeedMembers(),
    tasks: createSeedTasks(referenceIsoDate),
    updatedAt: new Date().toISOString(),
  };
}

function createEmptyCloudState(): PersistedAppState {
  return {
    schemaVersion: CURRENT_SCHEMA_VERSION,
    members: [],
    tasks: [],
    updatedAt: new Date().toISOString(),
  };
}

export interface TocaDataRepository {
  getAdapterInfo(): RepositoryAdapterInfo;
  requiresSupabaseAuth(): boolean;

  // Sessão autenticada do Supabase com role=lideranca (no-op em localStorage)
  getAuthSession(): Promise<LeadershipAuthSession | null>;
  signInWithPassword(email: string, password: string): Promise<LeadershipAuthSession>;
  signOut(): Promise<void>;

  // Carga/persistência síncrona (localStorage fallback)
  loadState(): PersistedAppState;
  saveState(state: PersistedAppState): void;
  resetState(): PersistedAppState;

  saveMember(state: PersistedAppState, member: TeamMember): PersistedAppState;
  deleteMember(state: PersistedAppState, memberId: string): PersistedAppState;
  saveTask(state: PersistedAppState, task: WeeklyTask): PersistedAppState;
  deleteTask(state: PersistedAppState, taskId: string): PersistedAppState;

  // Persistência e sincronização assíncronas unificadas (Supabase + fallback localStorage)
  syncLeadershipData(
    currentState: PersistedAppState,
    options?: { autoIngest?: boolean; mode?: 'isolate' | 'upsert' }
  ): Promise<RepositorySyncResult>;
  saveMemberAsync(state: PersistedAppState, member: TeamMember): Promise<PersistedAppState>;
  deleteMemberAsync(state: PersistedAppState, memberId: string): Promise<PersistedAppState>;
  saveTaskAsync(state: PersistedAppState, task: WeeklyTask): Promise<PersistedAppState>;
  saveTasksBatchAsync(state: PersistedAppState, tasks: WeeklyTask[]): Promise<PersistedAppState>;
  deleteTaskAsync(state: PersistedAppState, taskId: string): Promise<PersistedAppState>;
  subscribeToRealtimeUpdates(onChange: () => void): () => void;

  // Camada de ingestão & triagem da Liderança
  submitPublicAssessment(
    input: RawDiscSubmissionInput
  ): Promise<{ record: PublicDiscSubmissionRecord; receipt: IngestionReceipt }>;
  listSubmissions(): PublicDiscSubmissionRecord[];
  listPendingSubmissions(): PublicDiscSubmissionRecord[];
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
  processSubmissionAsync(
    state: PersistedAppState,
    submissionId: string,
    mode?: 'isolate' | 'upsert'
  ): Promise<{
    state: PersistedAppState;
    queue: PublicDiscSubmissionRecord[];
    member: TeamMember | null;
    isUpdate: boolean;
  }>;
  processAllPendingSubmissions(
    state: PersistedAppState,
    mode?: 'isolate' | 'upsert'
  ): {
    state: PersistedAppState;
    queue: PublicDiscSubmissionRecord[];
    createdMembers: TeamMember[];
  };
  processAllPendingSubmissionsAsync(
    state: PersistedAppState,
    mode?: 'isolate' | 'upsert'
  ): Promise<{
    state: PersistedAppState;
    queue: PublicDiscSubmissionRecord[];
    createdMembers: TeamMember[];
  }>;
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
  importPortableCodeAsync(
    state: PersistedAppState,
    code: string,
    mode?: 'isolate' | 'upsert'
  ): Promise<{
    state: PersistedAppState;
    queue: PublicDiscSubmissionRecord[];
    member: TeamMember;
    isUpdate: boolean;
  }>;
  discardSubmission(submissionId: string): PublicDiscSubmissionRecord[];
  discardSubmissionAsync(submissionId: string): Promise<PublicDiscSubmissionRecord[]>;

  // Controle leve de PIN (apenas modo localStorage fallback)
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
  raw: Omit<Partial<WeeklyTask>, 'status'> & { status?: string },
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

/* ============================================================================
 * HELPERS DE AUTENTICAÇÃO SUPABASE (`role=lideranca`) & MAPEAMENTO SQL
 * ============================================================================ */

function decodeJwtPayload(token: string | undefined): Record<string, unknown> | null {
  if (!token) return null;
  const parts = token.split('.');
  if (parts.length < 2) return null;
  try {
    const normalized = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const pad = normalized.length % 4 === 0 ? '' : '='.repeat(4 - (normalized.length % 4));
    const json = globalThis.atob(normalized + pad);
    return JSON.parse(json) as Record<string, unknown>;
  } catch {
    return null;
  }
}

export interface RawSupabaseUser {
  id?: string;
  email?: string;
  role?: string;
  app_metadata?: Record<string, unknown>;
  user_metadata?: Record<string, unknown>;
}

/**
 * Extrai e valida a role de Liderança (`role=lideranca`) a partir de `app_metadata`,
 * `user_metadata` ou claims customizados do JWT do Supabase Auth.
 * Contas comuns (`role: 'authenticated'` sem `'lideranca'`) retornam `isLeadership: false`.
 */
export function extractLeadershipRole(
  rawUser: RawSupabaseUser | null | undefined,
  accessToken?: string
): { role: string | null; isLeadership: boolean } {
  const jwt = decodeJwtPayload(accessToken);
  const appMeta =
    (rawUser?.app_metadata as Record<string, unknown> | undefined) ??
    (jwt?.app_metadata as Record<string, unknown> | undefined) ??
    {};
  const userMeta =
    (rawUser?.user_metadata as Record<string, unknown> | undefined) ??
    (jwt?.user_metadata as Record<string, unknown> | undefined) ??
    {};

  const candidates: string[] = [];
  const pushRole = (val: unknown) => {
    if (typeof val === 'string' && val.trim()) {
      candidates.push(val.trim().toLowerCase());
    } else if (Array.isArray(val)) {
      for (const item of val) {
        if (typeof item === 'string' && item.trim()) {
          candidates.push(item.trim().toLowerCase());
        }
      }
    }
  };

  pushRole(appMeta.role);
  pushRole(appMeta.roles);
  pushRole(appMeta.app_role);
  pushRole(userMeta.role);
  pushRole(userMeta.roles);
  pushRole(jwt?.app_role);
  pushRole(jwt?.user_role);
  if (typeof jwt?.role === 'string' && jwt.role.toLowerCase() === 'lideranca') {
    candidates.push('lideranca');
  }

  const isLeadership = candidates.includes('lideranca');
  const primaryRole = isLeadership ? 'lideranca' : candidates[0] ?? null;
  return { role: primaryRole, isLeadership };
}

export function hasLeadershipRole(
  rawUser: RawSupabaseUser | null | undefined,
  accessToken?: string
): boolean {
  return extractLeadershipRole(rawUser, accessToken).isLeadership;
}

function buildLeadershipAuthUser(
  rawUser: RawSupabaseUser | null | undefined,
  accessToken?: string
): LeadershipAuthUser {
  const { role, isLeadership } = extractLeadershipRole(rawUser, accessToken);
  return {
    id: rawUser?.id ?? '',
    email: rawUser?.email ?? '',
    role,
    isLeadership,
  };
}

function rowToSubmissionRecord(row: Record<string, unknown>): PublicDiscSubmissionRecord {
  const rawName =
    (typeof row.nome_candidato === 'string' && row.nome_candidato.trim()) ||
    (typeof row.nome === 'string' && row.nome.trim()) ||
    (typeof row.candidate_input === 'string' && row.candidate_input.trim()) ||
    '';
  const rawNick =
    (typeof row.discord_nick === 'string' && row.discord_nick.trim()) || '';

  const candidateInput =
    rawName && rawNick && !rawName.toLowerCase().includes(rawNick.toLowerCase())
      ? `${rawName} (${rawNick})`
      : rawName || rawNick || 'Candidato sem nome';

  const rawStatus = String(row.status ?? 'pending_triage').toLowerCase();
  const status: PublicDiscSubmissionRecord['status'] =
    rawStatus === 'processed' || rawStatus === 'processado' ? 'processed' : 'pending_triage';

  const createdIso =
    typeof row.created_at === 'string'
      ? row.created_at
      : typeof row.submitted_at === 'string'
      ? row.submitted_at
      : new Date().toISOString();

  const rawDate =
    typeof row.data_preenchimento === 'string' && /^\d{4}-\d{2}-\d{2}/.test(row.data_preenchimento)
      ? row.data_preenchimento.slice(0, 10)
      : typeof row.assessment_date === 'string' && /^\d{4}-\d{2}-\d{2}/.test(row.assessment_date)
      ? row.assessment_date.slice(0, 10)
      : createdIso.slice(0, 10);

  const rawAnswersObj = (row.respostas_disc ?? row.raw_answers ?? {}) as Record<
    number,
    { mais: OptionLetter; menos: OptionLetter }
  >;
  const rawRadarObj = (row.radar_scores ?? row.radar ?? {}) as Record<string, number>;

  return {
    id: String(row.id ?? row.submission_id ?? `sub-${Date.now()}`),
    submittedAt: createdIso,
    candidateInput,
    ageBracket: (row.faixa_etaria ?? row.age_bracket) === '14-17' ? '14-17' : '18+',
    assessmentDate: rawDate,
    batchLabel: String(row.lote_codigo ?? row.batch_label ?? ''),
    discord_id:
      typeof row.discord_id === 'string' && row.discord_id.trim() ? row.discord_id.trim() : null,
    ticket_id:
      typeof row.ticket_id === 'string' && row.ticket_id.trim() ? row.ticket_id.trim() : null,
    rawAnswers: rawAnswersObj,
    radar: migrateRadarScores(rawRadarObj),
    source: (row.origem ?? row.source) === 'leadership_form' ? 'leadership_form' : 'public_link',
    status,
    processingMode: 'triage_queue',
    processedAt: typeof row.processed_at === 'string' ? row.processed_at : null,
    processedMemberId:
      typeof row.processed_member_id === 'string'
        ? row.processed_member_id
        : typeof row.team_member_id === 'string'
        ? row.team_member_id
        : null,
  };
}

function memberToSupabaseRow(member: TeamMember): Record<string, unknown> {
  const nowIso = new Date().toISOString();
  return {
    id: member.id,
    name: member.name,
    discord_nick: member.discordNick,
    discord_id: member.discord_id ?? null,
    ticket_id: member.ticket_id ?? null,
    age_bracket: member.ageBracket,
    member_role: member.currentRole,
    entry_date: member.entryDate,
    assessment_date: member.assessmentDate,
    disc: member.disc,
    radar: member.radar,
    checkpoints: member.checkpoints,
    t_allocation: member.tAllocation,
    submission_source: member.submissionSource ?? 'lideranca',
    batch_label: member.batchLabel ?? '',
    created_at: member.createdAt ?? nowIso,
    updated_at: member.updatedAt ?? nowIso,
  };
}

function rowToTeamMember(row: Record<string, unknown>): TeamMember {
  const nowIso = new Date().toISOString();
  const rawMember: TeamMember = {
    id: String(row.id),
    name: String(row.name ?? row.nome ?? 'Integrante'),
    discordNick: String(row.discord_nick ?? row.discordNick ?? ''),
    discord_id: typeof row.discord_id === 'string' ? row.discord_id : null,
    ticket_id: typeof row.ticket_id === 'string' ? row.ticket_id : null,
    ageBracket: (row.age_bracket ?? row.faixa_etaria) === '14-17' ? '14-17' : '18+',
    currentRole: String(row.member_role ?? row.current_role ?? row.cargo ?? 'Batedor · Trainee (Dia 1)'),
    entryDate: String(row.entry_date ?? row.entryDate ?? nowIso.slice(0, 10)).slice(0, 10),
    assessmentDate: String(row.assessment_date ?? row.assessmentDate ?? nowIso.slice(0, 10)).slice(
      0,
      10
    ),
    disc: (row.disc ?? {
      mais: { D: 4, I: 4, S: 4, C: 4 },
      menos: { D: 4, I: 4, S: 4, C: 4 },
      saldo: { D: 0, I: 0, S: 0, C: 0 },
      percent: { D: 50, I: 50, S: 50, C: 50 },
      predominant: 'D',
      secondary: 'I',
    }) as TeamMember['disc'],
    radar: (row.radar ?? row.radar_scores ?? {}) as Record<string, number>,
    checkpoints: (row.checkpoints ?? {}) as TeamMember['checkpoints'],
    tAllocation: (row.t_allocation ?? row.tAllocation ?? {
      verticalSpecialty: '',
      horizontalSupport: [],
      useManualOverride: false,
      notes: '',
    }) as TeamMember['tAllocation'],
    submissionSource: (row.submission_source ?? 'lideranca') as TeamMember['submissionSource'],
    batchLabel: String(row.batch_label ?? row.lote_codigo ?? ''),
    createdAt: typeof row.created_at === 'string' ? row.created_at : nowIso,
    updatedAt: typeof row.updated_at === 'string' ? row.updated_at : nowIso,
  };
  return normalizeMember(rawMember);
}

function taskToSupabaseRow(task: WeeklyTask): Record<string, unknown> {
  const nowIso = new Date().toISOString();
  return {
    id: task.id,
    title: task.title,
    day: task.day,
    due_date: task.dueDate,
    category: task.category,
    recurring_weekly: Boolean(task.recurringWeekly),
    completed: task.status === 'missao_cumprida',
    completed_dates: task.completedDates ?? [],
    status: task.status,
    review_type: task.reviewType ?? 'nenhuma',
    reactions: task.reactions ?? [],
    priority: task.priority ?? 'media',
    assignee: task.assignee ?? 'Mestra Sawa',
    tags: task.tags ?? [],
    observations: task.observations ?? [],
    created_at: task.createdAt ?? nowIso,
    updated_at: task.updatedAt ?? nowIso,
  };
}

function rowToWeeklyTask(row: Record<string, unknown>, referenceIsoDate: string): WeeklyTask {
  return normalizeTask(
    {
      id: String(row.id),
      title: String(row.title ?? row.titulo ?? 'Tarefa sem título'),
      day: (row.day ?? row.dia) as WeeklyTask['day'],
      dueDate:
        typeof row.due_date === 'string'
          ? row.due_date.slice(0, 10)
          : typeof row.dueDate === 'string'
          ? row.dueDate.slice(0, 10)
          : undefined,
      category: (row.category ?? row.categoria ?? 'Gestão Geral') as WeeklyTask['category'],
      recurringWeekly: Boolean(row.recurring_weekly ?? row.recurringWeekly),
      completed: Boolean(row.completed ?? row.concluida),
      completedDates: Array.isArray(row.completed_dates)
        ? (row.completed_dates as string[])
        : Array.isArray(row.completedDates)
        ? (row.completedDates as string[])
        : undefined,
      status: typeof row.status === 'string' ? row.status : undefined,
      reviewType: (row.review_type ?? row.reviewType) as TaskReviewType | undefined,
      reactions: Array.isArray(row.reactions) ? (row.reactions as TaskReaction[]) : [],
      priority: (row.priority ?? row.prioridade ?? 'media') as WeeklyTask['priority'],
      assignee: String(row.assignee ?? row.responsavel ?? 'Mestra Sawa'),
      tags: Array.isArray(row.tags) ? (row.tags as string[]) : [],
      observations: Array.isArray(row.observations)
        ? (row.observations as WeeklyTask['observations'])
        : [],
      createdAt: typeof row.created_at === 'string' ? row.created_at : undefined,
      updatedAt: typeof row.updated_at === 'string' ? row.updated_at : undefined,
    },
    referenceIsoDate
  );
}

/* ============================================================================
 * ADAPTER 1: LOCALSTORAGE FALLBACK (quando env vars do Supabase não estão setadas)
 * ============================================================================ */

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
    return {
      provider: 'localStorage',
      label: 'LocalStorage v4 · Fallback local (pronto p/ Supabase)',
      ingestionLabel: 'LocalStorage + Comprovante Portátil (fallback local)',
      schemaVersion: CURRENT_SCHEMA_VERSION,
      readyForCloudMigration: true,
      requiresSupabaseAuth: false,
    };
  }

  requiresSupabaseAuth(): boolean {
    return false;
  }

  async getAuthSession(): Promise<LeadershipAuthSession | null> {
    return null;
  }

  async signInWithPassword(): Promise<LeadershipAuthSession> {
    throw new Error('Autenticação Supabase indisponível no modo localStorage.');
  }

  async signOut(): Promise<void> {
    this.setLeadershipSessionUnlocked(false);
  }

  loadState(): PersistedAppState {
    if (typeof window === 'undefined') {
      return createSeedState();
    }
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
    if (typeof window === 'undefined') return;
    try {
      const payload: PersistedAppState = {
        ...state,
        schemaVersion: CURRENT_SCHEMA_VERSION,
        updatedAt: new Date().toISOString(),
      };
      window.localStorage.setItem(this.storageKey, JSON.stringify(payload));
    } catch {
      // Ignora erros de quota/navegação privada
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

  async syncLeadershipData(
    currentState: PersistedAppState,
    options?: { autoIngest?: boolean; mode?: 'isolate' | 'upsert' }
  ): Promise<RepositorySyncResult> {
    const autoIngest = options?.autoIngest ?? true;
    const mode = options?.mode ?? 'isolate';
    if (autoIngest) {
      const processed = this.processAllPendingSubmissions(currentState, mode);
      return {
        state: processed.state,
        queue: processed.queue,
        createdMembers: processed.createdMembers,
        syncedAt: new Date().toISOString(),
      };
    }
    return {
      state: currentState,
      queue: this.listSubmissions(),
      createdMembers: [],
      syncedAt: new Date().toISOString(),
    };
  }

  async saveMemberAsync(state: PersistedAppState, member: TeamMember): Promise<PersistedAppState> {
    return this.saveMember(state, member);
  }

  async deleteMemberAsync(state: PersistedAppState, memberId: string): Promise<PersistedAppState> {
    return this.deleteMember(state, memberId);
  }

  async saveTaskAsync(state: PersistedAppState, task: WeeklyTask): Promise<PersistedAppState> {
    return this.saveTask(state, task);
  }

  async saveTasksBatchAsync(
    state: PersistedAppState,
    tasks: WeeklyTask[]
  ): Promise<PersistedAppState> {
    const nextState: PersistedAppState = {
      ...state,
      schemaVersion: CURRENT_SCHEMA_VERSION,
      tasks,
      updatedAt: new Date().toISOString(),
    };
    this.saveState(nextState);
    return nextState;
  }

  async deleteTaskAsync(state: PersistedAppState, taskId: string): Promise<PersistedAppState> {
    return this.deleteTask(state, taskId);
  }

  subscribeToRealtimeUpdates(onChange: () => void): () => void {
    if (typeof window === 'undefined') return () => {};
    const handleStorage = (event: StorageEvent) => {
      if (event.key === this.queueKey || event.key === null) {
        onChange();
      }
    };
    window.addEventListener('storage', handleStorage);
    return () => window.removeEventListener('storage', handleStorage);
  }

  async submitPublicAssessment(
    input: RawDiscSubmissionInput
  ): Promise<{ record: PublicDiscSubmissionRecord; receipt: IngestionReceipt }> {
    return submitPublicDiscSubmission(input, { mode: 'local_queue' });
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

  async processSubmissionAsync(
    state: PersistedAppState,
    submissionId: string,
    mode: 'isolate' | 'upsert' = 'isolate'
  ) {
    return this.processSubmission(state, submissionId, mode);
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

  async processAllPendingSubmissionsAsync(
    state: PersistedAppState,
    mode: 'isolate' | 'upsert' = 'isolate'
  ) {
    return this.processAllPendingSubmissions(state, mode);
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

  async importPortableCodeAsync(
    state: PersistedAppState,
    code: string,
    mode: 'isolate' | 'upsert' = 'isolate'
  ) {
    return this.importPortableCode(state, code, mode);
  }

  discardSubmission(submissionId: string): PublicDiscSubmissionRecord[] {
    const nextQueue = this.listSubmissions().filter((item) => item.id !== submissionId);
    this.saveSubmissionsQueue(nextQueue);
    return nextQueue;
  }

  async discardSubmissionAsync(submissionId: string): Promise<PublicDiscSubmissionRecord[]> {
    return this.discardSubmission(submissionId);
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
          disc_submissions: this.listSubmissions(),
          team_members: state.members,
          weekly_tasks: state.tasks,
        },
      },
      null,
      2
    );
  }
}

/* ============================================================================
 * ADAPTER 2: SUPABASE CLOUD REAL (Auth role=lideranca + PostgREST + Realtime)
 * ============================================================================ */

export class SupabaseTocaRepository implements TocaDataRepository {
  private readonly supabaseUrl: string;
  private readonly supabaseAnonKey: string;
  private readonly submissionsTable: string;
  private readonly membersTable: string;
  private readonly tasksTable: string;
  private readonly ingestionMode: 'supabase_anon_insert' | 'supabase_edge_rpc';
  private readonly edgeFunctionPath: string;
  private readonly fetchImpl: typeof fetch;
  private sessionCache: LeadershipAuthSession | null = null;
  private submissionsCache: PublicDiscSubmissionRecord[] = [];

  constructor(config: SupabaseRepositoryConfig) {
    this.supabaseUrl = config.supabaseUrl.replace(/\/+$/, '');
    this.supabaseAnonKey = config.supabaseAnonKey;
    this.submissionsTable = config.submissionsTable?.trim() || 'disc_submissions';
    this.membersTable = config.membersTable?.trim() || 'team_members';
    this.tasksTable = config.tasksTable?.trim() || 'weekly_tasks';
    this.ingestionMode = config.ingestionMode ?? 'supabase_anon_insert';
    this.edgeFunctionPath = config.edgeFunctionPath ?? '/functions/v1/submit-disc-assessment';
    const customFetch = config.fetchImpl;
    // Arrow wrapper evita "Failed to execute 'fetch' on 'Window': Illegal invocation" em navegadores
    this.fetchImpl = customFetch
      ? (input, init) => customFetch(input, init)
      : (input, init) => globalThis.fetch(input, init);
  }

  getAdapterInfo(): RepositoryAdapterInfo {
    return {
      provider: 'supabase',
      label: 'Supabase Cloud · Auth (role=lideranca)',
      ingestionLabel:
        this.ingestionMode === 'supabase_edge_rpc'
          ? 'Supabase Edge Function / RPC'
          : `Supabase (public.${this.submissionsTable})`,
      schemaVersion: CURRENT_SCHEMA_VERSION,
      readyForCloudMigration: true,
      requiresSupabaseAuth: true,
    };
  }

  requiresSupabaseAuth(): boolean {
    return true;
  }

  private readStoredSession(): LeadershipAuthSession | null {
    if (this.sessionCache) return this.sessionCache;
    if (typeof window === 'undefined') return null;
    try {
      const raw = window.localStorage.getItem(SUPABASE_AUTH_SESSION_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as Partial<LeadershipAuthSession>;
      if (!parsed.accessToken || !parsed.refreshToken || !parsed.user) return null;
      this.sessionCache = parsed as LeadershipAuthSession;
      return this.sessionCache;
    } catch {
      return null;
    }
  }

  private writeStoredSession(session: LeadershipAuthSession | null): void {
    this.sessionCache = session;
    if (typeof window === 'undefined') return;
    try {
      if (session) {
        window.localStorage.setItem(SUPABASE_AUTH_SESSION_KEY, JSON.stringify(session));
      } else {
        window.localStorage.removeItem(SUPABASE_AUTH_SESSION_KEY);
      }
    } catch {
      // Ignora erro de storage
    }
  }

  private async logoutTokenBestEffort(accessToken: string): Promise<void> {
    try {
      await this.fetchImpl(`${this.supabaseUrl}/auth/v1/logout`, {
        method: 'POST',
        headers: {
          apikey: this.supabaseAnonKey,
          Authorization: `Bearer ${accessToken}`,
        },
      });
    } catch {
      // Logout best-effort
    }
  }

  private async refreshSession(refreshToken: string): Promise<LeadershipAuthSession | null> {
    const response = await this.fetchImpl(
      `${this.supabaseUrl}/auth/v1/token?grant_type=refresh_token`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          apikey: this.supabaseAnonKey,
        },
        body: JSON.stringify({ refresh_token: refreshToken }),
      }
    );

    if (!response.ok) {
      this.writeStoredSession(null);
      return null;
    }

    const data = (await response.json()) as {
      access_token?: string;
      refresh_token?: string;
      expires_at?: number;
      expires_in?: number;
      user?: RawSupabaseUser;
    };

    if (!data.access_token || !data.refresh_token) {
      this.writeStoredSession(null);
      return null;
    }

    const user = buildLeadershipAuthUser(data.user, data.access_token);
    if (!user.isLeadership) {
      await this.logoutTokenBestEffort(data.access_token);
      this.writeStoredSession(null);
      return null;
    }

    const expiresAt =
      typeof data.expires_at === 'number'
        ? data.expires_at
        : Math.floor(Date.now() / 1000) + Number(data.expires_in ?? 3600);

    const session: LeadershipAuthSession = {
      accessToken: data.access_token,
      refreshToken: data.refresh_token,
      expiresAt,
      user,
    };
    this.writeStoredSession(session);
    return session;
  }

  async getAuthSession(): Promise<LeadershipAuthSession | null> {
    let session = this.readStoredSession();
    if (!session) return null;

    const nowSec = Math.floor(Date.now() / 1000);
    if (session.expiresAt <= nowSec + 60) {
      session = await this.refreshSession(session.refreshToken);
      if (!session) return null;
    }

    // Valida sessão ativa e role=lideranca atual no GoTrue
    const userResp = await this.fetchImpl(`${this.supabaseUrl}/auth/v1/user`, {
      method: 'GET',
      headers: {
        apikey: this.supabaseAnonKey,
        Authorization: `Bearer ${session.accessToken}`,
      },
    });

    if (userResp.status === 401 || userResp.status === 403) {
      const refreshed = await this.refreshSession(session.refreshToken);
      if (!refreshed) return null;
      return refreshed;
    }

    if (!userResp.ok) {
      return session.user.isLeadership ? session : null;
    }

    const freshRawUser = (await userResp.json()) as RawSupabaseUser;
    const freshUser = buildLeadershipAuthUser(freshRawUser, session.accessToken);
    if (!freshUser.isLeadership) {
      await this.logoutTokenBestEffort(session.accessToken);
      this.writeStoredSession(null);
      return null;
    }

    const verified: LeadershipAuthSession = { ...session, user: freshUser };
    this.writeStoredSession(verified);
    return verified;
  }

  async signInWithPassword(email: string, password: string): Promise<LeadershipAuthSession> {
    const cleanedEmail = email.trim();
    if (!cleanedEmail || !password) {
      throw new Error('Informe e-mail e senha da conta da Liderança.');
    }

    const response = await this.fetchImpl(
      `${this.supabaseUrl}/auth/v1/token?grant_type=password`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          apikey: this.supabaseAnonKey,
        },
        body: JSON.stringify({ email: cleanedEmail, password }),
      }
    );

    if (!response.ok) {
      let msg = 'E-mail ou senha inválidos.';
      try {
        const errJson = (await response.json()) as {
          error_description?: string;
          msg?: string;
          message?: string;
        };
        const rawMsg = errJson.error_description || errJson.msg || errJson.message;
        if (rawMsg && !/invalid login credentials/i.test(rawMsg)) {
          msg = rawMsg;
        }
      } catch {
        // mantém mensagem padrão
      }
      throw new Error(msg);
    }

    const data = (await response.json()) as {
      access_token?: string;
      refresh_token?: string;
      expires_at?: number;
      expires_in?: number;
      user?: RawSupabaseUser;
    };

    if (!data.access_token || !data.refresh_token) {
      throw new Error('Resposta de autenticação incompleta do Supabase.');
    }

    const user = buildLeadershipAuthUser(data.user, data.access_token);
    if (!user.isLeadership) {
      await this.logoutTokenBestEffort(data.access_token);
      this.writeStoredSession(null);
      throw new Error(
        'Acesso negado: esta conta foi autenticada, mas não possui permissão de Liderança (role=lideranca).'
      );
    }

    const expiresAt =
      typeof data.expires_at === 'number'
        ? data.expires_at
        : Math.floor(Date.now() / 1000) + Number(data.expires_in ?? 3600);

    const session: LeadershipAuthSession = {
      accessToken: data.access_token,
      refreshToken: data.refresh_token,
      expiresAt,
      user,
    };
    this.writeStoredSession(session);
    return session;
  }

  async signOut(): Promise<void> {
    const current = this.readStoredSession();
    if (current?.accessToken) {
      await this.logoutTokenBestEffort(current.accessToken);
    }
    this.writeStoredSession(null);
    this.submissionsCache = [];
  }

  private async requireLeadershipToken(): Promise<string> {
    const session = this.readStoredSession();
    if (!session || !session.user.isLeadership) {
      throw new Error(
        'Sessão autenticada do Supabase com role=lideranca obrigatória para acessar os dados da Liderança.'
      );
    }

    const nowSec = Math.floor(Date.now() / 1000);
    if (session.expiresAt <= nowSec + 60) {
      const refreshed = await this.refreshSession(session.refreshToken);
      if (!refreshed || !refreshed.user.isLeadership) {
        throw new Error('Sessão da Liderança expirada. Faça login novamente.');
      }
      return refreshed.accessToken;
    }

    return session.accessToken;
  }

  private async authedRestRequest(
    pathWithQuery: string,
    init: RequestInit = {}
  ): Promise<Response> {
    const token = await this.requireLeadershipToken();
    const headers = new Headers(init.headers);
    headers.set('apikey', this.supabaseAnonKey);
    headers.set('Authorization', `Bearer ${token}`);
    if (init.body && !headers.has('Content-Type')) {
      headers.set('Content-Type', 'application/json');
    }

    const response = await this.fetchImpl(`${this.supabaseUrl}/rest/v1/${pathWithQuery}`, {
      ...init,
      headers,
    });

    if (response.status === 401) {
      const current = this.readStoredSession();
      if (current?.refreshToken) {
        const refreshed = await this.refreshSession(current.refreshToken);
        if (refreshed?.user.isLeadership) {
          headers.set('Authorization', `Bearer ${refreshed.accessToken}`);
          return this.fetchImpl(`${this.supabaseUrl}/rest/v1/${pathWithQuery}`, {
            ...init,
            headers,
          });
        }
      }
      this.writeStoredSession(null);
      throw new Error('Sessão expirada ou sem permissão role=lideranca. Faça login novamente.');
    }

    return response;
  }

  private async fetchTableRows(table: string, orderClause: string): Promise<Record<string, unknown>[]> {
    const response = await this.authedRestRequest(
      `${table}?select=*&order=${encodeURIComponent(orderClause)}`,
      { method: 'GET' }
    );
    if (!response.ok) {
      const txt = await response.text().catch(() => '');
      throw new Error(
        `Erro ao carregar public.${table} (HTTP ${response.status})${txt ? `: ${txt.slice(0, 160)}` : ''}`
      );
    }
    const json = (await response.json()) as unknown;
    return Array.isArray(json) ? (json as Record<string, unknown>[]) : [];
  }

  private async upsertMemberRemote(member: TeamMember): Promise<void> {
    const response = await this.authedRestRequest(this.membersTable, {
      method: 'POST',
      headers: {
        Prefer: 'resolution=merge-duplicates,return=minimal',
      },
      body: JSON.stringify(memberToSupabaseRow(member)),
    });
    if (!response.ok) {
      const txt = await response.text().catch(() => '');
      throw new Error(
        `Erro ao salvar integrante em public.${this.membersTable} (HTTP ${response.status})${
          txt ? `: ${txt.slice(0, 160)}` : ''
        }`
      );
    }
  }

  private async deleteMemberRemote(memberId: string): Promise<void> {
    const response = await this.authedRestRequest(
      `${this.membersTable}?id=eq.${encodeURIComponent(memberId)}`,
      { method: 'DELETE' }
    );
    if (!response.ok) {
      const txt = await response.text().catch(() => '');
      throw new Error(
        `Erro ao excluir integrante em public.${this.membersTable} (HTTP ${response.status})${
          txt ? `: ${txt.slice(0, 160)}` : ''
        }`
      );
    }
  }

  private async upsertTasksRemote(tasks: WeeklyTask[]): Promise<void> {
    if (tasks.length === 0) return;
    const response = await this.authedRestRequest(this.tasksTable, {
      method: 'POST',
      headers: {
        Prefer: 'resolution=merge-duplicates,return=minimal',
      },
      body: JSON.stringify(tasks.map(taskToSupabaseRow)),
    });
    if (!response.ok) {
      const txt = await response.text().catch(() => '');
      throw new Error(
        `Erro ao salvar tarefas em public.${this.tasksTable} (HTTP ${response.status})${
          txt ? `: ${txt.slice(0, 160)}` : ''
        }`
      );
    }
  }

  private async deleteTaskRemote(taskId: string): Promise<void> {
    const response = await this.authedRestRequest(
      `${this.tasksTable}?id=eq.${encodeURIComponent(taskId)}`,
      { method: 'DELETE' }
    );
    if (!response.ok) {
      const txt = await response.text().catch(() => '');
      throw new Error(
        `Erro ao excluir tarefa em public.${this.tasksTable} (HTTP ${response.status})${
          txt ? `: ${txt.slice(0, 160)}` : ''
        }`
      );
    }
  }

  private async markSubmissionProcessedRemote(
    submissionId: string,
    processedAt: string,
    processedMemberId: string
  ): Promise<void> {
    const body: Record<string, unknown> = {
      status: 'processed',
      processed_at: processedAt,
      processed_member_id: processedMemberId,
    };

    for (let attempt = 0; attempt < 4; attempt += 1) {
      const response = await this.authedRestRequest(
        `${this.submissionsTable}?id=eq.${encodeURIComponent(submissionId)}`,
        {
          method: 'PATCH',
          headers: { Prefer: 'return=minimal' },
          body: JSON.stringify(body),
        }
      );

      if (response.ok) return;

      const txt = await response.text().catch(() => '');
      if (response.status === 400 && txt.includes('PGRST204')) {
        const missingCol = txt.match(/Could not find the '([^']+)' column/i)?.[1];
        if (missingCol && missingCol !== 'status' && missingCol in body) {
          delete body[missingCol];
          continue;
        }
      }
      if (
        (response.status === 400 || response.status === 409) &&
        txt.includes('23514') &&
        body.status === 'processed'
      ) {
        body.status = 'processado';
        continue;
      }

      throw new Error(
        `Erro ao atualizar status da submissão em public.${this.submissionsTable} (HTTP ${response.status})`
      );
    }
  }

  loadState(): PersistedAppState {
    return createEmptyCloudState();
  }

  saveState(): void {
    // Em modo Supabase, toda persistência ocorre via chamadas assíncronas autenticadas
  }

  resetState(): PersistedAppState {
    return createEmptyCloudState();
  }

  saveMember(state: PersistedAppState, member: TeamMember): PersistedAppState {
    const stamped: TeamMember = { ...member, updatedAt: new Date().toISOString() };
    const exists = state.members.some((m) => m.id === stamped.id);
    return {
      ...state,
      schemaVersion: CURRENT_SCHEMA_VERSION,
      members: exists
        ? state.members.map((m) => (m.id === stamped.id ? stamped : m))
        : [stamped, ...state.members],
      updatedAt: new Date().toISOString(),
    };
  }

  deleteMember(state: PersistedAppState, memberId: string): PersistedAppState {
    return {
      ...state,
      schemaVersion: CURRENT_SCHEMA_VERSION,
      members: state.members.filter((m) => m.id !== memberId),
      updatedAt: new Date().toISOString(),
    };
  }

  saveTask(state: PersistedAppState, task: WeeklyTask): PersistedAppState {
    const synced: WeeklyTask = {
      ...task,
      day: getWeekdayFromIsoDate(task.dueDate),
      completed: task.status === 'missao_cumprida',
      updatedAt: new Date().toISOString(),
    };
    const exists = state.tasks.some((t) => t.id === synced.id);
    return {
      ...state,
      schemaVersion: CURRENT_SCHEMA_VERSION,
      tasks: exists
        ? state.tasks.map((t) => (t.id === synced.id ? synced : t))
        : [...state.tasks, synced],
      updatedAt: new Date().toISOString(),
    };
  }

  deleteTask(state: PersistedAppState, taskId: string): PersistedAppState {
    return {
      ...state,
      schemaVersion: CURRENT_SCHEMA_VERSION,
      tasks: state.tasks.filter((t) => t.id !== taskId),
      updatedAt: new Date().toISOString(),
    };
  }

  async syncLeadershipData(
    _currentState: PersistedAppState,
    options?: { autoIngest?: boolean; mode?: 'isolate' | 'upsert' }
  ): Promise<RepositorySyncResult> {
    const autoIngest = options?.autoIngest ?? true;
    const mode = options?.mode ?? 'isolate';
    const refDate = getTodayIsoDate();

    const [submissionRows, memberRows, taskRows] = await Promise.all([
      this.fetchTableRows(this.submissionsTable, 'created_at.desc'),
      this.fetchTableRows(this.membersTable, 'updated_at.desc'),
      this.fetchTableRows(this.tasksTable, 'due_date.asc'),
    ]);

    let queue = submissionRows.map(rowToSubmissionRecord);
    let members = memberRows.map(rowToTeamMember);
    const tasks = taskRows.map((row) => rowToWeeklyTask(row, refDate));
    const createdMembers: TeamMember[] = [];

    if (autoIngest) {
      const pendingChronological = [...queue]
        .filter((item) => item.status === 'pending_triage')
        .reverse();

      const processedMap = new Map<string, PublicDiscSubmissionRecord>();

      for (const item of pendingChronological) {
        const res = processRawSubmissionRecord(members, item, mode);
        await this.upsertMemberRemote(res.member);
        await this.markSubmissionProcessedRemote(
          item.id,
          res.processedSubmission.processedAt ?? new Date().toISOString(),
          res.member.id
        );
        members = res.members;
        processedMap.set(item.id, res.processedSubmission);
        createdMembers.push(res.member);
      }

      if (processedMap.size > 0) {
        queue = queue.map((item) => processedMap.get(item.id) ?? item);
      }
    }

    this.submissionsCache = queue;
    const syncedAt = new Date().toISOString();

    return {
      state: {
        schemaVersion: CURRENT_SCHEMA_VERSION,
        members,
        tasks,
        updatedAt: syncedAt,
      },
      queue,
      createdMembers,
      syncedAt,
    };
  }

  async saveMemberAsync(state: PersistedAppState, member: TeamMember): Promise<PersistedAppState> {
    const stamped: TeamMember = { ...member, updatedAt: new Date().toISOString() };
    await this.upsertMemberRemote(stamped);
    return this.saveMember(state, stamped);
  }

  async deleteMemberAsync(state: PersistedAppState, memberId: string): Promise<PersistedAppState> {
    await this.deleteMemberRemote(memberId);
    return this.deleteMember(state, memberId);
  }

  async saveTaskAsync(state: PersistedAppState, task: WeeklyTask): Promise<PersistedAppState> {
    const synced: WeeklyTask = {
      ...task,
      day: getWeekdayFromIsoDate(task.dueDate),
      completed: task.status === 'missao_cumprida',
      updatedAt: new Date().toISOString(),
    };
    await this.upsertTasksRemote([synced]);
    return this.saveTask(state, synced);
  }

  async saveTasksBatchAsync(
    state: PersistedAppState,
    tasks: WeeklyTask[]
  ): Promise<PersistedAppState> {
    await this.upsertTasksRemote(tasks);
    return {
      ...state,
      schemaVersion: CURRENT_SCHEMA_VERSION,
      tasks,
      updatedAt: new Date().toISOString(),
    };
  }

  async deleteTaskAsync(state: PersistedAppState, taskId: string): Promise<PersistedAppState> {
    await this.deleteTaskRemote(taskId);
    return this.deleteTask(state, taskId);
  }

  subscribeToRealtimeUpdates(onChange: () => void): () => void {
    const session = this.readStoredSession();
    if (!session?.user.isLeadership || typeof globalThis.WebSocket !== 'function') {
      return () => {};
    }

    let ws: WebSocket | null = null;
    let heartbeatTimer: ReturnType<typeof setInterval> | null = null;
    let closed = false;

    try {
      const wsBase = this.supabaseUrl.replace(/^https:\/\//i, 'wss://').replace(/^http:\/\//i, 'ws://');
      const wsUrl = `${wsBase}/realtime/v1/websocket?apikey=${encodeURIComponent(
        this.supabaseAnonKey
      )}&vsn=1.0.0`;
      ws = new globalThis.WebSocket(wsUrl);
      let refCounter = 1;

      ws.addEventListener('open', () => {
        if (closed || !ws) return;
        const joinMsg = {
          topic: `realtime:public:${this.submissionsTable}`,
          event: 'phx_join',
          payload: {
            config: {
              postgres_changes: [
                {
                  event: '*',
                  schema: 'public',
                  table: this.submissionsTable,
                },
              ],
            },
            access_token: session.accessToken,
          },
          ref: String(refCounter++),
        };
        ws.send(JSON.stringify(joinMsg));

        heartbeatTimer = setInterval(() => {
          if (ws && ws.readyState === ws.OPEN) {
            ws.send(
              JSON.stringify({
                topic: 'phoenix',
                event: 'heartbeat',
                payload: {},
                ref: String(refCounter++),
              })
            );
          }
        }, 25000);
      });

      ws.addEventListener('message', (event) => {
        if (closed) return;
        try {
          const parsed = JSON.parse(String(event.data)) as { event?: string };
          if (parsed.event === 'postgres_changes') {
            onChange();
          }
        } catch {
          // Ignora mensagens não JSON
        }
      });
    } catch {
      // Realtime é opcional; o painel mantém botão Sincronizar + polling de segurança
    }

    return () => {
      closed = true;
      if (heartbeatTimer) clearInterval(heartbeatTimer);
      if (ws && (ws.readyState === ws.OPEN || ws.readyState === ws.CONNECTING)) {
        ws.close();
      }
    };
  }

  async submitPublicAssessment(
    input: RawDiscSubmissionInput
  ): Promise<{ record: PublicDiscSubmissionRecord; receipt: IngestionReceipt }> {
    return submitPublicDiscSubmission(input, {
      supabaseUrl: this.supabaseUrl,
      supabaseAnonKey: this.supabaseAnonKey,
      mode: this.ingestionMode,
      edgeFunctionPath: this.edgeFunctionPath,
      tableName: this.submissionsTable,
      fetchImpl: this.fetchImpl,
    });
  }

  listSubmissions(): PublicDiscSubmissionRecord[] {
    return this.submissionsCache;
  }

  listPendingSubmissions(): PublicDiscSubmissionRecord[] {
    return this.submissionsCache.filter((item) => item.status === 'pending_triage');
  }

  processSubmission(state: PersistedAppState): {
    state: PersistedAppState;
    queue: PublicDiscSubmissionRecord[];
    member: TeamMember | null;
    isUpdate: boolean;
  } {
    return { state, queue: this.submissionsCache, member: null, isUpdate: false };
  }

  async processSubmissionAsync(
    state: PersistedAppState,
    submissionId: string,
    mode: 'isolate' | 'upsert' = 'isolate'
  ): Promise<{
    state: PersistedAppState;
    queue: PublicDiscSubmissionRecord[];
    member: TeamMember | null;
    isUpdate: boolean;
  }> {
    let target = this.submissionsCache.find((item) => item.id === submissionId);
    if (!target) {
      const rows = await this.fetchTableRows(this.submissionsTable, 'created_at.desc');
      this.submissionsCache = rows.map(rowToSubmissionRecord);
      target = this.submissionsCache.find((item) => item.id === submissionId);
    }

    if (!target || target.status === 'processed') {
      return { state, queue: this.submissionsCache, member: null, isUpdate: false };
    }

    const res = processRawSubmissionRecord(state.members, target, mode);
    await this.upsertMemberRemote(res.member);
    await this.markSubmissionProcessedRemote(
      target.id,
      res.processedSubmission.processedAt ?? new Date().toISOString(),
      res.member.id
    );

    this.submissionsCache = this.submissionsCache.map((item) =>
      item.id === target!.id ? res.processedSubmission : item
    );

    return {
      state: {
        ...state,
        schemaVersion: CURRENT_SCHEMA_VERSION,
        members: res.members,
        updatedAt: new Date().toISOString(),
      },
      queue: this.submissionsCache,
      member: res.member,
      isUpdate: res.isUpdate,
    };
  }

  processAllPendingSubmissions(state: PersistedAppState): {
    state: PersistedAppState;
    queue: PublicDiscSubmissionRecord[];
    createdMembers: TeamMember[];
  } {
    return { state, queue: this.submissionsCache, createdMembers: [] };
  }

  async processAllPendingSubmissionsAsync(
    state: PersistedAppState,
    mode: 'isolate' | 'upsert' = 'isolate'
  ): Promise<{
    state: PersistedAppState;
    queue: PublicDiscSubmissionRecord[];
    createdMembers: TeamMember[];
  }> {
    const synced = await this.syncLeadershipData(state, { autoIngest: true, mode });
    return {
      state: synced.state,
      queue: synced.queue,
      createdMembers: synced.createdMembers,
    };
  }

  importPortableCode(
    state: PersistedAppState,
    code: string,
    mode: 'isolate' | 'upsert' = 'isolate'
  ) {
    const decoded = decodePortableSubmissionCode(code);
    const res = processRawSubmissionRecord(state.members, decoded, mode);
    return {
      state: {
        ...state,
        schemaVersion: CURRENT_SCHEMA_VERSION,
        members: res.members,
        updatedAt: new Date().toISOString(),
      },
      queue: [res.processedSubmission, ...this.submissionsCache],
      member: res.member,
      isUpdate: res.isUpdate,
    };
  }

  async importPortableCodeAsync(
    state: PersistedAppState,
    code: string,
    mode: 'isolate' | 'upsert' = 'isolate'
  ): Promise<{
    state: PersistedAppState;
    queue: PublicDiscSubmissionRecord[];
    member: TeamMember;
    isUpdate: boolean;
  }> {
    const decoded = decodePortableSubmissionCode(code);
    const res = processRawSubmissionRecord(state.members, decoded, mode);
    await this.upsertMemberRemote(res.member);

    this.submissionsCache = [
      res.processedSubmission,
      ...this.submissionsCache.filter((item) => item.id !== decoded.id),
    ];

    return {
      state: {
        ...state,
        schemaVersion: CURRENT_SCHEMA_VERSION,
        members: res.members,
        updatedAt: new Date().toISOString(),
      },
      queue: this.submissionsCache,
      member: res.member,
      isUpdate: res.isUpdate,
    };
  }

  discardSubmission(submissionId: string): PublicDiscSubmissionRecord[] {
    this.submissionsCache = this.submissionsCache.filter((item) => item.id !== submissionId);
    return this.submissionsCache;
  }

  async discardSubmissionAsync(submissionId: string): Promise<PublicDiscSubmissionRecord[]> {
    const response = await this.authedRestRequest(
      `${this.submissionsTable}?id=eq.${encodeURIComponent(submissionId)}`,
      { method: 'DELETE' }
    );
    if (!response.ok) {
      throw new Error(`Erro ao descartar submissão em public.${this.submissionsTable} (HTTP ${response.status})`);
    }
    this.submissionsCache = this.submissionsCache.filter((item) => item.id !== submissionId);
    return this.submissionsCache;
  }

  getLeadershipAccessConfig(): LeadershipAccessConfig {
    return { pinEnabled: false, pinHash: null, updatedAt: null };
  }

  setLeadershipPin(): LeadershipAccessConfig {
    return { pinEnabled: false, pinHash: null, updatedAt: null };
  }

  clearLeadershipPin(): LeadershipAccessConfig {
    return { pinEnabled: false, pinHash: null, updatedAt: null };
  }

  verifyLeadershipPin(): boolean {
    return true;
  }

  isLeadershipSessionUnlocked(): boolean {
    return Boolean(this.readStoredSession()?.user.isLeadership);
  }

  setLeadershipSessionUnlocked(): void {
    // Em modo Supabase o acesso é controlado exclusivamente pelo Supabase Auth (role=lideranca)
  }

  exportSnapshotJson(state: PersistedAppState): string {
    return JSON.stringify(
      {
        exportedAt: new Date().toISOString(),
        adapter: this.getAdapterInfo(),
        collections: {
          disc_submissions: this.submissionsCache,
          team_members: state.members,
          weekly_tasks: state.tasks,
        },
      },
      null,
      2
    );
  }
}

export function readSupabaseRepositoryConfig(): SupabaseRepositoryConfig | null {
  const env = (import.meta as ImportMeta & { env?: Record<string, string | undefined> }).env;
  const supabaseUrl = env?.VITE_SUPABASE_URL?.trim();
  const supabaseAnonKey = env?.VITE_SUPABASE_ANON_KEY?.trim();

  if (!supabaseUrl || !supabaseAnonKey) {
    return null;
  }

  return {
    supabaseUrl,
    supabaseAnonKey,
    submissionsTable: env?.VITE_SUPABASE_SUBMISSIONS_TABLE?.trim() || 'disc_submissions',
    membersTable: env?.VITE_SUPABASE_MEMBERS_TABLE?.trim() || 'team_members',
    tasksTable: env?.VITE_SUPABASE_TASKS_TABLE?.trim() || 'weekly_tasks',
    ingestionMode:
      env?.VITE_SUPABASE_INGESTION_MODE?.trim() === 'supabase_edge_rpc'
        ? 'supabase_edge_rpc'
        : 'supabase_anon_insert',
    edgeFunctionPath:
      env?.VITE_SUPABASE_EDGE_FN_PATH?.trim() || '/functions/v1/submit-disc-assessment',
  };
}

export function createTocaRepository(
  supabaseConfigOverride?: SupabaseRepositoryConfig | null
): TocaDataRepository {
  const cfg =
    supabaseConfigOverride !== undefined
      ? supabaseConfigOverride
      : readSupabaseRepositoryConfig();

  if (cfg && cfg.supabaseUrl && cfg.supabaseAnonKey) {
    return new SupabaseTocaRepository(cfg);
  }
  return new LocalStorageTocaRepository();
}

export const tocaRepository: TocaDataRepository = createTocaRepository();
