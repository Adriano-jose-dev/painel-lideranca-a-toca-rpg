import {
  CHECKPOINT_CRITERIA,
  CHECKPOINT_CYCLES,
  DISC_SCENARIOS,
  DISC_TRAITS,
  FOCUS_IDS,
  FOCUS_META,
  MONTH_NAMES_PT,
  RADAR_ITEMS,
  WEEKDAYS,
} from '../data/discQuestions.ts';
import type {
  AgeBracket,
  CalendarScale,
  CheckpointCycle,
  CheckpointEntry,
  CheckpointEvaluation,
  CrossAnalysisReport,
  CrossDivergence,
  DiscAnswer,
  DiscResult,
  DiscScenario,
  DiscTrait,
  DynamicStage,
  FocusId,
  HorizontalCoverageStatus,
  MemberSortField,
  PillarAlignmentStatus,
  PillarCrossResult,
  RadarItem,
  SortDirection,
  TaskObservation,
  TaskReaction,
  TaskStatus,
  TeamMember,
  Weekday,
  WeeklyTask,
} from '../types/toca.ts';

export function createEmptyCheckpoint(): CheckpointEntry {
  const scores: Record<string, number | null> = {};
  for (const criterion of CHECKPOINT_CRITERIA) {
    scores[criterion.id] = null;
  }
  return {
    scores,
    notes: '',
    updatedAt: null,
  };
}

export function createEmptyDiscAnswers(
  scenarios: DiscScenario[] = DISC_SCENARIOS
): Record<number, DiscAnswer> {
  const map: Record<number, DiscAnswer> = {};
  for (const scenario of scenarios) {
    map[scenario.id] = { mais: null, menos: null };
  }
  return map;
}

export function createEmptyRadarScores(
  items: RadarItem[] = RADAR_ITEMS
): Record<string, number | null> {
  const map: Record<string, number | null> = {};
  for (const item of items) {
    map[item.id] = null;
  }
  return map;
}

export function normalizeDiscordNick(input: string): string {
  const trimmed = input.trim().toLowerCase().replace(/^@+/, '');
  return trimmed.replace(/\s+/g, '_');
}

export function formatDiscordNickDisplay(input: string): string {
  const normalized = normalizeDiscordNick(input);
  return normalized ? `@${normalized}` : '';
}

export function parseNameAndDiscordNick(rawInput: string): {
  name: string;
  discordNick: string;
} {
  const cleaned = rawInput.trim();
  if (!cleaned) {
    return { name: '', discordNick: '' };
  }

  const parenMatch = cleaned.match(/^(.+?)\s*\((@?[^()]+)\)\s*$/);
  if (parenMatch) {
    const name = parenMatch[1].trim();
    const nick = formatDiscordNickDisplay(parenMatch[2]);
    return { name: name || nick.replace(/^@/, ''), discordNick: nick };
  }

  const slashMatch = cleaned.match(/^(.+?)\s*[|/—-]\s*(@\S+)\s*$/);
  if (slashMatch) {
    const name = slashMatch[1].trim();
    const nick = formatDiscordNickDisplay(slashMatch[2]);
    return { name: name || nick.replace(/^@/, ''), discordNick: nick };
  }

  const inlineHandle = cleaned.match(/@([a-zA-Z0-9._-]+)/);
  if (inlineHandle) {
    const nick = formatDiscordNickDisplay(inlineHandle[1]);
    const nameWithoutHandle = cleaned
      .replace(inlineHandle[0], '')
      .replace(/[()|/\s-]+$/g, '')
      .replace(/^[()|/\s-]+/g, '')
      .trim();
    return {
      name: nameWithoutHandle || inlineHandle[1],
      discordNick: nick,
    };
  }

  return {
    name: cleaned,
    discordNick: formatDiscordNickDisplay(cleaned),
  };
}

export interface DiscRadarValidationResult {
  valid: boolean;
  firstErrorAnchor: string | null;
  errors: string[];
  missingScenarios: number[];
  missingRadarIds: string[];
}

export function validateDiscRadarSubmission(params: {
  candidateInput: string;
  assessmentDate: string;
  answers: Record<number, DiscAnswer>;
  radar: Record<string, number | null>;
  scenarios?: DiscScenario[];
  radarItems?: RadarItem[];
}): DiscRadarValidationResult {
  const scenarios = params.scenarios ?? DISC_SCENARIOS;
  const radarItems = params.radarItems ?? RADAR_ITEMS;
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
      `Complete todos os 16 cenários DISC (pendentes: ${missingScenarios.join(', ')}).`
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

export function calculateDiscResult(
  answers: Record<number, DiscAnswer>,
  scenarios: DiscScenario[] = DISC_SCENARIOS
): DiscResult {
  const mais: Record<DiscTrait, number> = { D: 0, I: 0, S: 0, C: 0 };
  const menos: Record<DiscTrait, number> = { D: 0, I: 0, S: 0, C: 0 };

  for (const scenario of scenarios) {
    const answer = answers[scenario.id];
    if (!answer) continue;

    if (answer.mais && answer.menos && answer.mais === answer.menos) {
      throw new Error(`Cenário ${scenario.id} possui a mesma alternativa marcada em "+" e "−".`);
    }

    if (answer.mais) {
      const option = scenario.options.find((o) => o.letter === answer.mais);
      if (option) {
        mais[option.trait] += 1;
      }
    }

    if (answer.menos) {
      const option = scenario.options.find((o) => o.letter === answer.menos);
      if (option) {
        menos[option.trait] += 1;
      }
    }
  }

  const totalScenarios = scenarios.length || 16;
  const maxSpan = totalScenarios * 2;
  const saldo: Record<DiscTrait, number> = { D: 0, I: 0, S: 0, C: 0 };
  const percent: Record<DiscTrait, number> = { D: 0, I: 0, S: 0, C: 0 };

  for (const trait of DISC_TRAITS) {
    saldo[trait] = mais[trait] - menos[trait];
    percent[trait] = Math.round(((saldo[trait] + totalScenarios) / maxSpan) * 100);
  }

  const ranked = [...DISC_TRAITS].sort((a, b) => {
    if (mais[b] !== mais[a]) return mais[b] - mais[a];
    if (saldo[b] !== saldo[a]) return saldo[b] - saldo[a];
    return DISC_TRAITS.indexOf(a) - DISC_TRAITS.indexOf(b);
  });

  return {
    mais,
    menos,
    saldo,
    percent,
    predominant: ranked[0],
    secondary: ranked[1],
  };
}

export interface RankedRadarItem {
  item: RadarItem;
  score: number;
}

export function getTopRadarItems(
  radar: Record<string, number>,
  limit = 3,
  items: RadarItem[] = RADAR_ITEMS
): RankedRadarItem[] {
  return items
    .map((item, index) => ({
      item,
      score: Number(radar[item.id] ?? 0),
      index,
    }))
    .sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      return a.index - b.index;
    })
    .slice(0, limit)
    .map(({ item, score }) => ({ item, score }));
}

