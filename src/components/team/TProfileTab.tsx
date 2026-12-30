import React from 'react';
import { AlertTriangle, Ban, Lock, Sparkles } from 'lucide-react';
import { FOCUS_IDS, FOCUS_META } from '../../data/discQuestions';
import type {
  CrossAnalysisReport,
  FocusId,
  HorizontalCoverageStatus,
  PillarAlignmentStatus,
  TeamMember,
} from '../../types/toca';
import { formatDecimalPtBr } from '../../utils/tocaLogic';

const HORIZONTAL_BADGE: Record<
  HorizontalCoverageStatus,
  { label: string; className: string }
> = {
  LIBERADO: {
    label: '🟢 LIBERADO',
    className: 'bg-musgo/35 border-musgo text-pergaminho',
  },
  EM_DESENVOLVIMENTO: {
    label: '🟡 EM DESENVOLVIMENTO',
    className: 'bg-fogueira/20 border-fogueira/65 text-fogueira',
  },
  RESTRITO: {
    label: '🟡 RESTRITO (CP30)',
    className: 'bg-terracota/35 border-fogueira text-pergaminho',
  },
  BLOQUEADO: {
    label: '🔒 BLOQUEADO',
    className: 'bg-urucum/45 border-urucum text-pergaminho',
  },
};

const ALIGNMENT_BADGE: Record<PillarAlignmentStatus, { label: string; className: string }> = {
  HIPOTESE_INICIAL: {
    label: 'Hipótese Dia 1',
    className: 'bg-nanquim/80 border-terracota/40 text-pergaminho/80',
  },
  CONVERGENTE: {
    label: 'Convergente',
    className: 'bg-musgo/30 border-musgo text-pergaminho',
  },
  DESCOBERTA_PRATICA: {
    label: 'Descoberta Prática',
    className: 'bg-fogueira/25 border-fogueira text-fogueira',
  },
  DISTANCIAMENTO_NEGATIVO: {
    label: 'Distanciamento Negativo',
    className: 'bg-urucum/35 border-urucum text-pergaminho',
  },
  BAIXA_AFINIDADE: {
    label: 'Baixa Afinidade',
    className: 'bg-nanquim/80 border-terracota/30 text-pergaminho/65',
  },
};

interface TProfileTabProps {
  member: TeamMember;
  crossReport: CrossAnalysisReport;
  onSelectManualVertical: (focusId: FocusId, blocked: boolean) => void;
  onResetToDynamicMode: () => void;
  onChangeAllocationNotes: (notes: string) => void;
}

/**
 * Aba 3 do Módulo B — Motor Dinâmico de Cruzamento DISC × Checkpoints + Diagrama em "T" ao vivo.
 */
