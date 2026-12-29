import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Calendar,
  CalendarDays,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Edit3,
  History,
  Kanban,
  MessageSquare,
  Plus,
  Repeat,
  RotateCcw,
  Search,
  ShieldCheck,
  Tag,
  Trash2,
  User,
  X,
} from 'lucide-react';
import {
  MONTH_NAMES_PT,
  SUGGESTED_TASK_TAGS,
  TASK_CATEGORIES,
  TASK_PRIORITY_META,
  TASK_REACTION_SHORTCUTS,
  TASK_REVIEW_META,
  TASK_STATUS_COLUMNS,
  WEEKDAYS,
} from '../data/discQuestions';
import type {
  CalendarScale,
  ChecklistViewMode,
  TaskCategory,
  TaskPriority,
  TaskReaction,
  TaskReviewType,
  TaskStatus,
  WeeklyTask,
} from '../types/toca';
import {
  addDaysIso,
  addMonthsIso,
  addTaskObservation,
  applyReactionShortcut,
  deleteTaskObservation,
  editTaskObservation,
  formatDatePtBr,
  formatDateTimePtBr,
  formatShortDatePtBr,
  getMonthGridDatesIso,
  getTasksForPeriod,
  getTodayIsoDate,
  getWeekDatesIso,
  getWeekdayFromIsoDate,
  isTaskCompletedOnDate,
  moveTaskToCriticalFailure,
  moveTaskToStatus,
  parseIsoDateLocal,
  taskAppliesToDate,
  toIsoDateLocal,
  toggleTaskCompletionForDate,
} from '../utils/tocaLogic';

interface WeeklyChecklistProps {
  tasks: WeeklyTask[];
  onCreateTask: (
    task: Omit<
      WeeklyTask,
      'id' | 'day' | 'completed' | 'completedDates' | 'observations' | 'createdAt' | 'updatedAt'
    > & { initialObservation?: string }
  ) => void;
  onUpdateTask: (task: WeeklyTask) => void;
  onDeleteTask: (taskId: string) => void;
  onReopenRecurring: () => void;
}

const CATEGORY_BADGE_STYLES: Record<TaskCategory, string> = {
  'Comunidade & Eventos': 'bg-fogueira/18 text-fogueira border-fogueira/45',
  'Portaria & Compliance': 'bg-urucum/30 text-pergaminho border-urucum',
  Mestres: 'bg-terracota/30 text-pergaminho border-terracota',
  'Artesãos & Estúdio Toca': 'bg-musgo/30 text-pergaminho border-musgo',
  'Gestão Geral': 'bg-nanquim/85 text-pergaminho/90 border-fogueira/35',
};

const STATUS_ORDER: TaskStatus[] = TASK_STATUS_COLUMNS.map((c) => c.id);