export function evaluateCheckpoint(entry: CheckpointEntry): CheckpointEvaluation {
  const totalCriteria = CHECKPOINT_CRITERIA.length;
  const numericScores: number[] = [];

  for (const criterion of CHECKPOINT_CRITERIA) {
    const raw = entry.scores[criterion.id];
    if (typeof raw === 'number' && raw >= 1 && raw <= 4) {
      numericScores.push(raw);
    }
  }

  const filledCount = numericScores.length;
  const allFilled = filledCount === totalCriteria;
  const average =
    filledCount > 0
      ? Number((numericScores.reduce((acc, n) => acc + n, 0) / filledCount).toFixed(2))
      : null;

  const complianceRaw = entry.scores.c5;
  const complianceScore =
    typeof complianceRaw === 'number' && complianceRaw >= 1 && complianceRaw <= 4
      ? complianceRaw
      : null;

  const hasScoreOne = numericScores.some((n) => n === 1);
  const averageOk = allFilled && average !== null && average >= 3.2;
  const noScoreOne = allFilled && !hasScoreOne;
  const complianceFour = complianceScore === 4;

  const approved = allFilled && averageOk && noScoreOne && complianceFour;

  const issues: string[] = [];
  if (!allFilled) {
    issues.push(`Preencha os ${totalCriteria} critérios obrigatórios (${filledCount}/${totalCriteria}).`);
  }
  if (average !== null && average < 3.2) {
    issues.push(`Média atual (${formatDecimalPtBr(average)}) abaixo do mínimo exigido (3,20).`);
  }
  if (hasScoreOne) {
    issues.push('Existe critério com nota 1 (impeditivo para avanço na trilha).');
  }
  if (complianceScore !== null && complianceScore < 4) {
    issues.push(
      `Segurança e Compliance (C5) está em ${complianceScore} (trava crítica exige nota 4).`
    );
  }

  const status: CheckpointEvaluation['status'] =
    filledCount === 0 ? 'pendente' : approved ? 'aprovado' : 'atencao';

  let decisionTier: CheckpointEvaluation['decisionTier'] = 'pendente';
  if (filledCount > 0) {
    if (approved) decisionTier = 'apto';
    else if (average !== null && average < 2.5) decisionTier = 'encerrar';
    else decisionTier = 'meta_smart_30d';
  }

  return {
    filledCount,
    totalCriteria,
    complete: allFilled,
    average,
    complianceScore,
    hasScoreOne,
    approved,
    status,
    decisionTier,
    checks: {
      allFilled,
      averageOk,
      noScoreOne,
      complianceFour,
    },
    issues,
  };
}

/* ============================================================================
 * SPEC TÉCNICA (IA → IA): Motor Dinâmico de Cruzamento DISC × Checkpoints (Perfil em "T")
 * ============================================================================ */

const CHECKPOINT_RECENCY_WEIGHTS: Record<CheckpointCycle, number> = {
  30: 0.2,
  60: 0.3,
  90: 0.5,
};

const STAGE_BLEND_WEIGHTS: Record<DynamicStage, { theoretical: number; practical: number }> = {
  DIA_1: { theoretical: 1.0, practical: 0.0 },
  CP30: { theoretical: 0.6, practical: 0.4 },
  CP60: { theoretical: 0.35, practical: 0.65 },
  CP90: { theoretical: 0.2, practical: 0.8 },
};

function roundOneDecimal(value: number): number {
  return Math.round(value * 10) / 10;
}

function normRadarTo100(score: number | undefined): number {
  const safe = Math.max(0, Math.min(5, Number(score ?? 0)));
  return (safe / 5) * 100;
}

function normCheckpointTo100(score: number): number {
  const safe = Math.max(1, Math.min(4, score));
  return (safe / 4) * 100;
}

