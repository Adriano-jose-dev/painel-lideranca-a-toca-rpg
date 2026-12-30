import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Award,
  Check,
  CheckCircle2,
  Compass,
  Copy,
  ExternalLink,
  Flame,
  Inbox,
  Link2,
  RotateCcw,
  Send,
  ShieldCheck,
  Sparkles,
  UserPlus,
  Users,
} from 'lucide-react';
import { DISC_TRAITS, DISC_TRAIT_META } from '../data/discScoringKey';
import {
  PUBLIC_DISC_SCENARIOS,
  PUBLIC_RADAR_ITEMS,
  RADAR_SCALE_LABELS,
} from '../data/publicDiscForm';
import type {
  AgeBracket,
  DiscAnswer,
  OptionLetter,
  RawDiscSubmissionInput,
  TeamMember,
} from '../types/toca';
import {
  createEmptyPublicDiscAnswers,
  createEmptyPublicRadarScores,
  extractCompletedRadarScores,
  extractCompletedRawAnswers,
  getPublicTodayIsoDate,
  validatePublicDiscRadarSubmission,
} from '../utils/publicFormValidation';
import { formatDatePtBr, getTopRadarItems } from '../utils/tocaLogic';
import { RadarChartSvg } from './RadarChartSvg';

interface DiscRadarFormProps {
  pendingSubmissionsCount?: number;
  onSubmitRawAssessment: (
    input: RawDiscSubmissionInput,
    options: { mode: 'isolate' | 'upsert'; processImmediately: boolean }
  ) => Promise<{
    submissionId: string;
    member: TeamMember | null;
    isUpdate: boolean;
    queuedOnly: boolean;
  }>;
  onOpenMemberFolder: (memberId: string) => void;
  onOpenTriageQueue: () => void;
}

