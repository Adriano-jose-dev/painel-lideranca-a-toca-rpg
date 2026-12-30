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

export const STORAGE_KEY = 'toca_rpg_painel_lideranca_v1';
export const LEADERSHIP_ACCESS_STORAGE_KEY = 'toca_rpg_leadership_access_v1';
export const LEADERSHIP_SESSION_KEY = 'toca_rpg_leadership_session_unlocked_v1';
export const SUPABASE_AUTH_SESSION_KEY = 'toca_rpg_supabase_auth_session_v1';
export const CURRENT_SCHEMA_VERSION = 4;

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

export interface TocaDataRepository {
  getAdapterInfo(): RepositoryAdapterInfo;
  requiresSupabaseAuth(): boolean;

  getAuthSession(): Promise<LeadershipAuthSession | null>;
  signInWithPassword(email: string, password: string): Promise<LeadershipAuthSession>;
  signOut(): Promise<void>;

  loadState(): PersistedAppState;
  saveState(state: PersistedAppState): void;
  resetState(): PersistedAppState;

  saveMember(state: PersistedAppState, member: TeamMember): PersistedAppState;
  deleteMember(state: PersistedAppState, memberId: string): PersistedAppState;
  saveTask(state: PersistedAppState, task: WeeklyTask): PersistedAppState;
  deleteTask(state: PersistedAppState, taskId: string): PersistedAppState;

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

  getLeadershipAccessConfig(): LeadershipAccessConfig;
  setLeadershipPin(pin: string): LeadershipAccessConfig;
  clearLeadershipPin(): LeadershipAccessConfig;
  verifyLeadershipPin(pin: string): boolean;
  isLeadershipSessionUnlocked(): boolean;
  setLeadershipSessionUnlocked(unlocked: boolean): void;

  exportSnapshotJson(state: PersistedAppState): string;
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

const VALID_REACTIONS: ReadonlySet<TaskReaction> = new Set<TaskReaction>(['👀', '🎒', '⚔️', '🏁']);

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

export function createSeedState(referenceIsoDate: string = getTodayIsoDate()): PersistedAppState {
  return {
    schemaVersion: CURRENT_SCHEMA_VERSION,
    members: createSeedMembers(),
    tasks: createSeedTasks(referenceIsoDate),
    updatedAt: new Date().toISOString(),
  };
}

export function createEmptyCloudState(): PersistedAppState {
  return {
    schemaVersion: CURRENT_SCHEMA_VERSION,
    members: [],
    tasks: [],
    updatedAt: new Date().toISOString(),
  };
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

export function normalizeTask(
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

export function normalizeMember(raw: TeamMember): TeamMember {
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
 * SEC-01: VALIDAÇÃO ESTRITA DE ROLE (`app_metadata` ONLY — NUNCA `user_metadata`)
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
 * Extrai e valida `role=lideranca` EXCLUSIVAMENTE de `app_metadata` (gravável apenas por
 * service_role / SQL em `auth.users.raw_app_meta_data`) ou claim top-level assinado no JWT.
 * `user_metadata` é intencionalmente ignorado porque pode ser adulterado pelo próprio usuário.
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
  pushRole(jwt?.app_role);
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

export function buildLeadershipAuthUser(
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

export function rowToSubmissionRecord(row: Record<string, unknown>): PublicDiscSubmissionRecord {
  const rawName =
    (typeof row.nome_candidato === 'string' && row.nome_candidato.trim()) ||
    (typeof row.nome === 'string' && row.nome.trim()) ||
    (typeof row.candidate_input === 'string' && row.candidate_input.trim()) ||
    '';
  const rawNick = (typeof row.discord_nick === 'string' && row.discord_nick.trim()) || '';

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

export function memberToSupabaseRow(member: TeamMember): Record<string, unknown> {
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

export function rowToTeamMember(row: Record<string, unknown>): TeamMember {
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

export function taskToSupabaseRow(task: WeeklyTask): Record<string, unknown> {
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

export function rowToWeeklyTask(row: Record<string, unknown>, referenceIsoDate: string): WeeklyTask {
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