export function analyzeMemberCrossReference(member: TeamMember): CrossAnalysisReport {
  const evaluatedCycles: CheckpointCycle[] = [];
  const cycleAverages: number[] = [];
  const scoreOneEvents: Array<{ cycle: CheckpointCycle; criterionLabel: string }> = [];
  const complianceFailures: Array<{ cycle: CheckpointCycle; score: number }> = [];

  const filledByCycle: Partial<Record<CheckpointCycle, Record<string, number>>> = {};

  for (const cycle of CHECKPOINT_CYCLES) {
    const entry = member.checkpoints[cycle];
    const evaluation = evaluateCheckpoint(entry);
    if (evaluation.filledCount === 0) continue;

    evaluatedCycles.push(cycle);
    if (evaluation.average !== null) {
      cycleAverages.push(evaluation.average);
    }

    const cycleScores: Record<string, number> = {};
    for (const criterion of CHECKPOINT_CRITERIA) {
      const score = entry.scores[criterion.id];
      if (typeof score !== 'number' || score < 1 || score > 4) continue;
      cycleScores[criterion.id] = score;

      if (score === 1) {
        scoreOneEvents.push({ cycle, criterionLabel: `${criterion.code} · ${criterion.label}` });
      }
      if (criterion.id === 'c5' && score < 4) {
        complianceFailures.push({ cycle, score });
      }
    }
    filledByCycle[cycle] = cycleScores;
  }

  const hasCheckpoints = evaluatedCycles.length > 0;
  const latestCycle: CheckpointCycle | null = hasCheckpoints
    ? evaluatedCycles[evaluatedCycles.length - 1]
    : null;

  const estagio_atual: DynamicStage =
    latestCycle === 90
      ? 'CP90'
      : latestCycle === 60
      ? 'CP60'
      : latestCycle === 30
      ? 'CP30'
      : 'DIA_1';

  const blend = STAGE_BLEND_WEIGHTS[estagio_atual];

  const overallAverage =
    cycleAverages.length > 0
      ? Number(
          (cycleAverages.reduce((acc, value) => acc + value, 0) / cycleAverages.length).toFixed(2)
        )
      : null;

  // Notas brutas (1..4) do último checkpoint preenchido (usadas nas travas da Seção 5.1)
  const latestRaw = latestCycle ? filledByCycle[latestCycle] ?? {} : {};
  const latestCheckpointScores: Record<'c1' | 'c2' | 'c3' | 'c4' | 'c5', number | null> = {
    c1: latestRaw.c1 ?? null,
    c2: latestRaw.c2 ?? null,
    c3: latestRaw.c3 ?? null,
    c4: latestRaw.c4 ?? null,
    c5: latestRaw.c5 ?? null,
  };

  // Média ponderada por critério (CP30=20%, CP60=30%, CP90=50% renormalizados) em escala 0..100
  const weightedCriterion100: Record<'c1' | 'c2' | 'c3' | 'c4' | 'c5', number | null> = {
    c1: null,
    c2: null,
    c3: null,
    c4: null,
    c5: null,
  };

  for (const cid of ['c1', 'c2', 'c3', 'c4', 'c5'] as const) {
    let weightedSum = 0;
    let totalWeight = 0;
    for (const cycle of evaluatedCycles) {
      const score = filledByCycle[cycle]?.[cid];
      if (typeof score === 'number') {
        const w = CHECKPOINT_RECENCY_WEIGHTS[cycle];
        weightedSum += normCheckpointTo100(score) * w;
        totalWeight += w;
      }
    }
    weightedCriterion100[cid] = totalWeight > 0 ? weightedSum / totalWeight : null;
  }

  // DISC normalizado 0..100 (usa percent do saldo +/− já em 0..100)
  const disc100: Record<DiscTrait, number> = {
    D: member.disc.percent.D,
    I: member.disc.percent.I,
    S: member.disc.percent.S,
    C: member.disc.percent.C,
  };

  // Radar R1..R8 normalizado 0..100
  const r = {
    r1: normRadarTo100(member.radar.r1),
    r2: normRadarTo100(member.radar.r2),
    r3: normRadarTo100(member.radar.r3),
    r4: normRadarTo100(member.radar.r4),
    r5: normRadarTo100(member.radar.r5),
    r6: normRadarTo100(member.radar.r6),
    r7: normRadarTo100(member.radar.r7),
    r8: normRadarTo100(member.radar.r8),
  };

  // 2. Mapeamento dos 3 Pilares: Score Teórico (T) e Score Prático (P)
  const theoreticalByFocus: Record<FocusId, number> = {
    FOCO_A: 0.5 * ((disc100.I + disc100.S) / 2) + 0.5 * ((r.r1 + r.r2 + r.r7) / 3),
    FOCO_B: 0.5 * ((disc100.C + disc100.S) / 2) + 0.5 * ((r.r3 + r.r8) / 2),
    FOCO_C: 0.5 * ((disc100.D + disc100.C) / 2) + 0.5 * ((r.r4 + r.r5 + r.r6) / 3),
  };

  const computePractical = (
    terms: Array<{ value: number | null; weight: number }>
  ): number | null => {
    let sum = 0;
    let wSum = 0;
    for (const term of terms) {
      if (term.value !== null) {
        sum += term.value * term.weight;
        wSum += term.weight;
      }
    }
    return wSum > 0 ? sum / wSum : null;
  };

  const practicalByFocus: Record<FocusId, number | null> = {
    FOCO_A: computePractical([
      { value: weightedCriterion100.c2, weight: 0.6 },
      { value: weightedCriterion100.c1, weight: 0.25 },
      { value: weightedCriterion100.c3, weight: 0.15 },
    ]),
    FOCO_B: computePractical([
      { value: weightedCriterion100.c5, weight: 0.6 },
      { value: weightedCriterion100.c1, weight: 0.25 },
      { value: weightedCriterion100.c4, weight: 0.15 },
    ]),
    FOCO_C: computePractical([
      { value: weightedCriterion100.c4, weight: 0.6 },
      { value: weightedCriterion100.c3, weight: 0.25 },
      { value: weightedCriterion100.c1, weight: 0.15 },
    ]),
  };

  const divergences: CrossDivergence[] = [];

  if (!hasCheckpoints) {
    divergences.push({
      id: 'no-checkpoints',
      severity: 'alerta',
      title: 'Estágio 0 (Dia 1) — Hipótese teórica aguardando Checkpoints',
      detail:
        'O diagrama em "T" reflete 100% o perfil teórico (DISC + Radar). Ao preencher CP30 (40% prática), CP60 (65%) e CP90 (80%), o desempenho real passa a recalcular automaticamente o foco recomendado.',
      affectedFocusIds: [...FOCUS_IDS],
    });
  }

  const pilares = {} as Record<FocusId, PillarCrossResult>;

  for (const focusId of FOCUS_IDS) {
    const meta = FOCUS_META[focusId];
    const T = roundOneDecimal(theoreticalByFocus[focusId]);
    const rawP = practicalByFocus[focusId];
    const P = rawP !== null ? roundOneDecimal(rawP) : null;

    const score_final =
      P !== null
        ? roundOneDecimal(blend.theoretical * T + blend.practical * P)
        : T;

    const delta = P !== null ? roundOneDecimal(P - T) : null;

    // 4. Convergência vs. Distanciamento (Δ = P - T)
    let alinhamento: PillarAlignmentStatus = 'HIPOTESE_INICIAL';
    if (P !== null && delta !== null) {
      if (delta < -15 || (T >= 70 && P < 65)) {
        alinhamento = 'DISTANCIAMENTO_NEGATIVO';
      } else if (delta > 15 && P >= 75) {
        alinhamento = 'DESCOBERTA_PRATICA';
      } else if (T >= 70 && P >= 75 && Math.abs(delta) <= 15) {
        alinhamento = 'CONVERGENTE';
      } else {
        alinhamento = 'BAIXA_AFINIDADE';
      }
    }

    // 5.1 Travas de Bloqueio (último checkpoint preenchido + idade)
    let status_horizontal: HorizontalCoverageStatus = 'EM_DESENVOLVIMENTO';
    let motivo_bloqueio: string | null = null;
    let blockedForVertical = false;
    const reasons: string[] = [];

    if (focusId === 'FOCO_B') {
      const minorFail = member.ageBracket === '14-17';
      const complianceFail =
        latestCheckpointScores.c5 !== null && latestCheckpointScores.c5 < 4;
      const hasScoreOneInLatest = Object.values(latestCheckpointScores).some((v) => v === 1);

      if (minorFail || complianceFail || hasScoreOneInLatest) {
        status_horizontal = 'BLOQUEADO';
        blockedForVertical = true;
        const details: string[] = [];
        if (minorFail) details.push('idade 14–17 (exige 18+)');
        if (complianceFail)
          details.push(`Segurança e Compliance C5 = ${latestCheckpointScores.c5} (exige 4)`);
        if (hasScoreOneInLatest) details.push('nota 1 registrada no último checkpoint');
        motivo_bloqueio = `Bloqueio de segurança: exige Compliance nota 4 e idade 18+ (${details.join('; ')}).`;
      }
    } else if (focusId === 'FOCO_C') {
      const c4Low = latestCheckpointScores.c4 !== null && latestCheckpointScores.c4 < 3;
      const c3Low = latestCheckpointScores.c3 !== null && latestCheckpointScores.c3 < 3;
      if (c4Low || c3Low) {
        const details: string[] = [];
        if (c4Low) details.push(`Domínio Técnico (C4 = ${latestCheckpointScores.c4})`);
        if (c3Low) details.push(`Alinhamento e Zero Ego (C3 = ${latestCheckpointScores.c3})`);
        status_horizontal = estagio_atual === 'CP30' ? 'RESTRITO' : 'BLOQUEADO';
        blockedForVertical = status_horizontal === 'BLOQUEADO';
        motivo_bloqueio = `${details.join(' e ')} abaixo de 3 no último checkpoint${
          estagio_atual === 'CP30' ? ' (restrito no CP30).' : '.'
        }`;
      }
    } else if (focusId === 'FOCO_A') {
      const c2Low = latestCheckpointScores.c2 !== null && latestCheckpointScores.c2 < 3;
      const c1Low = latestCheckpointScores.c1 !== null && latestCheckpointScores.c1 < 3;
      if (c2Low || c1Low) {
        const details: string[] = [];
        if (c2Low) details.push(`Proatividade e Presença (C2 = ${latestCheckpointScores.c2})`);
        if (c1Low) details.push(`Constância e Confiabilidade (C1 = ${latestCheckpointScores.c1})`);
        status_horizontal = 'BLOQUEADO';
        blockedForVertical = true;
        motivo_bloqueio = `${details.join(' e ')} abaixo de 3 no último checkpoint.`;
      }
    }

    // 5.2 Estados da Linha Horizontal quando não caiu em trava crítica
    if (!motivo_bloqueio) {
      if (P === null) {
        status_horizontal = 'EM_DESENVOLVIMENTO';
        reasons.push(`Hipótese teórica Dia 1: ${formatDecimalPtBr(T, 1)} pts.`);
      } else if (P >= 75 && alinhamento !== 'DISTANCIAMENTO_NEGATIVO') {
        status_horizontal = 'LIBERADO';
        reasons.push(`Entrega prática sólida (${formatDecimalPtBr(P, 1)}%) libera cobertura horizontal.`);
      } else if (P >= 60) {
        status_horizontal = 'EM_DESENVOLVIMENTO';
        reasons.push(
          alinhamento === 'DISTANCIAMENTO_NEGATIVO'
            ? `Prática em ${formatDecimalPtBr(P, 1)}% com distanciamento negativo frente ao Dia 1 (Δ = ${formatDecimalPtBr(delta!, 1)}): cobertura apenas com supervisão.`
            : `Prática em ${formatDecimalPtBr(P, 1)}% (faixa 60–74%): cobertura apenas com supervisão.`
        );
      } else {
        status_horizontal = 'BLOQUEADO';
        blockedForVertical = true;
        motivo_bloqueio = `Desempenho prático em ${formatDecimalPtBr(P, 1)}% (abaixo de 60%).`;
      }
    }

    if (alinhamento === 'CONVERGENTE') {
      reasons.push(`Convergente (T=${formatDecimalPtBr(T, 1)} · P=${formatDecimalPtBr(P!, 1)} · Δ=${delta! >= 0 ? '+' : ''}${formatDecimalPtBr(delta!, 1)}): perfil teórico confirmado na prática.`);
    } else if (alinhamento === 'DESCOBERTA_PRATICA') {
      reasons.push(`Descoberta Prática (Δ=+${formatDecimalPtBr(delta!, 1)}): desempenho real superou o previsto no DISC/Radar.`);
    } else if (alinhamento === 'DISTANCIAMENTO_NEGATIVO') {
      reasons.push(`Distanciamento Negativo (Δ=${formatDecimalPtBr(delta!, 1)}): projetou afinidade no Dia 1, mas patinou na prática.`);
    }

    if (motivo_bloqueio) {
      divergences.push({
        id: `block-${focusId}`,
        severity: 'bloqueio',
        title: `${meta.title}: ${status_horizontal === 'RESTRITO' ? 'Restrito' : 'Bloqueado'}`,
        detail: motivo_bloqueio,
        affectedFocusIds: [focusId],
      });
    } else if (alinhamento === 'DISTANCIAMENTO_NEGATIVO') {
      divergences.push({
        id: `dist-${focusId}`,
        severity: 'alerta',
        title: `Distanciamento Negativo em ${meta.shortTitle} (Δ = ${formatDecimalPtBr(delta!, 1)})`,
        detail: `No Dia 1 o teórico apontava ${formatDecimalPtBr(T, 1)}%, mas na prática ficou em ${formatDecimalPtBr(P!, 1)}%. Rebaixado para observação.`,
        affectedFocusIds: [focusId],
      });
    }

    pilares[focusId] = {
      focusId,
      title: meta.title,
      shortTitle: meta.shortTitle,
      description: meta.description,
      score_teorico: T,
      score_pratico: P,
      score_final,
      delta,
      alinhamento,
      status_horizontal,
      motivo_bloqueio,
      blockedForVertical,
      reasons,
    };
  }

  // 5.3 Seleção Dinâmica da Linha Vertical + Rastreio de Mudança de Rota
  const hipotese_inicial_dia1 = [...FOCUS_IDS].sort(
    (a, b) => pilares[b].score_teorico - pilares[a].score_teorico
  )[0];

  const verticalRankPenalty = (p: PillarCrossResult): number => {
    if (p.blockedForVertical) return 3;
    if (p.status_horizontal === 'RESTRITO') return 2;
    if (p.alinhamento === 'DISTANCIAMENTO_NEGATIVO') return 1;
    return 0;
  };

  const eligible = FOCUS_IDS.map((id) => pilares[id])
    .filter((p) => !p.blockedForVertical)
    .sort((a, b) => {
      const penaltyDiff = verticalRankPenalty(a) - verticalRankPenalty(b);
      if (penaltyDiff !== 0) return penaltyDiff;
      return b.score_final - a.score_final;
    });

  const linha_vertical_recomendada: FocusId | null =
    eligible.length > 0 ? eligible[0].focusId : null;

  const linha_vertical_label = linha_vertical_recomendada
    ? FOCUS_META[linha_vertical_recomendada].title
    : 'NENHUMA (Plano de Ajuste / Pausa)';

  const houve_mudanca_de_rota = Boolean(
    hasCheckpoints &&
      linha_vertical_recomendada !== null &&
      linha_vertical_recomendada !== hipotese_inicial_dia1
  );

  const mensagem_mudanca = houve_mudanca_de_rota
    ? `🔄 Mudança de Rota: No Dia 1 o DISC apontava ${FOCUS_META[hipotese_inicial_dia1].shortTitle}, mas na prática o desempenho puxou para ${FOCUS_META[linha_vertical_recomendada!].shortTitle}.`
    : null;

  const orderedPillars = FOCUS_IDS.map((id) => pilares[id]).sort((a, b) => {
    const penaltyDiff = verticalRankPenalty(a) - verticalRankPenalty(b);
    if (penaltyDiff !== 0) return penaltyDiff;
    return b.score_final - a.score_final;
  });

  let summaryReason = '';
  if (!linha_vertical_recomendada) {
    summaryReason =
      'Todos os 3 pilares estão bloqueados ou restritos pelos critérios do último checkpoint. Recomendação: NENHUMA (Plano de Ajuste / Pausa) até regularizar as travas.';
  } else {
    const rec = pilares[linha_vertical_recomendada];
    const stageDesc =
      estagio_atual === 'DIA_1'
        ? 'Estágio 0 (Dia 1: 100% Teórico)'
        : `${estagio_atual} (${Math.round(blend.theoretical * 100)}% Teórico + ${Math.round(
            blend.practical * 100
          )}% Prático)`;
    summaryReason = `${stageDesc} → Linha Vertical recomendada: ${rec.title} (Score Final ${formatDecimalPtBr(
      rec.score_final,
      1
    )} · Teórico ${formatDecimalPtBr(rec.score_teorico, 1)}${
      rec.score_pratico !== null ? ` · Prático ${formatDecimalPtBr(rec.score_pratico, 1)}` : ''
    }).`;
  }

  let currentSelectionConflict: string | null = null;
  if (member.tAllocation.useManualOverride && member.tAllocation.verticalSpecialty) {
    const selectedPillar = pilares[member.tAllocation.verticalSpecialty];
    if (selectedPillar?.blockedForVertical) {
      currentSelectionConflict = `A seleção manual em "${selectedPillar.title}" conflita com as travas atuais: ${selectedPillar.motivo_bloqueio}`;
    }
  }

  return {
    estagio_atual,
    weights: {
      theoretical: Math.round(blend.theoretical * 100),
      practical: Math.round(blend.practical * 100),
    },
    hipotese_inicial_dia1,
    linha_vertical_recomendada,
    linha_vertical_label,
    houve_mudanca_de_rota,
    mensagem_mudanca,
    pilares,
    orderedPillars,
    hasCheckpoints,
    evaluatedCycles,
    overallAverage,
    latestCheckpointScores,
    scoreOneEvents,
    complianceFailures,
    divergences,
    summaryReason,
    currentSelectionConflict,
  };
}

