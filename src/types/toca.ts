export type DiscTrait = 'D' | 'I' | 'S' | 'C';

/**
 * Opções oficiais do Questionário DISC Adaptado à Toca (Parte 3.1 do Guia):
 * exibidas exatamente como (D), (I), (S), (C), sem expor o Gabarito da Seção 3.3.
 */
export type OptionLetter = DiscTrait;

export type AgeBracket = '14-17' | '18+';

export type CheckpointCycle = 30 | 60 | 90;

export type Weekday =
  | 'Segunda'
  | 'Terça'
  | 'Quarta'
  | 'Quinta'
  | 'Sexta'
  | 'Sábado'
  | 'Domingo';

/**
 * Os 3 Focos Principais oficiais da Guarda Alta (Guia Parte 2 + Spec Motor em "T").
 */
export type FocusId = 'FOCO_A' | 'FOCO_B' | 'FOCO_C';

export type TArea =
  | 'Foco A — Comunidade, Calls & Eventos'
  | 'Foco B — Portaria, Compliance & Ala <13'
  | 'Foco C — Mestres, Mesas, Artesãos & Estúdio';

export type TaskCategory =
  | 'Comunidade & Eventos'
  | 'Portaria & Compliance'
  | 'Mestres'
  | 'Artesãos & Estúdio Toca'
  | 'Gestão Geral';

export type AppModule = 'disc' | 'team' | 'checklist';

export type MemberSortField = 'date' | 'name' | 'role' | 'ageBracket' | 'average';

export type SortDirection = 'asc' | 'desc';

/**
 * 7 etapas oficiais da Guarda Alta no Board do Módulo C.
 */
export type TaskStatus =
  | 'missao'
  | 'na_mochila'
  | 'em_missao'
  | 'crivo_conselho'
  | 'teste_percepcao'
  | 'falha_critica'
  | 'missao_cumprida';

export type LegacyTaskStatus = 'a_fazer' | 'em_andamento' | 'bloqueado' | 'concluido';

export type TaskReviewType = 'nenhuma' | 'conselho' | 'percepcao' | 'ambas';

export type TaskReaction = '👀' | '🎒' | '⚔️' | '🏁';

export type TaskPriority = 'baixa' | 'media' | 'alta' | 'urgente';

export type CalendarScale = 'day' | 'week' | 'month';

export type ChecklistViewMode = 'calendar' | 'board';

export interface PublicDiscOption {
  letter: OptionLetter;
  text: string;
}

export interface PublicDiscScenario {
  id: number;
  prompt: string;
  options: PublicDiscOption[];
}

export interface DiscOption extends PublicDiscOption {
  trait: DiscTrait;
}

export interface DiscScenario {
  id: number;
  prompt: string;
  options: DiscOption[];
}

export type SubmissionProcessingStatus = 'pending_triage' | 'processed';

export type IngestionProcessingMode = 'triage_queue' | 'supabase_edge_rpc';

/**
 * Payload bruto enviado pelo candidato (rota pública sem login).
 * Contém apenas marcações (D/I/S/C em + e -) + Radar R1..R8 (1..5),
 * sem expor o gabarito interpretativo (Seção 3.3).
 */
export interface RawDiscSubmissionInput {
  candidateInput: string;
  ageBracket: AgeBracket;
  assessmentDate: string;
  batchLabel: string;
  rawAnswers: Record<number, { mais: OptionLetter; menos: OptionLetter }>;
  radar: Record<string, number>;
  source: 'public_link' | 'leadership_form';
  discord_id?: string | null;
  ticket_id?: string | null;
}

export interface PublicDiscSubmissionRecord extends RawDiscSubmissionInput {
  id: string;
  submittedAt: string;
  status: SubmissionProcessingStatus;
  processingMode: IngestionProcessingMode;
  processedAt: string | null;
  processedMemberId: string | null;
}

export interface IngestionReceipt {
  submissionId: string;
  submittedAt: string;
  status: SubmissionProcessingStatus;
  processingMode: IngestionProcessingMode;
  destination: string;
  deliveredToCloud: boolean;
  fallbackUsed: boolean;
  networkError?: string | null;
  portableCode: string | null;
}

export interface LeadershipAuthUser {
  id: string;
  email: string;
  role: string | null;
  isLeadership: boolean;
}

export interface LeadershipAuthSession {
  accessToken: string;
  refreshToken: string;
  expiresAt: number;
  user: LeadershipAuthUser;
}

export interface LeadershipAccessConfig {
  pinEnabled: boolean;
  pinHash: string | null;
  updatedAt: string | null;
}

export interface DiscAnswer {
  mais: OptionLetter | null;
  menos: OptionLetter | null;
}

export interface DiscResult {
  mais: Record<DiscTrait, number>;
  menos: Record<DiscTrait, number>;
  saldo: Record<DiscTrait, number>;
  percent: Record<DiscTrait, number>;
  predominant: DiscTrait;
  secondary: DiscTrait;
}

