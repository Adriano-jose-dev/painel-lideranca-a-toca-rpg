import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Flame, KeyRound, Lock, Menu, ShieldCheck } from 'lucide-react';
import { DiscRadarForm } from './components/DiscRadarForm';
import { Sidebar } from './components/Sidebar';
import { TeamFolder } from './components/TeamFolder';
import { WeeklyChecklist } from './components/WeeklyChecklist';
import {
  INGESTION_QUEUE_STORAGE_KEY,
  tocaRepository,
} from './services/tocaRepository';
import type {
  AppModule,
  LeadershipAccessConfig,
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
      'Gere o link público sem login (?modo=candidato) com envio bruto para a fila de triagem anônima — sem gabarito no cliente nem atalho administrativo.',
  },
  team: {
    badge: 'Módulo B · Triagem, Fichas & Cruzamento',
    title: 'Pasta & Fichas da Guarda Alta',
    description:
      'Receba submissões da fila de triagem, apure o DISC exclusivamente na Liderança e cruze autopercepção com Checkpoints 30/60/90 na Aba 3.',
  },
  checklist: {
    badge: 'Módulo C · Calendário Anual & Board Kanban',
    title: 'Calendário & Board da Liderança',
    description:
      'Alterne entre Dia, Semana e Mês ao longo do ano, gerencie cards em estilo Trello/Jira e registre observações com histórico.',
  },
};