export function getMemberOverallCheckpointAverage(member: TeamMember): number | null {
  const averages: number[] = [];
  for (const cycle of CHECKPOINT_CYCLES) {
    const ev = evaluateCheckpoint(member.checkpoints[cycle]);
    if (ev.filledCount > 0 && ev.average !== null) {
      averages.push(ev.average);
    }
  }
  if (averages.length === 0) return null;
  return Number((averages.reduce((acc, n) => acc + n, 0) / averages.length).toFixed(2));
}

export function filterAndSortMembers(
  members: TeamMember[],
  options: {
    query?: string;
    ageFilter?: 'all' | AgeBracket;
    sortBy?: MemberSortField;
    sortDirection?: SortDirection;
  }
): TeamMember[] {
  const q = (options.query ?? '').trim().toLowerCase();
  const ageFilter = options.ageFilter ?? 'all';
  const sortBy = options.sortBy ?? 'date';
  const sortDirection = options.sortDirection ?? 'desc';
  const dir = sortDirection === 'asc' ? 1 : -1;

  const filtered = members.filter((member) => {
    if (ageFilter !== 'all' && member.ageBracket !== ageFilter) return false;
    if (!q) return true;
    return (
      member.name.toLowerCase().includes(q) ||
      member.discordNick.toLowerCase().includes(q) ||
      member.currentRole.toLowerCase().includes(q) ||
      (member.batchLabel ?? '').toLowerCase().includes(q)
    );
  });

  return [...filtered].sort((a, b) => {
    switch (sortBy) {
      case 'name':
        return a.name.localeCompare(b.name, 'pt-BR', { sensitivity: 'base' }) * dir;
      case 'role':
        return a.currentRole.localeCompare(b.currentRole, 'pt-BR', { sensitivity: 'base' }) * dir;
      case 'ageBracket': {
        const rankA = a.ageBracket === '14-17' ? 0 : 1;
        const rankB = b.ageBracket === '14-17' ? 0 : 1;
        if (rankA !== rankB) return (rankA - rankB) * dir;
        return a.name.localeCompare(b.name, 'pt-BR');
      }
      case 'average': {
        const avgA = getMemberOverallCheckpointAverage(a);
        const avgB = getMemberOverallCheckpointAverage(b);
        if (avgA === null && avgB === null) return a.name.localeCompare(b.name, 'pt-BR');
        if (avgA === null) return 1;
        if (avgB === null) return -1;
        if (avgA !== avgB) return (avgA - avgB) * dir;
        return a.name.localeCompare(b.name, 'pt-BR');
      }
      case 'date':
      default: {
        const dateA = a.assessmentDate || a.entryDate || '';
        const dateB = b.assessmentDate || b.entryDate || '';
        if (dateA !== dateB) return dateA.localeCompare(dateB) * dir;
        return (a.createdAt ?? '').localeCompare(b.createdAt ?? '') * dir;
      }
    }
  });
}