export interface RadarItem {
  id: 'r1' | 'r2' | 'r3' | 'r4' | 'r5' | 'r6' | 'r7' | 'r8';
  code: string;
  label: string;
  shortLabel: string;
  description: string;
}

export interface CheckpointCriterion {
  id: 'c1' | 'c2' | 'c3' | 'c4' | 'c5';
  code: string;
  label: string;
  description: string;
  isCompliance?: boolean;
}

export interface CheckpointEntry {
  scores: Record<string, number | null>;
  notes: string;
  updatedAt: string | null;
}

export interface CheckpointEvaluation {
  filledCount: number;
  totalCriteria: number;
  complete: boolean;
  average: number | null;
  complianceScore: number | null;
  hasScoreOne: boolean;
  approved: boolean;
  status: 'pendente' | 'aprovado' | 'atencao';
  decisionTier: 'pendente' | 'apto' | 'meta_smart_30d' | 'encerrar';
  checks: {
    allFilled: boolean;
    averageOk: boolean;
    noScoreOne: boolean;
    complianceFour: boolean;
  };
  issues: string[];
}

export interface TAllocation {
  verticalSpecialty: FocusId | '';
  horizontalSupport: FocusId[];
  useManualOverride?: boolean;
  notes: string;
}

/* ============================================================================
 * SPEC TÉCNICA: Motor Dinâmico de Cruzamento DISC × Checkpoints (Perfil em "T")
 * ============================================================================ */

export type DynamicStage = 'DIA_1' | 'CP30' | 'CP60' | 'CP90';

export type PillarAlignmentStatus =
  | 'HIPOTESE_INICIAL'
  | 'CONVERGENTE'
  | 'DESCOBERTA_PRATICA'
  | 'DISTANCIAMENTO_NEGATIVO'
  | 'BAIXA_AFINIDADE';

export type HorizontalCoverageStatus =
  | 'LIBERADO'
  | 'EM_DESENVOLVIMENTO'
  | 'RESTRITO'
  | 'BLOQUEADO';

export interface PillarCrossResult {
  focusId: FocusId;
  title: string;
  shortTitle: string;
  description: string;
  score_teorico: number;
  score_pratico: number | null;
  score_final: number;
  delta: number | null;
  alinhamento: PillarAlignmentStatus;
  status_horizontal: HorizontalCoverageStatus;
  motivo_bloqueio: string | null;
  blockedForVertical: boolean;
  reasons: string[];
}

export type CrossDivergenceSeverity = 'bloqueio' | 'alerta';

export interface CrossDivergence {
  id: string;
  severity: CrossDivergenceSeverity;
  title: string;
  detail: string;
  affectedFocusIds: FocusId[];
}

export interface CrossAnalysisReport {
  estagio_atual: DynamicStage;
  weights: { theoretical: number; practical: number };
  hipotese_inicial_dia1: FocusId;
  linha_vertical_recomendada: FocusId | null;
  linha_vertical_label: string;
  houve_mudanca_de_rota: boolean;
  mensagem_mudanca: string | null;
  pilares: Record<FocusId, PillarCrossResult>;
  orderedPillars: PillarCrossResult[];
  hasCheckpoints: boolean;
  evaluatedCycles: CheckpointCycle[];
  overallAverage: number | null;
  latestCheckpointScores: Record<'c1' | 'c2' | 'c3' | 'c4' | 'c5', number | null>;
  scoreOneEvents: Array<{ cycle: CheckpointCycle; criterionLabel: string }>;
  complianceFailures: Array<{ cycle: CheckpointCycle; score: number }>;
  divergences: CrossDivergence[];
  summaryReason: string;
  currentSelectionConflict: string | null;
}

export interface TeamMember {
  id: string;
  name: string;
  discordNick: string;
  discord_id?: string | null;
  ticket_id?: string | null;
  ageBracket: AgeBracket;
  currentRole: string;
  entryDate: string;
  assessmentDate: string;
  disc: DiscResult;
  radar: Record<string, number>;
  checkpoints: Record<CheckpointCycle, CheckpointEntry>;
  tAllocation: TAllocation;
  submissionSource?: 'lideranca' | 'link_compartilhado' | 'seed';
  batchLabel?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface TaskObservationHistoryItem {
  text: string;
  editedAt: string;
}

export interface TaskObservation {
  id: string;
  text: string;
  author: string;
  createdAt: string;
  updatedAt: string | null;
  history: TaskObservationHistoryItem[];
}

export interface WeeklyTask {
  id: string;
  title: string;
  day: Weekday;
  dueDate: string;
  category: TaskCategory;
  recurringWeekly: boolean;
  completed: boolean;
  completedDates: string[];
  status: TaskStatus;
  reviewType: TaskReviewType;
  reactions: TaskReaction[];
  priority: TaskPriority;
  assignee: string;
  tags: string[];
  observations: TaskObservation[];
  createdAt: string;
  updatedAt: string;
}

export interface PersistedAppState {
  schemaVersion: number;
  members: TeamMember[];
  tasks: WeeklyTask[];
  updatedAt: string;
}