export const DiscRadarForm: React.FC<DiscRadarFormProps> = ({
  pendingSubmissionsCount = 0,
  onSubmitRawAssessment,
  onOpenMemberFolder,
  onOpenTriageQueue,
}) => {
  const [candidateInput, setCandidateInput] = useState('');
  const [assessmentDate, setAssessmentDate] = useState(getPublicTodayIsoDate);
  const [ageBracket, setAgeBracket] = useState<AgeBracket>('18+');
  const [batchLabel, setBatchLabel] = useState('Guarda Alta · Turma Atual');
  const [submissionMode, setSubmissionMode] = useState<'isolate' | 'upsert'>('isolate');
  const [deliveryMode, setDeliveryMode] = useState<'immediate' | 'queue'>('immediate');
  const [copiedLink, setCopiedLink] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [sessionSubmissionsCount, setSessionSubmissionsCount] = useState(0);

  const [answers, setAnswers] = useState<Record<number, DiscAnswer>>(() =>
    createEmptyPublicDiscAnswers()
  );
  const [radarScores, setRadarScores] = useState<Record<string, number | null>>(() =>
    createEmptyPublicRadarScores()
  );
  const [validationErrors, setValidationErrors] = useState<string[]>([]);
  const [missingScenarios, setMissingScenarios] = useState<number[]>([]);
  const [missingRadarIds, setMissingRadarIds] = useState<string[]>([]);
  const [submittedOutcome, setSubmittedOutcome] = useState<{
    submissionId: string;
    member: TeamMember | null;
    isUpdate: boolean;
    queuedOnly: boolean;
    candidateLabel: string;
  } | null>(null);

  const shareableLink = useMemo(() => {
    const base =
      typeof window !== 'undefined'
        ? `${window.location.origin}${window.location.pathname}`
        : 'http://127.0.0.1:5173/';
    const params = new URLSearchParams();
    params.set('modo', 'candidato');
    if (batchLabel.trim()) {
      params.set('lote', batchLabel.trim());
    }
    return `${base}?${params.toString()}`;
  }, [batchLabel]);

  const completedScenariosCount = useMemo(
    () =>
      PUBLIC_DISC_SCENARIOS.filter((s) => {
        const a = answers[s.id];
        return Boolean(a?.mais && a?.menos && a.mais !== a.menos);
      }).length,
    [answers]
  );

  const completedRadarCount = useMemo(
    () =>
      PUBLIC_RADAR_ITEMS.filter((item) => {
        const score = radarScores[item.id];
        return typeof score === 'number' && score >= 1 && score <= 5;
      }).length,
    [radarScores]
  );

  const totalSteps = PUBLIC_DISC_SCENARIOS.length + PUBLIC_RADAR_ITEMS.length;
  const completedSteps = completedScenariosCount + completedRadarCount;
  const progressPercent = Math.round((completedSteps / totalSteps) * 100);

  const handleCopyLink = async () => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(shareableLink);
      } else {
        const input = document.createElement('input');
        input.value = shareableLink;
        document.body.appendChild(input);
        input.select();
        document.execCommand('copy');
        document.body.removeChild(input);
      }
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 2600);
    } catch {
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 2600);
    }
  };

  const handleToggleDiscOption = (
    scenarioId: number,
    kind: 'mais' | 'menos',
    letter: OptionLetter
  ) => {
    setAnswers((prev) => {
      const current = prev[scenarioId] ?? { mais: null, menos: null };
      if (kind === 'mais' && current.menos === letter) return prev;
      if (kind === 'menos' && current.mais === letter) return prev;

      const nextValue = current[kind] === letter ? null : letter;
      const updated = { ...current, [kind]: nextValue };

      if (updated.mais && updated.menos && updated.mais !== updated.menos) {
        setMissingScenarios((m) => m.filter((id) => id !== scenarioId));
      }

      return { ...prev, [scenarioId]: updated };
    });
  };

  const handleSelectRadarScore = (itemId: string, value: number) => {
    setRadarScores((prev) => ({ ...prev, [itemId]: value }));
    setMissingRadarIds((prev) => prev.filter((id) => id !== itemId));
  };

  const handleResetForm = () => {
    setCandidateInput('');
    setAssessmentDate(getPublicTodayIsoDate());
    setAgeBracket('18+');
    setAnswers(createEmptyPublicDiscAnswers());
    setRadarScores(createEmptyPublicRadarScores());
    setValidationErrors([]);
    setMissingScenarios([]);
    setMissingRadarIds([]);
    setSubmittedOutcome(null);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    const validation = validatePublicDiscRadarSubmission({
      candidateInput,
      assessmentDate,
      answers,
      radar: radarScores,
    });

    if (!validation.valid) {
      setValidationErrors(validation.errors);
      setMissingScenarios(validation.missingScenarios);
      setMissingRadarIds(validation.missingRadarIds);

      if (validation.firstErrorAnchor) {
        const el = document.getElementById(validation.firstErrorAnchor);
        if (el) {
          el.scrollIntoView({ behavior: 'smooth', block: 'center' });
          const focusable = el.querySelector<HTMLElement>('input, button');
          if (focusable) focusable.focus({ preventScroll: true });
        }
      }
      return;
    }

    setIsSubmitting(true);
    try {
      const rawAnswers = extractCompletedRawAnswers(answers);
      const completedRadar = extractCompletedRadarScores(radarScores);

      const outcome = await onSubmitRawAssessment(
        {
          candidateInput: candidateInput.trim(),
          ageBracket,
          assessmentDate,
          batchLabel: batchLabel.trim(),
          rawAnswers,
          radar: completedRadar,
          source: 'leadership_form',
        },
        {
          mode: submissionMode,
          processImmediately: deliveryMode === 'immediate',
        }
      );

      setValidationErrors([]);
      setMissingScenarios([]);
      setMissingRadarIds([]);
      setSessionSubmissionsCount((c) => c + 1);
      setSubmittedOutcome({
        ...outcome,
        candidateLabel: candidateInput.trim(),
      });
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } finally {
      setIsSubmitting(false);
    }
  };

  if (submittedOutcome) {
    if (submittedOutcome.queuedOnly || !submittedOutcome.member) {
      return (
        <section className="toca-card rounded-2xl p-6 md:p-8 max-w-2xl mx-auto text-center space-y-5 border-fogueira/50">
          <div className="w-14 h-14 mx-auto rounded-2xl bg-fogueira/20 border border-fogueira/50 flex items-center justify-center">
            <Inbox className="w-7 h-7 text-fogueira" />
          </div>
          <div className="space-y-1.5">
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-fogueira">
              Payload Bruto Enviado à Fila de Triagem
            </p>
            <h2 className="font-heading text-2xl font-extrabold text-pergaminho">
              Submissão de {submittedOutcome.candidateLabel} aguardando triagem
            </h2>
            <p className="text-xs text-pergaminho/80 max-w-lg mx-auto leading-relaxed">
              As respostas brutas (`A–D` + Radar) foram gravadas na fila anônima (protocolo{' '}
              <code>{submittedOutcome.submissionId}</code>) sem cálculo no cliente. Abra o Módulo B
              para apurar com o gabarito da Liderança e gerar a ficha isolada.
            </p>
          </div>
          <div className="flex flex-wrap justify-center gap-2.5">
            <button
              type="button"
              onClick={onOpenTriageQueue}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-bold bg-urucum hover:bg-terracota text-pergaminho shadow-brasa"
            >
              Abrir Fila de Triagem (Módulo B)
              <ArrowRight className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={handleResetForm}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-medium bg-nanquim/70 hover:bg-taverna text-pergaminho border border-terracota/50"
            >
              <UserPlus className="w-4 h-4 text-fogueira" />
              Próximo respondente
            </button>
          </div>
        </section>
      );
    }

    const { member, isUpdate } = submittedOutcome;
    const top3 = getTopRadarItems(member.radar, 3);
    const predominantMeta = DISC_TRAIT_META[member.disc.predominant];
    const secondaryMeta = DISC_TRAIT_META[member.disc.secondary];

    return (
      <section className="space-y-6">
        <div className="toca-card rounded-2xl p-6 border-fogueira/50">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="space-y-1.5">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-musgo/30 border border-musgo text-xs font-semibold text-pergaminho">
                <CheckCircle2 className="w-4 h-4 text-fogueira" />
                {isUpdate
                  ? 'Ficha atualizada pela Liderança (checkpoints preservados)'
                  : 'Nova ficha isolada apurada pela Liderança na Pasta da Equipe'}
              </div>
              <h2 className="font-heading text-2xl font-extrabold text-fogueira">
                Apuração Comportamental Concluída
              </h2>
              <p className="text-sm text-pergaminho/80">
                <strong>{member.name}</strong> ({member.discordNick}) · Faixa{' '}
                <span className="tabular-nums">{member.ageBracket}</span> · Enviado em{' '}
                <span className="tabular-nums">{formatDatePtBr(member.assessmentDate)}</span>
                {member.batchLabel ? ` · ${member.batchLabel}` : ''}
              </p>
            </div>
            <div className="flex flex-wrap gap-2.5">
              <button
                type="button"
                onClick={() => onOpenMemberFolder(member.id)}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold bg-urucum hover:bg-terracota text-pergaminho shadow-brasa transition-colors"
              >
                Abrir ficha na Pasta
                <ArrowRight className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={handleResetForm}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-medium bg-nanquim/70 hover:bg-taverna text-pergaminho border border-terracota/50 transition-colors"
              >
                <UserPlus className="w-4 h-4 text-fogueira" />
                Próximo respondente
              </button>
            </div>
          </div>
          <p className="mt-4 text-xs text-pergaminho/65 bg-nanquim/55 border border-fogueira/15 rounded-lg px-3 py-2">
            Área da Liderança: este resultado aparece apenas no painel administrativo. Candidatos
            que respondem pelo link público (<code>?modo=candidato</code>) nunca veem o gabarito nem
            esta apuração.
          </p>
        </div>

        <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
          <div className="toca-card rounded-2xl p-6 space-y-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs uppercase tracking-widest text-fogueira/80 font-semibold">
                  Perfil DISC Apurado (Liderança)
                </p>
                <h3 className="font-heading text-xl font-bold text-pergaminho mt-1">
                  Predominante: {member.disc.predominant} — {predominantMeta.name}
                </h3>
                <p className="text-xs text-pergaminho/75 mt-0.5">
                  Traço secundário:{' '}
                  <strong className="text-fogueira">
                    {member.disc.secondary} — {secondaryMeta.name}
                  </strong>
                </p>
              </div>
              <span className="px-3 py-1.5 rounded-xl bg-fogueira text-nanquim font-heading font-extrabold text-lg">
                {member.disc.predominant}
                {member.disc.secondary}
              </span>
            </div>

            <div className="space-y-3">
              {DISC_TRAITS.map((trait) => {
                const meta = DISC_TRAIT_META[trait];
                const isPrimary = trait === member.disc.predominant;
                const saldo = member.disc.saldo[trait];
                return (
                  <div
                    key={trait}
                    className={`rounded-xl p-3 border ${
                      isPrimary
                        ? 'bg-nanquim/80 border-fogueira/65'
                        : 'bg-nanquim/45 border-terracota/25'
                    }`}
                  >
                    <div className="flex items-center justify-between text-xs mb-1.5 gap-2">
                      <span className="font-semibold text-pergaminho">
                        {trait} · {meta.name}
                        {isPrimary && (
                          <span className="ml-2 text-[10px] uppercase tracking-wider px-2 py-0.5 rounded-full bg-fogueira/20 text-fogueira border border-fogueira/40">
                            Predominante
                          </span>
                        )}
                      </span>
                      <span className="tabular-nums text-pergaminho/85">
                        +{member.disc.mais[trait]} / −{member.disc.menos[trait]} · Saldo{' '}
                        <strong className="text-fogueira">
                          {saldo > 0 ? `+${saldo}` : saldo}
                        </strong>{' '}
                        ({member.disc.percent[trait]}%)
                      </span>
                    </div>
                    <div className="h-2.5 rounded-full bg-taverna-profundo overflow-hidden">
                      <div
                        className={`h-full rounded-full ${meta.barClass} transition-all duration-500`}
                        style={{ width: `${member.disc.percent[trait]}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="rounded-xl bg-nanquim/70 border border-fogueira/20 p-4 space-y-2 text-xs">
              <p className="text-pergaminho/90">
                <strong className="text-fogueira">Melhor uso na Toca:</strong>{' '}
                {predominantMeta.bestUse}
              </p>
              <p className="text-pergaminho/80">
                <strong className="text-urucum bg-pergaminho/90 px-1.5 py-0.5 rounded mr-1">
                  Ponto de atenção
                </strong>{' '}
                {predominantMeta.redFlag}
              </p>
            </div>
          </div>

          <div className="toca-card rounded-2xl p-6 space-y-5">
            <div>
              <p className="text-xs uppercase tracking-widest text-fogueira/80 font-semibold">
                Radar de Aptidões Práticas
              </p>
              <h3 className="font-heading text-xl font-bold text-pergaminho mt-1">
                Top 3 Maiores Aptidões
              </h3>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              {top3.map((entry, idx) => (
                <div
                  key={entry.item.id}
                  className="rounded-xl bg-nanquim/75 border border-fogueira/45 p-3 flex flex-col justify-between"
                >
                  <div className="flex items-center justify-between text-xs text-fogueira">
                    <span className="inline-flex items-center gap-1 font-bold">
                      <Award className="w-3.5 h-3.5" />#{idx + 1}
                    </span>
                    <span className="font-bold tabular-nums">{entry.score}/5</span>
                  </div>
                  <p className="text-xs font-semibold text-pergaminho mt-2 leading-snug">
                    {entry.item.label}
                  </p>
                </div>
              ))}
            </div>

            <RadarChartSvg
              scores={member.radar}
              topIds={top3.map((entry) => entry.item.id)}
            />
          </div>
        </div>
      </section>
    );
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-6">
      {/* Painel de Link Público (Sem Login, Sem Gabarito, Sem Retorno ao Admin) */}
      <div className="toca-card rounded-2xl p-5 space-y-4 border-fogueira/40">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.14em] text-fogueira">
              <Link2 className="w-4 h-4" />
              Link Público do Candidato (Sem Login · Ingestão Anônima)
            </div>
            <p className="text-xs text-pergaminho/75 leading-relaxed">
              Envie este link para qualquer candidato responder <strong>sem login</strong>. A página
              pública não carrega o gabarito DISC, não expõe outras fichas, não possui botão de
              retorno ao painel administrativo e envia apenas respostas brutas para a{' '}
              <strong>Fila de Triagem da Liderança</strong> (ou Edge Function / INSERT anônimo no
              Supabase).
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {pendingSubmissionsCount > 0 && (
              <button
                type="button"
                onClick={onOpenTriageQueue}
                className="inline-flex items-center gap-1.5 text-xs font-bold px-3 py-1.5 rounded-full bg-fogueira text-nanquim hover:bg-fogueira/90 transition-colors tabular-nums"
              >
                <Inbox className="w-3.5 h-3.5" />
                {pendingSubmissionsCount} na fila de triagem
              </button>
            )}
            {sessionSubmissionsCount > 0 && (
              <span className="text-xs font-semibold px-3 py-1 rounded-full bg-musgo/30 border border-musgo text-pergaminho tabular-nums">
                {sessionSubmissionsCount} envio(s) nesta sessão
              </span>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-end">
          <div className="lg:col-span-3 space-y-1">
            <label
              htmlFor="batch-label-input"
              className="block text-[11px] font-semibold uppercase tracking-wider text-pergaminho/80"
            >
              Lote / Turma (opcional)
            </label>
            <input
              id="batch-label-input"
              type="text"
              value={batchLabel}
              onChange={(e) => setBatchLabel(e.target.value)}
              placeholder="Ex.: Turma Jan/2027"
              className="w-full rounded-xl bg-nanquim/85 border border-terracota/45 px-3 py-2 text-xs text-pergaminho"
            />
          </div>

          <div className="lg:col-span-6 space-y-1">
            <label
              htmlFor="share-link-input"
              className="block text-[11px] font-semibold uppercase tracking-wider text-pergaminho/80"
            >
              URL Pública Isolada (?modo=candidato)
            </label>
            <div className="flex gap-1.5">
              <input
                id="share-link-input"
                type="text"
                readOnly
                value={shareableLink}
                className="flex-1 min-w-0 rounded-xl bg-nanquim/90 border border-fogueira/35 px-3 py-2 text-xs text-fogueira/90 font-mono"
              />
              <button
                type="button"
                onClick={handleCopyLink}
                className="shrink-0 inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold bg-fogueira text-nanquim hover:bg-fogueira/90 transition-colors"
              >
                {copiedLink ? (
                  <>
                    <Check className="w-3.5 h-3.5" />
                    Copiado!
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    Copiar link
                  </>
                )}
              </button>
            </div>
          </div>

          <div className="lg:col-span-3 flex justify-end">
            <a
              href={shareableLink}
              target="_blank"
              rel="noopener noreferrer"
              className="w-full lg:w-auto inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold bg-urucum hover:bg-terracota text-pergaminho shadow-brasa transition-colors"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              Abrir link público (nova aba)
            </a>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 pt-2 border-t border-fogueira/15 text-xs">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="inline-flex items-center gap-1.5 text-pergaminho/75 font-semibold">
              <Users className="w-3.5 h-3.5 text-fogueira" />
              Ao enviar daqui (Liderança):
            </span>
            <button
              type="button"
              aria-pressed={deliveryMode === 'immediate'}
              onClick={() => setDeliveryMode('immediate')}
              className={`px-2.5 py-1 rounded-lg border text-xs font-semibold transition-colors ${
                deliveryMode === 'immediate'
                  ? 'bg-fogueira/20 border-fogueira text-fogueira'
                  : 'bg-nanquim/70 border-terracota/30 text-pergaminho/75'
              }`}
            >
              Ingerir e apurar agora
            </button>
            <button
              type="button"
              aria-pressed={deliveryMode === 'queue'}
              onClick={() => setDeliveryMode('queue')}
              className={`px-2.5 py-1 rounded-lg border text-xs font-semibold transition-colors ${
                deliveryMode === 'queue'
                  ? 'bg-fogueira/20 border-fogueira text-fogueira'
                  : 'bg-nanquim/70 border-terracota/30 text-pergaminho/75'
              }`}
            >
              Apenas enfileirar bruto (triagem)
            </button>
          </div>

          {deliveryMode === 'immediate' && (
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                aria-pressed={submissionMode === 'isolate'}
                onClick={() => setSubmissionMode('isolate')}
                className={`px-2.5 py-1 rounded-lg border text-xs font-semibold transition-colors ${
                  submissionMode === 'isolate'
                    ? 'bg-musgo/30 border-musgo text-pergaminho'
                    : 'bg-nanquim/70 border-terracota/30 text-pergaminho/75'
                }`}
              >
                Sempre ficha isolada
              </button>
              <button
                type="button"
                aria-pressed={submissionMode === 'upsert'}
                onClick={() => setSubmissionMode('upsert')}
                className={`px-2.5 py-1 rounded-lg border text-xs font-semibold transition-colors ${
                  submissionMode === 'upsert'
                    ? 'bg-musgo/30 border-musgo text-pergaminho'
                    : 'bg-nanquim/70 border-terracota/30 text-pergaminho/75'
                }`}
              >
                Atualizar por @nick
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Cabeçalho contextual + progresso */}
      <div className="toca-card rounded-2xl p-5 md:p-6 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div>
            <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.14em] text-fogueira">
              <Sparkles className="w-4 h-4" />
              Módulo A · Pré-visualização / Aplicação Interna
            </div>
            <h2 className="font-heading text-xl md:text-2xl font-extrabold text-pergaminho mt-1">
              Questionário DISC + Radar de Aptidões
            </h2>
            <p className="text-sm text-pergaminho/75 mt-1">
              Em cada um dos 16 cenários, escolha <strong>1 opção que MAIS (+)</strong> tem a ver com
              você e <strong>1 opção que MENOS (−)</strong> tem a ver.
            </p>
          </div>
          <div className="shrink-0 rounded-xl bg-nanquim/75 border border-fogueira/30 px-4 py-3 text-right min-w-[180px]">
            <p className="text-[11px] uppercase tracking-wider text-pergaminho/65">Progresso</p>
            <p className="text-xl font-bold text-fogueira tabular-nums">
              {completedSteps}/{totalSteps}{' '}
              <span className="text-xs text-pergaminho/70">({progressPercent}%)</span>
            </p>
            <div className="mt-1.5 h-1.5 rounded-full bg-taverna-profundo overflow-hidden">
              <div
                className="h-full bg-fogueira transition-all duration-300"
                style={{ width: `${progressPercent}%` }}
              />
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs text-pergaminho/75 bg-nanquim/55 border border-terracota/30 rounded-xl px-3.5 py-2.5">
          <ShieldCheck className="w-4 h-4 text-fogueira shrink-0" />
          <span>
            Formulário idêntico à Parte 3.1 e 3.2 do documento oficial (alternativas{' '}
            <strong>(D), (I), (S), (C)</strong> e 8 aptidões do Radar), sem expor o Gabarito da
            Seção 3.3 no link público.
          </span>
        </div>
      </div>

      {validationErrors.length > 0 && (
        <div
          role="alert"
          className="rounded-2xl bg-urucum/25 border border-urucum p-4 space-y-1.5 text-sm text-pergaminho"
        >
          <div className="flex items-center gap-2 font-semibold text-fogueira">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            Revise os campos pendentes antes de enviar:
          </div>
          <ul className="list-disc pl-5 space-y-0.5 text-xs text-pergaminho/90">
            {validationErrors.map((err, index) => (
              <li key={index}>{err}</li>
            ))}
          </ul>
        </div>
      )}

      {/* Identificação */}
      <div className="toca-card rounded-2xl p-5 md:p-6 space-y-4">
        <div className="flex items-center gap-2">
          <Flame className="w-4 h-4 text-fogueira" />
          <h3 className="font-heading text-base font-bold text-fogueira uppercase tracking-wide">
            Identificação do Integrante
          </h3>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
          <div id="field-candidate" className="md:col-span-6 space-y-1.5">
            <label
              htmlFor="candidate-input"
              className="block text-xs font-semibold uppercase tracking-wider text-pergaminho/85"
            >
              Nome / Nick no Discord <span className="text-fogueira">*</span>
            </label>
            <input
              id="candidate-input"
              type="text"
              value={candidateInput}
              onChange={(e) => setCandidateInput(e.target.value)}
              placeholder='Ex.: Rafael "Lobo" Dias (@lobo_batedor)'
              className="w-full rounded-xl bg-nanquim/85 border border-terracota/45 px-3.5 py-2.5 text-sm text-pergaminho placeholder:text-pergaminho/40 focus:border-fogueira"
              required
            />
          </div>

          <div id="field-date" className="md:col-span-3 space-y-1.5">
            <label
              htmlFor="assessment-date"
              className="block text-xs font-semibold uppercase tracking-wider text-pergaminho/85"
            >
              Data <span className="text-fogueira">*</span>
            </label>
            <input
              id="assessment-date"
              type="date"
              value={assessmentDate}
              onChange={(e) => setAssessmentDate(e.target.value)}
              className="w-full rounded-xl bg-nanquim/85 border border-terracota/45 px-3.5 py-2.5 text-sm text-pergaminho tabular-nums focus:border-fogueira"
              required
            />
          </div>

          <div className="md:col-span-3 space-y-1.5">
            <span className="block text-xs font-semibold uppercase tracking-wider text-pergaminho/85">
              Faixa Etária <span className="text-fogueira">*</span>
            </span>
            <div className="grid grid-cols-2 gap-2">
              {(['18+', '14-17'] as AgeBracket[]).map((bracket) => {
                const selected = ageBracket === bracket;
                return (
                  <button
                    key={bracket}
                    type="button"
                    onClick={() => setAgeBracket(bracket)}
                    aria-pressed={selected}
                    className={`rounded-xl py-2.5 px-3 text-sm font-semibold border transition-colors tabular-nums ${
                      selected
                        ? 'bg-fogueira text-nanquim border-fogueira shadow-sm'
                        : 'bg-nanquim/80 text-pergaminho/80 border-terracota/45 hover:border-fogueira/60'
                    }`}
                  >
                    {bracket}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {/* Parte 1: 16 Cenários */}
      <div className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
          <div>
            <p className="text-xs uppercase tracking-[0.14em] text-fogueira font-semibold">
              Parte 1 de 2
            </p>
            <h3 className="font-heading text-lg font-bold text-pergaminho">
              16 Cenários Comportamentais na Toca
            </h3>
          </div>
          <span className="text-xs text-pergaminho/75 tabular-nums">
            Concluídos: <strong className="text-fogueira">{completedScenariosCount}</strong> de 16
          </span>
        </div>

        <div className="grid grid-cols-1 gap-4">
          {PUBLIC_DISC_SCENARIOS.map((scenario) => {
            const answer = answers[scenario.id] ?? { mais: null, menos: null };
            const isComplete = Boolean(answer.mais && answer.menos && answer.mais !== answer.menos);
            const hasError = missingScenarios.includes(scenario.id);

            return (
              <fieldset
                key={scenario.id}
                id={`scenario-${scenario.id}`}
                className={`toca-card rounded-2xl p-4 md:p-5 transition-colors ${
                  hasError
                    ? 'border-urucum ring-1 ring-urucum'
                    : isComplete
                    ? 'border-fogueira/50'
                    : ''
                }`}
              >
                <legend className="sr-only">
                  Cenário {scenario.id}: {scenario.prompt}
                </legend>

                <div className="flex items-start justify-between gap-3 mb-3.5">
                  <div className="flex items-start gap-2.5">
                    <span className="shrink-0 w-7 h-7 rounded-lg bg-nanquim/90 border border-fogueira/45 text-fogueira font-heading font-bold text-xs flex items-center justify-center tabular-nums">
                      {scenario.id}
                    </span>
                    <p className="text-sm md:text-[15px] font-semibold text-pergaminho leading-snug pt-0.5">
                      {scenario.prompt}
                    </p>
                  </div>
                  <span
                    className={`shrink-0 text-[11px] font-semibold px-2.5 py-0.5 rounded-full border ${
                      isComplete
                        ? 'bg-musgo/30 border-musgo text-pergaminho'
                        : hasError
                        ? 'bg-urucum/30 border-urucum text-pergaminho'
                        : 'bg-nanquim/70 border-terracota/30 text-pergaminho/60'
                    }`}
                  >
                    {isComplete ? 'Completo' : hasError ? 'Pendente' : 'Marque + e −'}
                  </span>
                </div>

                <div className="space-y-2">
                  {scenario.options.map((option) => {
                    const isMais = answer.mais === option.letter;
                    const isMenos = answer.menos === option.letter;

                    return (
                      <div
                        key={option.letter}
                        className={`rounded-xl px-3 py-2.5 border flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 transition-colors ${
                          isMais
                            ? 'bg-fogueira/12 border-fogueira/65'
                            : isMenos
                            ? 'bg-urucum/18 border-urucum/75'
                            : 'bg-nanquim/65 border-terracota/25 hover:border-terracota/55'
                        }`}
                      >
                        <div className="flex items-start gap-2.5 min-w-0">
                          <span className="shrink-0 px-2 h-6 rounded-md bg-taverna/80 border border-fogueira/35 text-fogueira font-bold text-xs flex items-center justify-center mt-0.5">
                            ({option.letter})
                          </span>
                          <span className="text-sm text-pergaminho/95 leading-relaxed">
                            {option.text}
                          </span>
                        </div>

                        <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
                          <button
                            type="button"
                            disabled={isMenos}
                            aria-pressed={isMais}
                            aria-label={`Cenário ${scenario.id}, opção ${option.letter}: Mais me representa`}
                            onClick={() =>
                              handleToggleDiscOption(scenario.id, 'mais', option.letter)
                            }
                            className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition-all ${
                              isMais
                                ? 'bg-fogueira text-nanquim border-fogueira shadow-sm'
                                : isMenos
                                ? 'bg-nanquim/40 text-pergaminho/25 border-terracota/15 cursor-not-allowed'
                                : 'bg-nanquim/80 text-pergaminho/85 border-fogueira/35 hover:bg-fogueira/20 hover:border-fogueira'
                            }`}
                          >
                            + Mais
                          </button>

                          <button
                            type="button"
                            disabled={isMais}
                            aria-pressed={isMenos}
                            aria-label={`Cenário ${scenario.id}, opção ${option.letter}: Menos me representa`}
                            onClick={() =>
                              handleToggleDiscOption(scenario.id, 'menos', option.letter)
                            }
                            className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition-all ${
                              isMenos
                                ? 'bg-urucum text-pergaminho border-urucum shadow-brasa'
                                : isMais
                                ? 'bg-nanquim/40 text-pergaminho/25 border-terracota/15 cursor-not-allowed'
                                : 'bg-nanquim/80 text-pergaminho/85 border-urucum/50 hover:bg-urucum/25 hover:border-urucum'
                            }`}
                          >
                            − Menos
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </fieldset>
            );
          })}
        </div>
      </div>

      {/* Parte 2: Radar */}
      <div className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
          <div>
            <p className="text-xs uppercase tracking-[0.14em] text-fogueira font-semibold">
              Parte 2 de 2
            </p>
            <h3 className="font-heading text-lg font-bold text-pergaminho flex items-center gap-2">
              <Compass className="w-5 h-5 text-fogueira" />
              Radar de Aptidões Práticas (Nota de 1 a 5)
            </h3>
          </div>
          <span className="text-xs text-pergaminho/75 tabular-nums">
            Avaliados: <strong className="text-fogueira">{completedRadarCount}</strong> de{' '}
            {PUBLIC_RADAR_ITEMS.length}
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {PUBLIC_RADAR_ITEMS.map((item, idx) => {
            const selectedScore = radarScores[item.id];
            const hasError = missingRadarIds.includes(item.id);

            return (
              <div
                key={item.id}
                id={`radar-${item.id}`}
                className={`toca-card rounded-2xl p-4 space-y-3 ${
                  hasError
                    ? 'border-urucum ring-1 ring-urucum'
                    : selectedScore
                    ? 'border-fogueira/50'
                    : ''
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-sm font-semibold text-pergaminho">
                      <span className="text-fogueira tabular-nums mr-1.5">{idx + 1}.</span>
                      {item.label}
                    </p>
                    <p className="text-xs text-pergaminho/70 mt-0.5 leading-relaxed">
                      {item.description}
                    </p>
                  </div>
                  {selectedScore && (
                    <span className="shrink-0 text-xs font-bold px-2 py-0.5 rounded-md bg-fogueira/20 text-fogueira border border-fogueira/40 tabular-nums">
                      {selectedScore}/5
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-5 gap-1.5">
                  {[1, 2, 3, 4, 5].map((value) => {
                    const active = selectedScore === value;
                    return (
                      <button
                        key={value}
                        type="button"
                        aria-pressed={active}
                        aria-label={`${item.label}: nota ${value} (${RADAR_SCALE_LABELS[value]})`}
                        onClick={() => handleSelectRadarScore(item.id, value)}
                        className={`py-2 px-1 rounded-xl border text-center transition-all ${
                          active
                            ? 'bg-fogueira text-nanquim border-fogueira font-extrabold shadow-sm'
                            : 'bg-nanquim/75 text-pergaminho/85 border-terracota/35 hover:border-fogueira/65 hover:bg-taverna/60'
                        }`}
                      >
                        <span className="block text-sm font-bold tabular-nums">{value}</span>
                        <span
                          className={`block text-[10px] leading-tight truncate ${
                            active ? 'text-nanquim/85' : 'text-pergaminho/55'
                          }`}
                        >
                          {RADAR_SCALE_LABELS[value]}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Ação de envio */}
      <div className="toca-card rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="text-xs text-pergaminho/75 space-y-0.5">
          <p className="font-semibold text-pergaminho">
            {deliveryMode === 'queue'
              ? 'Enviar payload bruto para a Fila de Triagem?'
              : 'Enviar via ingestão e apurar na Pasta da Equipe?'}
          </p>
          <p className="tabular-nums">
            Cenários DISC: {completedScenariosCount}/16 · Aptidões do Radar: {completedRadarCount}/
            {PUBLIC_RADAR_ITEMS.length}
          </p>
        </div>

        <div className="flex flex-wrap gap-2.5">
          <button
            type="button"
            onClick={handleResetForm}
            disabled={isSubmitting}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-medium bg-nanquim/75 hover:bg-taverna text-pergaminho/85 border border-terracota/40 transition-colors"
          >
            <RotateCcw className="w-4 h-4" />
            Limpar respostas
          </button>
          <button
            type="submit"
            disabled={isSubmitting}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-bold bg-urucum hover:bg-terracota disabled:opacity-60 text-pergaminho shadow-brasa transition-colors"
          >
            <Send className="w-4 h-4" />
            {isSubmitting
              ? 'Enviando...'
              : deliveryMode === 'queue'
              ? 'Enviar para Fila de Triagem'
              : 'Enviar e Apurar Perfil'}
          </button>
        </div>
      </div>
    </form>
  );
};