export function upsertMemberFromAssessment(
  members: TeamMember[],
  payload: {
    candidateInput: string;
    ageBracket: AgeBracket;
    assessmentDate: string;
    disc: DiscResult;
    radar: Record<string, number>;
    mode?: 'upsert' | 'isolate';
    submissionSource?: 'lideranca' | 'link_compartilhado';
    batchLabel?: string;
    discord_id?: string | null;
    ticket_id?: string | null;
  }
): {
  members: TeamMember[];
  member: TeamMember;
  isUpdate: boolean;
} {
  const { name, discordNick } = parseNameAndDiscordNick(payload.candidateInput);
  const targetKey = normalizeDiscordNick(discordNick || name);
  const mode = payload.mode ?? 'upsert';
  const nowIso = new Date().toISOString();

  if (mode === 'upsert') {
    const existingIndex = members.findIndex(
      (m) =>
        (payload.discord_id && m.discord_id && m.discord_id === payload.discord_id) ||
        normalizeDiscordNick(m.discordNick) === targetKey
    );

    if (existingIndex >= 0) {
      const existing = members[existingIndex];
      const updated: TeamMember = {
        ...existing,
        name: name || existing.name,
        discordNick: discordNick || existing.discordNick,
        discord_id: payload.discord_id ?? existing.discord_id ?? null,
        ticket_id: payload.ticket_id ?? existing.ticket_id ?? null,
        ageBracket: payload.ageBracket,
        assessmentDate: payload.assessmentDate,
        disc: payload.disc,
        radar: { ...payload.radar },
        submissionSource: payload.submissionSource ?? existing.submissionSource ?? 'lideranca',
        batchLabel: payload.batchLabel ?? existing.batchLabel,
        updatedAt: nowIso,
      };

      const nextMembers = members.map((m, i) => (i === existingIndex ? updated : m));
      return { members: nextMembers, member: updated, isUpdate: true };
    }
  }

  const generatedId =
    typeof globalThis.crypto?.randomUUID === 'function'
      ? globalThis.crypto.randomUUID()
      : `member-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

  const created: TeamMember = {
    id: generatedId,
    name: name || discordNick.replace(/^@/, ''),
    discordNick: discordNick || `@${targetKey}`,
    discord_id: payload.discord_id ?? null,
    ticket_id: payload.ticket_id ?? null,
    ageBracket: payload.ageBracket,
    currentRole: 'Batedor · Trainee (Dia 1)',
    entryDate: payload.assessmentDate,
    assessmentDate: payload.assessmentDate,
    disc: payload.disc,
    radar: { ...payload.radar },
    checkpoints: {
      30: createEmptyCheckpoint(),
      60: createEmptyCheckpoint(),
      90: createEmptyCheckpoint(),
    },
    tAllocation: {
      verticalSpecialty: '',
      horizontalSupport: [],
      useManualOverride: false,
      notes: '',
    },
    submissionSource: payload.submissionSource ?? 'lideranca',
    batchLabel: payload.batchLabel ?? '',
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  return {
    members: [created, ...members],
    member: created,
    isUpdate: false,
  };
}

export function getLatestFilledCheckpointSummary(member: TeamMember): {
  cycle: 30 | 60 | 90 | null;
  evaluation: CheckpointEvaluation | null;
} {
  const cycles: Array<30 | 60 | 90> = [90, 60, 30];
  for (const cycle of cycles) {
    const evaluation = evaluateCheckpoint(member.checkpoints[cycle]);
    if (evaluation.filledCount > 0) {
      return { cycle, evaluation };
    }
  }
  return { cycle: null, evaluation: null };
}

/* ============================================================================
 * Calendário Anual (Dia / Semana / Mês + histórico)
 * ============================================================================ */

export function parseIsoDateLocal(isoDate: string): Date {
  const match = isoDate.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return new Date();
  return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]), 12, 0, 0, 0);
}

export function toIsoDateLocal(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function addDaysIso(isoDate: string, deltaDays: number): string {
  const d = parseIsoDateLocal(isoDate);
  d.setDate(d.getDate() + deltaDays);
  return toIsoDateLocal(d);
}

export function addMonthsIso(isoDate: string, deltaMonths: number): string {
  const d = parseIsoDateLocal(isoDate);
  const targetDay = d.getDate();
  d.setDate(1);
  d.setMonth(d.getMonth() + deltaMonths);
  const lastDayOfTargetMonth = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
  d.setDate(Math.min(targetDay, lastDayOfTargetMonth));
  return toIsoDateLocal(d);
}

export function getWeekdayFromIsoDate(isoDate: string): Weekday {
  const jsDay = parseIsoDateLocal(isoDate).getDay();
  const index = jsDay === 0 ? 6 : jsDay - 1;
  return WEEKDAYS[index];
}

export function getWeekStartIso(isoDate: string): string {
  const d = parseIsoDateLocal(isoDate);
  const jsDay = d.getDay();
  const diffToMonday = jsDay === 0 ? -6 : 1 - jsDay;
  d.setDate(d.getDate() + diffToMonday);
  return toIsoDateLocal(d);
}

export function getWeekDatesIso(anchorDate: string): string[] {
  const monday = getWeekStartIso(anchorDate);
  return Array.from({ length: 7 }, (_, i) => addDaysIso(monday, i));
}

export function getDateForCurrentWeekDay(
  weekday: Weekday,
  anchorDate: string = getTodayIsoDate()
): string {
  const weekDates = getWeekDatesIso(anchorDate);
  const idx = WEEKDAYS.indexOf(weekday);
  return weekDates[idx >= 0 ? idx : 0];
}

export function getMonthGridDatesIso(year: number, monthIndex0: number): Array<{
  isoDate: string;
  dayNumber: number;
  inCurrentMonth: boolean;
}> {
  const firstOfMonth = new Date(year, monthIndex0, 1, 12, 0, 0, 0);
  const firstIso = toIsoDateLocal(firstOfMonth);
  const gridStartIso = getWeekStartIso(firstIso);

  const lastOfMonth = new Date(year, monthIndex0 + 1, 0, 12, 0, 0, 0);
  const lastIso = toIsoDateLocal(lastOfMonth);
  const lastWeekStart = getWeekStartIso(lastIso);
  const gridEndIso = addDaysIso(lastWeekStart, 6);

  const cells: Array<{ isoDate: string; dayNumber: number; inCurrentMonth: boolean }> = [];
  let cursor = gridStartIso;
  while (cursor <= gridEndIso) {
    const dt = parseIsoDateLocal(cursor);
    cells.push({
      isoDate: cursor,
      dayNumber: dt.getDate(),
      inCurrentMonth: dt.getMonth() === monthIndex0,
    });
    cursor = addDaysIso(cursor, 1);
  }
  return cells;
}

export function taskAppliesToDate(task: WeeklyTask, targetIsoDate: string): boolean {
  if (task.dueDate === targetIsoDate) return true;
  if (!task.recurringWeekly) return false;
  return getWeekdayFromIsoDate(targetIsoDate) === task.day;
}

export function isTaskCompletedOnDate(task: WeeklyTask, targetIsoDate: string): boolean {
  if (!task.recurringWeekly) {
    return task.completed || task.status === 'missao_cumprida';
  }
  if (task.completedDates.includes(targetIsoDate)) return true;
  if (targetIsoDate === task.dueDate && (task.completed || task.status === 'missao_cumprida')) {
    return true;
  }
  return false;
}

export function getTasksForPeriod(
  tasks: WeeklyTask[],
  scale: CalendarScale,
  anchorDate: string
): {
  periodLabel: string;
  startIso: string;
  endIso: string;
  tasks: WeeklyTask[];
} {
  if (scale === 'day') {
    const weekday = getWeekdayFromIsoDate(anchorDate);
    return {
      periodLabel: `${weekday}, ${formatDatePtBr(anchorDate)}`,
      startIso: anchorDate,
      endIso: anchorDate,
      tasks: tasks.filter((task) => taskAppliesToDate(task, anchorDate)),
    };
  }

  if (scale === 'week') {
    const weekDates = getWeekDatesIso(anchorDate);
    const startIso = weekDates[0];
    const endIso = weekDates[6];
    return {
      periodLabel: `Semana de ${formatDatePtBr(startIso)} a ${formatDatePtBr(endIso)}`,
      startIso,
      endIso,
      tasks: tasks.filter(
        (task) =>
          task.recurringWeekly || (task.dueDate >= startIso && task.dueDate <= endIso)
      ),
    };
  }

  const dt = parseIsoDateLocal(anchorDate);
  const year = dt.getFullYear();
  const monthIndex = dt.getMonth();
  const startIso = toIsoDateLocal(new Date(year, monthIndex, 1, 12, 0, 0, 0));
  const endIso = toIsoDateLocal(new Date(year, monthIndex + 1, 0, 12, 0, 0, 0));

  return {
    periodLabel: `${MONTH_NAMES_PT[monthIndex]} de ${year}`,
    startIso,
    endIso,
    tasks: tasks.filter(
      (task) =>
        task.recurringWeekly || (task.dueDate >= startIso && task.dueDate <= endIso)
    ),
  };
}

/* ============================================================================
 * Observações com Histórico & Board 7 Etapas
 * ============================================================================ */

export function addTaskObservation(
  task: WeeklyTask,
  text: string,
  author = 'Mestra Sawa',
  timestampIso: string = new Date().toISOString()
): WeeklyTask {
  const cleaned = text.trim();
  if (!cleaned) return task;
  const obs: TaskObservation = {
    id: `obs-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    text: cleaned,
    author: author.trim() || 'Liderança',
    createdAt: timestampIso,
    updatedAt: null,
    history: [],
  };
  return {
    ...task,
    observations: [obs, ...task.observations],
    updatedAt: timestampIso,
  };
}