export const TProfileTab: React.FC<TProfileTabProps> = ({
  member,
  crossReport,
  onSelectManualVertical,
  onResetToDynamicMode,
  onChangeAllocationNotes,
}) => {
  const displayedVerticalFocus: FocusId | null =
    member.tAllocation.useManualOverride && member.tAllocation.verticalSpecialty
      ? member.tAllocation.verticalSpecialty
      : crossReport.linha_vertical_recomendada;

  const displayedVerticalLabel = displayedVerticalFocus
    ? FOCUS_META[displayedVerticalFocus].title
    : 'NENHUMA (Plano de Ajuste / Pausa)';

  return (
    <div className="space-y-5">
      {/* Diagrama Dinâmico em "T" — reage em tempo real a DISC + Radar + Checkpoints */}
      <div className="toca-card rounded-2xl p-5 md:p-6 space-y-5 border-fogueira/50">
        <div className="flex flex-col md:flex-row md:items-start justify-between gap-3">
          <div>
            <p className="inline-flex items-center gap-1.5 text-[11px] uppercase tracking-widest text-fogueira font-semibold">
              <Sparkles className="w-3.5 h-3.5" />
              Motor Dinâmico DISC × Checkpoints · Estágio {crossReport.estagio_atual}
            </p>
            <h3 className="font-heading text-lg md:text-xl font-extrabold text-pergaminho mt-0.5">
              Diagrama Dinâmico do Perfil em "T"
            </h3>
            <p className="text-xs text-pergaminho/75 mt-1 tabular-nums">
              Peso ativo no estágio <strong>{crossReport.estagio_atual}</strong>:{' '}
              <strong className="text-fogueira">
                {crossReport.weights.theoretical}% Teórico (DISC + Radar)
              </strong>{' '}
              +{' '}
              <strong className="text-fogueira">
                {crossReport.weights.practical}% Prático (Checkpoints ponderados)
              </strong>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <span className="text-[11px] font-bold px-2.5 py-1 rounded-full bg-nanquim/85 border border-fogueira/45 text-fogueira">
              {member.tAllocation.useManualOverride
                ? 'Modo: Fixação Manual (Liderança)'
                : 'Modo: Dinâmico Automático'}
            </span>
            {member.tAllocation.useManualOverride && (
              <button
                type="button"
                onClick={onResetToDynamicMode}
                className="px-3 py-1 rounded-lg text-xs font-semibold bg-taverna hover:bg-terracota text-pergaminho border border-fogueira/40"
              >
                Voltar ao automático
              </button>
            )}
          </div>
        </div>

        {/* Alerta de Mudança de Rota (Seção 5.3) */}
        {crossReport.houve_mudanca_de_rota && crossReport.mensagem_mudanca && (
          <div
            role="status"
            aria-live="polite"
            className="rounded-xl bg-fogueira/15 border-2 border-fogueira p-4 text-xs text-pergaminho font-semibold leading-relaxed"
          >
            {crossReport.mensagem_mudanca}
          </div>
        )}

        {/* Conflito em override manual */}
        {crossReport.currentSelectionConflict && (
          <div
            role="alert"
            className="rounded-xl bg-urucum/30 border-2 border-urucum p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-pergaminho"
          >
            <div className="flex items-start gap-2.5">
              <Ban className="w-5 h-5 text-fogueira shrink-0 mt-0.5" />
              <p>{crossReport.currentSelectionConflict}</p>
            </div>
            <button
              type="button"
              onClick={onResetToDynamicMode}
              className="shrink-0 px-3 py-1.5 rounded-lg font-bold bg-urucum hover:bg-terracota text-pergaminho"
            >
              Usar recomendação dinâmica
            </button>
          </div>
        )}

        {/* DIAGRAMA VISUAL EM "T" DINÂMICO */}
        <div className="rounded-2xl bg-nanquim/85 border border-fogueira/35 p-5 flex flex-col items-center">
          <p className="text-[11px] uppercase tracking-[0.14em] text-fogueira/85 font-semibold mb-3">
            Barra Horizontal · Capacidade de Cobertura e Travas (3 Pilares)
          </p>

          <div className="w-full grid grid-cols-1 md:grid-cols-3 gap-2.5 rounded-2xl bg-taverna-profundo/90 border border-terracota/60 p-3">
            {FOCUS_IDS.map((focusId) => {
              const pillar = crossReport.pilares[focusId];
              const hBadge = HORIZONTAL_BADGE[pillar.status_horizontal];
              const isVertical = displayedVerticalFocus === focusId;

              return (
                <div
                  key={focusId}
                  className={`rounded-xl p-3 border text-center space-y-1.5 transition-all ${
                    isVertical
                      ? 'bg-taverna border-fogueira ring-1 ring-fogueira/60'
                      : pillar.status_horizontal === 'BLOQUEADO'
                      ? 'bg-urucum/20 border-urucum/70'
                      : 'bg-nanquim/75 border-terracota/35'
                  }`}
                >
                  <p className="text-xs font-bold text-pergaminho leading-snug">
                    {pillar.shortTitle}
                  </p>
                  <span
                    className={`inline-block text-[10px] font-bold px-2 py-0.5 rounded-full border ${hBadge.className}`}
                  >
                    {hBadge.label}
                  </span>
                  <p className="text-[11px] text-pergaminho/80 tabular-nums">
                    S<sub>final</sub>:{' '}
                    <strong className="text-fogueira">
                      {formatDecimalPtBr(pillar.score_final, 1)}
                    </strong>{' '}
                    <span className="text-pergaminho/55">
                      (T:{formatDecimalPtBr(pillar.score_teorico, 0)}
                      {pillar.score_pratico !== null
                        ? ` · P:${formatDecimalPtBr(pillar.score_pratico, 0)}`
                        : ''}
                      )
                    </span>
                  </p>
                </div>
              );
            })}
          </div>

          <div className="w-1.5 h-6 bg-fogueira/80" aria-hidden="true" />

          <div
            className={`w-full max-w-md rounded-2xl px-5 py-4 text-center shadow-fogueira border-2 transition-all ${
              !displayedVerticalFocus
                ? 'bg-urucum/30 border-urucum'
                : 'bg-taverna border-fogueira'
            }`}
          >
            <span className="block text-[10px] uppercase tracking-widest text-fogueira font-bold">
              Linha Vertical · Foco Principal{' '}
              {member.tAllocation.useManualOverride
                ? '(Fixado pela Liderança)'
                : '(Recomendado pelo Motor)'}
            </span>
            <p className="font-heading text-base md:text-lg font-extrabold text-pergaminho mt-1">
              {displayedVerticalLabel}
            </p>
            {displayedVerticalFocus && (
              <p className="text-xs text-fogueira font-semibold mt-1 tabular-nums">
                Score Final:{' '}
                {formatDecimalPtBr(crossReport.pilares[displayedVerticalFocus].score_final, 1)} ·
                Hipótese Dia 1: {FOCUS_META[crossReport.hipotese_inicial_dia1].shortTitle}
              </p>
            )}
          </div>
        </div>

        <div className="rounded-xl bg-nanquim/75 border border-fogueira/25 p-3.5 text-xs text-pergaminho/90 leading-relaxed">
          <strong className="text-fogueira">Motivo do Cruzamento:</strong>{' '}
          {crossReport.summaryReason}
        </div>
      </div>

      {/* Detalhamento completo dos 3 Pilares (T, P, S_final, Δ, Alinhamento e Travas) */}
      <div className="toca-card rounded-2xl p-5 md:p-6 space-y-4">
        <div>
          <p className="text-[11px] uppercase tracking-widest text-fogueira/80 font-semibold">
            Análise por Pilar · Convergência vs. Distanciamento (Δ = P − T)
          </p>
          <h3 className="font-heading text-lg font-bold text-pergaminho mt-0.5">
            Os 3 Pilares Oficiais da Guarda Alta
          </h3>
          <p className="text-xs text-pergaminho/70 mt-0.5">
            O diagrama acima já se atualiza sozinho. Se quiser fixar manualmente um foco liberado
            para o Dia 90, clique em um pilar não bloqueado abaixo.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-3.5">
          {FOCUS_IDS.map((focusId) => {
            const pillar = crossReport.pilares[focusId];
            const hBadge = HORIZONTAL_BADGE[pillar.status_horizontal];
            const aBadge = ALIGNMENT_BADGE[pillar.alinhamento];
            const isRecommended = crossReport.linha_vertical_recomendada === focusId;
            const isManualSelected =
              Boolean(member.tAllocation.useManualOverride) &&
              member.tAllocation.verticalSpecialty === focusId;
            const disabled = pillar.blockedForVertical && !isManualSelected;

            return (
              <button
                key={focusId}
                type="button"
                disabled={disabled}
                aria-pressed={
                  isManualSelected || (!member.tAllocation.useManualOverride && isRecommended)
                }
                onClick={() => onSelectManualVertical(focusId, pillar.blockedForVertical)}
                className={`text-left rounded-2xl p-4 border transition-all space-y-3 ${
                  pillar.blockedForVertical
                    ? 'bg-nanquim/50 border-urucum/60 opacity-85 cursor-not-allowed'
                    : isManualSelected || (!member.tAllocation.useManualOverride && isRecommended)
                    ? 'bg-taverna border-fogueira shadow-fogueira'
                    : 'bg-nanquim/70 border-terracota/35 hover:border-fogueira/60'
                }`}
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    {pillar.blockedForVertical && (
                      <Lock className="w-4 h-4 text-fogueira shrink-0" />
                    )}
                    <span className="font-heading text-sm font-extrabold text-pergaminho">
                      {pillar.title}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    {isRecommended && (
                      <span className="text-[10px] font-extrabold uppercase px-2 py-0.5 rounded-full bg-fogueira text-nanquim">
                        Linha Vertical Recomendada
                      </span>
                    )}
                    <span
                      className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${hBadge.className}`}
                    >
                      {hBadge.label}
                    </span>
                    <span
                      className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border ${aBadge.className}`}
                    >
                      {aBadge.label}
                    </span>
                  </div>
                </div>

                <p className="text-xs text-pergaminho/75">{pillar.description}</p>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs tabular-nums">
                  <div className="rounded-lg bg-nanquim/80 border border-terracota/25 px-2.5 py-1.5">
                    <span className="block text-[10px] text-pergaminho/55">Teórico (T · Dia 1)</span>
                    <strong className="text-pergaminho">
                      {formatDecimalPtBr(pillar.score_teorico, 1)}
                    </strong>
                  </div>
                  <div className="rounded-lg bg-nanquim/80 border border-terracota/25 px-2.5 py-1.5">
                    <span className="block text-[10px] text-pergaminho/55">Prático (P · CPs)</span>
                    <strong className="text-pergaminho">
                      {pillar.score_pratico !== null
                        ? formatDecimalPtBr(pillar.score_pratico, 1)
                        : '—'}
                    </strong>
                  </div>
                  <div className="rounded-lg bg-nanquim/80 border border-fogueira/35 px-2.5 py-1.5">
                    <span className="block text-[10px] text-fogueira/80">Score Final (S)</span>
                    <strong className="text-fogueira">
                      {formatDecimalPtBr(pillar.score_final, 1)}
                    </strong>
                  </div>
                  <div className="rounded-lg bg-nanquim/80 border border-terracota/25 px-2.5 py-1.5">
                    <span className="block text-[10px] text-pergaminho/55">Delta (Δ = P − T)</span>
                    <strong
                      className={
                        pillar.delta === null
                          ? 'text-pergaminho/60'
                          : pillar.delta > 15
                          ? 'text-fogueira'
                          : pillar.delta < -15
                          ? 'text-urucum bg-pergaminho/90 px-1 rounded'
                          : 'text-pergaminho'
                      }
                    >
                      {pillar.delta !== null
                        ? `${pillar.delta > 0 ? '+' : ''}${formatDecimalPtBr(pillar.delta, 1)}`
                        : '—'}
                    </strong>
                  </div>
                </div>

                {pillar.motivo_bloqueio ? (
                  <p className="text-xs text-pergaminho bg-urucum/30 border border-urucum rounded-lg px-3 py-2 flex items-start gap-2">
                    <AlertTriangle className="w-4 h-4 text-fogueira shrink-0 mt-0.5" />
                    <span>{pillar.motivo_bloqueio}</span>
                  </p>
                ) : (
                  pillar.reasons.length > 0 && (
                    <p className="text-xs text-fogueira/90 leading-snug">
                      {pillar.reasons.join(' ')}
                    </p>
                  )
                )}
              </button>
            );
          })}
        </div>

        <div className="space-y-1.5 pt-2">
          <label
            htmlFor="allocation-notes"
            className="block text-xs font-semibold uppercase tracking-wider text-fogueira/90"
          >
            Parecer final da liderança (Efetivação Guardião · Dia 90)
          </label>
          <textarea
            id="allocation-notes"
            rows={3}
            value={member.tAllocation.notes}
            onChange={(e) => onChangeAllocationNotes(e.target.value)}
            placeholder="Registre o alinhamento final com o novo Guardião sobre o Foco Principal e cobertura horizontal..."
            className="w-full rounded-xl bg-nanquim/85 border border-terracota/40 p-3 text-sm text-pergaminho placeholder:text-pergaminho/40 focus:border-fogueira"
          />
        </div>
      </div>
    </div>
  );
};
