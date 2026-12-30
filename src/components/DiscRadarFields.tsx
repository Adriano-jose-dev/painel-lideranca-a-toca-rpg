import React from 'react';
import { Compass } from 'lucide-react';
import {
  PUBLIC_DISC_SCENARIOS,
  PUBLIC_RADAR_ITEMS,
  RADAR_SCALE_LABELS,
} from '../data/publicDiscForm';
import type { DiscAnswer, OptionLetter } from '../types/toca';

interface DiscRadarFieldsProps {
  answers: Record<number, DiscAnswer>;
  radarScores: Record<string, number | null>;
  missingScenarios: number[];
  missingRadarIds: string[];
  completedScenariosCount: number;
  completedRadarCount: number;
  onToggleDiscOption: (scenarioId: number, kind: 'mais' | 'menos', letter: OptionLetter) => void;
  onSelectRadarScore: (itemId: string, value: number) => void;
  discKicker?: string;
  discTitle?: string;
  radarKicker?: string;
  radarTitle?: string;
  showRadarScaleHint?: boolean;
}

/**
 * Componente compartilhado 100% público-seguro para a Parte 3.1 (16 cenários DISC)
 * e Parte 3.2 (8 aptidões do Radar). Não importa nenhum gabarito interpretativo (Seção 3.3)
 * nem módulos da Liderança, preservando o code-splitting estrito da rota `?modo=candidato`.
 */
export const DiscRadarFields: React.FC<DiscRadarFieldsProps> = React.memo(
  ({
    answers,
    radarScores,
    missingScenarios,
    missingRadarIds,
    completedScenariosCount,
    completedRadarCount,
    onToggleDiscOption,
    onSelectRadarScore,
    discKicker = '3.1 Questionário DISC Adaptado à Toca',
    discTitle = '16 Cenários Comportamentais (D · I · S · C)',
    radarKicker = '3.2 Radar de Aptidões Práticas na Toca',
    radarTitle = 'Nota de 1 a 5 por Aptidão',
    showRadarScaleHint = true,
  }) => {
    return (
      <>
        {/* Parte 3.1: 16 Cenários DISC (exatamente D, I, S, C) */}
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
            <div>
              <p className="text-xs uppercase tracking-[0.14em] text-fogueira font-semibold">
                {discKicker}
              </p>
              <h2 className="font-heading text-lg font-bold text-pergaminho">{discTitle}</h2>
            </div>
            <span className="text-xs text-pergaminho/75 tabular-nums">
              Concluídos:{' '}
              <strong className="text-fogueira">{completedScenariosCount}</strong> de{' '}
              {PUBLIC_DISC_SCENARIOS.length}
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
                                onToggleDiscOption(scenario.id, 'mais', option.letter)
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
                                onToggleDiscOption(scenario.id, 'menos', option.letter)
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
                {radarKicker}
              </p>
              <h2 className="font-heading text-lg font-bold text-pergaminho flex items-center gap-2">
                <Compass className="w-5 h-5 text-fogueira" />
                {radarTitle}
              </h2>
              {showRadarScaleHint && (
                <p className="text-xs text-pergaminho/70 mt-0.5">
                  1 = Não tenho aptidão / não gosto · até · 5 = Tenho muita aptidão / adoro fazer
                </p>
              )}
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
                          onClick={() => onSelectRadarScore(item.id, value)}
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
      </>
    );
  }
);

DiscRadarFields.displayName = 'DiscRadarFields';
