import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Compass,
  Copy,
  Flame,
  RotateCcw,
  Send,
  ShieldCheck,
  Sparkles,
  UserPlus,
} from 'lucide-react';
import {
  PUBLIC_DISC_SCENARIOS,
  PUBLIC_RADAR_ITEMS,
  RADAR_SCALE_LABELS,
} from '../data/publicDiscForm';
import { submitPublicDiscSubmission } from '../services/publicIngestion';
import type { AgeBracket, DiscAnswer, IngestionReceipt, OptionLetter } from '../types/toca';
import {
  createEmptyPublicDiscAnswers,
  createEmptyPublicRadarScores,
  extractCompletedRadarScores,
  extractCompletedRawAnswers,
  formatPublicDatePtBr,
  getPublicTodayIsoDate,
  validatePublicDiscRadarSubmission,
} from '../utils/publicFormValidation';

interface CandidatePublicPageProps {
  batchLabel: string;
  discordId?: string | null;
  ticketId?: string | null;
}

/**
 * PÁGINA PÚBLICA DO CANDIDATO (?modo=candidato&lote=...&discord_id=...&ticket_id=...).
 *
 * - Idêntica à Parte 3.1 e 3.2 do documento oficial (opções D, I, S, C e Radar R1..R8),
 *   SEM expor o Gabarito Rápido (Seção 3.3), sem login e sem atalho ao painel administrativo.
 */
