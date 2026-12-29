import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownWideNarrow,
  ArrowUpNarrowWide,
  Award,
  Ban,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Compass,
  Edit3,
  GitBranch,
  Inbox,
  Lock,
  Plus,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Trash2,
  UserCircle2,
  X,
} from 'lucide-react';
import {
  CHECKPOINT_CRITERIA,
  CHECKPOINT_CYCLES,
  DISC_TRAITS,
  DISC_TRAIT_META,
  RADAR_ITEMS,
  T_AREAS,
  T_AREA_DESCRIPTIONS,
} from '../data/discQuestions';
import type {
  AgeBracket,
  CheckpointCycle,
  MemberSortField,
  PublicDiscSubmissionRecord,
  SortDirection,
  TArea,
  TeamMember,
} from '../types/toca';
import {
  analyzeMemberCrossReference,
  evaluateCheckpoint,
  filterAndSortMembers,
  formatDatePtBr,
  formatDateTimePtBr,
  formatDecimalPtBr,
  formatDiscordNickDisplay,
  getLatestFilledCheckpointSummary,
  getMemberOverallCheckpointAverage,
  getTodayIsoDate,
  getTopRadarItems,
} from '../utils/tocaLogic';
import { RadarChartSvg } from './RadarChartSvg';

type MemberTab = 'disc' | 'checkpoints' | 'allocation';

interface TeamFolderProps {
  members: TeamMember[];
  selectedMemberId: string | null;
  pendingSubmissions: PublicDiscSubmissionRecord[];
  onRefreshQueue: () => void;
  onProcessSubmission: (submissionId: string, mode?: 'isolate' | 'upsert') => void;
  onProcessAllSubmissions: (mode?: 'isolate' | 'upsert') => void;
  onDiscardSubmission: (submissionId: string) => void;
  onSelectMember: (memberId: string) => void;
  onUpdateMember: (updated: TeamMember) => void;
  onDeleteMember: (memberId: string) => void;
  onGoToDiscForm: () => void;
}

const SCORE_LABELS: Record<number, string> = {
  1: 'Abaixo',
  2: 'Em desenv.',
  3: 'Atende',
  4: 'Supera',
};

const SORT_OPTIONS: Array<{ value: MemberSortField; label: string }> = [
  { value: 'date', label: 'Data' },
  { value: 'name', label: 'Nome / Nick' },
  { value: 'role', label: 'Cargo' },
  { value: 'ageBracket', label: 'Faixa (14–17 / 18+)' },
  { value: 'average', label: 'Média (Checkpoints)' },
];

