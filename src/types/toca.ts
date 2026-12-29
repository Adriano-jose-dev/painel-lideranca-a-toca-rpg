export type DiscTrait = 'D' | 'I' | 'S' | 'C';

export type OptionLetter = 'A' | 'B' | 'C' | 'D';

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

export type TArea =
  | 'Comunidade & Eventos'
  | 'Portaria & Compliance'
  | 'Mestres'
  | 'Artesãos & Estúdio Toca';

export type TaskCategory = TArea | 'Gestão Geral';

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
 * Inclui campos opcionais `discord_id` e `ticket_id` para integração futura com bot de tickets do Discord.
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
  id: string;
  label: string;
  shortLabel: string;
  description: string;
}

export interface CheckpointCriterion {
  id: string;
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
  checks: {
    allFilled: boolean;
    averageOk: boolean;
    noScoreOne: boolean;
    complianceFour: boolean;
  };
  issues: string[];
}

export interface TAllocation {
  verticalSpecialty: TArea | '';
  horizontalSupport: TArea[];
  notes: string;
}

export type CrossDivergenceSeverity = 'bloqueio' | 'alerta';

export interface CrossDivergence {
  id: string;
  severity: CrossDivergenceSeverity;
  title: string;
  detail: string;
  affectedAreas: TArea[];
}

export type AreaFitStatus = 'recomendado' | 'apto' | 'alerta' | 'bloqueado';

export interface AreaCrossAssessment {
  area: TArea;
  status: AreaFitStatus;
  blocked: boolean;
  selfScore: number;
  realScore: number | null;
  combinedScore: number;
  reasons: string[];
  blockReasons: string[];
}

export interface CrossAnalysisReport {
  hasCheckpoints: boolean;
  evaluatedCycles: CheckpointCycle[];
  overallAverage: number | null;
  minComplianceScore: number | null;
  minTrustScore: number | null;
  scoreOneEvents: Array<{ cycle: CheckpointCycle; criterionLabel: string }>;
  complianceFailures: Array<{ cycle: CheckpointCycle; score: number }>;
  divergences: CrossDivergence[];
  areaAssessments: AreaCrossAssessment[];
  recommendedPrimary: TArea | null;
  recommendedSupport: TArea[];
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