export function LeadershipApp() {
  const [appState, setAppState] = useState<PersistedAppState>(() => tocaRepository.loadState());
  const [submissionsQueue, setSubmissionsQueue] = useState<PublicDiscSubmissionRecord[]>(() =>
    tocaRepository.listSubmissions()
  );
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
    () => tocaRepository.loadState().members[0]?.id ?? null
  );
  const [autoIngestedBanner, setAutoIngestedBanner] = useState<{
    count: number;
    latestName: string;
    latestMemberId: string;
  } | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const adapterInfo = useMemo(() => tocaRepository.getAdapterInfo(), []);

  useEffect(() => {
    tocaRepository.saveState(appState);
  }, [appState]);

  /**
   * Auto-ingestão imediata das submissões vindas do link público (?modo=candidato)
   * no mesmo navegador: ao abrir o painel, ao voltar o foco da aba ou via evento `storage`,
   * consome automaticamente a fila criando fichas isoladas visíveis na Pasta da Equipe.
   */
  const syncAndAutoIngestQueue = useCallback(() => {
    const pending = tocaRepository.listPendingSubmissions();
    if (pending.length === 0) {
      setSubmissionsQueue(tocaRepository.listSubmissions());
      return;
    }

    setAppState((prevState) => {
      const processed = tocaRepository.processAllPendingSubmissions(prevState, 'isolate');
      setSubmissionsQueue(processed.queue);
      if (processed.createdMembers.length > 0) {
        const latest = processed.createdMembers[processed.createdMembers.length - 1];
        setSelectedMemberId(latest.id);
        setAutoIngestedBanner({
          count: processed.createdMembers.length,
          latestName: latest.name,
          latestMemberId: latest.id,
        });
      }
      return processed.state;
    });
  }, []);

  useEffect(() => {
    syncAndAutoIngestQueue();

    const handleStorage = (event: StorageEvent) => {
      if (event.key === INGESTION_QUEUE_STORAGE_KEY || event.key === null) {
        syncAndAutoIngestQueue();
      }
    };
    const handleFocus = () => {
      syncAndAutoIngestQueue();
    };
    window.addEventListener('storage', handleStorage);
    window.addEventListener('focus', handleFocus);
    return () => {
      window.removeEventListener('storage', handleStorage);
      window.removeEventListener('focus', handleFocus);
    };
  }, [syncAndAutoIngestQueue]);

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

  // Envio a partir do Módulo A dentro do Painel da Liderança (passa pela mesma camada de ingestão!)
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
    if (!options.processImmediately) {
      setSubmissionsQueue(tocaRepository.listSubmissions());
      return {
        submissionId: record.id,
        member: null,
        isUpdate: false,
        queuedOnly: true,
      };
    }

    const processed = tocaRepository.processSubmission(appState, record.id, options.mode);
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
    const processed = tocaRepository.processSubmission(appState, submissionId, mode);
    setAppState(processed.state);
    setSubmissionsQueue(processed.queue);
    if (processed.member) {
      setSelectedMemberId(processed.member.id);
    }
  };

  const handleProcessAllSubmissions = (mode: 'isolate' | 'upsert' = 'isolate') => {
    const processed = tocaRepository.processAllPendingSubmissions(appState, mode);
    setAppState(processed.state);
    setSubmissionsQueue(processed.queue);
    if (processed.createdMembers.length > 0) {
      setSelectedMemberId(processed.createdMembers[processed.createdMembers.length - 1].id);
    }
  };

  const handleDiscardSubmission = (submissionId: string) => {
    setSubmissionsQueue(tocaRepository.discardSubmission(submissionId));
  };

  const handleImportPortableCode = (code: string): { ok: boolean; message: string } => {
    try {
      const imported = tocaRepository.importPortableCode(appState, code, 'isolate');
      setAppState(imported.state);
      setSubmissionsQueue(imported.queue);
      setSelectedMemberId(imported.member.id);
      setActiveModule('team');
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
    setAppState((prev) => tocaRepository.saveMember(prev, updated));
  };

  const handleDeleteMember = (memberId: string) => {
    setAppState((prev) => {
      const nextState = tocaRepository.deleteMember(prev, memberId);
      if (selectedMemberId === memberId) {
        setSelectedMemberId(nextState.members[0]?.id ?? null);
      }
      return nextState;
    });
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
      id: `task-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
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

    setAppState((prev) => tocaRepository.saveTask(prev, created));
  };

  const handleUpdateTask = (updated: WeeklyTask) => {
    setAppState((prev) => tocaRepository.saveTask(prev, updated));
  };

  const handleDeleteTask = (taskId: string) => {
    setAppState((prev) => tocaRepository.deleteTask(prev, taskId));
  };

  const handleReopenRecurring = () => {
    setAppState((prev) => ({
      ...prev,
      tasks: prev.tasks.map((t) =>
        t.recurringWeekly
          ? {
              ...t,
              completed: false,
              status: t.status === 'missao_cumprida' ? 'missao' : t.status,
              completedDates: [],
              updatedAt: new Date().toISOString(),
            }
          : t
      ),
      updatedAt: new Date().toISOString(),
    }));
  };

  const handleResetData = () => {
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

  // Controle leve de PIN da Liderança (opcional no MVP local, ativável para publicação)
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

  // Tela leve de desbloqueio por PIN (apenas quando PIN estiver ativo; nunca afeta ?modo=candidato)
  if (accessConfig.pinEnabled && !unlocked) {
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
            <div className="hidden xl:flex items-center gap-2 px-3 py-1.5 rounded-xl bg-taverna-profundo/90 border border-fogueira/25 text-xs text-pergaminho/80 shrink-0">
              <ShieldCheck className="w-3.5 h-3.5 text-fogueira" />
              {adapterInfo.ingestionLabel}
            </div>
          </header>

          {autoIngestedBanner && (
            <div
              role="status"
              className="rounded-2xl bg-musgo/25 border border-fogueira/60 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-pergaminho"
            >
              <span>
                <strong className="text-fogueira">Nova submissão recebida do link público:</strong>{' '}
                {autoIngestedBanner.count} ficha(s) criada(s) automaticamente na Pasta da Equipe (mais
                recente: <strong>{autoIngestedBanner.latestName}</strong>).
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
              onRefreshQueue={syncAndAutoIngestQueue}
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
