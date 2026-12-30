import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Flame,
  KeyRound,
  Lock,
  LogIn,
  LogOut,
  Menu,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import { DiscRadarForm } from './components/DiscRadarForm';
import { Sidebar } from './components/Sidebar';
import { TeamFolder } from './components/TeamFolder';
import { WeeklyChecklist } from './components/WeeklyChecklist';
import { tocaRepository } from './services/tocaRepository';
import type {
  AppModule,
  LeadershipAccessConfig,
  LeadershipAuthSession,
  PersistedAppState,
  PublicDiscSubmissionRecord,
  RawDiscSubmissionInput,
  TeamMember,
  WeeklyTask,
} from './types/toca';
import {
  addTaskObservation,
  analyzeMemberCrossReference,
  getLatestFilledCheckpointSummary,
  getWeekdayFromIsoDate,
} from './utils/tocaLogic';

const MODULE_HEADERS: Record<
  AppModule,
  { badge: string; title: string; description: string }
> = {
  disc: {
    badge: 'Módulo A · Link Público & Ingestão',
    title: 'Formulário DISC + Radar (Gestão & Coleta)',
    description:
      'Gere o link público sem login (?modo=candidato) gravando respostas brutas em public.disc_submissions — sem gabarito no cliente nem atalho administrativo.',
  },
  team: {
    badge: 'Módulo B · Triagem, Fichas & Perfil em "T"',
    title: 'Pasta & Fichas da Guarda Alta',
    description:
      'Receba submissões automaticamente, apure o DISC exclusivamente na Liderança e acompanhe o Motor Dinâmico do Perfil em "T" na Aba 3.',
  },
  checklist: {
    badge: 'Módulo C · Calendário Anual & Board de 7 Etapas',
    title: 'Calendário & Board da Liderança',
    description:
      'Alterne entre Dia, Semana e Mês ao longo do ano, conduza cards pelas 7 etapas oficiais da Guarda Alta e registre observações com histórico.',
  },
};

