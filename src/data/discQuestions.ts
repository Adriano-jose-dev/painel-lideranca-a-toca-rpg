import type {
  CheckpointCriterion,
  CheckpointCycle,
  DiscScenario,
  FocusId,
  TaskCategory,
  TaskPriority,
  TaskReaction,
  TaskReviewType,
  TaskStatus,
  Weekday,
} from '../types/toca.ts';
import {
  DISC_TRAITS,
  DISC_TRAIT_META,
  buildScoredDiscScenarios,
} from './discScoringKey.ts';
import {
  PUBLIC_DISC_SCENARIOS,
  PUBLIC_RADAR_ITEMS,
  RADAR_SCALE_LABELS,
} from './publicDiscForm.ts';

export {
  DISC_TRAITS,
  DISC_TRAIT_META,
  PUBLIC_DISC_SCENARIOS,
  RADAR_SCALE_LABELS,
};

export const DISC_SCENARIOS: DiscScenario[] = buildScoredDiscScenarios();

export const RADAR_ITEMS = PUBLIC_RADAR_ITEMS;

export const CHECKPOINT_CYCLES: CheckpointCycle[] = [30, 60, 90];

/**
 * 5 Critérios Oficiais da Ficha de Avaliação Mensal (docs/guia + Spec Motor em "T").
 */
export const CHECKPOINT_CRITERIA: CheckpointCriterion[] = [
  {
    id: 'c1',
    code: 'C1',
    label: 'Constância e Confiabilidade',
    description: 'Cumpriu o combinado semanal, avisou imprevistos e manteve cadência confiável?',
  },
  {
    id: 'c2',
    code: 'C2',
    label: 'Proatividade e Presença',
    description: 'Presença na comunidade, calls, redes, conversão diária e ciência nos avisos.',
  },
  {
    id: 'c3',
    code: 'C3',
    label: 'Alinhamento e Zero Ego',
    description: 'Respeitou o fluxo oficial sem processos paralelos e aceitou feedbacks com maturidade?',
  },
  {
    id: 'c4',
    code: 'C4',
    label: 'Domínio Técnico do Nível',
    description: 'Execução técnica em portaria, estrutura de mesas, atendimento a artesãos e banners.',
  },
  {
    id: 'c5',
    code: 'C5',
    label: 'Segurança e Compliance',
    description: 'Trava Crítica: sigilo, rigor etário (14–17 / 18+ / ala <13) — peso máximo Níveis 2–4 (obrigatório nota 4).',
    isCompliance: true,
  },
];

/**
 * Os 3 Pilares Oficiais da Guarda Alta (Guia Parte 2 + Spec Motor em "T").
 */
export const FOCUS_IDS: FocusId[] = ['FOCO_A', 'FOCO_B', 'FOCO_C'];

export const FOCUS_META: Record<
  FocusId,
  {
    id: FocusId;
    title: string;
    shortTitle: string;
    description: string;
    theoreticalFormula: string;
    practicalFormula: string;
  }
> = {
  FOCO_A: {
    id: 'FOCO_A',
    title: 'Foco A — Comunidade, Calls & Eventos',
    shortTitle: 'Comunidade & Eventos',
    description:
      'Puxa Acampamento, calls, coleta de sugestões pro sorteio de domingo, conversão e acolhimento de Batedores.',
    theoreticalFormula: '50% média(I, S) + 50% média(R1, R2, R7)',
    practicalFormula: '60% C2 + 25% C1 + 15% C3',
  },
  FOCO_B: {
    id: 'FOCO_B',
    title: 'Foco B — Portaria, Compliance & Ala <13',
    shortTitle: 'Portaria & Compliance',
    description:
      'Lidera fila de tickets, auditoria de logs de validação, proteção da Clareira (<13) e orientação de Atalaias/Sentinelas.',
    theoreticalFormula: '50% média(C, S) + 50% média(R3, R8)',
    practicalFormula: '60% C5 + 25% C1 + 15% C4',
  },
  FOCO_C: {
    id: 'FOCO_C',
    title: 'Foco C — Mestres, Mesas, Artesãos & Estúdio',
    shortTitle: 'Mestres & Estúdio Toca',
    description:
      'Cria categorias/cargos de novas mesas, tria artesãos afiliados, produz banners no Estúdio Toca e destrava o Kanban da Guarda.',
    theoreticalFormula: '50% média(D, C) + 50% média(R4, R5, R6)',
    practicalFormula: '60% C4 + 25% C3 + 15% C1',
  },
};

export const TASK_CATEGORIES: TaskCategory[] = [
  'Comunidade & Eventos',
  'Portaria & Compliance',
  'Mestres',
  'Artesãos & Estúdio Toca',
  'Gestão Geral',
];

export const WEEKDAYS: Weekday[] = [
  'Segunda',
  'Terça',
  'Quarta',
  'Quinta',
  'Sexta',
  'Sábado',
  'Domingo',
];

export const MONTH_NAMES_PT: string[] = [
  'Janeiro',
  'Fevereiro',
  'Março',
  'Abril',
  'Maio',
  'Junho',
  'Julho',
  'Agosto',
  'Setembro',
  'Outubro',
  'Novembro',
  'Dezembro',
];