export function editTaskObservation(
  task: WeeklyTask,
  observationId: string,
  nextText: string,
  timestampIso: string = new Date().toISOString()
): WeeklyTask {
  const cleaned = nextText.trim();
  if (!cleaned) return task;
  return {
    ...task,
    observations: task.observations.map((obs) => {
      if (obs.id !== observationId || obs.text === cleaned) return obs;
      return {
        ...obs,
        text: cleaned,
        updatedAt: timestampIso,
        history: [
          {
            text: obs.text,
            editedAt: obs.updatedAt ?? obs.createdAt,
          },
          ...obs.history,
        ],
      };
    }),
    updatedAt: timestampIso,
  };
}

export function deleteTaskObservation(
  task: WeeklyTask,
  observationId: string,
  timestampIso: string = new Date().toISOString()
): WeeklyTask {
  return {
    ...task,
    observations: task.observations.filter((obs) => obs.id !== observationId),
    updatedAt: timestampIso,
  };
}

export function moveTaskToStatus(
  task: WeeklyTask,
  nextStatus: TaskStatus,
  referenceDateIso?: string
): WeeklyTask {
  const targetDate = referenceDateIso ?? task.dueDate;
  const isDone = nextStatus === 'missao_cumprida';
  const nextCompletedDates = isDone
    ? Array.from(new Set([...task.completedDates, targetDate]))
    : task.completedDates.filter((d) => d !== targetDate);

  return {
    ...task,
    status: nextStatus,
    completed: isDone,
    completedDates: nextCompletedDates,
    updatedAt: new Date().toISOString(),
  };
}