function generateTaskUuid(): string {
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return globalThis.crypto.randomUUID();
  }
  return `task-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
}

export function LeadershipApp() {
  const adapterInfo = useMemo(() => tocaRepository.getAdapterInfo(), []);
  const requiresSupabaseAuth = adapterInfo.requiresSupabaseAuth;

  // Estado de autenticação Supabase (role=lideranca) quando VITE_SUPABASE_URL/ANON_KEY estão setados
  const [authChecking, setAuthChecking] = useState<boolean>(() => requiresSupabaseAuth);
  const [authSession, setAuthSession] = useState<LeadershipAuthSession | null>(null);
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [loginLoading, setLoginLoading] = useState(false);
  const [loginError, setLoginError] = useState('');

  // Estado de dados (em modo Supabase inicia vazio até autenticar com role=lideranca)
  const [appState, setAppState] = useState<PersistedAppState>(() => tocaRepository.loadState());
  const appStateRef = useRef<PersistedAppState>(appState);
  useEffect(() => {
    appStateRef.current = appState;
  }, [appState]);

  const [submissionsQueue, setSubmissionsQueue] = useState<PublicDiscSubmissionRecord[]>(() =>
    requiresSupabaseAuth ? [] : tocaRepository.listSubmissions()
  );
  const [isSyncing, setIsSyncing] = useState(false);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [cloudError, setCloudError] = useState<string | null>(null);

  // PIN leve (usado apenas no fallback localStorage quando Supabase não está configurado)
  const [accessConfig, setAccessConfig] = useState<LeadershipAccessConfig>(() =>
    tocaRepository.getLeadershipAccessConfig()
  );
  const [unlocked, setUnlocked] = useState<boolean>(() =>
    tocaRepository.isLeadershipSessionUnlocked()
  );
  const [pinAttempt, setPinAttempt] = useState('');
  const [pinError, setPinError] = useState('');

  const [activeModule, setActiveModule] = useState<AppModule>('disc');
  const [selectedMemberId, setSelectedMemberId] = useState<string | null>(
    () => (!requiresSupabaseAuth ? tocaRepository.loadState().members[0]?.id ?? null : null)
  );
  const [autoIngestedBanner, setAutoIngestedBanner] = useState<{
    count: number;
    latestName: string;
    latestMemberId: string;
  } | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const syncInFlightRef = useRef(false);
  const memberSaveTimersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());
  const taskSaveTimersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());

  useEffect(() => {
    const memberTimers = memberSaveTimersRef.current;
    const taskTimers = taskSaveTimersRef.current;
    return () => {
      memberTimers.forEach((timer) => clearTimeout(timer));
      taskTimers.forEach((timer) => clearTimeout(timer));
    };
  }, []);

  // Em fallback localStorage, persiste alterações locais automaticamente
  useEffect(() => {
    if (!requiresSupabaseAuth) {
      tocaRepository.saveState(appState);
    }
  }, [appState, requiresSupabaseAuth]);

  // Restaura sessão Supabase Auth (e valida role=lideranca) ao montar
  useEffect(() => {
    if (!requiresSupabaseAuth) return;
    let active = true;
    setAuthChecking(true);
    tocaRepository
      .getAuthSession()
      .then((session) => {
        if (!active) return;
        setAuthSession(session);
      })
      .catch(() => {
        if (!active) return;
        setAuthSession(null);
      })
      .finally(() => {
        if (active) setAuthChecking(false);
      });

    return () => {
      active = false;
    };
  }, [requiresSupabaseAuth]);

  /**
   * Sincronização + Auto-ingestão imediata das novas submissões:
   * - No modo Supabase (somente autenticado com role=lideranca): busca `disc_submissions`,
   *   `team_members` e `weekly_tasks`, processa pendentes criando fichas isoladas e atualiza o banco.
   * - No modo localStorage fallback: consome a fila local do mesmo navegador automaticamente.
   */
  const syncAndAutoIngestQueue = useCallback(async () => {
    if (requiresSupabaseAuth && !authSession?.user.isLeadership) {
      return;
    }
    if (syncInFlightRef.current) return;
    syncInFlightRef.current = true;
    setIsSyncing(true);

    try {
      const synced = await tocaRepository.syncLeadershipData(appStateRef.current, {
        autoIngest: true,
        mode: 'isolate',
      });
      setAppState(synced.state);
      setSubmissionsQueue(synced.queue);
      setLastSyncedAt(synced.syncedAt);
      setCloudError(null);

      if (synced.createdMembers.length > 0) {
        const latest = synced.createdMembers[synced.createdMembers.length - 1];
        setSelectedMemberId(latest.id);
        setAutoIngestedBanner({
          count: synced.createdMembers.length,
          latestName: latest.name,
          latestMemberId: latest.id,
        });
      } else if (!selectedMemberId && synced.state.members.length > 0) {
        setSelectedMemberId(synced.state.members[0].id);
      }
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Erro ao sincronizar dados com o Supabase.';
      setCloudError(msg);
      if (/sessão expirada|role=lideranca/i.test(msg)) {
        setAuthSession(null);
      }
    } finally {
      syncInFlightRef.current = false;
      setIsSyncing(false);
    }
  }, [requiresSupabaseAuth, authSession, selectedMemberId]);

  // Carga inicial, assinatura Realtime / Storage, evento focus e polling leve de segurança
  useEffect(() => {
    if (requiresSupabaseAuth && !authSession?.user.isLeadership) {
      return;
    }

    void syncAndAutoIngestQueue();

    const unsubscribeRealtime = tocaRepository.subscribeToRealtimeUpdates(() => {
      void syncAndAutoIngestQueue();
    });

    const handleFocus = () => {
      void syncAndAutoIngestQueue();
    };
    window.addEventListener('focus', handleFocus);

    const pollTimer = requiresSupabaseAuth
      ? window.setInterval(() => {
          void syncAndAutoIngestQueue();
        }, 30000)
      : null;

    return () => {
      unsubscribeRealtime();
      window.removeEventListener('focus', handleFocus);
      if (pollTimer !== null) window.clearInterval(pollTimer);
    };
  }, [requiresSupabaseAuth, authSession, syncAndAutoIngestQueue]);

  const pendingSubmissions = useMemo(
    () => submissionsQueue.filter((item) => item.status === 'pending_triage'),
    [submissionsQueue]
  );

  const alertCheckpointCount = useMemo(
    () =>
      appState.members.filter((member) => {
        const latest = getLatestFilledCheckpointSummary(member);
        const cross = analyzeMemberCrossReference(member);
        return (
          Boolean(latest.evaluation && !latest.evaluation.approved) ||
          Boolean(cross.currentSelectionConflict)
        );
      }).length,
    [appState.members]
  );

  const completedTasksCount = useMemo(
    () => appState.tasks.filter((t) => t.completed || t.status === 'missao_cumprida').length,
    [appState.tasks]
  );

  // Autenticação Supabase Auth (role=lideranca)
  const handleSupabaseLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError('');
    setLoginLoading(true);
    try {
      const session = await tocaRepository.signInWithPassword(loginEmail, loginPassword);
      setAuthSession(session);
      setLoginPassword('');
      setCloudError(null);
    } catch (err) {
      setLoginError(
        err instanceof Error
          ? err.message
          : 'Não foi possível autenticar na área da Liderança.'
      );
    } finally {
      setLoginLoading(false);
    }
  };

  const handleSupabaseSignOut = async () => {
    await tocaRepository.signOut();
    setAuthSession(null);
    setAppState(tocaRepository.loadState());
    setSubmissionsQueue([]);
    setSelectedMemberId(null);
    setAutoIngestedBanner(null);
    setCloudError(null);
    setLastSyncedAt(null);
  };

  // Envio a partir do Módulo A dentro do Painel da Liderança
  const handleLeadershipRawSubmit = async (
    input: RawDiscSubmissionInput,
    options: { mode: 'isolate' | 'upsert'; processImmediately: boolean }
  ): Promise<{
    submissionId: string;
    member: TeamMember | null;
    isUpdate: boolean;
    queuedOnly: boolean;
  }> => {
    const { record } = await tocaRepository.submitPublicAssessment(input);

    if (requiresSupabaseAuth) {
      const synced = await tocaRepository.syncLeadershipData(appStateRef.current, {
        autoIngest: options.processImmediately,
        mode: options.mode,
      });
      setAppState(synced.state);
      setSubmissionsQueue(synced.queue);
      setLastSyncedAt(synced.syncedAt);
      const latestCreated = synced.createdMembers[synced.createdMembers.length - 1] ?? null;
      if (latestCreated) {
        setSelectedMemberId(latestCreated.id);
      }
      return {
        submissionId: record.id,
        member: latestCreated,
        isUpdate: false,
        queuedOnly: !options.processImmediately,
      };
    }

    if (!options.processImmediately) {
      setSubmissionsQueue(tocaRepository.listSubmissions());
      return {
        submissionId: record.id,
        member: null,
        isUpdate: false,
        queuedOnly: true,
      };
    }

    const processed = await tocaRepository.processSubmissionAsync(
      appStateRef.current,
      record.id,
      options.mode
    );
    setAppState(processed.state);
    setSubmissionsQueue(processed.queue);
    if (processed.member) {
      setSelectedMemberId(processed.member.id);
    }
    return {
      submissionId: record.id,
      member: processed.member,
      isUpdate: processed.isUpdate,
      queuedOnly: false,
    };
  };

  const handleProcessSingleSubmission = (
    submissionId: string,
    mode: 'isolate' | 'upsert' = 'isolate'
  ) => {
    void tocaRepository
      .processSubmissionAsync(appStateRef.current, submissionId, mode)
      .then((processed) => {
        setAppState(processed.state);
        setSubmissionsQueue(processed.queue);
        if (processed.member) {
          setSelectedMemberId(processed.member.id);
        }
        setCloudError(null);
      })
      .catch((err) => {
        setCloudError(
          err instanceof Error ? err.message : 'Erro ao processar submissão da fila.'
        );
      });
  };

  const handleProcessAllSubmissions = (mode: 'isolate' | 'upsert' = 'isolate') => {
    void tocaRepository
      .processAllPendingSubmissionsAsync(appStateRef.current, mode)
      .then((processed) => {
        setAppState(processed.state);
        setSubmissionsQueue(processed.queue);
        if (processed.createdMembers.length > 0) {
          setSelectedMemberId(processed.createdMembers[processed.createdMembers.length - 1].id);
        }
        setCloudError(null);
      })
      .catch((err) => {
        setCloudError(
          err instanceof Error ? err.message : 'Erro ao processar submissões pendentes.'
        );
      });
  };

  const handleDiscardSubmission = (submissionId: string) => {
    void tocaRepository
      .discardSubmissionAsync(submissionId)
      .then((nextQueue) => {
        setSubmissionsQueue(nextQueue);
        setCloudError(null);
      })
      .catch((err) => {
        setCloudError(err instanceof Error ? err.message : 'Erro ao descartar submissão.');
      });
  };

  const handleImportPortableCode = async (
    code: string
  ): Promise<{ ok: boolean; message: string }> => {
    try {
      const imported = await tocaRepository.importPortableCodeAsync(
        appStateRef.current,
        code,
        'isolate'
      );
      setAppState(imported.state);
      setSubmissionsQueue(imported.queue);
      setSelectedMemberId(imported.member.id);
      setActiveModule('team');
      setCloudError(null);
      return {
        ok: true,
        message: `Ficha de ${imported.member.name} (${imported.member.discordNick}) importada e apurada com sucesso!`,
      };
    } catch (err) {
      return {
        ok: false,
        message:
          err instanceof Error
            ? err.message
            : 'Não foi possível ler este código. Copie o comprovante completo (TOCA1:...).',
      };
    }
  };

  const handleOpenMemberFolder = (memberId: string) => {
    setSelectedMemberId(memberId);
    setActiveModule('team');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleUpdateMember = (updated: TeamMember) => {
    const optimistic = tocaRepository.saveMember(appStateRef.current, updated);
    setAppState(optimistic);
    if (requiresSupabaseAuth) {
      const existingTimer = memberSaveTimersRef.current.get(updated.id);
      if (existingTimer) clearTimeout(existingTimer);
      const timer = setTimeout(() => {
        memberSaveTimersRef.current.delete(updated.id);
        void tocaRepository.saveMemberAsync(appStateRef.current, updated).catch((err) => {
          setCloudError(
            err instanceof Error ? err.message : 'Falha ao salvar ficha no Supabase.'
          );
        });
      }, 350);
      memberSaveTimersRef.current.set(updated.id, timer);
    }
  };

  const handleDeleteMember = (memberId: string) => {
    const existingTimer = memberSaveTimersRef.current.get(memberId);
    if (existingTimer) {
      clearTimeout(existingTimer);
      memberSaveTimersRef.current.delete(memberId);
    }
    const optimistic = tocaRepository.deleteMember(appStateRef.current, memberId);
    setAppState(optimistic);
    if (selectedMemberId === memberId) {
      setSelectedMemberId(optimistic.members[0]?.id ?? null);
    }
    if (requiresSupabaseAuth) {
      void tocaRepository.deleteMemberAsync(appStateRef.current, memberId).catch((err) => {
        setCloudError(
          err instanceof Error ? err.message : 'Falha ao excluir ficha no Supabase.'
        );
      });
    }
  };

  const handleCreateTask = (
    taskData: Omit<
      WeeklyTask,
      'id' | 'day' | 'completed' | 'completedDates' | 'observations' | 'createdAt' | 'updatedAt'
    > & { initialObservation?: string }
  ) => {
    const nowIso = new Date().toISOString();
    const isDone = taskData.status === 'missao_cumprida';
    let created: WeeklyTask = {
      id: generateTaskUuid(),
      title: taskData.title,
      day: getWeekdayFromIsoDate(taskData.dueDate),
      dueDate: taskData.dueDate,
      category: taskData.category,
      recurringWeekly: taskData.recurringWeekly,
      completed: isDone,
      completedDates: isDone ? [taskData.dueDate] : [],
      status: taskData.status,
      reviewType: taskData.reviewType,
      reactions: taskData.reactions,
      priority: taskData.priority,
      assignee: taskData.assignee,
      tags: taskData.tags,
      observations: [],
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    if (taskData.initialObservation) {
      created = addTaskObservation(created, taskData.initialObservation, taskData.assignee, nowIso);
    }

    const optimistic = tocaRepository.saveTask(appStateRef.current, created);
    setAppState(optimistic);
    if (requiresSupabaseAuth) {
      void tocaRepository.saveTaskAsync(appStateRef.current, created).catch((err) => {
        setCloudError(
          err instanceof Error ? err.message : 'Falha ao gravar nova tarefa no Supabase.'
        );
      });
    }
  };

  const handleUpdateTask = (updated: WeeklyTask) => {
    const optimistic = tocaRepository.saveTask(appStateRef.current, updated);
    setAppState(optimistic);
    if (requiresSupabaseAuth) {
      const existingTimer = taskSaveTimersRef.current.get(updated.id);
      if (existingTimer) clearTimeout(existingTimer);
      const timer = setTimeout(() => {
        taskSaveTimersRef.current.delete(updated.id);
        void tocaRepository.saveTaskAsync(appStateRef.current, updated).catch((err) => {
          setCloudError(
            err instanceof Error ? err.message : 'Falha ao atualizar tarefa no Supabase.'
          );
        });
      }, 350);
      taskSaveTimersRef.current.set(updated.id, timer);
    }
  };

  const handleDeleteTask = (taskId: string) => {
    const existingTimer = taskSaveTimersRef.current.get(taskId);
    if (existingTimer) {
      clearTimeout(existingTimer);
      taskSaveTimersRef.current.delete(taskId);
    }
    const optimistic = tocaRepository.deleteTask(appStateRef.current, taskId);
    setAppState(optimistic);
    if (requiresSupabaseAuth) {
      void tocaRepository.deleteTaskAsync(appStateRef.current, taskId).catch((err) => {
        setCloudError(
          err instanceof Error ? err.message : 'Falha ao excluir tarefa no Supabase.'
        );
      });
    }
  };

  const handleReopenRecurring = () => {
    const nowIso = new Date().toISOString();
    const nextTasks = appStateRef.current.tasks.map((t) =>
      t.recurringWeekly
        ? {
            ...t,
            completed: false,
            status: t.status === 'missao_cumprida' ? ('missao' as const) : t.status,
            completedDates: [],
            updatedAt: nowIso,
          }
        : t
    );
    setAppState((prev) => ({
      ...prev,
      tasks: nextTasks,
      updatedAt: nowIso,
    }));
    if (requiresSupabaseAuth) {
      const changed = nextTasks.filter((t) => t.recurringWeekly);
      void tocaRepository.saveTasksBatchAsync(appStateRef.current, changed).catch((err) => {
        setCloudError(
          err instanceof Error ? err.message : 'Falha ao reabrir tarefas recorrentes no Supabase.'
        );
      });
    }
  };

  const handleResetData = () => {
    if (requiresSupabaseAuth) return;
    const fresh = tocaRepository.resetState();
    setAppState(fresh);
    setSubmissionsQueue([]);
    setSelectedMemberId(fresh.members[0]?.id ?? null);
  };

  const handleExportBackup = () => {
    const json = tocaRepository.exportSnapshotJson(appState);
    const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `a-toca-rpg-backup-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  // Controle leve de PIN da Liderança (apenas fallback localStorage)
  const handleSetLeadershipPin = (pin: string) => {
    const nextConfig = tocaRepository.setLeadershipPin(pin);
    tocaRepository.setLeadershipSessionUnlocked(true);
    setAccessConfig(nextConfig);
    setUnlocked(true);
  };

  const handleClearLeadershipPin = () => {
    const nextConfig = tocaRepository.clearLeadershipPin();
    setAccessConfig(nextConfig);
    setUnlocked(true);
  };

  const handleLockSession = () => {
    tocaRepository.setLeadershipSessionUnlocked(false);
    setPinAttempt('');
    setPinError('');
    setUnlocked(false);
  };

  const handleUnlockSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (tocaRepository.verifyLeadershipPin(pinAttempt)) {
      tocaRepository.setLeadershipSessionUnlocked(true);
      setUnlocked(true);
      setPinAttempt('');
      setPinError('');
    } else {
      setPinError('PIN incorreto. Verifique a senha da Liderança.');
    }
  };

  /* ============================================================================
   * 1) PORTÃO DE AUTENTICAÇÃO SUPABASE (`role=lideranca`) — MODO CLOUD
   * ============================================================================ */
  if (requiresSupabaseAuth && authChecking) {
    return (
      <div className="min-h-screen bg-nanquim text-pergaminho flex items-center justify-center p-6">
        <div className="toca-card rounded-2xl px-6 py-5 text-center space-y-2 border-fogueira/45">
          <p className="font-display uppercase text-2xl text-fogueira">A Toca RPG</p>
          <p className="text-xs text-pergaminho/75">
            Verificando sessão autenticada da Liderança no Supabase...
          </p>
        </div>
      </div>
    );
  }

  if (requiresSupabaseAuth && !authSession?.user.isLeadership) {
    return (
      <div className="min-h-screen bg-nanquim text-pergaminho flex items-center justify-center p-4">
        <form
          onSubmit={handleSupabaseLoginSubmit}
          className="toca-card rounded-2xl p-6 md:p-8 w-full max-w-md space-y-5 border-fogueira/50"
        >
          <div className="flex items-center gap-3.5">
            <div className="w-14 h-14 shrink-0 rounded-xl overflow-hidden bg-nanquim border-2 border-fogueira/60 flex items-center justify-center p-0.5">
              <img
                src="/assets/A_Toca_RPG_logo.jpeg"
                alt="Logo oficial A Toca RPG"
                className="w-full h-full object-contain rounded-lg"
              />
            </div>
            <div>
              <p className="font-display uppercase text-2xl leading-none text-fogueira">
                A Toca RPG
              </p>
              <p className="font-heading text-xs font-bold uppercase tracking-wider text-pergaminho/90 mt-1">
                Login da Liderança · Supabase
              </p>
            </div>
          </div>

          <div className="rounded-xl bg-nanquim/70 border border-terracota/35 p-3.5 text-xs text-pergaminho/80 flex items-start gap-2.5">
            <Lock className="w-4 h-4 text-fogueira shrink-0 mt-0.5" />
            <p className="leading-relaxed">
              Área exclusiva para contas autenticadas com{' '}
              <strong className="text-fogueira">role=lideranca</strong>. O link público de
              candidatos (<code>?modo=candidato</code>) permanece aberto sem login.
            </p>
          </div>

          {loginError && (
            <div
              role="alert"
              className="text-xs text-pergaminho bg-urucum/30 border border-urucum rounded-xl px-3 py-2.5 flex items-start gap-2"
            >
              <AlertTriangle className="w-4 h-4 text-fogueira shrink-0 mt-0.5" />
              <span>{loginError}</span>
            </div>
          )}

          <div className="space-y-3">
            <div className="space-y-1.5">
              <label
                htmlFor="supabase-login-email"
                className="block text-xs font-semibold uppercase tracking-wider text-pergaminho/85"
              >
                E-mail da Liderança
              </label>
              <input
                id="supabase-login-email"
                type="email"
                autoComplete="email"
                value={loginEmail}
                onChange={(e) => {
                  setLoginEmail(e.target.value);
                  setLoginError('');
                }}
                placeholder="lideranca@atocarpg.com"
                autoFocus
                required
                className="w-full rounded-xl bg-nanquim/90 border border-terracota/45 px-3.5 py-2.5 text-sm text-pergaminho focus:border-fogueira"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="supabase-login-password"
                className="block text-xs font-semibold uppercase tracking-wider text-pergaminho/85"
              >
                Senha
              </label>
              <input
                id="supabase-login-password"
                type="password"
                autoComplete="current-password"
                value={loginPassword}
                onChange={(e) => {
                  setLoginPassword(e.target.value);
                  setLoginError('');
                }}
                placeholder="Digite sua senha..."
                required
                className="w-full rounded-xl bg-nanquim/90 border border-terracota/45 px-3.5 py-2.5 text-sm text-pergaminho focus:border-fogueira"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={loginLoading}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-sm font-bold bg-urucum hover:bg-terracota text-pergaminho shadow-brasa transition-colors disabled:opacity-60"
          >
            <LogIn className="w-4 h-4" />
            {loginLoading ? 'Autenticando...' : 'Entrar no Painel da Liderança'}
          </button>
        </form>
      </div>
    );
  }

  /* ============================================================================
   * 2) PORTÃO DE PIN LEVE — APENAS NO FALLBACK LOCALSTORAGE
   * ============================================================================ */
  if (!requiresSupabaseAuth && accessConfig.pinEnabled && !unlocked) {
    return (
      <div className="min-h-screen bg-nanquim text-pergaminho flex items-center justify-center p-4">
        <form
          onSubmit={handleUnlockSubmit}
          className="toca-card rounded-2xl p-6 md:p-8 w-full max-w-md space-y-5 border-fogueira/50"
        >
          <div className="flex items-center gap-3.5">
            <div className="w-14 h-14 shrink-0 rounded-xl overflow-hidden bg-nanquim border-2 border-fogueira/60 flex items-center justify-center p-0.5">
              <img
                src="/assets/A_Toca_RPG_logo.jpeg"
                alt="Logo oficial A Toca RPG"
                className="w-full h-full object-contain rounded-lg"
              />
            </div>
            <div>
              <p className="font-display uppercase text-2xl leading-none text-fogueira">
                A Toca RPG
              </p>
              <p className="font-heading text-xs font-bold uppercase tracking-wider text-pergaminho/90 mt-1">
                Acesso Restrito · Liderança
              </p>
            </div>
          </div>

          <div className="rounded-xl bg-nanquim/70 border border-terracota/35 p-3.5 text-xs text-pergaminho/80 flex items-start gap-2.5">
            <Lock className="w-4 h-4 text-fogueira shrink-0 mt-0.5" />
            <p className="leading-relaxed">
              Este painel está protegido por PIN leve da Liderança. O link público de candidatos (
              <code>?modo=candidato</code>) continua aberto sem login.
            </p>
          </div>

          {pinError && (
            <p
              role="alert"
              className="text-xs text-pergaminho bg-urucum/30 border border-urucum rounded-xl px-3 py-2"
            >
              {pinError}
            </p>
          )}

          <div className="space-y-1.5">
            <label
              htmlFor="leadership-pin-input"
              className="block text-xs font-semibold uppercase tracking-wider text-pergaminho/85"
            >
              PIN da Liderança
            </label>
            <input
              id="leadership-pin-input"
              type="password"
              value={pinAttempt}
              onChange={(e) => {
                setPinAttempt(e.target.value);
                setPinError('');
              }}
              placeholder="Digite o PIN cadastrado..."
              autoFocus
              required
              className="w-full rounded-xl bg-nanquim/90 border border-terracota/45 px-3.5 py-2.5 text-sm text-pergaminho focus:border-fogueira"
            />
          </div>

          <button
            type="submit"
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-sm font-bold bg-urucum hover:bg-terracota text-pergaminho shadow-brasa transition-colors"
          >
            <KeyRound className="w-4 h-4" />
            Desbloquear Painel da Liderança
          </button>
        </form>
      </div>
    );
  }

  const headerMeta = MODULE_HEADERS[activeModule];

  return (
    <div className="min-h-screen flex flex-col lg:flex-row bg-nanquim text-pergaminho">
      {/* Barra superior mobile */}
      <header className="lg:hidden sticky top-0 z-30 flex items-center justify-between gap-3 px-4 py-3 bg-[#1C130D]/95 backdrop-blur border-b border-fogueira/25">
        <div className="flex items-center gap-2.5 min-w-0">
          <img
            src="/assets/A_Toca_RPG_logo.jpeg"
            alt="Logo oficial A Toca RPG"
            className="w-10 h-10 rounded-lg object-contain bg-nanquim border border-fogueira/50 p-0.5 shrink-0"
          />
          <div className="min-w-0">
            <p className="font-display uppercase text-lg leading-none text-fogueira truncate">
              A Toca RPG
            </p>
            <p className="font-heading text-[11px] font-bold uppercase tracking-wider text-pergaminho/80 truncate">
              Painel da Liderança
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setMobileMenuOpen(true)}
          aria-label="Abrir menu de módulos"
          className="p-2 rounded-xl bg-taverna border border-fogueira/40 text-pergaminho hover:bg-terracota transition-colors"
        >
          <Menu className="w-5 h-5" />
        </button>
      </header>

      <Sidebar
        activeModule={activeModule}
        onSelectModule={setActiveModule}
        memberCount={appState.members.length}
        pendingSubmissionsCount={pendingSubmissions.length}
        alertCheckpointCount={alertCheckpointCount}
        completedTasksCount={completedTasksCount}
        totalTasksCount={appState.tasks.length}
        adapterLabel={adapterInfo.label}
        requiresSupabaseAuth={requiresSupabaseAuth}
        authUser={authSession?.user ?? null}
        isSyncing={isSyncing}
        lastSyncedAt={lastSyncedAt}
        onSyncNow={() => void syncAndAutoIngestQueue()}
        onSignOut={() => void handleSupabaseSignOut()}
        pinEnabled={accessConfig.pinEnabled}
        onSetPin={handleSetLeadershipPin}
        onClearPin={handleClearLeadershipPin}
        onLockSession={handleLockSession}
        onResetData={handleResetData}
        onExportBackup={handleExportBackup}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
      />

      <main className="flex-1 min-w-0 px-4 py-6 md:px-8 md:py-8">
        <div className="max-w-7xl mx-auto space-y-6">
          <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 pb-4 border-b border-fogueira/20">
            <div>
              <p className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-[0.14em] text-fogueira">
                <Flame className="w-3.5 h-3.5" />
                {headerMeta.badge}
              </p>
              <h1 className="font-heading text-2xl md:text-3xl font-extrabold text-pergaminho mt-1">
                {headerMeta.title}
              </h1>
              <p className="text-sm text-pergaminho/75 mt-1 max-w-3xl">
                {headerMeta.description}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <div className="hidden xl:flex items-center gap-2 px-3 py-1.5 rounded-xl bg-taverna-profundo/90 border border-fogueira/25 text-xs text-pergaminho/80">
                <ShieldCheck className="w-3.5 h-3.5 text-fogueira" />
                {adapterInfo.ingestionLabel}
              </div>

              {requiresSupabaseAuth && (
                <>
                  <button
                    type="button"
                    onClick={() => void syncAndAutoIngestQueue()}
                    disabled={isSyncing}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold bg-taverna-profundo hover:bg-taverna text-fogueira border border-fogueira/40 transition-colors disabled:opacity-60"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
                    {isSyncing ? 'Sincronizando...' : 'Sincronizar'}
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleSupabaseSignOut()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold bg-urucum/30 hover:bg-urucum text-pergaminho border border-urucum transition-colors"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    Sair
                  </button>
                </>
              )}
            </div>
          </header>

          {cloudError && (
            <div
              role="alert"
              className="rounded-2xl bg-urucum/25 border border-urucum px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-pergaminho"
            >
              <span className="flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 text-fogueira shrink-0 mt-0.5" />
                <span>{cloudError}</span>
              </span>
              <button
                type="button"
                onClick={() => setCloudError(null)}
                className="shrink-0 px-2.5 py-1 rounded-lg bg-nanquim/75 border border-terracota/40 text-pergaminho/80"
              >
                Dispensar
              </button>
            </div>
          )}

          {autoIngestedBanner && (
            <div
              role="status"
              className="rounded-2xl bg-musgo/25 border border-fogueira/60 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-pergaminho"
            >
              <span>
                <strong className="text-fogueira">Nova submissão recebida do link público:</strong>{' '}
                {autoIngestedBanner.count} ficha(s) criada(s) automaticamente na Pasta da Equipe
                (mais recente: <strong>{autoIngestedBanner.latestName}</strong>).
              </span>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    handleOpenMemberFolder(autoIngestedBanner.latestMemberId);
                    setAutoIngestedBanner(null);
                  }}
                  className="px-3 py-1.5 rounded-lg font-bold bg-fogueira text-nanquim hover:bg-fogueira/90"
                >
                  Abrir ficha agora
                </button>
                <button
                  type="button"
                  onClick={() => setAutoIngestedBanner(null)}
                  className="px-2.5 py-1.5 rounded-lg bg-nanquim/70 text-pergaminho/80 border border-terracota/40"
                >
                  Fechar
                </button>
              </div>
            </div>
          )}

          {activeModule === 'disc' && (
            <DiscRadarForm
              pendingSubmissionsCount={pendingSubmissions.length}
              onSubmitRawAssessment={handleLeadershipRawSubmit}
              onOpenMemberFolder={handleOpenMemberFolder}
              onOpenTriageQueue={() => setActiveModule('team')}
            />
          )}

          {activeModule === 'team' && (
            <TeamFolder
              members={appState.members}
              selectedMemberId={selectedMemberId}
              pendingSubmissions={pendingSubmissions}
              onRefreshQueue={() => void syncAndAutoIngestQueue()}
              onImportPortableCode={handleImportPortableCode}
              onProcessSubmission={handleProcessSingleSubmission}
              onProcessAllSubmissions={handleProcessAllSubmissions}
              onDiscardSubmission={handleDiscardSubmission}
              onSelectMember={setSelectedMemberId}
              onUpdateMember={handleUpdateMember}
              onDeleteMember={handleDeleteMember}
              onGoToDiscForm={() => setActiveModule('disc')}
            />
          )}

          {activeModule === 'checklist' && (
            <WeeklyChecklist
              tasks={appState.tasks}
              onCreateTask={handleCreateTask}
              onUpdateTask={handleUpdateTask}
              onDeleteTask={handleDeleteTask}
              onReopenRecurring={handleReopenRecurring}
            />
          )}
        </div>
      </main>
    </div>
  );
}

export default LeadershipApp;
