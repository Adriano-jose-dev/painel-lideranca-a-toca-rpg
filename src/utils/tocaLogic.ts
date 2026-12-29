import {
  CHECKPOINT_CRITERIA,
  CHECKPOINT_CYCLES,
  DISC_SCENARIOS,
  DISC_TRAITS,
  MONTH_NAMES_PT,
  RADAR_ITEMS,
  T_AREAS,
  WEEKDAYS,
} from '../data/discQuestions.ts';
import type {
  AgeBracket,
  AreaCrossAssessment,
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
  MemberSortField,
  RadarItem,
  SortDirection,
  TArea,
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
    if (saldo[b] !== saldo[a]) return saldo[b] - saldo[a];
    if (mais[b] !== mais[a]) return mais[b] - mais[a];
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

  const complianceRaw = entry.scores.compliance;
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
      `Compliance & Segurança está em ${complianceScore} (critério-chave exige nota 4).`
    );
  }

  const status: CheckpointEvaluation['status'] =
    filledCount === 0 ? 'pendente' : approved ? 'aprovado' : 'atencao';

  return {
    filledCount,
    totalCriteria,
    complete: allFilled,
    average,
    complianceScore,
    hasScoreOne,
    approved,
    status,
    checks: {
      allFilled,
      averageOk,
      noScoreOne,
      complianceFour,
    },
    issues,
  };
}

/**
 * BUG-01 — Motor de Cruzamento: Autopercepção (DISC + Radar) × Entrega Real (Checkpoints 30/60/90).
 * Bloqueia recomendações quando há divergências graves (Compliance < 4, nota baixa em confiança/constância,
 * nota 1 em critério relevante ou restrição etária 14–17 para Portaria & Compliance) e explicita o motivo.
 */
const AREA_WEIGHTS: Record<
  TArea,
  {
    idealTraits: DiscTrait[];
    radarIds: string[];
    checkpointCriteria: string[];
  }
> = {
  'Comunidade & Eventos': {
    idealTraits: ['I', 'S'],
    radarIds: ['acolhimento', 'eventos', 'comunicacao'],
    checkpointCriteria: ['cultura', 'comunicacao', 'presenca'],
  },
  'Portaria & Compliance': {
    idealTraits: ['C', 'S'],
    radarIds: ['constancia', 'organizacao', 'mediacao'],
    checkpointCriteria: ['compliance', 'presenca', 'qualidade'],
  },
  Mestres: {
    idealTraits: ['D', 'I', 'C'],
    radarIds: ['narracao', 'comunicacao', 'organizacao'],
    checkpointCriteria: ['qualidade', 'comunicacao', 'cultura'],
  },
  'Artesãos & Estúdio Toca': {
    idealTraits: ['C', 'D'],
    radarIds: ['visual', 'organizacao', 'comunicacao'],
    checkpointCriteria: ['qualidade', 'presenca', 'comunicacao'],
  },
};