export function moveTaskToCriticalFailure(
  task: WeeklyTask,
  reason: string,
  author = 'Mestra Sawa',
  referenceDateIso?: string,
  timestampIso: string = new Date().toISOString()
): WeeklyTask {
  const cleaned = reason.trim();
  if (!cleaned) {
    throw new Error('Informe o motivo da Falha Crítica para registrar no histórico de observações.');
  }
  const moved = moveTaskToStatus(task, 'falha_critica', referenceDateIso);
  return addTaskObservation(moved, `[💥 Falha Crítica] ${cleaned}`, author, timestampIso);
}

export function applyReactionShortcut(
  task: WeeklyTask,
  reaction: TaskReaction,
  referenceDateIso?: string
): WeeklyTask {
  const hasReaction = task.reactions.includes(reaction);
  const nextReactions = hasReaction
    ? task.reactions.filter((r) => r !== reaction)
    : [...task.reactions, reaction];

  const baseUpdated: WeeklyTask = {
    ...task,
    reactions: nextReactions,
    updatedAt: new Date().toISOString(),
  };

  if (hasReaction || reaction === '👀') {
    return baseUpdated;
  }

  if (reaction === '🎒') {
    return moveTaskToStatus(baseUpdated, 'na_mochila', referenceDateIso);
  }

  if (reaction === '⚔️') {
    return moveTaskToStatus(baseUpdated, 'em_missao', referenceDateIso);
  }

  const targetForFinish: TaskStatus =
    task.reviewType === 'conselho' || task.reviewType === 'ambas'
      ? 'crivo_conselho'
      : task.reviewType === 'percepcao'
      ? 'teste_percepcao'
      : 'missao_cumprida';

  return moveTaskToStatus(baseUpdated, targetForFinish, referenceDateIso);
}

