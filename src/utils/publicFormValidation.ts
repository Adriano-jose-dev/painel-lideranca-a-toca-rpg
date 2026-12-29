import { PUBLIC_DISC_SCENARIOS, PUBLIC_RADAR_ITEMS } from '../data/publicDiscForm.ts';
import type {
  DiscAnswer,
  OptionLetter,
  PublicDiscScenario,
  RadarItem,
} from '../types/toca.ts';

export function createEmptyPublicDiscAnswers(
  scenarios: PublicDiscScenario[] = PUBLIC_DISC_SCENARIOS
): Record<number, DiscAnswer> {
  const map: Record<number, DiscAnswer> = {};
  for (const scenario of scenarios) {
    map[scenario.id] = { mais: null, menos: null };
  }
  return map;
}

export function createEmptyPublicRadarScores(
  items: RadarItem[] = PUBLIC_RADAR_ITEMS
): Record<string, number | null> {
  const map: Record<string, number | null> = {};
  for (const item of items) {
    map[item.id] = null;
  }
  return map;
}

export interface PublicFormValidationResult {
  valid: boolean;
  firstErrorAnchor: string | null;
  errors: string[];
  missingScenarios: number[];
  missingRadarIds: string[];
}

export function validatePublicDiscRadarSubmission(params: {
  candidateInput: string;
  assessmentDate: string;
  answers: Record<number, DiscAnswer>;
  radar: Record<string, number | null>;
  scenarios?: PublicDiscScenario[];
  radarItems?: RadarItem[];
}): PublicFormValidationResult {
  const scenarios = params.scenarios ?? PUBLIC_DISC_SCENARIOS;
  const radarItems = params.radarItems ?? PUBLIC_RADAR_ITEMS;
  const errors: string[] = [];
  const missingScenarios: number[] = [];
  const missingRadarIds: string[] = [];
  let firstErrorAnchor: string | null = null;

  if (!params.candidateInput.trim()) {
    errors.push('Informe o Nome ou Nick no Discord.');
    firstErrorAnchor = firstErrorAnchor ?? 'field-candidate';
  }

  if (!params.assessmentDate.trim()) {
    errors.push('Informe a data de preenchimento.');
    firstErrorAnchor = firstErrorAnchor ?? 'field-date';
  }

  for (const scenario of scenarios) {
    const answer = params.answers[scenario.id];
    const hasMais = Boolean(answer?.mais);
    const hasMenos = Boolean(answer?.menos);
    const isSame = hasMais && hasMenos && answer.mais === answer.menos;

    if (!hasMais || !hasMenos || isSame) {
      missingScenarios.push(scenario.id);
      if (!firstErrorAnchor) {
        firstErrorAnchor = `scenario-${scenario.id}`;
      }
      if (isSame) {
        errors.push(`Cenário ${scenario.id}: não é permitido marcar a mesma opção em "+" e "−".`);
      }
    }
  }

  if (missingScenarios.length > 0 && errors.filter((e) => e.startsWith('Cenário')).length === 0) {
    errors.push(
      `Complete todos os ${scenarios.length} cenários (pendentes: ${missingScenarios.join(', ')}).`
    );
  }

  for (const item of radarItems) {
    const score = params.radar[item.id];
    if (score === null || score === undefined || score < 1 || score > 5) {
      missingRadarIds.push(item.id);
      if (!firstErrorAnchor) {
        firstErrorAnchor = `radar-${item.id}`;
      }
    }
  }

  if (missingRadarIds.length > 0) {
    errors.push(`Atribua nota de 1 a 5 para todas as ${radarItems.length} aptidões do Radar.`);
  }

  return {
    valid: errors.length === 0 && missingScenarios.length === 0 && missingRadarIds.length === 0,
    firstErrorAnchor,
    errors,
    missingScenarios,
    missingRadarIds,
  };
}

export function extractCompletedRawAnswers(
  answers: Record<number, DiscAnswer>,
  scenarios: PublicDiscScenario[] = PUBLIC_DISC_SCENARIOS
): Record<number, { mais: OptionLetter; menos: OptionLetter }> {
  const result: Record<number, { mais: OptionLetter; menos: OptionLetter }> = {};
  for (const scenario of scenarios) {
    const answer = answers[scenario.id];
    if (!answer?.mais || !answer?.menos || answer.mais === answer.menos) {
      throw new Error(`Cenário ${scenario.id} inválido ou incompleto.`);
    }
    result[scenario.id] = { mais: answer.mais, menos: answer.menos };
  }
  return result;
}

export function extractCompletedRadarScores(
  radar: Record<string, number | null>,
  items: RadarItem[] = PUBLIC_RADAR_ITEMS
): Record<string, number> {
  const result: Record<string, number> = {};
  for (const item of items) {
    const score = radar[item.id];
    if (typeof score !== 'number' || score < 1 || score > 5) {
      throw new Error(`Aptidão "${item.label}" sem nota válida (1 a 5).`);
    }
    result[item.id] = score;
  }
  return result;
}

export function getPublicTodayIsoDate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function formatPublicDatePtBr(isoDate: string | null | undefined): string {
  if (!isoDate) return '—';
  const match = isoDate.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return isoDate;
  return `${match[3]}/${match[2]}/${match[1]}`;
}