export const TASK_STATUS_COLUMNS: Array<{
  id: TaskStatus;
  icon: string;
  label: string;
  shortLabel: string;
  description: string;
  accentClass: string;
  badgeClass: string;
}> = [
  {
    id: 'missao',
    icon: '📜',
    label: '📜 Missão',
    shortLabel: '📜 Missão',
    description: 'Nova demanda registrada no quadro da Guarda',
    accentClass: 'border-terracota/55 text-pergaminho',
    badgeClass: 'bg-nanquim/85 text-pergaminho border-terracota/50',
  },
  {
    id: 'na_mochila',
    icon: '🎒',
    label: '🎒 Na Mochila',
    shortLabel: '🎒 Na Mochila',
    description: 'Assumida e preparada para execução',
    accentClass: 'border-terracota text-pergaminho',
    badgeClass: 'bg-terracota/25 text-pergaminho border-terracota/70',
  },
  {
    id: 'em_missao',
    icon: '⚔️',
    label: '⚔️ Em Missão',
    shortLabel: '⚔️ Em Missão',
    description: 'Em andamento pela Guarda Alta ou Liderança',
    accentClass: 'border-fogueira/75 text-fogueira',
    badgeClass: 'bg-fogueira/18 text-fogueira border-fogueira/55',
  },
  {
    id: 'crivo_conselho',
    icon: '👑',
    label: '👑 Crivo do Conselho',
    shortLabel: '👑 Conselho',
    description: 'Aguardando revisão ou decisão da Liderança',
    accentClass: 'border-fogueira text-fogueira',
    badgeClass: 'bg-fogueira/25 text-fogueira border-fogueira',
  },
  {
    id: 'teste_percepcao',
    icon: '👁️',
    label: '👁️ Teste de Percepção',
    shortLabel: '👁️ Percepção',
    description: 'Em checagem de detalhes, compliance ou qualidade',
    accentClass: 'border-terracota/80 text-fogueira',
    badgeClass: 'bg-taverna text-fogueira border-fogueira/50',
  },
  {
    id: 'falha_critica',
    icon: '💥',
    label: '💥 Falha Crítica',
    shortLabel: '💥 Falha Crítica',
    description: 'Bloqueada ou reprovada — exige motivo registrado',
    accentClass: 'border-urucum text-pergaminho',
    badgeClass: 'bg-urucum/45 text-pergaminho border-urucum',
  },
  {
    id: 'missao_cumprida',
    icon: '🏆',
    label: '🏆 Missão Cumprida',
    shortLabel: '🏆 Cumprida',
    description: 'Concluída e entregue dentro do padrão da Toca',
    accentClass: 'border-musgo text-pergaminho',
    badgeClass: 'bg-musgo/35 text-pergaminho border-musgo',
  },
];

export const TASK_REVIEW_META: Record<
  TaskReviewType,
  { label: string; shortLabel: string; badgeClass: string }
> = {
  nenhuma: {
    label: 'Sem revisão obrigatória',
    shortLabel: 'Sem revisão',
    badgeClass: 'bg-nanquim/75 text-pergaminho/65 border-terracota/25',
  },
  conselho: {
    label: 'Crivo do Conselho',
    shortLabel: '👑 Conselho',
    badgeClass: 'bg-fogueira/18 text-fogueira border-fogueira/55',
  },
  percepcao: {
    label: 'Teste de Percepção',
    shortLabel: '👁️ Percepção',
    badgeClass: 'bg-terracota/30 text-pergaminho border-terracota/70',
  },
  ambas: {
    label: 'Conselho + Percepção',
    shortLabel: '👑+👁️ Ambas',
    badgeClass: 'bg-urucum/30 text-fogueira border-fogueira/65',
  },
};

export const TASK_REACTION_SHORTCUTS: Array<{
  emoji: TaskReaction;
  label: string;
  description: string;
}> = [
  {
    emoji: '👀',
    label: 'Ciência',
    description: 'Confirmar ciência/leitura da missão',
  },
  {
    emoji: '🎒',
    label: 'Na Mochila',
    description: 'Atalho: marcar 🎒 e mover para Na Mochila',
  },
  {
    emoji: '⚔️',
    label: 'Em Missão',
    description: 'Atalho: marcar ⚔️ e mover para Em Missão',
  },
  {
    emoji: '🏁',
    label: 'Finalizar / Revisar',
    description: 'Atalho: marcar 🏁 e enviar para revisão configurada ou Missão Cumprida',
  },
];

export const TASK_PRIORITY_META: Record<
  TaskPriority,
  { label: string; badgeClass: string }
> = {
  baixa: {
    label: 'Baixa',
    badgeClass: 'bg-nanquim/80 text-pergaminho/75 border-terracota/30',
  },
  media: {
    label: 'Média',
    badgeClass: 'bg-terracota/25 text-pergaminho border-terracota/60',
  },
  alta: {
    label: 'Alta',
    badgeClass: 'bg-fogueira/20 text-fogueira border-fogueira/65',
  },
  urgente: {
    label: 'Urgente',
    badgeClass: 'bg-urucum/40 text-pergaminho border-urucum',
  },
};

export const SUGGESTED_TASK_TAGS: string[] = [
  'Guarda Alta',
  'Portaria',
  'Compliance',
  'Domingo',
  'Sorteio',
  'Mestres',
  'Estúdio Toca',
  'Eventos',
  'Checkpoints',
];