export function toggleTaskCompletionForDate(
  task: WeeklyTask,
  targetDateIso: string
): WeeklyTask {
  const currentlyDone = isTaskCompletedOnDate(task, targetDateIso);
  if (!task.recurringWeekly) {
    return moveTaskToStatus(
      task,
      currentlyDone ? 'missao' : 'missao_cumprida',
      task.dueDate
    );
  }

  const nextCompletedDates = currentlyDone
    ? task.completedDates.filter((d) => d !== targetDateIso)
    : Array.from(new Set([...task.completedDates, targetDateIso]));

  const nextCompleted = !currentlyDone;
  return {
    ...task,
    completed: nextCompleted,
    status: nextCompleted
      ? 'missao_cumprida'
      : task.status === 'missao_cumprida'
      ? 'missao'
      : task.status,
    completedDates: nextCompletedDates,
    updatedAt: new Date().toISOString(),
  };
}

export function formatDecimalPtBr(value: number, fractionDigits = 2): string {
  return value.toLocaleString('pt-BR', {
    minimumFractionDigits: fractionDigits,
    maximumFractionDigits: fractionDigits,
  });
}

export function formatDatePtBr(isoDate: string | null | undefined): string {
  if (!isoDate) return '—';
  const match = isoDate.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return isoDate;
  return `${match[3]}/${match[2]}/${match[1]}`;
}

export function formatShortDatePtBr(isoDate: string | null | undefined): string {
  if (!isoDate) return '—';
  const match = isoDate.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return isoDate;
  return `${match[3]}/${match[2]}`;
}

export function formatDateTimePtBr(isoTimestamp: string | null | undefined): string {
  if (!isoTimestamp) return '—';
  const dt = new Date(isoTimestamp);
  if (Number.isNaN(dt.getTime())) return formatDatePtBr(isoTimestamp);
  const dd = String(dt.getDate()).padStart(2, '0');
  const mm = String(dt.getMonth() + 1).padStart(2, '0');
  const yyyy = dt.getFullYear();
  const hh = String(dt.getHours()).padStart(2, '0');
  const min = String(dt.getMinutes()).padStart(2, '0');
  return `${dd}/${mm}/${yyyy} às ${hh}:${min}`;
}

export function getTodayIsoDate(): string {
  const now = new Date();
  return toIsoDateLocal(now);
}