export function analyzeMemberCrossReference(member: TeamMember): CrossAnalysisReport {
  const evaluatedCycles: CheckpointCycle[] = [];
  const cycleAverages: number[] = [];
  const criterionTotals: Record<string, { sum: number; count: number; min: number }> = {};
  const scoreOneEvents: Array<{ cycle: CheckpointCycle; criterionLabel: string; criterionId: string }> =
    [];
  const complianceFailures: Array<{ cycle: CheckpointCycle; score: number }> = [];

  for (const cycle of CHECKPOINT_CYCLES) {
    const entry = member.checkpoints[cycle];
    const evaluation = evaluateCheckpoint(entry);
    if (evaluation.filledCount === 0) continue;

    evaluatedCycles.push(cycle);
    if (evaluation.average !== null) {
      cycleAverages.push(evaluation.average);
    }

    for (const criterion of CHECKPOINT_CRITERIA) {
      const score = entry.scores[criterion.id];
      if (typeof score !== 'number' || score < 1 || score > 4) continue;

      if (!criterionTotals[criterion.id]) {
        criterionTotals[criterion.id] = { sum: 0, count: 0, min: score };
      }
      criterionTotals[criterion.id].sum += score;
      criterionTotals[criterion.id].count += 1;
      criterionTotals[criterion.id].min = Math.min(criterionTotals[criterion.id].min, score);

      if (score === 1) {
        scoreOneEvents.push({
          cycle,
          criterionId: criterion.id,
          criterionLabel: criterion.label,
        });
      }

      if (criterion.id === 'compliance' && score < 4) {
        complianceFailures.push({ cycle, score });
      }
    }
  }

  const hasCheckpoints = evaluatedCycles.length > 0;
  const overallAverage =
    cycleAverages.length > 0
      ? Number(
          (cycleAverages.reduce((acc, value) => acc + value, 0) / cycleAverages.length).toFixed(2)
        )
      : null;

  const minComplianceScore = criterionTotals.compliance ? criterionTotals.compliance.min : null;
  const minTrustScore = criterionTotals.presenca ? criterionTotals.presenca.min : null;

  const divergences: CrossDivergence[] = [];

  if (!hasCheckpoints) {
    divergences.push({
      id: 'no-checkpoints',
      severity: 'alerta',
      title: 'Sem checkpoints reais lançados (Dias 30, 60 ou 90)',
      detail:
        'A recomendação abaixo considera apenas a autopercepção do Dia 1 (DISC + Radar). Lance ao menos o Checkpoint do Dia 30 para validar "Vontade vs. Entrega Real".',
      affectedAreas: [...T_AREAS],
    });
  }

  if (member.ageBracket === '14-17') {
    divergences.push({
      id: 'minor-portaria-block',
      severity: 'bloqueio',
      title: 'Restrição etária (14–17 anos) bloqueia Portaria & Compliance',
      detail:
        'Pelo protocolo d’A Toca RPG, integrantes na faixa 14–17 têm teto em Batedor · Trainee e não podem assumir foco principal operacional em Portaria & Compliance (dados sensíveis / CPF).',
      affectedAreas: ['Portaria & Compliance'],
    });
  }

  if (complianceFailures.length > 0) {
    const detailCycles = complianceFailures
      .map((f) => `Dia ${f.cycle} (nota ${f.score})`)
      .join(', ');
    divergences.push({
      id: 'compliance-failure-block',
      severity: 'bloqueio',
      title: 'Falha em Compliance & Segurança impede recomendar Portaria & Compliance',
      detail: `Compliance ficou abaixo de 4 em: ${detailCycles}. O critério-chave exige nota 4 absoluta para atuar em Portaria & Compliance.`,
      affectedAreas: ['Portaria & Compliance'],
    });
  }

  if (minTrustScore !== null && minTrustScore <= 2) {
    divergences.push({
      id: 'low-trust-block',
      severity: 'bloqueio',
      title: 'Baixa confiabilidade/constância (Presença & Constância ≤ 2)',
      detail: `Menor nota registrada em Presença & Constância foi ${minTrustScore}. Confiabilidade abaixo de 3 bloqueia recomendação para Portaria & Compliance.`,
      affectedAreas: ['Portaria & Compliance'],
    });
  }

  if (scoreOneEvents.length > 0) {
    const itemsList = scoreOneEvents
      .map((ev) => `Dia ${ev.cycle}: ${ev.criterionLabel}`)
      .join('; ');
    divergences.push({
      id: 'score-one-block',
      severity: 'bloqueio',
      title: 'Nota 1 registrada em checkpoint (divergência crítica)',
      detail: `Nota 1 detectada em ${itemsList}. Impede recomendar Portaria & Compliance e bloqueia áreas dependentes do critério até correção em meta SMART.`,
      affectedAreas: ['Portaria & Compliance'],
    });
  }

  if (overallAverage !== null && overallAverage < 2.5) {
    divergences.push({
      id: 'critical-low-average',
      severity: 'bloqueio',
      title: `Média real crítica (${formatDecimalPtBr(overallAverage)} < 2,50)`,
      detail:
        'A entrega real média nos checkpoints está abaixo de 2,50. A recomendação de foco principal em "T" fica suspensa para revisão/encerramento respeitoso ou plano de recuperação.',
      affectedAreas: [...T_AREAS],
    });
  } else if (overallAverage !== null && overallAverage < 3.2) {
    divergences.push({
      id: 'development-average-alert',
      severity: 'alerta',
      title: `Média real em acompanhamento (${formatDecimalPtBr(overallAverage)} < 3,20)`,
      detail:
        'A média dos checkpoints está entre 2,50 e 3,19 — indica mais 30 dias no nível atual com 1 meta SMART antes de efetivar como Guardião.',
      affectedAreas: [...T_AREAS],
    });
  }

  const areaAssessments: AreaCrossAssessment[] = T_AREAS.map((area) => {
    const config = AREA_WEIGHTS[area];
    const radarAvg =
      config.radarIds.reduce((sum, id) => sum + Number(member.radar[id] ?? 0), 0) /
      config.radarIds.length;
    const radarScore = Math.round((radarAvg / 5) * 100);
    const discBest = Math.max(...config.idealTraits.map((t) => member.disc.percent[t]));
    const predominantBonus = config.idealTraits.includes(member.disc.predominant) ? 10 : 0;
    const selfScore = Math.min(100, Math.round(radarScore * 0.65 + discBest * 0.35 + predominantBonus));

    const realCriteriaAverages = config.checkpointCriteria
      .map((id) => criterionTotals[id])
      .filter(Boolean)
      .map((entry) => entry.sum / entry.count);

    const realScore =
      realCriteriaAverages.length > 0
        ? Math.round(
            (realCriteriaAverages.reduce((acc, v) => acc + v, 0) /
              realCriteriaAverages.length /
              4) *
              100
          )
        : null;

    const reasons: string[] = [];
    const blockReasons: string[] = [];

    if (config.idealTraits.includes(member.disc.predominant)) {
      reasons.push(
        `DISC predominante ${member.disc.predominant} (${member.disc.percent[member.disc.predominant]}%) alinha com ${area}.`
      );
    } else if (config.idealTraits.includes(member.disc.secondary)) {
      reasons.push(
        `Traço secundário ${member.disc.secondary} oferece boa aderência a ${area}.`
      );
    }

    const strongRadarLabels = config.radarIds
      .filter((id) => Number(member.radar[id] ?? 0) >= 4)
      .map((id) => RADAR_ITEMS.find((r) => r.id === id)?.shortLabel ?? id);

    if (strongRadarLabels.length > 0) {
      reasons.push(`Radar elevado (≥ 4/5) em ${strongRadarLabels.join(', ')}.`);
    }

    // Regras rígidas de bloqueio para Portaria & Compliance
    if (area === 'Portaria & Compliance') {
      if (member.ageBracket === '14-17') {
        blockReasons.push('Faixa etária 14–17 impede alocação operacional em Portaria & Compliance.');
      }
      if (complianceFailures.length > 0) {
        blockReasons.push(
          `Compliance < 4 em ${complianceFailures
            .map((f) => `Dia ${f.cycle} (${f.score})`)
            .join(', ')}.`
        );
      }
      if (minTrustScore !== null && minTrustScore <= 2) {
        blockReasons.push(
          `Presença & Constância baixa (mín. ${minTrustScore}/4) compromete confiabilidade na Portaria.`
        );
      }
      if (scoreOneEvents.length > 0) {
        blockReasons.push(
          `Nota 1 em checkpoint (${scoreOneEvents
            .map((ev) => `Dia ${ev.cycle} · ${ev.criterionLabel}`)
            .join(', ')}) bloqueia recomendação para Portaria & Compliance.`
        );
      }
    }

    // Bloqueios por desempenho crítico nas demais áreas
    if (overallAverage !== null && overallAverage < 2.5) {
      blockReasons.push(
        `Média geral real (${formatDecimalPtBr(overallAverage)}) abaixo do piso de 2,50.`
      );
    }

    const areaScoreOnes = scoreOneEvents.filter((ev) =>
      config.checkpointCriteria.includes(ev.criterionId)
    );
    if (area !== 'Portaria & Compliance' && areaScoreOnes.length > 0) {
      blockReasons.push(
        `Nota 1 em critério central da área (${areaScoreOnes
          .map((ev) => `Dia ${ev.cycle} · ${ev.criterionLabel}`)
          .join(', ')}).`
      );
    }

    // Divergência "Vontade vs. Entrega Real"
    if (selfScore >= 70 && realScore !== null && realScore < 65) {
      const gapDetail = `Autopercepção alta (${selfScore}%) em ${area}, mas entrega real nos checkpoints ficou em ${realScore}%. Recomenda-se manter apenas como apoio secundário até evoluir na prática.`;
      reasons.push(gapDetail);
      if (blockReasons.length === 0) {
        divergences.push({
          id: `gap-${area}`,
          severity: 'alerta',
          title: `Divergência "Vontade vs. Entrega Real" em ${area}`,
          detail: gapDetail,
          affectedAreas: [area],
        });
      }
    } else if (realScore !== null && realScore >= 75) {
      reasons.push(`Entrega real consistente nos critérios da área (${realScore}%).`);
    }

    // Divergência específica quando autopercepção aponta Portaria mas há bloqueio
    if (area === 'Portaria & Compliance' && selfScore >= 68 && blockReasons.length > 0) {
      reasons.push(
        `Apesar da forte autopercepção (${selfScore}%), a área está bloqueada pela entrega/regra real.`
      );
    }

    const blocked = blockReasons.length > 0;
    const combinedScore =
      realScore !== null ? Math.round(selfScore * 0.4 + realScore * 0.6) : selfScore;

    const status: AreaCrossAssessment['status'] = blocked
      ? 'bloqueado'
      : realScore !== null && realScore < 65
      ? 'alerta'
      : 'apto';

    return {
      area,
      status,
      blocked,
      selfScore,
      realScore,
      combinedScore,
      reasons,
      blockReasons,
    };
  });

  const eligibleSorted = [...areaAssessments]
    .filter((a) => !a.blocked)
    .sort((a, b) => b.combinedScore - a.combinedScore);

  const recommendedPrimary: TArea | null =
    eligibleSorted.length > 0 && (overallAverage === null || overallAverage >= 2.5)
      ? eligibleSorted[0].area
      : null;

  const finalAssessments = areaAssessments.map((assessment) => {
    if (assessment.area === recommendedPrimary && !assessment.blocked) {
      return {
        ...assessment,
        status: 'recomendado' as const,
      };
    }
    return assessment;
  });

  const recommendedSupport = eligibleSorted
    .filter((a) => a.area !== recommendedPrimary)
    .slice(0, 2)
    .map((a) => a.area);

  let summaryReason = '';
  if (!recommendedPrimary) {
    summaryReason =
      'Nenhuma área está liberada como foco principal no momento devido a bloqueios graves nos checkpoints (média abaixo de 2,50 ou notas 1 nos critérios centrais). Priorize feedback estruturado e meta SMART.';
  } else {
    const rec = finalAssessments.find((a) => a.area === recommendedPrimary)!;
    const blockedPortaria = finalAssessments.find(
      (a) => a.area === 'Portaria & Compliance' && a.blocked
    );
    const portariaNote = blockedPortaria
      ? ` Portaria & Compliance foi descartada/bloqueada (${blockedPortaria.blockReasons[0]}).`
      : '';
    summaryReason = hasCheckpoints
      ? `Foco principal recomendado: ${recommendedPrimary} (aderência combinada ${rec.combinedScore}% — autopercepção ${rec.selfScore}% validada por entrega real de ${rec.realScore}% nos ciclos Dia ${evaluatedCycles.join('/')}).${portariaNote}`
      : `Recomendação preliminar (Dia 1): ${recommendedPrimary} (autopercepção ${rec.selfScore}% via DISC ${member.disc.predominant}/${member.disc.secondary} + Radar). Confirme após os Checkpoints 30/60/90.${portariaNote}`;
  }

  let currentSelectionConflict: string | null = null;
  if (member.tAllocation.verticalSpecialty) {
    const selectedAssessment = finalAssessments.find(
      (a) => a.area === member.tAllocation.verticalSpecialty
    );
    if (selectedAssessment?.blocked) {
      currentSelectionConflict = `A alocação atual em "${selectedAssessment.area}" conflita com o cruzamento real: ${selectedAssessment.blockReasons.join(' ')}`;
    }
  }

  return {
    hasCheckpoints,
    evaluatedCycles,
    overallAverage,
    minComplianceScore,
    minTrustScore,
    scoreOneEvents: scoreOneEvents.map(({ cycle, criterionLabel }) => ({
      cycle,
      criterionLabel,
    })),
    complianceFailures,
    divergences,
    areaAssessments: finalAssessments,
    recommendedPrimary,
    recommendedSupport,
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

  const created: TeamMember = {
    id: `member-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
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
 * BUG-03 — Helpers de Calendário Anual (Dia / Semana / Mês + histórico)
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
  const jsDay = parseIsoDateLocal(isoDate).getDay(); // 0=Dom, 1=Seg..6=Sab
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
 * BUG-04 — Helpers de Observações com Histórico e Board Kanban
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

/**
 * Move o card para 💥 Falha Crítica exigindo registro do motivo no histórico de observações com data/hora.
 */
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

/**
 * Atalhos visuais das reações da Guarda Alta (👀, 🎒, ⚔️, 🏁).
 * Ativar 🎒 / ⚔️ / 🏁 também avança o card para a etapa correspondente no Board.
 */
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

  // 🏁 avança conforme o tipo de revisão exigido (ou conclui se não houver revisão)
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

/* ============================================================================
 * Formatação pt-BR
 * ============================================================================ */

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
