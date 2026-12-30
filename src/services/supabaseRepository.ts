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
import { getTodayIsoDate, getWeekdayFromIsoDate } from '../utils/tocaLogic.ts';
import { decodePortableSubmissionCode, submitPublicDiscSubmission } from './publicIngestion.ts';
import {
  CURRENT_SCHEMA_VERSION,
  SUPABASE_AUTH_SESSION_KEY,
  buildLeadershipAuthUser,
  createEmptyCloudState,
  memberToSupabaseRow,
  processRawSubmissionRecord,
  rowToSubmissionRecord,
  rowToTeamMember,
  rowToWeeklyTask,
  taskToSupabaseRow,
  type RawSupabaseUser,
  type RepositoryAdapterInfo,
  type RepositorySyncResult,
  type SupabaseRepositoryConfig,
  type TocaDataRepository,
} from './repositoryHelpers.ts';

/**
 * Adapter real do Supabase Cloud (Auth `role=lideranca` em `app_metadata` + PostgREST + Realtime).
 */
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
        'Acesso negado: esta conta foi autenticada, mas não possui permissão de Liderança (role=lideranca em app_metadata).'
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

  private async fetchTableRows(
    table: string,
    orderClause: string
  ): Promise<Record<string, unknown>[]> {
    const response = await this.authedRestRequest(
      `${table}?select=*&order=${encodeURIComponent(orderClause)}`,
      { method: 'GET' }
    );
    if (!response.ok) {
      const txt = await response.text().catch(() => '');
      throw new Error(
        `Erro ao carregar public.${table} (HTTP ${response.status})${
          txt ? `: ${txt.slice(0, 160)}` : ''
        }`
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
      const wsBase = this.supabaseUrl
        .replace(/^https:\/\//i, 'wss://')
        .replace(/^http:\/\//i, 'ws://');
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
      throw new Error(
        `Erro ao descartar submissão em public.${this.submissionsTable} (HTTP ${response.status})`
      );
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
