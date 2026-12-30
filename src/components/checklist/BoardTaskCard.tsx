import React from 'react';
import { ArrowLeft, ArrowRight, MessageSquare, Repeat, User } from 'lucide-react';
import {
  TASK_PRIORITY_META,
  TASK_REACTION_SHORTCUTS,
  TASK_REVIEW_META,
  TASK_STATUS_COLUMNS,
} from '../../data/discQuestions';
import type { TaskCategory, TaskReaction, TaskStatus, WeeklyTask } from '../../types/toca';
import { formatDatePtBr } from '../../utils/tocaLogic';

const CATEGORY_BADGE_STYLES: Record<TaskCategory, string> = {
  'Comunidade & Eventos': 'bg-fogueira/18 text-fogueira border-fogueira/45',
  'Portaria & Compliance': 'bg-urucum/30 text-pergaminho border-urucum',
  Mestres: 'bg-terracota/30 text-pergaminho border-terracota',
  'Artesãos & Estúdio Toca': 'bg-musgo/30 text-pergaminho border-musgo',
  'Gestão Geral': 'bg-nanquim/85 text-pergaminho/90 border-fogueira/35',
};

const STATUS_ORDER: TaskStatus[] = TASK_STATUS_COLUMNS.map((c) => c.id);

interface BoardTaskCardProps {
  task: WeeklyTask;
  onDragStart: (taskId: string) => void;
  onDragEnd: () => void;
  onOpenDetails: (task: WeeklyTask) => void;
  onRequestStatusTransition: (task: WeeklyTask, nextStatus: TaskStatus) => void;
  onReactionShortcut: (task: WeeklyTask, reaction: TaskReaction) => void;
  onStepColumn: (task: WeeklyTask, delta: -1 | 1) => void;
}

/**
 * Card memoizado do Board de 7 Etapas (ARCH-01): evita re-render de todos os cards
 * ao digitar busca, abrir drawer ou editar observações.
 */
export const BoardTaskCard: React.FC<BoardTaskCardProps> = React.memo(
  ({
    task,
    onDragStart,
    onDragEnd,
    onOpenDetails,
    onRequestStatusTransition,
    onReactionShortcut,
    onStepColumn,
  }) => {
    const priorityMeta = TASK_PRIORITY_META[task.priority];
    const reviewMeta = TASK_REVIEW_META[task.reviewType];
    const statusIdx = STATUS_ORDER.indexOf(task.status);

    return (
      <article
        draggable
        onDragStart={(e) => {
          onDragStart(task.id);
          e.dataTransfer.setData('text/plain', task.id);
        }}
        onDragEnd={onDragEnd}
        className={`rounded-xl p-3 bg-nanquim/85 border transition-all space-y-2.5 cursor-grab active:cursor-grabbing ${
          task.status === 'falha_critica'
            ? 'border-urucum/80 hover:border-urucum'
            : task.status === 'missao_cumprida'
            ? 'border-musgo/65 hover:border-fogueira/55'
            : 'border-terracota/35 hover:border-fogueira/65'
        }`}
      >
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

        <button
          type="button"
          onClick={() => onOpenDetails(task)}
          className="text-left w-full group"
        >
          <p
            className={`text-xs font-semibold leading-relaxed group-hover:text-fogueira transition-colors ${
              task.status === 'missao_cumprida' ? 'line-through text-pergaminho/60' : 'text-pergaminho'
            }`}
          >
            {task.title}
          </p>
        </button>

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

        <div>
          <label className="sr-only" htmlFor={`card-status-${task.id}`}>
            Etapa de {task.title}
          </label>
          <select
            id={`card-status-${task.id}`}
            aria-label={`Alterar etapa de "${task.title}"`}
            value={task.status}
            onChange={(e) => onRequestStatusTransition(task, e.target.value as TaskStatus)}
            className="w-full rounded-lg bg-taverna-profundo/90 border border-terracota/40 px-2 py-1 text-[11px] font-semibold text-pergaminho focus:border-fogueira"
          >
            {TASK_STATUS_COLUMNS.map((st) => (
              <option key={st.id} value={st.id}>
                {st.label}
              </option>
            ))}
          </select>
        </div>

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
                onClick={() => onReactionShortcut(task, r.emoji)}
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

        <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-fogueira/15 text-[11px] text-pergaminho/65">
          <div className="flex items-center gap-2 min-w-0">
            <span className="inline-flex items-center gap-1 truncate">
              <User className="w-3 h-3 text-fogueira/80 shrink-0" />
              <span className="truncate">{task.assignee}</span>
            </span>
            <button
              type="button"
              onClick={() => onOpenDetails(task)}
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
              onClick={() => onStepColumn(task, -1)}
              aria-label={`Mover "${task.title}" para etapa anterior`}
              title="Mover para etapa anterior"
              className="p-1 rounded bg-taverna-profundo hover:bg-taverna disabled:opacity-30 text-pergaminho"
            >
              <ArrowLeft className="w-3 h-3" />
            </button>
            <button
              type="button"
              disabled={statusIdx >= STATUS_ORDER.length - 1}
              onClick={() => onStepColumn(task, 1)}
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
  }
);

BoardTaskCard.displayName = 'BoardTaskCard';