export const CandidatePublicPage: React.FC<CandidatePublicPageProps> = ({
  batchLabel,
  discordId = null,
  ticketId = null,
}) => {
  const [candidateInput, setCandidateInput] = useState('');
  const [assessmentDate, setAssessmentDate] = useState(getPublicTodayIsoDate);
  const [ageBracket, setAgeBracket] = useState<AgeBracket>('18+');
  const [answers, setAnswers] = useState<Record<number, DiscAnswer>>(() =>
    createEmptyPublicDiscAnswers()
  );
  const [radarScores, setRadarScores] = useState<Record<string, number | null>>(() =>
    createEmptyPublicRadarScores()
  );
  const [validationErrors, setValidationErrors] = useState<string[]>([]);
  const [missingScenarios, setMissingScenarios] = useState<number[]>([]);
  const [missingRadarIds, setMissingRadarIds] = useState<string[]>([]);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);
  const [isRetryingCloud, setIsRetryingCloud] = useState(false);
  const [sessionSubmissionsCount, setSessionSubmissionsCount] = useState(0);
  const [submittedConfirmation, setSubmittedConfirmation] = useState<{
    candidateLabel: string;
    assessmentDate: string;
    receipt: IngestionReceipt;
    lastRawInput: {
      candidateInput: string;
      ageBracket: AgeBracket;
      assessmentDate: string;
      batchLabel: string;
      discord_id: string | null;
      ticket_id: string | null;
      rawAnswers: Record<number, { mais: OptionLetter; menos: OptionLetter }>;
      radar: Record<string, number>;
      source: 'public_link';
    };
  } | null>(null);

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

  const handleToggleOption = (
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
    setSubmitError(null);
    setCopiedCode(false);
    setSubmittedConfirmation(null);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleCopyPortableCode = async (code: string) => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(code);
      } else {
        const area = document.createElement('textarea');
        area.value = code;
        document.body.appendChild(area);
        area.select();
        document.execCommand('copy');
        document.body.removeChild(area);
      }
      setCopiedCode(true);
      window.setTimeout(() => setCopiedCode(false), 2800);
    } catch {
      setCopiedCode(true);
      window.setTimeout(() => setCopiedCode(false), 2800);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError(null);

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

      const rawInput = {
        candidateInput: candidateInput.trim(),
        ageBracket,
        assessmentDate,
        batchLabel: batchLabel.trim(),
        discord_id: discordId,
        ticket_id: ticketId,
        rawAnswers,
        radar: completedRadar,
        source: 'public_link' as const,
      };

      const { receipt } = await submitPublicDiscSubmission(rawInput);

      setValidationErrors([]);
      setMissingScenarios([]);
      setMissingRadarIds([]);
      setSessionSubmissionsCount((c) => c + 1);
      setSubmittedConfirmation({
        candidateLabel: candidateInput.trim(),
        assessmentDate,
        receipt,
        lastRawInput: rawInput,
      });
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) {
      setSubmitError(
        err instanceof Error
          ? err.message
          : 'Não foi possível enviar suas respostas. Tente novamente em instantes.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleRetryCloudSubmission = async () => {
    if (!submittedConfirmation) return;
    setIsRetryingCloud(true);
    try {
      const { receipt } = await submitPublicDiscSubmission(submittedConfirmation.lastRawInput);
      setSubmittedConfirmation((prev) => (prev ? { ...prev, receipt } : null));
    } finally {
      setIsRetryingCloud(false);
    }
  };

  return (
    <div className="min-h-screen bg-nanquim text-pergaminho flex flex-col">
      <header className="sticky top-0 z-30 bg-[#1C130D]/95 backdrop-blur border-b border-fogueira/25 px-4 py-3">
        <div className="max-w-5xl mx-auto flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <img
              src="/assets/A_Toca_RPG_logo.jpeg"
              alt="Logo oficial A Toca RPG"
              className="w-11 h-11 rounded-xl object-contain bg-nanquim border border-fogueira/55 p-0.5 shrink-0"
            />
            <div className="min-w-0">
              <p className="font-display uppercase text-xl leading-none text-fogueira truncate">
                A Toca RPG
              </p>
              <p className="font-heading text-xs font-bold uppercase tracking-wider text-pergaminho/85 truncate mt-0.5">
                Mapeamento Comportamental (DISC + Radar da Toca)
              </p>
            </div>
          </div>

          {batchLabel && (
            <span className="hidden sm:inline-flex items-center px-3 py-1 rounded-full text-[11px] font-semibold bg-taverna-profundo border border-fogueira/35 text-fogueira">
              {batchLabel}
            </span>
          )}
        </div>
      </header>

      <main className="flex-1 px-4 py-6 md:px-8 md:py-8">
        <div className="max-w-5xl mx-auto">
          {submittedConfirmation ? (
            <section className="toca-card rounded-2xl p-6 md:p-8 max-w-2xl mx-auto text-center space-y-5 border-fogueira/50">
              <div
                className={`w-16 h-16 mx-auto rounded-2xl border flex items-center justify-center ${
                  submittedConfirmation.receipt.networkError
                    ? 'bg-urucum/25 border-fogueira/70'
                    : 'bg-musgo/30 border-musgo'
                }`}
              >
                {submittedConfirmation.receipt.networkError ? (
                  <AlertTriangle className="w-9 h-9 text-fogueira" />
                ) : (
                  <CheckCircle2 className="w-9 h-9 text-fogueira" />
                )}
              </div>

              <div className="space-y-2">
                <p className="text-xs font-semibold uppercase tracking-[0.14em] text-fogueira">
                  {submittedConfirmation.receipt.deliveredToCloud
                    ? 'Envio Recebido na Nuvem com Sigilo'
                    : submittedConfirmation.receipt.networkError
                    ? 'Contingência Ativada · Falha de Rede'
                    : 'Envio Recebido com Sigilo'}
                </p>
                <h1 className="font-heading text-2xl font-extrabold text-pergaminho">
                  Obrigado, {submittedConfirmation.candidateLabel}!
                </h1>
                <p className="text-sm text-pergaminho/80 leading-relaxed max-w-lg mx-auto">
                  {submittedConfirmation.receipt.deliveredToCloud
                    ? 'Suas respostas do Questionário DISC e do Radar de Aptidões Práticas foram gravadas com segurança no banco da liderança d’A Toca RPG. Não é necessário enviar nenhum código adicional.'
                    : submittedConfirmation.receipt.networkError
                    ? 'Houve uma instabilidade de rede ao tentar gravar no servidor. Suas respostas não foram perdidas — você pode tentar reenviar agora ou copiar o comprovante de contingência abaixo para enviar à liderança.'
                    : 'Suas respostas do Questionário DISC e do Radar de Aptidões Práticas foram registradas no modo local. A apuração acontece exclusivamente na área da liderança d’A Toca RPG.'}
                </p>
              </div>

              <div className="rounded-xl bg-nanquim/70 border border-terracota/35 px-4 py-3 text-xs text-pergaminho/80 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 tabular-nums">
                <span>Protocolo: {submittedConfirmation.receipt.submissionId}</span>
                <span>· Data: {formatPublicDatePtBr(submittedConfirmation.assessmentDate)}</span>
                {batchLabel && <span>· Lote: {batchLabel}</span>}
                <span>· Envios nesta sessão: {sessionSubmissionsCount}</span>
              </div>

              {/* Comprovante TOCA1: exibido SOMENTE em caso de falha de rede (contingência) ou fallback local sem Supabase */}
              {!submittedConfirmation.receipt.deliveredToCloud &&
                submittedConfirmation.receipt.portableCode && (
                  <div
                    className={`rounded-xl bg-nanquim/80 border p-4 text-left space-y-2.5 ${
                      submittedConfirmation.receipt.networkError
                        ? 'border-urucum'
                        : 'border-fogueira/35'
                    }`}
                  >
                    <p className="text-xs font-bold text-fogueira">
                      {submittedConfirmation.receipt.networkError
                        ? 'Backup de contingência (TOCA1:) — falha de conexão com o servidor'
                        : 'Comprovante de contingência (modo local sem banco em nuvem)'}
                    </p>
                    {submittedConfirmation.receipt.networkError && (
                      <p className="text-[11px] text-pergaminho/75 leading-relaxed">
                        Detalhe técnico: {submittedConfirmation.receipt.networkError}
                      </p>
                    )}
                    <p className="text-[11px] text-pergaminho/75 leading-relaxed">
                      {submittedConfirmation.receipt.networkError
                        ? 'Tente reenviar para a nuvem abaixo ou copie o código TOCA1: e envie no chat/ticket da liderança para importação imediata:'
                        : 'Se o painel da Liderança estiver no mesmo navegador, sua ficha já entrou automaticamente. Em outro aparelho, copie o código abaixo e envie à liderança:'}
                    </p>
                    <div className="flex flex-wrap gap-2">
                      <input
                        type="text"
                        readOnly
                        aria-label="Código portátil do comprovante de envio"
                        value={submittedConfirmation.receipt.portableCode}
                        className="flex-1 min-w-[200px] rounded-lg bg-taverna-profundo border border-terracota/40 px-2.5 py-1.5 text-[11px] font-mono text-pergaminho/85"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          handleCopyPortableCode(submittedConfirmation.receipt.portableCode ?? '')
                        }
                        className="shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold bg-fogueira text-nanquim hover:bg-fogueira/90"
                      >
                        {copiedCode ? (
                          <>
                            <Check className="w-3.5 h-3.5" />
                            Copiado!
                          </>
                        ) : (
                          <>
                            <Copy className="w-3.5 h-3.5" />
                            Copiar código
                          </>
                        )}
                      </button>
                      {submittedConfirmation.receipt.networkError && (
                        <button
                          type="button"
                          onClick={handleRetryCloudSubmission}
                          disabled={isRetryingCloud}
                          className="shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold bg-urucum hover:bg-terracota text-pergaminho disabled:opacity-60"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          {isRetryingCloud ? 'Reenviando...' : 'Tentar reenviar'}
                        </button>
                      )}
                    </div>
                  </div>
                )}

              <div className="pt-2 flex justify-center">
                <button
                  type="button"
                  onClick={handleResetForm}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-bold bg-urucum hover:bg-terracota text-pergaminho shadow-brasa transition-colors"
                >
                  <UserPlus className="w-4 h-4" />
                  Registrar próximo respondente
                </button>
              </div>
            </section>
          ) : (
            <form onSubmit={handleSubmit} noValidate className="space-y-6">
              <div className="toca-card rounded-2xl p-5 md:p-6 space-y-4">
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                  <div>
                    <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.14em] text-fogueira">
                      <Sparkles className="w-4 h-4" />
                      Parte 3 · Mapeamento Comportamental (Sem Login)
                    </div>
                    <h1 className="font-heading text-xl md:text-2xl font-extrabold text-pergaminho mt-1">
                      Questionário DISC Adaptado à Toca + Radar de Aptidões
                    </h1>
                    <p className="text-sm text-pergaminho/75 mt-1">
                      Em cada bloco, escolha a opção que <strong>MAIS</strong> tem a ver com você (
                      <strong>+</strong>) e a opção que <strong>MENOS</strong> tem a ver com você (
                      <strong>−</strong>). Não existe resposta certa ou errada!
                    </p>
                  </div>

                  <div className="shrink-0 rounded-xl bg-nanquim/75 border border-fogueira/30 px-4 py-3 text-right min-w-[180px]">
                    <p className="text-[11px] uppercase tracking-wider text-pergaminho/65">
                      Progresso
                    </p>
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
                    Envio sigiloso sem gabarito: suas respostas (D, I, S, C e notas 1 a 5 do Radar)
                    são encaminhadas à liderança d’A Toca RPG sem exibir perfil nem outras fichas.
                  </span>
                </div>
              </div>

              {(validationErrors.length > 0 || submitError) && (
                <div
                  role="alert"
                  className="rounded-2xl bg-urucum/25 border border-urucum p-4 space-y-1.5 text-sm text-pergaminho"
                >
                  <div className="flex items-center gap-2 font-semibold text-fogueira">
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    {submitError ? 'Erro no envio:' : 'Revise os campos pendentes antes de enviar:'}
                  </div>
                  {submitError && <p className="text-xs text-pergaminho/95">{submitError}</p>}
                  {validationErrors.length > 0 && (
                    <ul className="list-disc pl-5 space-y-0.5 text-xs text-pergaminho/90">
                      {validationErrors.map((err, index) => (
                        <li key={index}>{err}</li>
                      ))}
                    </ul>
                  )}
                </div>
              )}

              {/* Identificação */}
              <div className="toca-card rounded-2xl p-5 md:p-6 space-y-4">
                <div className="flex items-center gap-2">
                  <Flame className="w-4 h-4 text-fogueira" />
                  <h2 className="font-heading text-base font-bold text-fogueira uppercase tracking-wide">
                    Identificação do Integrante
                  </h2>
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

              {/* Parte 3.1: 16 Cenários DISC (exatamente D, I, S, C) */}
              <div className="space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
                  <div>
                    <p className="text-xs uppercase tracking-[0.14em] text-fogueira font-semibold">
                      3.1 Questionário DISC Adaptado à Toca
                    </p>
                    <h2 className="font-heading text-lg font-bold text-pergaminho">
                      16 Cenários Comportamentais (D · I · S · C)
                    </h2>
                  </div>
                  <span className="text-xs text-pergaminho/75 tabular-nums">
                    Concluídos:{' '}
                    <strong className="text-fogueira">{completedScenariosCount}</strong> de 16
                  </span>
                </div>

                <div className="grid grid-cols-1 gap-4">
                  {PUBLIC_DISC_SCENARIOS.map((scenario) => {
                    const answer = answers[scenario.id] ?? { mais: null, menos: null };
                    const isComplete = Boolean(
                      answer.mais && answer.menos && answer.mais !== answer.menos
                    );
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
                                    aria-label={`Cenário ${scenario.id}, opção (${option.letter}): Mais tem a ver`}
                                    onClick={() =>
                                      handleToggleOption(scenario.id, 'mais', option.letter)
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
                                    aria-label={`Cenário ${scenario.id}, opção (${option.letter}): Menos tem a ver`}
                                    onClick={() =>
                                      handleToggleOption(scenario.id, 'menos', option.letter)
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

              {/* Parte 3.2: Radar de Aptidões Práticas na Toca (R1..R8) */}
              <div className="space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
                  <div>
                    <p className="text-xs uppercase tracking-[0.14em] text-fogueira font-semibold">
                      3.2 Radar de Aptidões Práticas na Toca
                    </p>
                    <h2 className="font-heading text-lg font-bold text-pergaminho flex items-center gap-2">
                      <Compass className="w-5 h-5 text-fogueira" />
                      Nota de 1 a 5 por Aptidão
                    </h2>
                    <p className="text-xs text-pergaminho/70 mt-0.5">
                      1 = Não tenho aptidão / não gosto · até · 5 = Tenho muita aptidão / adoro
                      fazer
                    </p>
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
                                <span className="block text-sm font-bold tabular-nums">
                                  {value}
                                </span>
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
                    Pronto para enviar suas respostas à liderança?
                  </p>
                  <p className="tabular-nums">
                    Cenários DISC: {completedScenariosCount}/16 · Aptidões do Radar:{' '}
                    {completedRadarCount}/{PUBLIC_RADAR_ITEMS.length}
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
                    {isSubmitting ? 'Enviando...' : 'Enviar Respostas'}
                  </button>
                </div>
              </div>
            </form>
          )}
        </div>
      </main>
    </div>
  );
};

export default CandidatePublicPage;
