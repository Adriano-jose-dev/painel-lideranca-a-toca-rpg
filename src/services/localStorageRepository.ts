import type {
  IngestionReceipt,
  LeadershipAccessConfig,
  LeadershipAuthSession,
  PersistedAppState,
  PublicDiscSubmissionRecord,
  RawDiscSubmissionInput,
  TeamMember,
  WeeklyTask,
} from '../types/toca.ts';
import { getWeekdayFromIsoDate } from '../utils/tocaLogic.ts';
import {
  INGESTION_QUEUE_STORAGE_KEY,
  decodePortableSubmissionCode,
  submitPublicDiscSubmission,
} from './publicIngestion.ts';
import {
  CURRENT_SCHEMA_VERSION,
  LEADERSHIP_ACCESS_STORAGE_KEY,
  LEADERSHIP_SESSION_KEY,
  STORAGE_KEY,
  createSeedState,
  hashLeadershipPin,
  migratePersistedState,
  processRawSubmissionRecord,
  type RepositoryAdapterInfo,
  type RepositorySyncResult,
  type TocaDataRepository,
} from './repositoryHelpers.ts';

/**
 * Adapter de fallback em localStorage (usado automaticamente quando
 * VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY não estão configurados).
 */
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