export const TeamFolder: React.FC<TeamFolderProps> = ({
  members,
  selectedMemberId,
  pendingSubmissions,
  onRefreshQueue,
  onProcessSubmission,
  onProcessAllSubmissions,
  onDiscardSubmission,
  onSelectMember,
  onUpdateMember,
  onDeleteMember,
  onGoToDiscForm,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [ageFilter, setAgeFilter] = useState<'all' | AgeBracket>('all');
  const [sortBy, setSortBy] = useState<MemberSortField>('date');
  const [sortDirection, setSortDirection] = useState<SortDirection>('desc');

  const [activeTab, setActiveTab] = useState<MemberTab>('disc');
  const [activeCycle, setActiveCycle] = useState<CheckpointCycle>(30);
  const [isEditingHeader, setIsEditingHeader] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const [editName, setEditName] = useState('');
  const [editNick, setEditNick] = useState('');
  const [editDiscordId, setEditDiscordId] = useState('');
  const [editTicketId, setEditTicketId] = useState('');
  const [editAge, setEditAge] = useState<AgeBracket>('18+');
  const [editRole, setEditRole] = useState('');
  const [editEntryDate, setEditEntryDate] = useState('');

  const filteredMembers = useMemo(
    () =>
      filterAndSortMembers(members, {
        query: searchQuery,
        ageFilter,
        sortBy,
        sortDirection,
      }),
    [members, searchQuery, ageFilter, sortBy, sortDirection]
  );

  const activeMember = useMemo(() => {
    if (selectedMemberId) {
      const found = members.find((m) => m.id === selectedMemberId);
      if (found) return found;
    }
    return filteredMembers[0] ?? members[0] ?? null;
  }, [members, filteredMembers, selectedMemberId]);

  useEffect(() => {
    setIsEditingHeader(false);
    setConfirmDelete(false);
    if (!activeMember) return;
    const latest = getLatestFilledCheckpointSummary(activeMember);
    setActiveCycle(latest.cycle ?? 30);
  }, [activeMember?.id]);

  const crossReport = useMemo(
    () => (activeMember ? analyzeMemberCrossReference(activeMember) : null),
    [activeMember]
  );

  const startHeaderEdit = () => {
    if (!activeMember) return;
    setEditName(activeMember.name);
    setEditNick(activeMember.discordNick);
    setEditDiscordId(activeMember.discord_id ?? '');
    setEditTicketId(activeMember.ticket_id ?? '');
    setEditAge(activeMember.ageBracket);
    setEditRole(activeMember.currentRole);
    setEditEntryDate(activeMember.entryDate);
    setIsEditingHeader(true);
    setConfirmDelete(false);
  };

  const saveHeaderEdit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeMember || !editName.trim()) return;
    onUpdateMember({
      ...activeMember,
      name: editName.trim(),
      discordNick: formatDiscordNickDisplay(editNick) || activeMember.discordNick,
      discord_id: editDiscordId.trim() || null,
      ticket_id: editTicketId.trim() || null,
      ageBracket: editAge,
      currentRole: editRole.trim() || activeMember.currentRole,
      entryDate: editEntryDate || activeMember.entryDate,
    });
    setIsEditingHeader(false);
  };

  const handleSetCheckpointScore = (criterionId: string, score: number) => {
    if (!activeMember) return;
    const currentEntry = activeMember.checkpoints[activeCycle];
    const nextScore = currentEntry.scores[criterionId] === score ? null : score;

    onUpdateMember({
      ...activeMember,
      checkpoints: {
        ...activeMember.checkpoints,
        [activeCycle]: {
          ...currentEntry,
          scores: {
            ...currentEntry.scores,
            [criterionId]: nextScore,
          },
          updatedAt: getTodayIsoDate(),
        },
      },
    });
  };

  const handleSetCheckpointNotes = (notes: string) => {
    if (!activeMember) return;
    const currentEntry = activeMember.checkpoints[activeCycle];
    onUpdateMember({
      ...activeMember,
      checkpoints: {
        ...activeMember.checkpoints,
        [activeCycle]: {
          ...currentEntry,
          notes,
          updatedAt: getTodayIsoDate(),
        },
      },
    });
  };

  const handleSetVerticalSpecialty = (area: TArea, isBlocked: boolean) => {
    if (!activeMember) return;
    const isCurrentlySelected = activeMember.tAllocation.verticalSpecialty === area;
    // Bloqueia selecionar uma área impedida pelo cruzamento; permite apenas desmarcar caso já estivesse marcada
    if (isBlocked && !isCurrentlySelected) return;

    const nextVertical = isCurrentlySelected ? '' : area;
    const nextHorizontal = activeMember.tAllocation.horizontalSupport.filter(
      (item) => item !== nextVertical
    );
    onUpdateMember({
      ...activeMember,
      tAllocation: {
        ...activeMember.tAllocation,
        verticalSpecialty: nextVertical,
        horizontalSupport: nextHorizontal,
      },
    });
  };

  const handleApplyRecommendation = () => {
    if (!activeMember || !crossReport || !crossReport.recommendedPrimary) return;
    onUpdateMember({
      ...activeMember,
      tAllocation: {
        ...activeMember.tAllocation,
        verticalSpecialty: crossReport.recommendedPrimary,
        horizontalSupport: crossReport.recommendedSupport,
      },
    });
  };

  const handleClearBlockedVertical = () => {
    if (!activeMember) return;
    onUpdateMember({
      ...activeMember,
      tAllocation: {
        ...activeMember.tAllocation,
        verticalSpecialty: '',
      },
    });
  };

  const handleToggleHorizontalSupport = (area: TArea) => {
    if (!activeMember) return;
    if (activeMember.tAllocation.verticalSpecialty === area) return;
    const exists = activeMember.tAllocation.horizontalSupport.includes(area);
    const nextHorizontal = exists
      ? activeMember.tAllocation.horizontalSupport.filter((item) => item !== area)
      : [...activeMember.tAllocation.horizontalSupport, area];

    onUpdateMember({
      ...activeMember,
      tAllocation: {
        ...activeMember.tAllocation,
        horizontalSupport: nextHorizontal,
      },
    });
  };

  const handleSetAllocationNotes = (notes: string) => {
    if (!activeMember) return;
    onUpdateMember({
      ...activeMember,
      tAllocation: {
        ...activeMember.tAllocation,
        notes,
      },
    });
  };

  if (members.length === 0 && pendingSubmissions.length === 0) {
    return (
      <div className="toca-card rounded-2xl p-10 text-center space-y-4">
        <UserCircle2 className="w-12 h-12 mx-auto text-fogueira/70" />
        <h2 className="font-heading text-xl font-bold text-fogueira">
          Nenhuma ficha cadastrada na Pasta da Equipe
        </h2>
        <p className="text-sm text-pergaminho/75 max-w-md mx-auto">
          Envie o Formulário DISC + Radar (Módulo A) para criar a primeira ficha da Guarda Alta ou
          restaure os dados iniciais na barra lateral.
        </p>
        <button
          type="button"
          onClick={onGoToDiscForm}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold bg-urucum hover:bg-terracota text-pergaminho shadow-brasa transition-colors"
        >
          <Plus className="w-4 h-4" />
          Preencher DISC + Radar
        </button>
      </div>
    );
  }

  const activeTop3 = activeMember ? getTopRadarItems(activeMember.radar, 3) : [];
  const activeCheckpointEntry = activeMember ? activeMember.checkpoints[activeCycle] : null;
  const activeCheckpointEval = activeCheckpointEntry
    ? evaluateCheckpoint(activeCheckpointEntry)
    : null;

  const hasMinorInPortaria =
    activeMember?.ageBracket === '14-17' &&
    (activeMember.tAllocation.verticalSpecialty === 'Portaria & Compliance' ||
      activeMember.tAllocation.horizontalSupport.includes('Portaria & Compliance'));

  return (
    <div className="space-y-5">
      {/* Fila de Triagem de Submissões Anônimas Recebidas (payload bruto sem cálculo no cliente) */}
      <div className="toca-card rounded-2xl p-4 md:p-5 space-y-3 border-fogueira/40">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <span className="p-2 rounded-xl bg-fogueira/15 border border-fogueira/40 text-fogueira shrink-0">
              <Inbox className="w-4 h-4" />
            </span>
            <div>
              <h2 className="font-heading text-sm font-bold text-fogueira flex items-center gap-2">
                Fila de Triagem da Liderança (Ingestão Anônima)
                <span className="text-[11px] font-sans font-bold px-2 py-0.5 rounded-full bg-nanquim/90 border border-fogueira/45 text-pergaminho tabular-nums">
                  {pendingSubmissions.length} pendente(s)
                </span>
              </h2>
              <p className="text-xs text-pergaminho/75 mt-0.5">
                Respostas brutas (A–D + Radar) recebidas pelo link público <code>?modo=candidato</code>{' '}
                sem gabarito no cliente. Apure aqui para gerar fichas isoladas na Pasta.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onRefreshQueue}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold bg-nanquim/80 hover:bg-taverna text-pergaminho border border-terracota/40 transition-colors"
            >
              <RefreshCw className="w-3.5 h-3.5 text-fogueira" />
              Verificar fila
            </button>
            {pendingSubmissions.length > 0 && (
              <button
                type="button"
                onClick={() => onProcessAllSubmissions('isolate')}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-bold bg-urucum hover:bg-terracota text-pergaminho shadow-brasa transition-colors"
              >
                <Check className="w-3.5 h-3.5" />
                Apurar todas ({pendingSubmissions.length}) na Pasta
              </button>
            )}
          </div>
        </div>

        {pendingSubmissions.length > 0 && (
          <div className="space-y-2 pt-1">
            {pendingSubmissions.map((item) => (
              <div
                key={item.id}
                className="rounded-xl bg-nanquim/80 border border-fogueira/35 p-3 flex flex-col md:flex-row md:items-center justify-between gap-3"
              >
                <div className="space-y-0.5 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-semibold text-pergaminho">
                      {item.candidateInput}
                    </span>
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-taverna border border-fogueira/40 text-fogueira tabular-nums">
                      Faixa {item.ageBracket}
                    </span>
                    {item.batchLabel && (
                      <span className="text-[10px] px-2 py-0.5 rounded-full bg-terracota/25 border border-terracota/50 text-pergaminho/90">
                        {item.batchLabel}
                      </span>
                    )}
                    {item.ticket_id && (
                      <span className="text-[10px] px-2 py-0.5 rounded-full bg-nanquim border border-fogueira/35 text-fogueira tabular-nums">
                        Ticket: {item.ticket_id}
                      </span>
                    )}
                    {item.discord_id && (
                      <span className="text-[10px] px-2 py-0.5 rounded-full bg-nanquim border border-terracota/35 text-pergaminho/75 tabular-nums">
                        Discord ID: {item.discord_id}
                      </span>
                    )}
                    <span className="text-[10px] px-2 py-0.5 rounded-full bg-nanquim border border-terracota/35 text-pergaminho/70">
                      Payload bruto A–D · Sem DISC calculado
                    </span>
                  </div>
                  <p className="text-[11px] text-pergaminho/60 tabular-nums">
                    Protocolo {item.id} · Recebido em {formatDateTimePtBr(item.submittedAt)} · Data
                    do formulário: {formatDatePtBr(item.assessmentDate)}
                  </p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => onProcessSubmission(item.id, 'isolate')}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold bg-fogueira text-nanquim hover:bg-fogueira/90 transition-colors"
                  >
                    <Check className="w-3.5 h-3.5" />
                    Apurar e criar ficha isolada
                  </button>
                  <button
                    type="button"
                    onClick={() => onDiscardSubmission(item.id)}
                    aria-label={`Descartar submissão de ${item.candidateInput}`}
                    className="p-1.5 rounded-lg bg-nanquim hover:bg-urucum text-pergaminho/75 hover:text-pergaminho border border-urucum/50 transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <section className="grid grid-cols-1 lg:grid-cols-[330px_1fr] gap-6 items-start">
      {/* Lista lateral de integrantes com busca, filtro de faixa e ordenação */}
      <div className="toca-card rounded-2xl p-4 space-y-3 lg:sticky lg:top-6">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-heading text-sm font-bold uppercase tracking-wider text-fogueira tabular-nums">
            Integrantes ({filteredMembers.length}/{members.length})
          </h2>
          <button
            type="button"
            onClick={onGoToDiscForm}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold bg-urucum hover:bg-terracota text-pergaminho transition-colors"
          >
            <Plus className="w-3.5 h-3.5" />
            Novo DISC
          </button>
        </div>

        {/* Busca */}
        <div className="relative">
          <Search className="w-4 h-4 text-pergaminho/50 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Buscar nome, @nick, cargo ou turma..."
            aria-label="Buscar integrante por nome, nick no Discord, cargo ou turma"
            className="w-full rounded-xl bg-nanquim/85 border border-terracota/40 pl-9 pr-3 py-2 text-xs text-pergaminho placeholder:text-pergaminho/45 focus:border-fogueira"
          />
        </div>

        {/* BUG-02: Ordenação (data, nome/nick, cargo, faixa 14-17/18+, média) + Filtro de faixa */}
        <div className="space-y-2 rounded-xl bg-nanquim/55 border border-terracota/25 p-2.5">
          <div className="flex items-center gap-1.5">
            <label htmlFor="member-sort-select" className="sr-only">
              Ordenar fichas por
            </label>
            <select
              id="member-sort-select"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as MemberSortField)}
              aria-label="Ordenar fichas por"
              className="flex-1 min-w-0 rounded-lg bg-nanquim/90 border border-terracota/40 px-2.5 py-1.5 text-[11px] text-pergaminho"
            >
              {SORT_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  Ordenar: {opt.label}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={() => setSortDirection((d) => (d === 'asc' ? 'desc' : 'asc'))}
              title={sortDirection === 'asc' ? 'Ordem crescente' : 'Ordem decrescente'}
              aria-label={`Alternar direção da ordenação (atual: ${
                sortDirection === 'asc' ? 'crescente' : 'decrescente'
              })`}
              className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-nanquim/90 border border-fogueira/40 text-[11px] font-semibold text-fogueira hover:bg-taverna transition-colors"
            >
              {sortDirection === 'asc' ? (
                <>
                  <ArrowUpNarrowWide className="w-3.5 h-3.5" />
                  Asc
                </>
              ) : (
                <>
                  <ArrowDownWideNarrow className="w-3.5 h-3.5" />
                  Desc
                </>
              )}
            </button>
          </div>

          <div className="grid grid-cols-3 gap-1">
            {(
              [
                { id: 'all', label: 'Todas faixas' },
                { id: '18+', label: '18+' },
                { id: '14-17', label: '14-17' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                aria-pressed={ageFilter === opt.id}
                onClick={() => setAgeFilter(opt.id)}
                className={`py-1 px-1.5 rounded-lg text-[10px] font-semibold border transition-colors tabular-nums ${
                  ageFilter === opt.id
                    ? 'bg-fogueira text-nanquim border-fogueira'
                    : 'bg-nanquim/80 text-pergaminho/75 border-terracota/30 hover:border-fogueira/50'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-2 max-h-[56vh] overflow-y-auto pr-0.5">
          {filteredMembers.length === 0 ? (
            <p className="text-xs text-pergaminho/60 text-center py-6">
              Nenhum integrante encontrado para os filtros aplicados.
            </p>
          ) : (
            filteredMembers.map((member) => {
              const isSelected = activeMember?.id === member.id;
              const latest = getLatestFilledCheckpointSummary(member);
              const overallAvg = getMemberOverallCheckpointAverage(member);

              return (
                <button
                  key={member.id}
                  type="button"
                  onClick={() => onSelectMember(member.id)}
                  className={`w-full text-left rounded-xl p-3 border transition-all space-y-1.5 ${
                    isSelected
                      ? 'bg-taverna border-fogueira/75 shadow-fogueira'
                      : 'bg-nanquim/65 border-terracota/25 hover:bg-taverna/55 hover:border-terracota/60'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-pergaminho truncate">
                        {member.name}
                      </p>
                      <p className="text-xs text-fogueira/90 truncate">{member.discordNick}</p>
                    </div>
                    <span className="shrink-0 text-[11px] font-extrabold px-2 py-0.5 rounded-md bg-nanquim/90 border border-fogueira/45 text-fogueira">
                      {member.disc.predominant}
                    </span>
                  </div>

                  <div className="flex items-center justify-between gap-2 text-[11px] text-pergaminho/75">
                    <span className="truncate">{member.currentRole}</span>
                    <span className="shrink-0 text-[10px] text-pergaminho/55 tabular-nums">
                      {formatDatePtBr(member.assessmentDate)}
                    </span>
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-0.5">
                    <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-nanquim/80 border border-terracota/35 text-pergaminho/80 tabular-nums">
                      {member.ageBracket}
                    </span>
                    {latest.cycle && latest.evaluation ? (
                      <span
                        className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border tabular-nums ${
                          latest.evaluation.approved
                            ? 'bg-musgo/30 border-musgo text-pergaminho'
                            : 'bg-urucum/35 border-urucum text-pergaminho'
                        }`}
                      >
                        Dia {latest.cycle} ·{' '}
                        {overallAvg !== null ? formatDecimalPtBr(overallAvg) : '—'} ·{' '}
                        {latest.evaluation.approved ? 'Aprovado' : 'Alerta'}
                      </span>
                    ) : (
                      <span className="text-[10px] text-pergaminho/50">Sem checkpoint</span>
                    )}
                  </div>
                </button>
              );
            })
          )}
        </div>
      </div>

      {/* Ficha detalhada do integrante */}
      {activeMember && crossReport && (
        <div className="space-y-5 min-w-0">
          {/* Cabeçalho da Ficha */}
          <div className="toca-card rounded-2xl p-5 md:p-6">
            {!isEditingHeader ? (
              <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
                <div className="space-y-2 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="font-heading text-xl md:text-2xl font-extrabold text-fogueira">
                      {activeMember.name}
                    </h2>
                    <span className="text-xs font-semibold px-2.5 py-0.5 rounded-full bg-nanquim/80 border border-fogueira/40 text-pergaminho">
                      {activeMember.discordNick}
                    </span>
                    <span
                      className={`text-xs font-semibold px-2.5 py-0.5 rounded-full border tabular-nums ${
                        activeMember.ageBracket === '14-17'
                          ? 'bg-urucum/25 border-urucum text-pergaminho'
                          : 'bg-musgo/25 border-musgo text-pergaminho'
                      }`}
                    >
                      Faixa {activeMember.ageBracket}
                    </span>
                    {activeMember.batchLabel && (
                      <span className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-terracota/25 border border-terracota/50 text-pergaminho/90">
                        {activeMember.batchLabel}
                      </span>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-pergaminho/80">
                    <span>
                      Cargo atual:{' '}
                      <strong className="text-pergaminho">{activeMember.currentRole}</strong>
                    </span>
                    <span className="tabular-nums">
                      Entrada:{' '}
                      <strong className="text-pergaminho">
                        {formatDatePtBr(activeMember.entryDate)}
                      </strong>
                    </span>
                    <span className="tabular-nums">
                      Último DISC:{' '}
                      <strong className="text-pergaminho">
                        {formatDatePtBr(activeMember.assessmentDate)}
                      </strong>
                    </span>
                    {activeMember.ticket_id && (
                      <span className="tabular-nums">
                        Ticket:{' '}
                        <strong className="text-fogueira">{activeMember.ticket_id}</strong>
                      </span>
                    )}
                    {activeMember.discord_id && (
                      <span className="tabular-nums">
                        Discord ID:{' '}
                        <strong className="text-pergaminho">{activeMember.discord_id}</strong>
                      </span>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={startHeaderEdit}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold bg-nanquim/75 hover:bg-taverna text-pergaminho border border-terracota/45 transition-colors"
                  >
                    <Edit3 className="w-3.5 h-3.5 text-fogueira" />
                    Editar ficha
                  </button>

                  {!confirmDelete ? (
                    <button
                      type="button"
                      onClick={() => setConfirmDelete(true)}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold bg-nanquim/75 hover:bg-urucum/35 text-pergaminho/85 border border-urucum/50 transition-colors"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Excluir
                    </button>
                  ) : (
                    <div className="inline-flex items-center gap-1.5 bg-urucum/25 border border-urucum rounded-xl px-2.5 py-1.5">
                      <span className="text-xs text-pergaminho">Excluir?</span>
                      <button
                        type="button"
                        onClick={() => {
                          onDeleteMember(activeMember.id);
                          setConfirmDelete(false);
                        }}
                        className="px-2 py-0.5 rounded-md text-xs font-bold bg-urucum hover:bg-terracota text-pergaminho"
                      >
                        Sim
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDelete(false)}
                        className="px-2 py-0.5 rounded-md text-xs bg-nanquim text-pergaminho/80"
                      >
                        Não
                      </button>
                    </div>
                  )}
                </div>
              </div>
            ) : (
              <form onSubmit={saveHeaderEdit} className="space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="font-heading text-sm font-bold uppercase tracking-wider text-fogueira">
                    Editando cabeçalho da ficha
                  </h3>
                  <button
                    type="button"
                    onClick={() => setIsEditingHeader(false)}
                    aria-label="Cancelar edição"
                    className="p-1 text-pergaminho/70 hover:text-pergaminho"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[11px] font-semibold text-pergaminho/75 mb-1">
                      Nome
                    </label>
                    <input
                      type="text"
                      value={editName}
                      onChange={(e) => setEditName(e.target.value)}
                      required
                      className="w-full rounded-xl bg-nanquim/85 border border-terracota/45 px-3 py-2 text-xs text-pergaminho"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-pergaminho/75 mb-1">
                      Nick no Discord
                    </label>
                    <input
                      type="text"
                      value={editNick}
                      onChange={(e) => setEditNick(e.target.value)}
                      required
                      className="w-full rounded-xl bg-nanquim/85 border border-terracota/45 px-3 py-2 text-xs text-pergaminho"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-pergaminho/75 mb-1">
                      Cargo Atual
                    </label>
                    <input
                      type="text"
                      value={editRole}
                      onChange={(e) => setEditRole(e.target.value)}
                      required
                      className="w-full rounded-xl bg-nanquim/85 border border-terracota/45 px-3 py-2 text-xs text-pergaminho"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-pergaminho/75 mb-1">
                      Faixa Etária
                    </label>
                    <select
                      value={editAge}
                      onChange={(e) => setEditAge(e.target.value as AgeBracket)}
                      className="w-full rounded-xl bg-nanquim/85 border border-terracota/45 px-3 py-2 text-xs text-pergaminho"
                    >
                      <option value="18+">18+</option>
                      <option value="14-17">14-17</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-pergaminho/75 mb-1">
                      Data de Entrada
                    </label>
                    <input
                      type="date"
                      value={editEntryDate}
                      onChange={(e) => setEditEntryDate(e.target.value)}
                      className="w-full rounded-xl bg-nanquim/85 border border-terracota/45 px-3 py-2 text-xs text-pergaminho tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-pergaminho/75 mb-1">
                      Discord ID (opcional · bot)
                    </label>
                    <input
                      type="text"
                      value={editDiscordId}
                      onChange={(e) => setEditDiscordId(e.target.value)}
                      placeholder="Ex.: 123456789012345678"
                      className="w-full rounded-xl bg-nanquim/85 border border-terracota/45 px-3 py-2 text-xs text-pergaminho tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-pergaminho/75 mb-1">
                      Ticket ID (opcional · bot)
                    </label>
                    <input
                      type="text"
                      value={editTicketId}
                      onChange={(e) => setEditTicketId(e.target.value)}
                      placeholder="Ex.: ticket-0042"
                      className="w-full rounded-xl bg-nanquim/85 border border-terracota/45 px-3 py-2 text-xs text-pergaminho tabular-nums"
                    />
                  </div>
                </div>

                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setIsEditingHeader(false)}
                    className="px-3.5 py-2 rounded-xl text-xs font-medium bg-nanquim/70 text-pergaminho/80 border border-terracota/40"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold bg-urucum hover:bg-terracota text-pergaminho"
                  >
                    <Check className="w-3.5 h-3.5" />
                    Salvar alterações
                  </button>
                </div>
              </form>
            )}

            {/* Navegação das 3 abas da ficha */}
            <div
              role="tablist"
              aria-label="Abas da ficha da Trilha de 90 Dias"
              className="mt-5 pt-4 border-t border-fogueira/20 flex flex-wrap gap-2"
            >
              {[
                {
                  id: 'disc' as MemberTab,
                  label: 'Aba 1 · DISC & Radar',
                  icon: <Compass className="w-4 h-4" />,
                  alert: false,
                },
                {
                  id: 'checkpoints' as MemberTab,
                  label: 'Aba 2 · Checkpoints 30/60/90',
                  icon: <ClipboardCheck className="w-4 h-4" />,
                  alert:
                    crossReport.complianceFailures.length > 0 ||
                    crossReport.scoreOneEvents.length > 0,
                },
                {
                  id: 'allocation' as MemberTab,
                  label: 'Aba 3 · Cruzamento & Alocação em "T"',
                  icon: <GitBranch className="w-4 h-4" />,
                  alert: Boolean(crossReport.currentSelectionConflict),
                },
              ].map((tab) => {
                const selected = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={selected}
                    onClick={() => setActiveTab(tab.id)}
                    className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold border transition-all ${
                      selected
                        ? 'bg-fogueira text-nanquim border-fogueira shadow-sm'
                        : 'bg-nanquim/65 text-pergaminho/80 border-terracota/35 hover:border-fogueira/60 hover:text-pergaminho'
                    }`}
                  >
                    {tab.icon}
                    {tab.label}
                    {tab.alert && !selected && (
                      <span className="w-2 h-2 rounded-full bg-urucum" aria-hidden="true" />
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* ABA 1: DISC & RADAR */}
          {activeTab === 'disc' && (
            <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
              <div className="toca-card rounded-2xl p-5 space-y-4">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-[11px] uppercase tracking-widest text-fogueira/80 font-semibold">
                      Perfil Comportamental
                    </p>
                    <h3 className="font-heading text-lg font-bold text-pergaminho mt-0.5">
                      {activeMember.disc.predominant} —{' '}
                      {DISC_TRAIT_META[activeMember.disc.predominant].name}
                    </h3>
                    <p className="text-xs text-pergaminho/70">
                      Secundário: {activeMember.disc.secondary} —{' '}
                      {DISC_TRAIT_META[activeMember.disc.secondary].name}
                    </p>
                  </div>
                  <span className="px-3 py-1.5 rounded-xl bg-nanquim/85 border border-fogueira/50 font-heading text-base font-extrabold text-fogueira">
                    {activeMember.disc.predominant}/{activeMember.disc.secondary}
                  </span>
                </div>

                <div className="space-y-3">
                  {DISC_TRAITS.map((trait) => {
                    const meta = DISC_TRAIT_META[trait];
                    const saldo = activeMember.disc.saldo[trait];
                    const isPrimary = trait === activeMember.disc.predominant;
                    return (
                      <div
                        key={trait}
                        className={`rounded-xl p-3 border ${
                          isPrimary
                            ? 'bg-nanquim/85 border-fogueira/65'
                            : 'bg-nanquim/50 border-terracota/25'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2 text-xs mb-1.5">
                          <span className="font-semibold text-pergaminho">
                            {trait} · {meta.name}
                          </span>
                          <span className="tabular-nums text-pergaminho/80">
                            +{activeMember.disc.mais[trait]} / −{activeMember.disc.menos[trait]} ·
                            Saldo{' '}
                            <strong className="text-fogueira">
                              {saldo > 0 ? `+${saldo}` : saldo}
                            </strong>{' '}
                            ({activeMember.disc.percent[trait]}%)
                          </span>
                        </div>
                        <div className="h-2.5 rounded-full bg-taverna-profundo overflow-hidden">
                          <div
                            className={`h-full rounded-full ${meta.barClass}`}
                            style={{ width: `${activeMember.disc.percent[trait]}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className="rounded-xl bg-nanquim/70 border border-fogueira/20 p-3.5 space-y-2 text-xs">
                  <p className="text-pergaminho/90">
                    <strong className="text-fogueira">Melhor uso:</strong>{' '}
                    {DISC_TRAIT_META[activeMember.disc.predominant].bestUse}
                  </p>
                  <p className="text-pergaminho/80">
                    <strong className="text-fogueira">Ponto de atenção (Red flag):</strong>{' '}
                    {DISC_TRAIT_META[activeMember.disc.predominant].redFlag}
                  </p>
                </div>
              </div>

              <div className="toca-card rounded-2xl p-5 space-y-4">
                <div>
                  <p className="text-[11px] uppercase tracking-widest text-fogueira/80 font-semibold">
                    Radar de Aptidões Práticas
                  </p>
                  <h3 className="font-heading text-lg font-bold text-pergaminho mt-0.5">
                    Top 3 e Mapa Completo (1–5)
                  </h3>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  {activeTop3.map((entry, idx) => (
                    <div
                      key={entry.item.id}
                      className="rounded-xl bg-nanquim/80 border border-fogueira/45 p-2.5"
                    >
                      <div className="flex items-center justify-between text-[11px] text-fogueira font-bold">
                        <span className="inline-flex items-center gap-1">
                          <Award className="w-3.5 h-3.5" />#{idx + 1}
                        </span>
                        <span className="tabular-nums">{entry.score}/5</span>
                      </div>
                      <p className="text-xs font-semibold text-pergaminho mt-1 leading-snug">
                        {entry.item.shortLabel}
                      </p>
                    </div>
                  ))}
                </div>

                <RadarChartSvg
                  scores={activeMember.radar}
                  topIds={activeTop3.map((entry) => entry.item.id)}
                />

                <div className="space-y-1.5 pt-1">
                  {RADAR_ITEMS.map((item) => {
                    const score = Number(activeMember.radar[item.id] ?? 0);
                    const isTop = activeTop3.some((t) => t.item.id === item.id);
                    return (
                      <div
                        key={item.id}
                        className="flex items-center justify-between gap-3 text-xs px-2.5 py-1.5 rounded-lg bg-nanquim/55 border border-terracota/20"
                      >
                        <span
                          className={
                            isTop ? 'font-semibold text-fogueira' : 'text-pergaminho/85'
                          }
                        >
                          {item.label}
                        </span>
                        <span className="tabular-nums font-bold text-pergaminho">{score}/5</span>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* ABA 2: CHECKPOINTS 30/60/90 */}
          {activeTab === 'checkpoints' && activeCheckpointEntry && activeCheckpointEval && (
            <div className="toca-card rounded-2xl p-5 md:p-6 space-y-5">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {CHECKPOINT_CYCLES.map((cycle) => {
                  const ev = evaluateCheckpoint(activeMember.checkpoints[cycle]);
                  const selected = activeCycle === cycle;

                  return (
                    <button
                      key={cycle}
                      type="button"
                      onClick={() => setActiveCycle(cycle)}
                      className={`text-left rounded-xl p-3.5 border transition-all ${
                        selected
                          ? 'bg-taverna border-fogueira shadow-fogueira'
                          : 'bg-nanquim/70 border-terracota/30 hover:border-fogueira/50'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-heading text-sm font-bold text-fogueira">
                          Dia {cycle}
                        </span>
                        <span
                          className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                            ev.status === 'aprovado'
                              ? 'bg-musgo/30 border-musgo text-pergaminho'
                              : ev.status === 'atencao'
                              ? 'bg-urucum/35 border-urucum text-pergaminho'
                              : 'bg-nanquim/80 border-terracota/35 text-pergaminho/65'
                          }`}
                        >
                          {ev.status === 'aprovado'
                            ? 'Aprovado'
                            : ev.status === 'atencao'
                            ? 'Alerta'
                            : 'Em aberto'}
                        </span>
                      </div>
                      <p className="text-xl font-extrabold text-pergaminho tabular-nums mt-1">
                        {ev.average !== null ? formatDecimalPtBr(ev.average) : '—'}
                        <span className="text-xs font-normal text-pergaminho/60"> / 4,00</span>
                      </p>
                      <p className="text-[11px] text-pergaminho/65 tabular-nums">
                        {ev.filledCount}/{ev.totalCriteria} critérios lançados
                      </p>
                    </button>
                  );
                })}
              </div>

              <div
                className={`rounded-2xl p-4 border space-y-3 ${
                  activeCheckpointEval.status === 'aprovado'
                    ? 'bg-musgo/20 border-musgo'
                    : activeCheckpointEval.status === 'atencao'
                    ? 'bg-urucum/25 border-urucum'
                    : 'bg-nanquim/65 border-fogueira/25'
                }`}
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    {activeCheckpointEval.status === 'aprovado' ? (
                      <CheckCircle2 className="w-6 h-6 text-fogueira shrink-0" />
                    ) : activeCheckpointEval.status === 'atencao' ? (
                      <ShieldAlert className="w-6 h-6 text-fogueira shrink-0" />
                    ) : (
                      <ShieldCheck className="w-6 h-6 text-pergaminho/60 shrink-0" />
                    )}
                    <div>
                      <p className="font-heading text-sm font-bold text-pergaminho">
                        {activeCheckpointEval.status === 'aprovado'
                          ? `Checkpoint Dia ${activeCycle}: Apto a avançar na trilha`
                          : activeCheckpointEval.status === 'atencao'
                          ? `Checkpoint Dia ${activeCycle}: Atenção / Acompanhamento obrigatório`
                          : `Checkpoint Dia ${activeCycle}: Aguardando preenchimento`}
                      </p>
                      <p className="text-xs text-pergaminho/75">
                        Regra da Toca: 5 critérios preenchidos + Média ≥ 3,20 + Nenhuma nota 1 +
                        Compliance = 4.
                      </p>
                    </div>
                  </div>
                  <div className="text-left sm:text-right shrink-0">
                    <span className="block text-[11px] uppercase tracking-wider text-pergaminho/70">
                      Média automática
                    </span>
                    <span className="text-2xl font-extrabold text-fogueira tabular-nums">
                      {activeCheckpointEval.average !== null
                        ? formatDecimalPtBr(activeCheckpointEval.average)
                        : '—'}
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-2 lg:grid-cols-4 gap-2 text-xs">
                  {[
                    {
                      label: `5 critérios (${activeCheckpointEval.filledCount}/5)`,
                      ok: activeCheckpointEval.checks.allFilled,
                    },
                    {
                      label: 'Média ≥ 3,20',
                      ok: activeCheckpointEval.checks.averageOk,
                    },
                    {
                      label: 'Nenhuma nota 1',
                      ok: activeCheckpointEval.checks.noScoreOne,
                    },
                    {
                      label: `Compliance = 4 (${activeCheckpointEval.complianceScore ?? '—'})`,
                      ok: activeCheckpointEval.checks.complianceFour,
                    },
                  ].map((cond) => (
                    <div
                      key={cond.label}
                      className={`rounded-lg px-2.5 py-1.5 border flex items-center gap-1.5 tabular-nums ${
                        cond.ok
                          ? 'bg-nanquim/70 border-fogueira/50 text-pergaminho'
                          : 'bg-nanquim/80 border-urucum/75 text-pergaminho/80'
                      }`}
                    >
                      <span
                        className={`w-2 h-2 rounded-full shrink-0 ${
                          cond.ok ? 'bg-fogueira' : 'bg-urucum'
                        }`}
                      />
                      <span className="truncate">{cond.label}</span>
                    </div>
                  ))}
                </div>

                {activeCheckpointEval.issues.length > 0 && activeCheckpointEval.filledCount > 0 && (
                  <ul className="list-disc pl-5 text-xs text-pergaminho/95 space-y-0.5 pt-1">
                    {activeCheckpointEval.issues.map((issue, idx) => (
                      <li key={idx}>{issue}</li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="space-y-3">
                {CHECKPOINT_CRITERIA.map((criterion, idx) => {
                  const score = activeCheckpointEntry.scores[criterion.id];
                  const isAlertScore =
                    score === 1 || (criterion.isCompliance && score !== null && score < 4);

                  return (
                    <div
                      key={criterion.id}
                      className={`rounded-xl p-4 border flex flex-col md:flex-row md:items-center justify-between gap-3 ${
                        isAlertScore
                          ? 'bg-urucum/20 border-urucum'
                          : 'bg-nanquim/65 border-terracota/30'
                      }`}
                    >
                      <div className="space-y-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-semibold text-pergaminho">
                            <span className="text-fogueira tabular-nums mr-1">{idx + 1}.</span>
                            {criterion.label}
                          </span>
                          {criterion.isCompliance && (
                            <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-urucum/35 border border-urucum text-pergaminho">
                              Obrigatório nota 4
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-pergaminho/70 leading-relaxed">
                          {criterion.description}
                        </p>
                      </div>

                      <div className="grid grid-cols-4 gap-1.5 shrink-0 md:w-72">
                        {[1, 2, 3, 4].map((val) => {
                          const selected = score === val;
                          return (
                            <button
                              key={val}
                              type="button"
                              aria-pressed={selected}
                              aria-label={`${criterion.label}: nota ${val} (${SCORE_LABELS[val]})`}
                              onClick={() => handleSetCheckpointScore(criterion.id, val)}
                              className={`py-2 px-1.5 rounded-xl border text-center transition-all ${
                                selected
                                  ? val === 1 || (criterion.isCompliance && val < 4)
                                    ? 'bg-urucum text-pergaminho border-urucum font-bold shadow-brasa'
                                    : 'bg-fogueira text-nanquim border-fogueira font-extrabold'
                                  : 'bg-nanquim/85 text-pergaminho/80 border-terracota/35 hover:border-fogueira/65'
                              }`}
                            >
                              <span className="block text-sm font-bold tabular-nums">{val}</span>
                              <span
                                className={`block text-[10px] truncate ${
                                  selected
                                    ? val === 1 || (criterion.isCompliance && val < 4)
                                      ? 'text-pergaminho/90'
                                      : 'text-nanquim/85'
                                    : 'text-pergaminho/55'
                                }`}
                              >
                                {SCORE_LABELS[val]}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <label
                    htmlFor="checkpoint-notes"
                    className="font-semibold uppercase tracking-wider text-fogueira/90"
                  >
                    Fatos reais e observações da liderança (Dia {activeCycle})
                  </label>
                  <span className="text-pergaminho/55 tabular-nums">
                    Atualizado em: {formatDatePtBr(activeCheckpointEntry.updatedAt)}
                  </span>
                </div>
                <textarea
                  id="checkpoint-notes"
                  rows={3}
                  value={activeCheckpointEntry.notes}
                  onChange={(e) => handleSetCheckpointNotes(e.target.value)}
                  placeholder="Registre fatos observados no mês, resultado de tickets simulados (Dia 60), auditoria de logs (Dia 90) ou meta SMART..."
                  className="w-full rounded-xl bg-nanquim/85 border border-terracota/40 p-3 text-sm text-pergaminho placeholder:text-pergaminho/40 focus:border-fogueira"
                />
              </div>
            </div>
          )}

          {/* ABA 3: BUG-01 — CRUZAMENTO DISC + RADAR × CHECKPOINTS & ALOCAÇÃO EM "T" */}
          {activeTab === 'allocation' && (
            <div className="space-y-5">
              {/* Painel do Motor de Cruzamento */}
              <div className="toca-card rounded-2xl p-5 md:p-6 space-y-5 border-fogueira/45">
                <div className="flex flex-col md:flex-row md:items-start justify-between gap-3">
                  <div>
                    <p className="inline-flex items-center gap-1.5 text-[11px] uppercase tracking-widest text-fogueira font-semibold">
                      <Sparkles className="w-3.5 h-3.5" />
                      Cruzamento Automático · Autopercepção (DISC + Radar) × Entrega Real
                    </p>
                    <h3 className="font-heading text-lg font-bold text-pergaminho mt-0.5">
                      Diagnóstico de Alocação em "T" (Dias 30, 60 e 90)
                    </h3>
                  </div>

                  {crossReport.recommendedPrimary && (
                    <button
                      type="button"
                      onClick={handleApplyRecommendation}
                      className="shrink-0 inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold bg-fogueira text-nanquim hover:bg-fogueira/90 transition-colors"
                    >
                      <Check className="w-3.5 h-3.5" />
                      Aplicar recomendação ({crossReport.recommendedPrimary})
                    </button>
                  )}
                </div>

                {/* Resumo comparativo Autopercepção vs Entrega Real */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div className="rounded-xl bg-nanquim/75 border border-fogueira/25 p-3.5 space-y-1.5">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-fogueira">
                      Autopercepção (Dia 1)
                    </p>
                    <p className="text-xs text-pergaminho">
                      DISC:{' '}
                      <strong>
                        {activeMember.disc.predominant} ({DISC_TRAIT_META[activeMember.disc.predominant].name})
                      </strong>{' '}
                      + Secundário <strong>{activeMember.disc.secondary}</strong>
                    </p>
                    <p className="text-xs text-pergaminho/80">
                      Top 3 Radar:{' '}
                      {activeTop3
                        .map((t) => `${t.item.shortLabel} (${t.score}/5)`)
                        .join(' · ')}
                    </p>
                  </div>

                  <div className="rounded-xl bg-nanquim/75 border border-fogueira/25 p-3.5 space-y-1.5">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-fogueira">
                      Entrega Real (Checkpoints)
                    </p>
                    {crossReport.hasCheckpoints ? (
                      <>
                        <p className="text-xs text-pergaminho tabular-nums">
                          Ciclos avaliados:{' '}
                          <strong>Dia {crossReport.evaluatedCycles.join(', Dia ')}</strong> · Média
                          geral:{' '}
                          <strong className="text-fogueira">
                            {crossReport.overallAverage !== null
                              ? formatDecimalPtBr(crossReport.overallAverage)
                              : '—'}
                          </strong>
                        </p>
                        <p className="text-xs text-pergaminho/80 tabular-nums">
                          Menor Compliance:{' '}
                          <strong
                            className={
                              crossReport.minComplianceScore !== null &&
                              crossReport.minComplianceScore < 4
                                ? 'text-urucum bg-pergaminho/90 px-1 rounded'
                                : 'text-fogueira'
                            }
                          >
                            {crossReport.minComplianceScore ?? '—'}/4
                          </strong>{' '}
                          · Menor Constância:{' '}
                          <strong>{crossReport.minTrustScore ?? '—'}/4</strong> · Notas 1:{' '}
                          <strong>{crossReport.scoreOneEvents.length}</strong>
                        </p>
                      </>
                    ) : (
                      <p className="text-xs text-pergaminho/70">
                        Nenhum checkpoint (Dia 30/60/90) lançado ainda. Recomendação preliminar
                        baseada no Dia 1.
                      </p>
                    )}
                  </div>
                </div>

                {/* Motivo explícito do cruzamento */}
                <div
                  className={`rounded-xl p-4 border text-xs leading-relaxed space-y-1 ${
                    crossReport.recommendedPrimary
                      ? 'bg-musgo/20 border-musgo text-pergaminho'
                      : 'bg-urucum/25 border-urucum text-pergaminho'
                  }`}
                >
                  <p className="font-bold uppercase tracking-wider text-fogueira">
                    Motivo do Cruzamento
                  </p>
                  <p>{crossReport.summaryReason}</p>
                </div>

                {/* Conflito ativo na seleção atual */}
                {crossReport.currentSelectionConflict && (
                  <div
                    role="alert"
                    className="rounded-xl bg-urucum/30 border-2 border-urucum p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-pergaminho"
                  >
                    <div className="flex items-start gap-2.5">
                      <Ban className="w-5 h-5 text-fogueira shrink-0 mt-0.5" />
                      <div className="space-y-1">
                        <p className="font-bold uppercase tracking-wide text-fogueira">
                          Conflito Crítico na Alocação Atual
                        </p>
                        <p className="leading-relaxed">{crossReport.currentSelectionConflict}</p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={handleClearBlockedVertical}
                      className="shrink-0 px-3 py-2 rounded-lg text-xs font-bold bg-urucum hover:bg-terracota text-pergaminho border border-pergaminho/25"
                    >
                      Remover alocação bloqueada
                    </button>
                  </div>
                )}

                {/* Divergências graves e alertas detectados */}
                {crossReport.divergences.length > 0 && (
                  <div className="space-y-2">
                    <p className="text-xs font-bold uppercase tracking-wider text-fogueira">
                      Divergências & Bloqueios Detectados ({crossReport.divergences.length})
                    </p>
                    <div className="space-y-2">
                      {crossReport.divergences.map((div) => (
                        <div
                          key={div.id}
                          role="alert"
                          className={`rounded-xl p-3.5 border flex items-start gap-2.5 text-xs ${
                            div.severity === 'bloqueio'
                              ? 'bg-urucum/25 border-urucum text-pergaminho'
                              : 'bg-fogueira/10 border-fogueira/45 text-pergaminho'
                          }`}
                        >
                          {div.severity === 'bloqueio' ? (
                            <Lock className="w-4 h-4 text-fogueira shrink-0 mt-0.5" />
                          ) : (
                            <AlertTriangle className="w-4 h-4 text-fogueira shrink-0 mt-0.5" />
                          )}
                          <div className="space-y-0.5">
                            <p className="font-bold text-pergaminho">
                              <span
                                className={`inline-block mr-1.5 px-1.5 py-0.5 rounded text-[10px] uppercase ${
                                  div.severity === 'bloqueio'
                                    ? 'bg-urucum text-pergaminho'
                                    : 'bg-fogueira text-nanquim'
                                }`}
                              >
                                {div.severity === 'bloqueio' ? 'Bloqueio' : 'Alerta'}
                              </span>
                              {div.title}
                            </p>
                            <p className="text-pergaminho/85 leading-relaxed">{div.detail}</p>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* Alocação Final em "T" */}
              <div className="toca-card rounded-2xl p-5 md:p-6 space-y-6">
                <div>
                  <p className="text-[11px] uppercase tracking-widest text-fogueira/80 font-semibold">
                    Efetivação da Trilha · Perfil em "T"
                  </p>
                  <h3 className="font-heading text-lg font-bold text-pergaminho mt-0.5">
                    Especialidade Principal & Frentes de Apoio Transversal
                  </h3>
                  <p className="text-xs text-pergaminho/70 mt-1">
                    Áreas bloqueadas pelo cruzamento real não podem ser selecionadas como foco
                    principal até a correção das pendências nos checkpoints.
                  </p>
                </div>

                {hasMinorInPortaria && (
                  <div
                    role="alert"
                    className="rounded-xl bg-urucum/25 border border-urucum p-4 flex items-start gap-3 text-xs text-pergaminho"
                  >
                    <AlertTriangle className="w-5 h-5 text-fogueira shrink-0 mt-0.5" />
                    <div className="space-y-1">
                      <p className="font-bold text-fogueira uppercase tracking-wide">
                        Alerta de Supervisão 18+ (Faixa 14–17 em Portaria & Compliance)
                      </p>
                      <p className="leading-relaxed text-pergaminho/90">
                        Este integrante pertence à faixa <strong>14–17</strong>. Qualquer vínculo a{' '}
                        <strong>Portaria & Compliance</strong> exige supervisão direta 18+, sem
                        acesso autônomo a dados sensíveis de CPF ou operação de portaria.
                      </p>
                    </div>
                  </div>
                )}

                {/* Diagrama Visual em "T" */}
                <div className="rounded-2xl bg-nanquim/80 border border-fogueira/30 p-5 flex flex-col items-center">
                  <p className="text-[11px] uppercase tracking-[0.14em] text-fogueira/80 font-semibold mb-3">
                    Diagrama do Perfil em "T"
                  </p>

                  <div className="w-full max-w-xl rounded-xl bg-taverna-profundo border border-terracota/55 px-4 py-3 text-center">
                    <span className="block text-[10px] uppercase tracking-widest text-pergaminho/60 mb-1.5">
                      Barra Horizontal · Frentes de Apoio Transversal
                    </span>
                    {activeMember.tAllocation.horizontalSupport.length > 0 ? (
                      <div className="flex flex-wrap items-center justify-center gap-2">
                        {activeMember.tAllocation.horizontalSupport.map((area) => (
                          <span
                            key={area}
                            className="text-xs font-semibold px-3 py-1 rounded-full bg-terracota/30 border border-terracota text-pergaminho"
                          >
                            {area}
                          </span>
                        ))}
                      </div>
                    ) : (
                      <span className="text-xs text-pergaminho/50">
                        Nenhuma frente transversal selecionada
                      </span>
                    )}
                  </div>

                  <div className="w-1 h-5 bg-fogueira/65" aria-hidden="true" />

                  <div
                    className={`w-full max-w-xs rounded-xl px-4 py-4 text-center shadow-fogueira border-2 ${
                      crossReport.currentSelectionConflict
                        ? 'bg-urucum/30 border-urucum'
                        : 'bg-taverna border-fogueira'
                    }`}
                  >
                    <span className="block text-[10px] uppercase tracking-widest text-fogueira font-bold">
                      Pilar Vertical · Especialidade Principal
                    </span>
                    <p className="font-heading text-base font-extrabold text-pergaminho mt-1">
                      {activeMember.tAllocation.verticalSpecialty || 'A definir'}
                    </p>
                  </div>
                </div>

                {/* Seleção do Pilar Vertical com status do cruzamento e bloqueio */}
                <div className="space-y-2.5">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-fogueira">
                    1. Pilar Vertical (Especialidade Principal)
                  </h4>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {crossReport.areaAssessments.map((assessment) => {
                      const area = assessment.area;
                      const selected = activeMember.tAllocation.verticalSpecialty === area;
                      const disabledForSelection = assessment.blocked && !selected;

                      return (
                        <button
                          key={area}
                          type="button"
                          disabled={disabledForSelection}
                          aria-pressed={selected}
                          onClick={() => handleSetVerticalSpecialty(area, assessment.blocked)}
                          className={`text-left rounded-xl p-3.5 border transition-all space-y-2 ${
                            assessment.blocked
                              ? selected
                                ? 'bg-urucum/30 border-urucum ring-1 ring-urucum'
                                : 'bg-nanquim/45 border-urucum/45 opacity-75 cursor-not-allowed'
                              : selected
                              ? 'bg-taverna border-fogueira shadow-fogueira'
                              : 'bg-nanquim/65 border-terracota/30 hover:border-fogueira/55'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-sm font-bold text-pergaminho flex items-center gap-1.5">
                              {assessment.blocked && (
                                <Lock className="w-3.5 h-3.5 text-fogueira shrink-0" />
                              )}
                              {area}
                            </span>

                            <span
                              className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded-full border ${
                                assessment.blocked
                                  ? 'bg-urucum text-pergaminho border-urucum'
                                  : assessment.status === 'recomendado'
                                  ? 'bg-fogueira text-nanquim border-fogueira'
                                  : assessment.status === 'alerta'
                                  ? 'bg-fogueira/20 text-fogueira border-fogueira/60'
                                  : 'bg-musgo/30 text-pergaminho border-musgo'
                              }`}
                            >
                              {assessment.blocked
                                ? selected
                                  ? 'Bloqueado (clique p/ remover)'
                                  : 'Bloqueado'
                                : assessment.status === 'recomendado'
                                ? 'Recomendado'
                                : assessment.status === 'alerta'
                                ? 'Atenção'
                                : 'Apto'}
                            </span>
                          </div>

                          <p className="text-xs text-pergaminho/70 leading-relaxed">
                            {T_AREA_DESCRIPTIONS[area]}
                          </p>

                          <div className="flex flex-wrap items-center gap-2 text-[11px] tabular-nums pt-0.5">
                            <span className="px-2 py-0.5 rounded bg-nanquim/80 border border-terracota/30 text-pergaminho/85">
                              Autopercepção: <strong>{assessment.selfScore}%</strong>
                            </span>
                            <span className="px-2 py-0.5 rounded bg-nanquim/80 border border-terracota/30 text-pergaminho/85">
                              Entrega real:{' '}
                              <strong>
                                {assessment.realScore !== null ? `${assessment.realScore}%` : '—'}
                              </strong>
                            </span>
                          </div>

                          {assessment.blockReasons.length > 0 ? (
                            <p className="text-[11px] text-pergaminho bg-urucum/25 border border-urucum/60 rounded-lg px-2.5 py-1.5 leading-snug">
                              {assessment.blockReasons.join(' ')}
                            </p>
                          ) : (
                            assessment.reasons[0] && (
                              <p className="text-[11px] text-fogueira/90 leading-snug">
                                {assessment.reasons[0]}
                              </p>
                            )
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Seleção das Frentes Horizontais */}
                <div className="space-y-2.5">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-fogueira">
                    2. Frentes Horizontais (Apoio Transversal)
                  </h4>
                  <div className="flex flex-wrap gap-2">
                    {T_AREAS.map((area) => {
                      const isVertical = activeMember.tAllocation.verticalSpecialty === area;
                      const isHorizontal =
                        activeMember.tAllocation.horizontalSupport.includes(area);
                      const isBlocked = crossReport.areaAssessments.find(
                        (a) => a.area === area
                      )?.blocked;
                      return (
                        <button
                          key={area}
                          type="button"
                          disabled={isVertical}
                          aria-pressed={isHorizontal}
                          onClick={() => handleToggleHorizontalSupport(area)}
                          className={`px-3.5 py-2 rounded-xl text-xs font-semibold border transition-all ${
                            isVertical
                              ? 'bg-nanquim/35 text-pergaminho/35 border-terracota/15 cursor-not-allowed'
                              : isHorizontal
                              ? 'bg-terracota/40 text-pergaminho border-fogueira'
                              : 'bg-nanquim/75 text-pergaminho/80 border-terracota/35 hover:border-fogueira/55'
                          }`}
                        >
                          {isHorizontal ? '✓ ' : '+ '}
                          {area}
                          {isVertical
                            ? ' (Pilar Vertical)'
                            : isBlocked
                            ? ' (Restrito)'
                            : ''}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Parecer final */}
                <div className="space-y-1.5">
                  <label
                    htmlFor="allocation-notes"
                    className="block text-xs font-semibold uppercase tracking-wider text-fogueira/90"
                  >
                    Parecer final da liderança (Cruzamento DISC + Radar + Entregas)
                  </label>
                  <textarea
                    id="allocation-notes"
                    rows={3}
                    value={activeMember.tAllocation.notes}
                    onChange={(e) => handleSetAllocationNotes(e.target.value)}
                    placeholder="Registre o porquê da alocação escolhida, pontos fortes confirmados nos 90 dias e combinados com o novo Guardião..."
                    className="w-full rounded-xl bg-nanquim/85 border border-terracota/40 p-3 text-sm text-pergaminho placeholder:text-pergaminho/40 focus:border-fogueira"
                  />
                </div>
              </div>
            </div>
          )}
        </div>
      )}
      </section>
    </div>
  );
};