export const WeeklyChecklist: React.FC<WeeklyChecklistProps> = ({
  tasks,
  onCreateTask,
  onUpdateTask,
  onDeleteTask,
  onReopenRecurring,
}) => {
  const todayIso = getTodayIsoDate();

  const [viewMode, setViewMode] = useState<ChecklistViewMode>('board');
  const [scale, setScale] = useState<CalendarScale>('week');
  const [anchorDate, setAnchorDate] = useState<string>(todayIso);
  const [selectedCategory, setSelectedCategory] = useState<'Todas' | TaskCategory>('Todas');
  const [selectedReviewFilter, setSelectedReviewFilter] = useState<'Todas' | TaskReviewType>('Todas');
  const [searchQuery, setSearchQuery] = useState('');
  const [draggedTaskId, setDraggedTaskId] = useState<string | null>(null);
  const [dragOverStatus, setDragOverStatus] = useState<TaskStatus | null>(null);

  // Modal obrigatório ao mover qualquer card para 💥 Falha Crítica
  const [criticalPrompt, setCriticalPrompt] = useState<{
    taskId: string;
    taskTitle: string;
    previousStatus: TaskStatus;
  } | null>(null);
  const [criticalReason, setCriticalReason] = useState('');
  const [criticalAuthor, setCriticalAuthor] = useState('Mestra Sawa');
  const [criticalError, setCriticalError] = useState('');

  // Modal de criação rápida
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newDueDate, setNewDueDate] = useState(todayIso);
  const [newCategory, setNewCategory] = useState<TaskCategory>('Gestão Geral');
  const [newStatus, setNewStatus] = useState<TaskStatus>('missao');
  const [newReviewType, setNewReviewType] = useState<TaskReviewType>('nenhuma');
  const [newPriority, setNewPriority] = useState<TaskPriority>('media');
  const [newAssignee, setNewAssignee] = useState('Mestra Sawa');
  const [newRecurring, setNewRecurring] = useState(false);
  const [newTags, setNewTags] = useState<string[]>([]);
  const [newTagInput, setNewTagInput] = useState('');
  const [newObservation, setNewObservation] = useState('');
  const [createError, setCreateError] = useState('');

  // Drawer de detalhes / edição / observações com histórico
  const [detailTaskId, setDetailTaskId] = useState<string | null>(null);
  const [drawerTagInput, setDrawerTagInput] = useState('');
  const [obsAuthor, setObsAuthor] = useState('Mestra Sawa');
  const [obsDraft, setObsDraft] = useState('');
  const [editingObsId, setEditingObsId] = useState<string | null>(null);
  const [editingObsText, setEditingObsText] = useState('');
  const [expandedHistoryIds, setExpandedHistoryIds] = useState<Record<string, boolean>>({});

  const detailTask = useMemo(
    () => (detailTaskId ? tasks.find((t) => t.id === detailTaskId) ?? null : null),
    [tasks, detailTaskId]
  );

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (criticalPrompt) setCriticalPrompt(null);
        else if (createModalOpen) setCreateModalOpen(false);
        else if (detailTaskId) setDetailTaskId(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [criticalPrompt, createModalOpen, detailTaskId]);

  const periodInfo = useMemo(
    () => getTasksForPeriod(tasks, scale, anchorDate),
    [tasks, scale, anchorDate]
  );

  const visiblePeriodTasks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return periodInfo.tasks.filter((task) => {
      if (selectedCategory !== 'Todas' && task.category !== selectedCategory) return false;
      if (selectedReviewFilter !== 'Todas' && task.reviewType !== selectedReviewFilter) return false;
      if (!q) return true;
      return (
        task.title.toLowerCase().includes(q) ||
        task.assignee.toLowerCase().includes(q) ||
        task.tags.some((tag) => tag.toLowerCase().includes(q)) ||
        task.observations.some((obs) => obs.text.toLowerCase().includes(q))
      );
    });
  }, [periodInfo.tasks, selectedCategory, selectedReviewFilter, searchQuery]);

  const weekDates = useMemo(() => getWeekDatesIso(anchorDate), [anchorDate]);
  const anchorDateObj = useMemo(() => parseIsoDateLocal(anchorDate), [anchorDate]);
  const activeYear = anchorDateObj.getFullYear();
  const activeMonthIndex = anchorDateObj.getMonth();
  const monthGridCells = useMemo(
    () => getMonthGridDatesIso(activeYear, activeMonthIndex),
    [activeYear, activeMonthIndex]
  );

  const periodStats = useMemo(() => {
    const total = visiblePeriodTasks.length;
    const completed = visiblePeriodTasks.filter((task) => {
      if (scale === 'day') return isTaskCompletedOnDate(task, anchorDate);
      if (scale === 'week' && task.recurringWeekly) {
        const dayIdx = WEEKDAYS.indexOf(task.day);
        const dateInWeek = weekDates[dayIdx >= 0 ? dayIdx : 0];
        return isTaskCompletedOnDate(task, dateInWeek);
      }
      return task.completed || task.status === 'missao_cumprida';
    }).length;
    const percent = total > 0 ? Math.round((completed / total) * 100) : 0;
    return { total, completed, percent };
  }, [visiblePeriodTasks, scale, anchorDate, weekDates]);

  const hasCompletedRecurring = tasks.some(
    (t) => t.recurringWeekly && (t.completed || t.completedDates.length > 0)
  );

  const getReferenceDateForTask = (task: WeeklyTask): string => {
    if (scale === 'day') return anchorDate;
    if (task.recurringWeekly) {
      return weekDates[Math.max(0, WEEKDAYS.indexOf(task.day))];
    }
    return task.dueDate;
  };

  const handleStepPeriod = (direction: -1 | 1) => {
    if (scale === 'day') {
      setAnchorDate((prev) => addDaysIso(prev, direction));
    } else if (scale === 'week') {
      setAnchorDate((prev) => addDaysIso(prev, direction * 7));
    } else {
      setAnchorDate((prev) => addMonthsIso(prev, direction));
    }
  };

  const handleSelectMonthYear = (year: number, monthIndex0: number) => {
    const targetDay = Math.min(
      anchorDateObj.getDate(),
      new Date(year, monthIndex0 + 1, 0).getDate()
    );
    setAnchorDate(toIsoDateLocal(new Date(year, monthIndex0, targetDay, 12, 0, 0, 0)));
  };

  /**
   * Transição segura entre as 7 etapas:
   * - Mover para `falha_critica` SEMPRE exige registro do motivo no histórico de observações (com data/hora).
   * - Mover para `missao_cumprida` marca `completed = true`.
   */
  const requestStatusTransition = (task: WeeklyTask, nextStatus: TaskStatus) => {
    if (task.status === nextStatus) return;

    if (nextStatus === 'falha_critica') {
      setCriticalPrompt({
        taskId: task.id,
        taskTitle: task.title,
        previousStatus: task.status,
      });
      setCriticalReason('');
      setCriticalAuthor(obsAuthor || 'Mestra Sawa');
      setCriticalError('');
      return;
    }

    onUpdateTask(moveTaskToStatus(task, nextStatus, getReferenceDateForTask(task)));
  };

  const handleConfirmCriticalFailure = (e: React.FormEvent) => {
    e.preventDefault();
    if (!criticalPrompt) return;
    if (!criticalReason.trim()) {
      setCriticalError(
        'Descreva o motivo da Falha Crítica — o registro é obrigatório no histórico de observações.'
      );
      return;
    }

    const target = tasks.find((t) => t.id === criticalPrompt.taskId);
    if (target) {
      const updated = moveTaskToCriticalFailure(
        target,
        criticalReason,
        criticalAuthor,
        getReferenceDateForTask(target)
      );
      onUpdateTask(updated);
    }
    setCriticalPrompt(null);
    setCriticalReason('');
    setCriticalError('');
  };

  const handleStepCardColumn = (task: WeeklyTask, dir: -1 | 1) => {
    const idx = STATUS_ORDER.indexOf(task.status);
    const nextIdx = idx + dir;
    if (nextIdx < 0 || nextIdx >= STATUS_ORDER.length) return;
    requestStatusTransition(task, STATUS_ORDER[nextIdx]);
  };

  const handleReactionShortcut = (task: WeeklyTask, emoji: TaskReaction) => {
    onUpdateTask(applyReactionShortcut(task, emoji, getReferenceDateForTask(task)));
  };

  const openCreateModal = (opts?: { dueDate?: string; status?: TaskStatus }) => {
    setNewTitle('');
    setNewDueDate(opts?.dueDate ?? anchorDate);
    setNewCategory(selectedCategory === 'Todas' ? 'Gestão Geral' : selectedCategory);
    setNewStatus(opts?.status ?? 'missao');
    setNewReviewType(selectedReviewFilter === 'Todas' ? 'nenhuma' : selectedReviewFilter);
    setNewPriority('media');
    setNewAssignee('Mestra Sawa');
    setNewRecurring(false);
    setNewTags([]);
    setNewTagInput('');
    setNewObservation('');
    setCreateError('');
    setCreateModalOpen(true);
  };

  const handleAddTagToNew = (raw: string) => {
    const cleaned = raw.trim();
    if (!cleaned) return;
    if (!newTags.includes(cleaned)) {
      setNewTags((prev) => [...prev, cleaned]);
    }
    setNewTagInput('');
  };

  const handleCreateSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim()) {
      setCreateError('Informe um título para a missão/tarefa.');
      return;
    }
    if (!newDueDate) {
      setCreateError('Selecione uma data no calendário.');
      return;
    }
    if (newStatus === 'falha_critica' && !newObservation.trim()) {
      setCreateError(
        'Cards criados em 💥 Falha Crítica exigem o motivo registrado no campo de observação.'
      );
      return;
    }

    const formattedInitialObs =
      newStatus === 'falha_critica' && newObservation.trim()
        ? `[💥 Falha Crítica] ${newObservation.trim()}`
        : newObservation.trim() || undefined;

    onCreateTask({
      title: newTitle.trim(),
      dueDate: newDueDate,
      category: newCategory,
      status: newStatus,
      reviewType: newReviewType,
      reactions: newStatus === 'missao_cumprida' ? ['🏁'] : [],
      priority: newPriority,
      assignee: newAssignee.trim() || 'Mestra Sawa',
      recurringWeekly: newRecurring,
      tags: newTags,
      initialObservation: formattedInitialObs,
    });
    setCreateModalOpen(false);
  };

  const handleToggleDateCompletion = (task: WeeklyTask, targetDateIso: string) => {
    onUpdateTask(toggleTaskCompletionForDate(task, targetDateIso));
  };

  const handleAddTagToDetail = (raw: string) => {
    if (!detailTask) return;
    const cleaned = raw.trim();
    if (!cleaned) return;
    if (detailTask.tags.includes(cleaned)) {
      setDrawerTagInput('');
      return;
    }
    onUpdateTask({
      ...detailTask,
      tags: [...detailTask.tags, cleaned],
    });
    setDrawerTagInput('');
  };

  const handleAddObservation = (e: React.FormEvent) => {
    e.preventDefault();
    if (!detailTask || !obsDraft.trim()) return;
    onUpdateTask(addTaskObservation(detailTask, obsDraft, obsAuthor));
    setObsDraft('');
  };

  const handleSaveEditedObservation = (obsId: string) => {
    if (!detailTask || !editingObsText.trim()) return;
    onUpdateTask(editTaskObservation(detailTask, obsId, editingObsText));
    setEditingObsId(null);
    setEditingObsText('');
  };

  const handleDeleteObservation = (obsId: string) => {
    if (!detailTask) return;
    onUpdateTask(deleteTaskObservation(detailTask, obsId));
  };

  const openTaskDetails = (task: WeeklyTask) => {
    setDetailTaskId(task.id);
    setEditingObsId(null);
    setObsDraft('');
    setDrawerTagInput('');
  };

  return (
    <section className="space-y-5">
      {/* Cabeçalho unificado: Board 7 Etapas + Calendário Anual (Dia / Semana / Mês) */}
      <div className="toca-card rounded-2xl p-5 md:p-6 space-y-4">
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.14em] text-fogueira">
              <CalendarDays className="w-4 h-4" />
              Módulo C · Board de 7 Etapas da Guarda Alta & Calendário Anual
            </div>
            <h2 className="font-heading text-xl md:text-2xl font-extrabold text-pergaminho">
              {periodInfo.periodLabel}
            </h2>
            <p className="text-xs text-pergaminho/75 tabular-nums">
              Período ativo: <strong>{periodStats.completed}</strong> de{' '}
              <strong>{periodStats.total}</strong> missão(ões) cumprida(s) ({periodStats.percent}%)
              · Total no acervo: <strong>{tasks.length}</strong>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Alternador Board Kanban (7 etapas) vs Calendário */}
            <div
              role="group"
              aria-label="Modo de visualização"
              className="inline-flex rounded-xl bg-nanquim/85 border border-fogueira/35 p-1"
            >
              <button
                type="button"
                aria-pressed={viewMode === 'board'}
                onClick={() => setViewMode('board')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-colors ${
                  viewMode === 'board'
                    ? 'bg-fogueira text-nanquim'
                    : 'text-pergaminho/80 hover:text-pergaminho'
                }`}
              >
                <Kanban className="w-3.5 h-3.5" />
                Board (7 Etapas)
              </button>
              <button
                type="button"
                aria-pressed={viewMode === 'calendar'}
                onClick={() => setViewMode('calendar')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-colors ${
                  viewMode === 'calendar'
                    ? 'bg-fogueira text-nanquim'
                    : 'text-pergaminho/80 hover:text-pergaminho'
                }`}
              >
                <Calendar className="w-3.5 h-3.5" />
                Calendário
              </button>
            </div>

            <button
              type="button"
              onClick={onReopenRecurring}
              disabled={!hasCompletedRecurring}
              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold border transition-colors ${
                hasCompletedRecurring
                  ? 'bg-nanquim/80 hover:bg-taverna text-pergaminho border-fogueira/50'
                  : 'bg-nanquim/40 text-pergaminho/40 border-terracota/20 cursor-not-allowed'
              }`}
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reabrir recorrentes
            </button>

            <button
              type="button"
              onClick={() => openCreateModal({ dueDate: anchorDate })}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold bg-urucum hover:bg-terracota text-pergaminho shadow-brasa transition-colors"
            >
              <Plus className="w-4 h-4" />
              Nova Missão
            </button>
          </div>
        </div>

        {/* Barra de escalas temporais (Dia / Semana / Mês) + navegação por datas */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pt-2 border-t border-fogueira/20">
          <div className="flex flex-wrap items-center gap-2">
            <div
              role="group"
              aria-label="Escala do calendário"
              className="inline-flex rounded-xl bg-nanquim/85 border border-terracota/40 p-1"
            >
              {(
                [
                  { id: 'day', label: 'Dia' },
                  { id: 'week', label: 'Semana' },
                  { id: 'month', label: 'Mês' },
                ] as Array<{ id: CalendarScale; label: string }>
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  aria-pressed={scale === item.id}
                  onClick={() => setScale(item.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors ${
                    scale === item.id
                      ? 'bg-taverna text-fogueira border border-fogueira/60'
                      : 'text-pergaminho/75 hover:text-pergaminho'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>

            <div className="inline-flex items-center gap-1">
              <button
                type="button"
                onClick={() => handleStepPeriod(-1)}
                aria-label="Período anterior"
                title="Consultar período anterior"
                className="p-2 rounded-xl bg-nanquim/80 hover:bg-taverna border border-terracota/40 text-pergaminho transition-colors"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setAnchorDate(todayIso)}
                className="px-3 py-2 rounded-xl bg-nanquim/80 hover:bg-taverna border border-fogueira/40 text-xs font-semibold text-fogueira transition-colors"
              >
                Hoje
              </button>
              <button
                type="button"
                onClick={() => handleStepPeriod(1)}
                aria-label="Próximo período"
                title="Avançar para próximo período"
                className="p-2 rounded-xl bg-nanquim/80 hover:bg-taverna border border-terracota/40 text-pergaminho transition-colors"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>

            <label className="inline-flex items-center gap-1.5 text-xs text-pergaminho/75 bg-nanquim/85 border border-terracota/40 rounded-xl px-2.5 py-1.5">
              <span className="text-[11px]">Ir para data:</span>
              <input
                type="date"
                aria-label="Selecionar data no calendário anual"
                value={anchorDate}
                onChange={(e) => {
                  if (e.target.value) setAnchorDate(e.target.value);
                }}
                className="bg-transparent text-xs text-fogueira font-semibold tabular-nums focus:outline-none"
              />
            </label>
          </div>

          <div className="relative w-full lg:w-64">
            <Search className="w-3.5 h-3.5 text-pergaminho/50 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filtrar título, tag ou nota..."
              aria-label="Filtrar tarefas por título, tag ou observação"
              className="w-full rounded-xl bg-nanquim/85 border border-terracota/40 pl-8 pr-3 py-1.5 text-xs text-pergaminho placeholder:text-pergaminho/45"
            />
          </div>
        </div>

        {/* Barra de progresso */}
        <div className="h-2 rounded-full bg-nanquim/90 border border-fogueira/20 overflow-hidden">
          <div
            className="h-full bg-gradient-to-r from-terracota to-fogueira transition-all duration-300"
            style={{ width: `${periodStats.percent}%` }}
          />
        </div>

        {/* Filtros por Categoria + Filtro por Tipo de Revisão */}
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-pergaminho/60 mr-1">
              Frente:
            </span>
            {(['Todas', ...TASK_CATEGORIES] as const).map((cat) => {
              const active = selectedCategory === cat;
              return (
                <button
                  key={cat}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setSelectedCategory(cat)}
                  className={`px-2.5 py-1 rounded-xl text-xs font-semibold border transition-all ${
                    active
                      ? 'bg-fogueira text-nanquim border-fogueira'
                      : 'bg-nanquim/70 text-pergaminho/80 border-terracota/30 hover:border-fogueira/55'
                  }`}
                >
                  {cat}
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <span className="inline-flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wider text-pergaminho/60 mr-1">
              <ShieldCheck className="w-3.5 h-3.5 text-fogueira" />
              Revisão:
            </span>
            {(
              [
                { id: 'Todas', label: 'Todas' },
                { id: 'nenhuma', label: 'Sem revisão' },
                { id: 'conselho', label: '👑 Conselho' },
                { id: 'percepcao', label: '👁️ Percepção' },
                { id: 'ambas', label: '👑+👁️ Ambas' },
              ] as const
            ).map((opt) => {
              const active = selectedReviewFilter === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setSelectedReviewFilter(opt.id)}
                  className={`px-2.5 py-1 rounded-xl text-xs font-semibold border transition-all ${
                    active
                      ? 'bg-taverna text-fogueira border-fogueira shadow-sm'
                      : 'bg-nanquim/70 text-pergaminho/75 border-terracota/30 hover:border-fogueira/55'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* =====================================================================
          VISUALIZAÇÃO 1: BOARD KANBAN — 7 ETAPAS OFICIAIS DA GUARDA ALTA
         ===================================================================== */}
      {viewMode === 'board' && (
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-pergaminho/65 px-1">
            <span>
              Arraste os cards entre as <strong>7 etapas oficiais</strong> ou use o seletor rápido e
              os atalhos de reação (👀 ciência · 🎒 mochila · ⚔️ missão · 🏁 revisão/entrega).
            </span>
            <span className="text-fogueira/85">
              Mover para 💥 Falha Crítica exige motivo registrado com data/hora.
            </span>
          </div>

          <div className="flex gap-3.5 overflow-x-auto pb-3 snap-x">
            {TASK_STATUS_COLUMNS.map((column) => {
              const colTasks = visiblePeriodTasks.filter((t) => t.status === column.id);
              const isDropTarget = dragOverStatus === column.id;
              const isCriticalColumn = column.id === 'falha_critica';

              return (
                <div
                  key={column.id}
                  data-column-id={column.id}
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDragOverStatus(column.id);
                  }}
                  onDragLeave={() => setDragOverStatus(null)}
                  onDrop={(e) => {
                    e.preventDefault();
                    const taskId = e.dataTransfer.getData('text/plain') || draggedTaskId;
                    setDragOverStatus(null);
                    setDraggedTaskId(null);
                    if (!taskId) return;
                    const target = tasks.find((t) => t.id === taskId);
                    if (target && target.status !== column.id) {
                      requestStatusTransition(target, column.id);
                    }
                  }}
                  className={`toca-card rounded-2xl p-3.5 w-[285px] shrink-0 snap-start flex flex-col gap-3 min-h-[390px] transition-all ${
                    isDropTarget
                      ? isCriticalColumn
                        ? 'border-urucum ring-2 ring-urucum'
                        : 'border-fogueira ring-2 ring-fogueira/60'
                      : isCriticalColumn
                      ? 'border-urucum/55'
                      : ''
                  }`}
                >
                  <div
                    className={`pb-2.5 border-b ${column.accentClass} flex items-start justify-between gap-2`}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <h3 className="font-heading text-xs font-extrabold leading-snug">
                          {column.label}
                        </h3>
                        <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-nanquim/85 border border-fogueira/35 text-fogueira tabular-nums shrink-0">
                          {colTasks.length}
                        </span>
                      </div>
                      <p className="text-[11px] text-pergaminho/55 mt-0.5 leading-snug">
                        {column.description}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => openCreateModal({ dueDate: anchorDate, status: column.id })}
                      aria-label={`Adicionar card na etapa ${column.label}`}
                      title={`Novo card em ${column.label}`}
                      className="p-1.5 rounded-lg bg-nanquim/75 hover:bg-urucum text-pergaminho border border-terracota/40 transition-colors shrink-0"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  {colTasks.length === 0 ? (
                    <div className="flex-1 flex items-center justify-center text-center py-8 px-2">
                      <p className="text-xs text-pergaminho/40">
                        Arraste um card para cá ou clique em <strong>+</strong>.
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-2.5">
                      {colTasks.map((task) => {
                        const priorityMeta = TASK_PRIORITY_META[task.priority];
                        const reviewMeta = TASK_REVIEW_META[task.reviewType];
                        const statusIdx = STATUS_ORDER.indexOf(task.status);

                        return (
                          <article
                            key={task.id}
                            draggable
                            onDragStart={(e) => {
                              setDraggedTaskId(task.id);
                              e.dataTransfer.setData('text/plain', task.id);
                            }}
                            onDragEnd={() => {
                              setDraggedTaskId(null);
                              setDragOverStatus(null);
                            }}
                            className={`rounded-xl p-3 bg-nanquim/85 border transition-all space-y-2.5 cursor-grab active:cursor-grabbing ${
                              task.status === 'falha_critica'
                                ? 'border-urucum/80 hover:border-urucum'
                                : task.status === 'missao_cumprida'
                                ? 'border-musgo/65 hover:border-fogueira/55'
                                : 'border-terracota/35 hover:border-fogueira/65'
                            }`}
                          >
                            {/* Prioridade + data */}
                            <div className="flex items-center justify-between gap-2">
                              <span
                                className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded-full border ${priorityMeta.badgeClass}`}
                              >
                                {priorityMeta.label}
                              </span>
                              <span className="text-[10px] text-pergaminho/65 tabular-nums">
                                {formatDatePtBr(task.dueDate)}
                              </span>
                            </div>

                            {/* Título clicável -> abre Drawer */}
                            <button
                              type="button"
                              onClick={() => openTaskDetails(task)}
                              className="text-left w-full group"
                            >
                              <p
                                className={`text-xs font-semibold leading-relaxed group-hover:text-fogueira transition-colors ${
                                  task.status === 'missao_cumprida'
                                    ? 'line-through text-pergaminho/60'
                                    : 'text-pergaminho'
                                }`}
                              >
                                {task.title}
                              </p>
                            </button>

                            {/* Badges: categoria, revisão, recorrente e tags */}
                            <div className="flex flex-wrap items-center gap-1">
                              <span
                                className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border ${
                                  CATEGORY_BADGE_STYLES[task.category]
                                }`}
                              >
                                {task.category}
                              </span>
                              {task.reviewType !== 'nenhuma' && (
                                <span
                                  title={`Revisão exigida: ${reviewMeta.label}`}
                                  className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${reviewMeta.badgeClass}`}
                                >
                                  {reviewMeta.shortLabel}
                                </span>
                              )}
                              {task.recurringWeekly && (
                                <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold px-1.5 py-0.5 rounded-full bg-fogueira/15 text-fogueira border border-fogueira/35">
                                  <Repeat className="w-2.5 h-2.5" />
                                  Semanal
                                </span>
                              )}
                              {task.tags.slice(0, 2).map((tag) => (
                                <span
                                  key={tag}
                                  className="text-[10px] px-1.5 py-0.5 rounded bg-taverna-profundo text-pergaminho/80 border border-terracota/30"
                                >
                                  {tag}
                                </span>
                              ))}
                            </div>

                            {/* Seletor rápido de etapa no card */}
                            <div>
                              <label className="sr-only" htmlFor={`card-status-${task.id}`}>
                                Etapa de {task.title}
                              </label>
                              <select
                                id={`card-status-${task.id}`}
                                aria-label={`Alterar etapa de "${task.title}"`}
                                value={task.status}
                                onChange={(e) =>
                                  requestStatusTransition(task, e.target.value as TaskStatus)
                                }
                                className="w-full rounded-lg bg-taverna-profundo/90 border border-terracota/40 px-2 py-1 text-[11px] font-semibold text-pergaminho focus:border-fogueira"
                              >
                                {TASK_STATUS_COLUMNS.map((st) => (
                                  <option key={st.id} value={st.id}>
                                    {st.label}
                                  </option>
                                ))}
                              </select>
                            </div>

                            {/* Atalhos visuais de reações (👀, 🎒, ⚔️, 🏁) */}
                            <div
                              className="flex items-center gap-1"
                              role="group"
                              aria-label={`Atalhos de reação de "${task.title}"`}
                            >
                              {TASK_REACTION_SHORTCUTS.map((r) => {
                                const active = task.reactions.includes(r.emoji);
                                return (
                                  <button
                                    key={r.emoji}
                                    type="button"
                                    aria-pressed={active}
                                    title={r.description}
                                    aria-label={`${r.emoji} ${r.label} — ${task.title}`}
                                    onClick={() => handleReactionShortcut(task, r.emoji)}
                                    className={`flex-1 py-1 rounded-lg text-xs border transition-all ${
                                      active
                                        ? 'bg-fogueira/25 border-fogueira text-pergaminho shadow-sm'
                                        : 'bg-taverna-profundo/60 border-terracota/25 text-pergaminho/60 hover:border-fogueira/50 hover:text-pergaminho'
                                    }`}
                                  >
                                    {r.emoji}
                                  </button>
                                );
                              })}
                            </div>

                            {/* Rodapé do card: responsável, observações e setas rápidas */}
                            <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-fogueira/15 text-[11px] text-pergaminho/65">
                              <div className="flex items-center gap-2 min-w-0">
                                <span className="inline-flex items-center gap-1 truncate">
                                  <User className="w-3 h-3 text-fogueira/80 shrink-0" />
                                  <span className="truncate">{task.assignee}</span>
                                </span>
                                <button
                                  type="button"
                                  onClick={() => openTaskDetails(task)}
                                  aria-label={`Abrir detalhes e observações de "${task.title}"`}
                                  className="inline-flex items-center gap-1 hover:text-fogueira tabular-nums shrink-0"
                                >
                                  <MessageSquare className="w-3 h-3" />
                                  {task.observations.length}
                                </button>
                              </div>

                              <div className="flex items-center gap-1 shrink-0">
                                <button
                                  type="button"
                                  disabled={statusIdx <= 0}
                                  onClick={() => handleStepCardColumn(task, -1)}
                                  aria-label={`Mover "${task.title}" para etapa anterior`}
                                  title="Mover para etapa anterior"
                                  className="p-1 rounded bg-taverna-profundo hover:bg-taverna disabled:opacity-30 text-pergaminho"
                                >
                                  <ArrowLeft className="w-3 h-3" />
                                </button>
                                <button
                                  type="button"
                                  disabled={statusIdx >= STATUS_ORDER.length - 1}
                                  onClick={() => handleStepCardColumn(task, 1)}
                                  aria-label={`Mover "${task.title}" para próxima etapa`}
                                  title="Mover para próxima etapa"
                                  className="p-1 rounded bg-taverna-profundo hover:bg-taverna disabled:opacity-30 text-pergaminho"
                                >
                                  <ArrowRight className="w-3 h-3" />
                                </button>
                              </div>
                            </div>
                          </article>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* =====================================================================
          VISUALIZAÇÃO 2: CALENDÁRIO — ESCALA SEMANA (FORMATO APROVADO 4+3)
         ===================================================================== */}
      {viewMode === 'calendar' && scale === 'week' && (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
          {WEEKDAYS.map((weekday, idx) => {
            const colIsoDate = weekDates[idx];
            const isToday = colIsoDate === todayIso;
            const isSunday = weekday === 'Domingo';
            const dayTasks = visiblePeriodTasks.filter((t) => taskAppliesToDate(t, colIsoDate));
            const dayCompleted = dayTasks.filter((t) =>
              isTaskCompletedOnDate(t, colIsoDate)
            ).length;

            return (
              <div
                key={weekday}
                className={`toca-card rounded-2xl p-4 flex flex-col gap-3 min-h-[225px] ${
                  isToday
                    ? 'border-fogueira ring-1 ring-fogueira/50'
                    : isSunday
                    ? 'border-fogueira/55'
                    : ''
                }`}
              >
                <div className="flex items-center justify-between gap-2 pb-2 border-b border-fogueira/20">
                  <div>
                    <h3 className="font-heading text-sm font-bold text-fogueira flex items-center gap-1.5">
                      {weekday}
                      <span className="font-sans text-[11px] font-semibold text-pergaminho/75 tabular-nums">
                        {formatShortDatePtBr(colIsoDate)}
                      </span>
                      {isToday && (
                        <span className="text-[10px] font-sans font-bold px-1.5 py-0.5 rounded bg-fogueira text-nanquim">
                          Hoje
                        </span>
                      )}
                      {isSunday && !isToday && (
                        <span className="text-[10px] font-sans font-semibold px-1.5 py-0.5 rounded bg-fogueira/20 text-fogueira">
                          Conselho
                        </span>
                      )}
                    </h3>
                    <p className="text-[11px] text-pergaminho/60 tabular-nums">
                      {dayCompleted}/{dayTasks.length} cumprida(s)
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => openCreateModal({ dueDate: colIsoDate })}
                    aria-label={`Adicionar missão em ${weekday} (${formatDatePtBr(colIsoDate)})`}
                    title={`Adicionar missão em ${formatDatePtBr(colIsoDate)}`}
                    className="p-1.5 rounded-lg bg-nanquim/75 hover:bg-urucum text-pergaminho border border-terracota/40 transition-colors"
                  >
                    <Plus className="w-4 h-4" />
                  </button>
                </div>

                {dayTasks.length === 0 ? (
                  <div className="flex-1 flex items-center justify-center text-center py-6">
                    <p className="text-xs text-pergaminho/45">Nenhuma missão nesta data.</p>
                  </div>
                ) : (
                  <ul className="space-y-2.5 flex-1">
                    {dayTasks.map((task) => {
                      const doneOnDate = isTaskCompletedOnDate(task, colIsoDate);
                      const statusMeta = TASK_STATUS_COLUMNS.find((c) => c.id === task.status);
                      const reviewMeta = TASK_REVIEW_META[task.reviewType];

                      return (
                        <li
                          key={task.id}
                          className={`rounded-xl p-3 border transition-all space-y-2 ${
                            doneOnDate
                              ? 'bg-nanquim/45 border-musgo/45 opacity-85'
                              : task.status === 'falha_critica'
                              ? 'bg-urucum/15 border-urucum'
                              : 'bg-nanquim/80 border-terracota/30 hover:border-fogueira/50'
                          }`}
                        >
                          <div className="flex items-start gap-2.5">
                            <button
                              type="button"
                              role="checkbox"
                              aria-checked={doneOnDate}
                              aria-label={`Marcar "${task.title}" como ${
                                doneOnDate ? 'pendente' : 'missão cumprida'
                              }`}
                              onClick={() => handleToggleDateCompletion(task, colIsoDate)}
                              className={`mt-0.5 w-5 h-5 rounded-md border flex items-center justify-center shrink-0 transition-colors ${
                                doneOnDate
                                  ? 'bg-fogueira border-fogueira text-nanquim'
                                  : 'bg-taverna-profundo border-fogueira/50 hover:border-fogueira'
                              }`}
                            >
                              {doneOnDate && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                            </button>

                            <button
                              type="button"
                              onClick={() => openTaskDetails(task)}
                              className="text-left flex-1 min-w-0 group"
                            >
                              <p
                                className={`text-xs leading-relaxed break-words group-hover:text-fogueira transition-colors ${
                                  doneOnDate
                                    ? 'line-through text-pergaminho/55'
                                    : 'text-pergaminho font-medium'
                                }`}
                              >
                                {task.title}
                              </p>
                            </button>
                          </div>

                          <div className="flex flex-wrap items-center gap-1">
                            {statusMeta && (
                              <span
                                className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${statusMeta.badgeClass}`}
                              >
                                {statusMeta.shortLabel}
                              </span>
                            )}
                            {task.reviewType !== 'nenhuma' && (
                              <span
                                className={`text-[10px] font-semibold px-1.5 py-0.5 rounded-full border ${reviewMeta.badgeClass}`}
                              >
                                {reviewMeta.shortLabel}
                              </span>
                            )}
                            <span
                              className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border truncate max-w-[140px] ${
                                CATEGORY_BADGE_STYLES[task.category]
                              }`}
                            >
                              {task.category}
                            </span>
                            {task.recurringWeekly && (
                              <span
                                title="Recorrente toda semana"
                                className="inline-flex items-center gap-1 text-[10px] font-semibold px-1.5 py-0.5 rounded-full bg-fogueira/15 text-fogueira border border-fogueira/35"
                              >
                                <Repeat className="w-2.5 h-2.5" />
                                Semanal
                              </span>
                            )}
                          </div>

                          <div className="flex items-center justify-between gap-2 pt-0.5">
                            <button
                              type="button"
                              onClick={() => openTaskDetails(task)}
                              aria-label={`Ver observações de "${task.title}"`}
                              className="inline-flex items-center gap-1 text-[11px] text-pergaminho/65 hover:text-fogueira tabular-nums"
                            >
                              <MessageSquare className="w-3 h-3" />
                              {task.observations.length} obs.
                            </button>

                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                onClick={() => openTaskDetails(task)}
                                aria-label={`Editar missão "${task.title}"`}
                                className="p-1 rounded-md text-pergaminho/65 hover:text-fogueira hover:bg-taverna/60 transition-colors"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => onDeleteTask(task.id)}
                                aria-label={`Excluir missão "${task.title}"`}
                                className="p-1 rounded-md text-pergaminho/65 hover:text-pergaminho hover:bg-urucum/70 transition-colors"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* =====================================================================
          VISUALIZAÇÃO 3: CALENDÁRIO — ESCALA DIA
         ===================================================================== */}
      {viewMode === 'calendar' && scale === 'day' && (
        <div className="toca-card rounded-2xl p-5 md:p-6 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-fogueira/20">
            <div>
              <h3 className="font-heading text-lg font-bold text-fogueira">
                Pauta do Dia · {getWeekdayFromIsoDate(anchorDate)}, {formatDatePtBr(anchorDate)}
              </h3>
              <p className="text-xs text-pergaminho/70 tabular-nums">
                {visiblePeriodTasks.length} missão(ões) agendada(s) para esta data
              </p>
            </div>
            <button
              type="button"
              onClick={() => openCreateModal({ dueDate: anchorDate })}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold bg-urucum hover:bg-terracota text-pergaminho"
            >
              <Plus className="w-3.5 h-3.5" />
              Adicionar em {formatDatePtBr(anchorDate)}
            </button>
          </div>

          {visiblePeriodTasks.length === 0 ? (
            <div className="rounded-xl bg-nanquim/60 border border-terracota/25 py-12 text-center space-y-2">
              <p className="text-sm text-pergaminho/75">
                Nenhuma missão registrada para {formatDatePtBr(anchorDate)}.
              </p>
              <p className="text-xs text-pergaminho/50">
                Use as setas ou o seletor de data acima para consultar datas anteriores do ano.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {visiblePeriodTasks.map((task) => {
                const doneOnDate = isTaskCompletedOnDate(task, anchorDate);
                const priorityMeta = TASK_PRIORITY_META[task.priority];
                const colMeta = TASK_STATUS_COLUMNS.find((c) => c.id === task.status);
                const reviewMeta = TASK_REVIEW_META[task.reviewType];
                const latestObs = task.observations[0];

                return (
                  <div
                    key={task.id}
                    className={`rounded-xl p-4 border flex flex-col md:flex-row md:items-start justify-between gap-3 ${
                      doneOnDate
                        ? 'bg-nanquim/50 border-musgo/50'
                        : task.status === 'falha_critica'
                        ? 'bg-urucum/15 border-urucum'
                        : 'bg-nanquim/80 border-terracota/35 hover:border-fogueira/60'
                    }`}
                  >
                    <div className="flex items-start gap-3 min-w-0 flex-1">
                      <button
                        type="button"
                        role="checkbox"
                        aria-checked={doneOnDate}
                        onClick={() => handleToggleDateCompletion(task, anchorDate)}
                        className={`mt-0.5 w-5 h-5 rounded-md border flex items-center justify-center shrink-0 ${
                          doneOnDate
                            ? 'bg-fogueira border-fogueira text-nanquim'
                            : 'bg-taverna-profundo border-fogueira/50'
                        }`}
                      >
                        {doneOnDate && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                      </button>

                      <div className="space-y-2 min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => openTaskDetails(task)}
                            className={`text-sm font-bold text-left hover:text-fogueira transition-colors ${
                              doneOnDate ? 'line-through text-pergaminho/60' : 'text-pergaminho'
                            }`}
                          >
                            {task.title}
                          </button>
                          <span
                            className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded-full border ${priorityMeta.badgeClass}`}
                          >
                            {priorityMeta.label}
                          </span>
                          {colMeta && (
                            <span
                              className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${colMeta.badgeClass}`}
                            >
                              {colMeta.label}
                            </span>
                          )}
                          {task.reviewType !== 'nenhuma' && (
                            <span
                              className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border ${reviewMeta.badgeClass}`}
                            >
                              {reviewMeta.shortLabel}
                            </span>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5 text-xs">
                          <span
                            className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border ${
                              CATEGORY_BADGE_STYLES[task.category]
                            }`}
                          >
                            {task.category}
                          </span>
                          <span className="text-[11px] text-pergaminho/70 inline-flex items-center gap-1">
                            <User className="w-3 h-3 text-fogueira" />
                            {task.assignee}
                          </span>
                          {task.tags.map((tag) => (
                            <span
                              key={tag}
                              className="text-[10px] px-1.5 py-0.5 rounded bg-taverna-profundo text-pergaminho/80 border border-terracota/30"
                            >
                              {tag}
                            </span>
                          ))}
                        </div>

                        {latestObs && (
                          <p className="text-xs text-pergaminho/75 bg-taverna-profundo/75 border border-terracota/25 rounded-lg px-3 py-2">
                            <strong className="text-fogueira">Última observação:</strong>{' '}
                            {latestObs.text}{' '}
                            <span className="text-[10px] text-pergaminho/50 tabular-nums">
                              ({formatDateTimePtBr(latestObs.updatedAt ?? latestObs.createdAt)})
                            </span>
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0 self-end md:self-start">
                      <button
                        type="button"
                        onClick={() => openTaskDetails(task)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-taverna hover:bg-terracota text-pergaminho border border-fogueira/40"
                      >
                        <MessageSquare className="w-3.5 h-3.5 text-fogueira" />
                        Detalhes ({task.observations.length})
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteTask(task.id)}
                        aria-label={`Excluir missão "${task.title}"`}
                        className="p-2 rounded-lg bg-nanquim hover:bg-urucum text-pergaminho/80 border border-urucum/50"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* =====================================================================
          VISUALIZAÇÃO 4: CALENDÁRIO — ESCALA MÊS (12 MESES DO ANO)
         ===================================================================== */}
      {viewMode === 'calendar' && scale === 'month' && (
        <div className="space-y-5">
          <div className="toca-card rounded-2xl p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="font-heading text-sm font-bold text-fogueira">
                  Navegação Anual ({activeYear})
                </span>
                <div className="inline-flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => handleSelectMonthYear(activeYear - 1, activeMonthIndex)}
                    className="px-2 py-1 rounded-lg bg-nanquim/85 border border-terracota/40 text-xs text-pergaminho hover:border-fogueira tabular-nums"
                  >
                    {activeYear - 1}
                  </button>
                  <span className="px-2.5 py-1 rounded-lg bg-fogueira text-nanquim text-xs font-extrabold tabular-nums">
                    {activeYear}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleSelectMonthYear(activeYear + 1, activeMonthIndex)}
                    className="px-2 py-1 rounded-lg bg-nanquim/85 border border-terracota/40 text-xs text-pergaminho hover:border-fogueira tabular-nums"
                  >
                    {activeYear + 1}
                  </button>
                </div>
              </div>
              <span className="text-[11px] text-pergaminho/65">
                Clique em qualquer mês ou dia para consultar histórico e missões do período.
              </span>
            </div>

            <div className="grid grid-cols-4 sm:grid-cols-6 lg:grid-cols-12 gap-1.5">
              {MONTH_NAMES_PT.map((monthName, idx) => {
                const isSelected = idx === activeMonthIndex;
                return (
                  <button
                    key={monthName}
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => handleSelectMonthYear(activeYear, idx)}
                    className={`py-1.5 px-2 rounded-lg text-xs font-semibold border transition-all ${
                      isSelected
                        ? 'bg-fogueira text-nanquim border-fogueira font-bold'
                        : 'bg-nanquim/75 text-pergaminho/80 border-terracota/30 hover:border-fogueira/60'
                    }`}
                  >
                    {monthName.slice(0, 3)}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="toca-card rounded-2xl p-4 md:p-5 overflow-x-auto">
            <div className="min-w-[640px]">
              <div className="grid grid-cols-7 gap-2 mb-2">
                {WEEKDAYS.map((dayName) => (
                  <div
                    key={dayName}
                    className="text-center text-[11px] font-heading font-bold uppercase tracking-wider text-fogueira/90 py-1"
                  >
                    {dayName.slice(0, 3)}
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-7 gap-2">
                {monthGridCells.map((cell) => {
                  const cellTasks = visiblePeriodTasks.filter((t) =>
                    taskAppliesToDate(t, cell.isoDate)
                  );
                  const isToday = cell.isoDate === todayIso;
                  const isAnchor = cell.isoDate === anchorDate;

                  return (
                    <div
                      key={cell.isoDate}
                      className={`min-h-[96px] rounded-xl p-2 border flex flex-col gap-1 transition-all ${
                        !cell.inCurrentMonth
                          ? 'bg-nanquim/30 border-terracota/15 opacity-45'
                          : isToday
                          ? 'bg-taverna/85 border-fogueira ring-1 ring-fogueira/60'
                          : isAnchor
                          ? 'bg-taverna/60 border-fogueira/70'
                          : 'bg-nanquim/75 border-terracota/30 hover:border-fogueira/50'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            setAnchorDate(cell.isoDate);
                            setScale('day');
                          }}
                          title={`Abrir visão do dia ${formatDatePtBr(cell.isoDate)}`}
                          className={`text-xs font-bold tabular-nums px-1.5 py-0.5 rounded-md hover:bg-fogueira hover:text-nanquim transition-colors ${
                            isToday ? 'bg-fogueira text-nanquim' : 'text-pergaminho'
                          }`}
                        >
                          {cell.dayNumber}
                        </button>

                        {cell.inCurrentMonth && (
                          <button
                            type="button"
                            onClick={() => openCreateModal({ dueDate: cell.isoDate })}
                            aria-label={`Nova missão em ${formatDatePtBr(cell.isoDate)}`}
                            className="p-0.5 rounded text-pergaminho/45 hover:text-fogueira hover:bg-taverna"
                          >
                            <Plus className="w-3 h-3" />
                          </button>
                        )}
                      </div>

                      <div className="space-y-1 flex-1 overflow-hidden">
                        {cellTasks.slice(0, 2).map((task) => {
                          const done = isTaskCompletedOnDate(task, cell.isoDate);
                          const st = TASK_STATUS_COLUMNS.find((c) => c.id === task.status);
                          return (
                            <button
                              key={task.id}
                              type="button"
                              onClick={() => openTaskDetails(task)}
                              className={`w-full text-left text-[10px] px-1.5 py-0.5 rounded truncate border ${
                                done
                                  ? 'bg-musgo/30 border-musgo/60 text-pergaminho/75 line-through'
                                  : task.status === 'falha_critica'
                                  ? 'bg-urucum/40 border-urucum text-pergaminho'
                                  : task.recurringWeekly
                                  ? 'bg-fogueira/15 border-fogueira/45 text-fogueira'
                                  : 'bg-terracota/30 border-terracota/60 text-pergaminho'
                              }`}
                            >
                              {st?.icon} {task.title}
                            </button>
                          );
                        })}
                        {cellTasks.length > 2 && (
                          <button
                            type="button"
                            onClick={() => {
                              setAnchorDate(cell.isoDate);
                              setScale('day');
                            }}
                            className="text-[10px] text-fogueira font-semibold hover:underline tabular-nums"
                          >
                            +{cellTasks.length - 2} mais
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          <div className="toca-card rounded-2xl p-5 space-y-3">
            <h3 className="font-heading text-sm font-bold uppercase tracking-wider text-fogueira">
              Missões do Mês ({MONTH_NAMES_PT[activeMonthIndex]} {activeYear}) —{' '}
              <span className="tabular-nums">{visiblePeriodTasks.length}</span> item(ns)
            </h3>
            {visiblePeriodTasks.length === 0 ? (
              <p className="text-xs text-pergaminho/60">Nenhuma missão filtrada neste mês.</p>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                {visiblePeriodTasks.map((task) => {
                  const st = TASK_STATUS_COLUMNS.find((c) => c.id === task.status);
                  return (
                    <button
                      key={task.id}
                      type="button"
                      onClick={() => openTaskDetails(task)}
                      className="text-left rounded-xl p-3 bg-nanquim/75 border border-terracota/30 hover:border-fogueira/60 flex items-center justify-between gap-3 transition-colors"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-pergaminho truncate">
                          {task.title}
                        </p>
                        <p className="text-[11px] text-pergaminho/65 tabular-nums mt-0.5">
                          {task.recurringWeekly
                            ? `Toda ${task.day}`
                            : formatDatePtBr(task.dueDate)}{' '}
                          · {task.category} · {task.observations.length} obs.
                        </p>
                      </div>
                      {st && (
                        <span
                          className={`shrink-0 text-[10px] font-bold px-2 py-0.5 rounded-full border ${st.badgeClass}`}
                        >
                          {st.shortLabel}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* =====================================================================
          MODAL OBRIGATÓRIO: MOTIVO DE 💥 FALHA CRÍTICA
         ===================================================================== */}
      {criticalPrompt && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="critical-failure-modal-title"
        >
          <div
            className="fixed inset-0 bg-black/80 backdrop-blur-xs"
            onClick={() => setCriticalPrompt(null)}
            aria-hidden="true"
          />

          <form
            onSubmit={handleConfirmCriticalFailure}
            className="relative z-10 w-full max-w-md rounded-2xl bg-[#22110C] border-2 border-urucum shadow-2xl p-6 space-y-4"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-2.5">
                <span className="p-2 rounded-xl bg-urucum/35 border border-urucum text-fogueira shrink-0">
                  <AlertTriangle className="w-5 h-5" />
                </span>
                <div>
                  <h3
                    id="critical-failure-modal-title"
                    className="font-heading text-base font-extrabold text-fogueira"
                  >
                    💥 Registrar Motivo da Falha Crítica
                  </h3>
                  <p className="text-xs text-pergaminho/80 mt-0.5 leading-snug">
                    Card: <strong>{criticalPrompt.taskTitle}</strong>
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setCriticalPrompt(null)}
                aria-label="Cancelar movimentação"
                className="p-1 rounded-lg text-pergaminho/70 hover:bg-taverna"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-pergaminho/85 bg-nanquim/70 border border-urucum/55 rounded-xl p-3 leading-relaxed">
              Toda movimentação para <strong>💥 Falha Crítica</strong> exige registrar o motivo no
              histórico de observações com data e hora para rastreabilidade da Guarda Alta.
            </p>

            {criticalError && (
              <p
                role="alert"
                className="text-xs text-pergaminho bg-urucum/40 border border-urucum rounded-lg px-3 py-2"
              >
                {criticalError}
              </p>
            )}

            <div className="space-y-1.5">
              <label
                htmlFor="critical-author-input"
                className="block text-[11px] font-semibold uppercase tracking-wider text-pergaminho/80"
              >
                Responsável pelo registro
              </label>
              <input
                id="critical-author-input"
                type="text"
                value={criticalAuthor}
                onChange={(e) => setCriticalAuthor(e.target.value)}
                className="w-full rounded-xl bg-nanquim/90 border border-terracota/45 px-3 py-2 text-xs text-pergaminho"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="critical-reason-textarea"
                className="block text-[11px] font-semibold uppercase tracking-wider text-fogueira"
              >
                Motivo da Falha Crítica / Bloqueio *
              </label>
              <textarea
                id="critical-reason-textarea"
                rows={3}
                autoFocus
                value={criticalReason}
                onChange={(e) => {
                  setCriticalReason(e.target.value);
                  setCriticalError('');
                }}
                placeholder="Ex.: Reprovado no Teste de Percepção — faltou validar faixa etária no log ou banner fora da paleta oficial."
                className="w-full rounded-xl bg-nanquim/90 border border-urucum/80 p-3 text-xs text-pergaminho placeholder:text-pergaminho/40 focus:border-fogueira"
              />
            </div>

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setCriticalPrompt(null)}
                className="px-3.5 py-2 rounded-xl text-xs font-medium bg-nanquim text-pergaminho/80 border border-terracota/40 hover:bg-taverna"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-xl text-xs font-bold bg-urucum hover:bg-terracota text-pergaminho shadow-brasa"
              >
                Confirmar 💥 Falha Crítica
              </button>
            </div>
          </form>
        </div>
      )}

      {/* =====================================================================
          MODAL DE CRIAÇÃO DE NOVA MISSÃO / CARD
         ===================================================================== */}
      {createModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="create-task-modal-title"
        >
          <div
            className="fixed inset-0 bg-black/75 backdrop-blur-xs"
            onClick={() => setCreateModalOpen(false)}
            aria-hidden="true"
          />

          <form
            onSubmit={handleCreateSubmit}
            className="relative z-10 w-full max-w-lg max-h-[90vh] overflow-y-auto toca-card rounded-2xl p-6 space-y-4 border-fogueira/50"
          >
            <div className="flex items-center justify-between gap-2">
              <h3
                id="create-task-modal-title"
                className="font-heading text-lg font-bold text-fogueira"
              >
                Nova Missão / Card da Guarda Alta
              </h3>
              <button
                type="button"
                onClick={() => setCreateModalOpen(false)}
                aria-label="Fechar modal"
                className="p-1 rounded-lg text-pergaminho/70 hover:bg-taverna hover:text-pergaminho"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {createError && (
              <p
                role="alert"
                className="text-xs text-pergaminho bg-urucum/30 border border-urucum rounded-lg px-3 py-2"
              >
                {createError}
              </p>
            )}

            <div className="space-y-1.5">
              <label
                htmlFor="new-task-title"
                className="block text-xs font-semibold uppercase tracking-wider text-pergaminho/85"
              >
                Título da Missão *
              </label>
              <input
                id="new-task-title"
                type="text"
                value={newTitle}
                onChange={(e) => {
                  setNewTitle(e.target.value);
                  setCreateError('');
                }}
                placeholder="Ex.: Rolar dados com o Valen para sortear o cronograma"
                autoFocus
                className="w-full rounded-xl bg-nanquim/90 border border-terracota/45 px-3.5 py-2.5 text-sm text-pergaminho placeholder:text-pergaminho/40"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label
                  htmlFor="new-task-date"
                  className="block text-xs font-semibold uppercase tracking-wider text-pergaminho/85"
                >
                  Data no Calendário *
                </label>
                <input
                  id="new-task-date"
                  type="date"
                  value={newDueDate}
                  onChange={(e) => setNewDueDate(e.target.value)}
                  className="w-full rounded-xl bg-nanquim/90 border border-terracota/45 px-3 py-2 text-sm text-pergaminho tabular-nums"
                />
                <p className="text-[11px] text-fogueira/85">
                  Dia da semana: {getWeekdayFromIsoDate(newDueDate)}
                </p>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="new-task-category"
                  className="block text-xs font-semibold uppercase tracking-wider text-pergaminho/85"
                >
                  Frente / Categoria
                </label>
                <select
                  id="new-task-category"
                  value={newCategory}
                  onChange={(e) => setNewCategory(e.target.value as TaskCategory)}
                  className="w-full rounded-xl bg-nanquim/90 border border-terracota/45 px-3 py-2 text-sm text-pergaminho"
                >
                  {TASK_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="new-task-status"
                  className="block text-xs font-semibold uppercase tracking-wider text-pergaminho/85"
                >
                  Etapa do Board
                </label>
                <select
                  id="new-task-status"
                  value={newStatus}
                  onChange={(e) => setNewStatus(e.target.value as TaskStatus)}
                  className="w-full rounded-xl bg-nanquim/90 border border-terracota/45 px-3 py-2 text-sm text-pergaminho"
                >
                  {TASK_STATUS_COLUMNS.map((col) => (
                    <option key={col.id} value={col.id}>
                      {col.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="new-task-review"
                  className="block text-xs font-semibold uppercase tracking-wider text-pergaminho/85"
                >
                  Tipo de Revisão
                </label>
                <select
                  id="new-task-review"
                  value={newReviewType}
                  onChange={(e) => setNewReviewType(e.target.value as TaskReviewType)}
                  className="w-full rounded-xl bg-nanquim/90 border border-terracota/45 px-3 py-2 text-sm text-pergaminho"
                >
                  {(Object.keys(TASK_REVIEW_META) as TaskReviewType[]).map((rev) => (
                    <option key={rev} value={rev}>
                      {TASK_REVIEW_META[rev].label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="new-task-priority"
                  className="block text-xs font-semibold uppercase tracking-wider text-pergaminho/85"
                >
                  Prioridade
                </label>
                <select
                  id="new-task-priority"
                  value={newPriority}
                  onChange={(e) => setNewPriority(e.target.value as TaskPriority)}
                  className="w-full rounded-xl bg-nanquim/90 border border-terracota/45 px-3 py-2 text-sm text-pergaminho"
                >
                  {(Object.keys(TASK_PRIORITY_META) as TaskPriority[]).map((prio) => (
                    <option key={prio} value={prio}>
                      {TASK_PRIORITY_META[prio].label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="new-task-assignee"
                  className="block text-xs font-semibold uppercase tracking-wider text-pergaminho/85"
                >
                  Responsável
                </label>
                <input
                  id="new-task-assignee"
                  type="text"
                  value={newAssignee}
                  onChange={(e) => setNewAssignee(e.target.value)}
                  placeholder="Ex.: Mestra Sawa"
                  className="w-full rounded-xl bg-nanquim/90 border border-terracota/45 px-3.5 py-2 text-sm text-pergaminho"
                />
              </div>
            </div>

            {/* Tags */}
            <div className="space-y-2">
              <span className="block text-xs font-semibold uppercase tracking-wider text-pergaminho/85">
                Tags
              </span>
              <div className="flex flex-wrap gap-1.5">
                {SUGGESTED_TASK_TAGS.map((tag) => {
                  const active = newTags.includes(tag);
                  return (
                    <button
                      key={tag}
                      type="button"
                      onClick={() =>
                        setNewTags((prev) =>
                          active ? prev.filter((t) => t !== tag) : [...prev, tag]
                        )
                      }
                      className={`text-[11px] px-2 py-0.5 rounded-full border ${
                        active
                          ? 'bg-fogueira text-nanquim border-fogueira font-bold'
                          : 'bg-nanquim/70 text-pergaminho/75 border-terracota/30 hover:border-fogueira/50'
                      }`}
                    >
                      {tag}
                    </button>
                  );
                })}
              </div>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={newTagInput}
                  onChange={(e) => setNewTagInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleAddTagToNew(newTagInput);
                    }
                  }}
                  placeholder="Adicionar tag legível (ex.: Estúdio Toca)"
                  className="flex-1 rounded-xl bg-nanquim/90 border border-terracota/40 px-3 py-1.5 text-xs text-pergaminho"
                />
                <button
                  type="button"
                  onClick={() => handleAddTagToNew(newTagInput)}
                  className="px-3 py-1.5 rounded-xl text-xs font-semibold bg-taverna border border-fogueira/40 text-pergaminho"
                >
                  Adicionar
                </button>
              </div>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="new-task-obs"
                className="block text-xs font-semibold uppercase tracking-wider text-pergaminho/85"
              >
                {newStatus === 'falha_critica'
                  ? 'Motivo da Falha Crítica (obrigatório) *'
                  : 'Observação inicial (opcional)'}
              </label>
              <textarea
                id="new-task-obs"
                rows={2}
                value={newObservation}
                onChange={(e) => {
                  setNewObservation(e.target.value);
                  setCreateError('');
                }}
                placeholder="Contexto, combinados ou motivo para registrar com data/hora..."
                className="w-full rounded-xl bg-nanquim/90 border border-terracota/45 px-3 py-2 text-xs text-pergaminho"
              />
            </div>

            <label className="flex items-center gap-3 rounded-xl bg-nanquim/65 border border-terracota/30 p-3 cursor-pointer">
              <input
                type="checkbox"
                checked={newRecurring}
                onChange={(e) => setNewRecurring(e.target.checked)}
                className="w-4 h-4 accent-[#D99B26] rounded"
              />
              <div>
                <span className="block text-xs font-semibold text-pergaminho">
                  Recorrência semanal (toda {getWeekdayFromIsoDate(newDueDate)})
                </span>
                <span className="block text-[11px] text-pergaminho/60">
                  Aparece automaticamente em todas as semanas do calendário anual.
                </span>
              </div>
            </label>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setCreateModalOpen(false)}
                className="px-4 py-2 rounded-xl text-xs font-medium bg-nanquim/75 text-pergaminho/85 border border-terracota/40 hover:bg-taverna"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-xl text-xs font-bold bg-urucum hover:bg-terracota text-pergaminho shadow-brasa"
              >
                Criar missão
              </button>
            </div>
          </form>
        </div>
      )}

      {/* =====================================================================
          DRAWER DE DETALHES DO CARD + 7 ETAPAS + REVISÃO + REAÇÕES + HISTÓRICO
         ===================================================================== */}
      {detailTask && (
        <div
          className="fixed inset-0 z-50 flex justify-end"
          role="dialog"
          aria-modal="true"
          aria-labelledby="task-detail-drawer-title"
        >
          <div
            className="fixed inset-0 bg-black/75 backdrop-blur-xs"
            onClick={() => setDetailTaskId(null)}
            aria-hidden="true"
          />

          <aside className="relative z-10 w-full max-w-xl h-full bg-[#1C130D] border-l border-fogueira/35 shadow-2xl flex flex-col overflow-hidden">
            <div className="p-5 border-b border-fogueira/20 flex items-start justify-between gap-3 bg-nanquim/60">
              <div className="space-y-1 min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[10px] font-bold uppercase tracking-widest text-fogueira">
                    Detalhes da Missão
                  </span>
                  <span className="text-[10px] text-pergaminho/55 tabular-nums">
                    Criado em {formatDateTimePtBr(detailTask.createdAt)}
                  </span>
                </div>
                <h3
                  id="task-detail-drawer-title"
                  className="font-heading text-lg font-bold text-pergaminho leading-snug"
                >
                  {detailTask.title}
                </h3>
              </div>

              <button
                type="button"
                onClick={() => setDetailTaskId(null)}
                aria-label="Fechar detalhes da missão"
                className="p-1.5 rounded-lg bg-taverna/70 text-pergaminho hover:bg-terracota transition-colors shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-6">
              <div className="space-y-3">
                <div>
                  <label
                    htmlFor="drawer-title-input"
                    className="block text-[11px] font-semibold uppercase tracking-wider text-fogueira/90 mb-1"
                  >
                    Título
                  </label>
                  <input
                    id="drawer-title-input"
                    type="text"
                    value={detailTask.title}
                    onChange={(e) => onUpdateTask({ ...detailTask, title: e.target.value })}
                    className="w-full rounded-xl bg-nanquim/90 border border-terracota/45 px-3 py-2 text-sm text-pergaminho"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label
                      htmlFor="drawer-status-select"
                      className="block text-[11px] font-semibold uppercase tracking-wider text-fogueira/90 mb-1"
                    >
                      Etapa Oficial (7 Etapas)
                    </label>
                    <select
                      id="drawer-status-select"
                      value={detailTask.status}
                      onChange={(e) =>
                        requestStatusTransition(detailTask, e.target.value as TaskStatus)
                      }
                      className="w-full rounded-xl bg-nanquim/90 border border-terracota/45 px-3 py-2 text-xs text-pergaminho"
                    >
                      {TASK_STATUS_COLUMNS.map((col) => (
                        <option key={col.id} value={col.id}>
                          {col.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label
                      htmlFor="drawer-review-select"
                      className="block text-[11px] font-semibold uppercase tracking-wider text-fogueira/90 mb-1"
                    >
                      Tipo de Revisão
                    </label>
                    <select
                      id="drawer-review-select"
                      value={detailTask.reviewType}
                      onChange={(e) =>
                        onUpdateTask({
                          ...detailTask,
                          reviewType: e.target.value as TaskReviewType,
                        })
                      }
                      className="w-full rounded-xl bg-nanquim/90 border border-terracota/45 px-3 py-2 text-xs text-pergaminho"
                    >
                      {(Object.keys(TASK_REVIEW_META) as TaskReviewType[]).map((rev) => (
                        <option key={rev} value={rev}>
                          {TASK_REVIEW_META[rev].label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label
                      htmlFor="drawer-priority-select"
                      className="block text-[11px] font-semibold uppercase tracking-wider text-fogueira/90 mb-1"
                    >
                      Prioridade
                    </label>
                    <select
                      id="drawer-priority-select"
                      value={detailTask.priority}
                      onChange={(e) =>
                        onUpdateTask({
                          ...detailTask,
                          priority: e.target.value as TaskPriority,
                        })
                      }
                      className="w-full rounded-xl bg-nanquim/90 border border-terracota/45 px-3 py-2 text-xs text-pergaminho"
                    >
                      {(Object.keys(TASK_PRIORITY_META) as TaskPriority[]).map((prio) => (
                        <option key={prio} value={prio}>
                          {TASK_PRIORITY_META[prio].label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label
                      htmlFor="drawer-date-input"
                      className="block text-[11px] font-semibold uppercase tracking-wider text-fogueira/90 mb-1"
                    >
                      Data ({getWeekdayFromIsoDate(detailTask.dueDate)})
                    </label>
                    <input
                      id="drawer-date-input"
                      type="date"
                      value={detailTask.dueDate}
                      onChange={(e) => {
                        if (!e.target.value) return;
                        onUpdateTask({
                          ...detailTask,
                          dueDate: e.target.value,
                          day: getWeekdayFromIsoDate(e.target.value),
                        });
                      }}
                      className="w-full rounded-xl bg-nanquim/90 border border-terracota/45 px-3 py-2 text-xs text-pergaminho tabular-nums"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="drawer-category-select"
                      className="block text-[11px] font-semibold uppercase tracking-wider text-fogueira/90 mb-1"
                    >
                      Frente / Categoria
                    </label>
                    <select
                      id="drawer-category-select"
                      value={detailTask.category}
                      onChange={(e) =>
                        onUpdateTask({
                          ...detailTask,
                          category: e.target.value as TaskCategory,
                        })
                      }
                      className="w-full rounded-xl bg-nanquim/90 border border-terracota/45 px-3 py-2 text-xs text-pergaminho"
                    >
                      {TASK_CATEGORIES.map((cat) => (
                        <option key={cat} value={cat}>
                          {cat}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label
                      htmlFor="drawer-assignee-input"
                      className="block text-[11px] font-semibold uppercase tracking-wider text-fogueira/90 mb-1"
                    >
                      Responsável
                    </label>
                    <input
                      id="drawer-assignee-input"
                      type="text"
                      value={detailTask.assignee}
                      onChange={(e) => onUpdateTask({ ...detailTask, assignee: e.target.value })}
                      className="w-full rounded-xl bg-nanquim/90 border border-terracota/45 px-3 py-2 text-xs text-pergaminho"
                    />
                  </div>
                </div>

                {/* Atalhos de reações no Drawer */}
                <div className="space-y-1.5">
                  <span className="block text-[11px] font-semibold uppercase tracking-wider text-fogueira/90">
                    Reações & Atalhos Rápidos
                  </span>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {TASK_REACTION_SHORTCUTS.map((r) => {
                      const active = detailTask.reactions.includes(r.emoji);
                      return (
                        <button
                          key={r.emoji}
                          type="button"
                          aria-pressed={active}
                          title={r.description}
                          onClick={() => handleReactionShortcut(detailTask, r.emoji)}
                          className={`px-2.5 py-2 rounded-xl text-xs font-semibold border transition-all flex items-center justify-center gap-1.5 ${
                            active
                              ? 'bg-fogueira/25 border-fogueira text-pergaminho'
                              : 'bg-nanquim/80 border-terracota/35 text-pergaminho/75 hover:border-fogueira/55'
                          }`}
                        >
                          <span>{r.emoji}</span>
                          <span>{r.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <label className="flex items-center gap-2 rounded-xl bg-nanquim/80 border border-terracota/35 px-3 py-2 cursor-pointer text-xs">
                  <input
                    type="checkbox"
                    checked={detailTask.recurringWeekly}
                    onChange={(e) =>
                      onUpdateTask({
                        ...detailTask,
                        recurringWeekly: e.target.checked,
                      })
                    }
                    className="accent-[#D99B26]"
                  />
                  <span>Recorrência semanal (toda {getWeekdayFromIsoDate(detailTask.dueDate)})</span>
                </label>

                {/* Tags */}
                <div className="space-y-2 pt-1">
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-fogueira/90">
                    <Tag className="w-3.5 h-3.5" />
                    Tags do Card
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {detailTask.tags.map((tag) => (
                      <span
                        key={tag}
                        className="inline-flex items-center gap-1 text-[11px] px-2.5 py-0.5 rounded-full bg-taverna border border-fogueira/45 text-pergaminho"
                      >
                        {tag}
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateTask({
                              ...detailTask,
                              tags: detailTask.tags.filter((t) => t !== tag),
                            })
                          }
                          aria-label={`Remover tag ${tag}`}
                          className="hover:text-fogueira"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </span>
                    ))}
                  </div>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={drawerTagInput}
                      onChange={(e) => setDrawerTagInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleAddTagToDetail(drawerTagInput);
                        }
                      }}
                      placeholder="Nova tag legível (ex.: Compliance)..."
                      className="flex-1 rounded-xl bg-nanquim/90 border border-terracota/40 px-3 py-1.5 text-xs text-pergaminho"
                    />
                    <button
                      type="button"
                      onClick={() => handleAddTagToDetail(drawerTagInput)}
                      className="px-3 py-1.5 rounded-xl text-xs font-semibold bg-taverna hover:bg-terracota text-pergaminho border border-fogueira/35"
                    >
                      + Tag
                    </button>
                  </div>
                </div>
              </div>

              <div className="toca-divider" />

              {/* Observações & Histórico */}
              <div className="space-y-4">
                <h4 className="font-heading text-sm font-bold text-fogueira flex items-center gap-2">
                  <MessageSquare className="w-4 h-4" />
                  Observações & Histórico ({detailTask.observations.length})
                </h4>

                <form onSubmit={handleAddObservation} className="space-y-2">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <input
                      type="text"
                      value={obsAuthor}
                      onChange={(e) => setObsAuthor(e.target.value)}
                      aria-label="Autor da observação"
                      placeholder="Autor (ex.: Mestra Sawa)"
                      className="rounded-xl bg-nanquim/90 border border-terracota/40 px-3 py-1.5 text-xs text-pergaminho"
                    />
                    <span className="sm:col-span-2 text-[11px] text-pergaminho/55 flex items-center">
                      Cada observação registra data/hora e preserva histórico ao ser editada.
                    </span>
                  </div>
                  <textarea
                    rows={2}
                    value={obsDraft}
                    onChange={(e) => setObsDraft(e.target.value)}
                    placeholder="Escreva uma observação, decisão do Conselho ou nota do Teste de Percepção..."
                    aria-label="Texto da nova observação"
                    className="w-full rounded-xl bg-nanquim/90 border border-terracota/45 p-3 text-xs text-pergaminho placeholder:text-pergaminho/40"
                  />
                  <div className="flex justify-end">
                    <button
                      type="submit"
                      disabled={!obsDraft.trim()}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-bold bg-fogueira text-nanquim hover:bg-fogueira/90 disabled:opacity-40 transition-colors"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Registrar observação
                    </button>
                  </div>
                </form>

                {detailTask.observations.length === 0 ? (
                  <p className="text-xs text-pergaminho/50 text-center py-4 rounded-xl bg-nanquim/50 border border-terracota/20">
                    Nenhuma observação registrada neste card ainda.
                  </p>
                ) : (
                  <div className="space-y-3">
                    {detailTask.observations.map((obs) => {
                      const isEditing = editingObsId === obs.id;
                      const historyOpen = Boolean(expandedHistoryIds[obs.id]);
                      const isCriticalObs = obs.text.startsWith('[💥 Falha Crítica]');

                      return (
                        <div
                          key={obs.id}
                          className={`rounded-xl p-3.5 space-y-2 border ${
                            isCriticalObs
                              ? 'bg-urucum/20 border-urucum'
                              : 'bg-nanquim/80 border-terracota/35'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2 text-[11px]">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <strong className="text-fogueira">{obs.author}</strong>
                              <span className="text-pergaminho/55 inline-flex items-center gap-1 tabular-nums">
                                <Clock className="w-3 h-3" />
                                {formatDateTimePtBr(obs.createdAt)}
                              </span>
                              {obs.updatedAt && (
                                <span className="px-1.5 py-0.5 rounded bg-terracota/30 text-pergaminho/90 text-[10px] tabular-nums">
                                  Editado em {formatDateTimePtBr(obs.updatedAt)}
                                </span>
                              )}
                            </div>

                            {!isEditing && (
                              <div className="flex items-center gap-1 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingObsId(obs.id);
                                    setEditingObsText(obs.text);
                                  }}
                                  aria-label="Editar observação"
                                  className="p-1 rounded text-pergaminho/65 hover:text-fogueira hover:bg-taverna"
                                >
                                  <Edit3 className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDeleteObservation(obs.id)}
                                  aria-label="Excluir observação"
                                  className="p-1 rounded text-pergaminho/65 hover:text-pergaminho hover:bg-urucum"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            )}
                          </div>

                          {isEditing ? (
                            <div className="space-y-2">
                              <textarea
                                rows={3}
                                value={editingObsText}
                                onChange={(e) => setEditingObsText(e.target.value)}
                                aria-label="Editar texto da observação"
                                className="w-full rounded-lg bg-taverna-profundo border border-fogueira/60 p-2.5 text-xs text-pergaminho"
                              />
                              <div className="flex justify-end gap-2">
                                <button
                                  type="button"
                                  onClick={() => setEditingObsId(null)}
                                  className="px-2.5 py-1 rounded-lg text-xs bg-nanquim text-pergaminho/75 border border-terracota/35"
                                >
                                  Cancelar
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleSaveEditedObservation(obs.id)}
                                  className="px-3 py-1 rounded-lg text-xs font-bold bg-fogueira text-nanquim"
                                >
                                  Salvar edição
                                </button>
                              </div>
                            </div>
                          ) : (
                            <p className="text-xs text-pergaminho/95 leading-relaxed whitespace-pre-wrap">
                              {obs.text}
                            </p>
                          )}

                          {obs.history.length > 0 && (
                            <div className="pt-1 border-t border-fogueira/15">
                              <button
                                type="button"
                                onClick={() =>
                                  setExpandedHistoryIds((prev) => ({
                                    ...prev,
                                    [obs.id]: !prev[obs.id],
                                  }))
                                }
                                className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-fogueira/90 hover:text-fogueira"
                              >
                                <History className="w-3.5 h-3.5" />
                                {historyOpen
                                  ? 'Ocultar histórico de edições'
                                  : `Ver histórico de edições (${obs.history.length})`}
                              </button>

                              {historyOpen && (
                                <ul className="mt-2 space-y-1.5 pl-3 border-l-2 border-terracota/50">
                                  {obs.history.map((rev, idx) => (
                                    <li key={idx} className="text-[11px] text-pergaminho/70">
                                      <span className="block text-[10px] text-pergaminho/50 tabular-nums">
                                        Versão anterior ({formatDateTimePtBr(rev.editedAt)}):
                                      </span>
                                      <span className="line-through">{rev.text}</span>
                                    </li>
                                  ))}
                                </ul>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>

            <div className="p-4 border-t border-fogueira/20 bg-nanquim/70 flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => {
                  onDeleteTask(detailTask.id);
                  setDetailTaskId(null);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold bg-urucum/25 hover:bg-urucum text-pergaminho border border-urucum transition-colors"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Excluir card
              </button>
              <button
                type="button"
                onClick={() => setDetailTaskId(null)}
                className="px-4 py-2 rounded-xl text-xs font-bold bg-fogueira text-nanquim hover:bg-fogueira/90 transition-colors"
              >
                Concluir visualização
              </button>
            </div>
          </aside>
        </div>
      )}
    </section>
  );
};
