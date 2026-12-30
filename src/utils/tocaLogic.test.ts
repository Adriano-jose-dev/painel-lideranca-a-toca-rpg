import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CHECKPOINT_CRITERIA,
  DISC_SCENARIOS,
  PUBLIC_DISC_SCENARIOS,
  RADAR_ITEMS,
  TASK_STATUS_COLUMNS,
} from '../data/discQuestions.ts';
import { createSeedMembers, createSeedTasks } from '../data/seedData.ts';
import {
  decodePortableSubmissionCode,
  encodePortableSubmissionCode,
  submitPublicDiscSubmission,
} from '../services/publicIngestion.ts';
import {
  CURRENT_SCHEMA_VERSION,
  LocalStorageTocaRepository,
  SupabaseTocaRepository,
  buildRawSubmissionRecord,
  buildSupabaseIngestionPayload,
  createTocaRepository,
  hasLeadershipRole,
  hashLeadershipPin,
  migrateLegacyTaskStatus,
  migratePersistedState,
  processRawSubmissionRecord,
} from '../services/tocaRepository.ts';
import type { DiscAnswer, DiscTrait, OptionLetter, TeamMember } from '../types/toca.ts';
import {
  addTaskObservation,
  analyzeMemberCrossReference,
  applyReactionShortcut,
  calculateDiscResult,
  createEmptyCheckpoint,
  editTaskObservation,
  evaluateCheckpoint,
  filterAndSortMembers,
  getMonthGridDatesIso,
  getTasksForPeriod,
  getTopRadarItems,
  moveTaskToCriticalFailure,
  moveTaskToStatus,
  upsertMemberFromAssessment,
  validateDiscRadarSubmission,
} from './tocaLogic.ts';

function buildUniformAnswers(maisTrait: DiscTrait, menosTrait: DiscTrait): Record<number, DiscAnswer> {
  const answers: Record<number, DiscAnswer> = {};
  for (const scenario of DISC_SCENARIOS) {
    answers[scenario.id] = { mais: maisTrait, menos: menosTrait };
  }
  return answers;
}

function buildUniformCompletedRawAnswers(
  maisTrait: OptionLetter,
  menosTrait: OptionLetter
): Record<number, { mais: OptionLetter; menos: OptionLetter }> {
  const answers: Record<number, { mais: OptionLetter; menos: OptionLetter }> = {};
  for (const scenario of PUBLIC_DISC_SCENARIOS) {
    answers[scenario.id] = { mais: maisTrait, menos: menosTrait };
  }
  return answers;
}

function makeTestMember(overrides: Partial<TeamMember> = {}): TeamMember {
  const base = createSeedMembers()[0];
  return {
    ...base,
    id: 'test-member',
    name: 'Integrante Teste',
    discordNick: '@teste_motor',
    ageBracket: '18+',
    disc: {
      mais: { D: 4, I: 4, S: 4, C: 4 },
      menos: { D: 4, I: 4, S: 4, C: 4 },
      saldo: { D: 0, I: 0, S: 0, C: 0 },
      percent: { D: 50, I: 50, S: 50, C: 50 },
      predominant: 'D',
      secondary: 'I',
    },
    radar: { r1: 3, r2: 3, r3: 3, r4: 3, r5: 3, r6: 3, r7: 3, r8: 3 },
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
    ...overrides,
  };
}

test('1. Cálculo DISC contabiliza mais, menos, saldo, percentual e predominância corretamente (letras D/I/S/C)', () => {
  const answers = buildUniformAnswers('I', 'C');
  const result = calculateDiscResult(answers);

  assert.equal(result.mais.I, 16);
  assert.equal(result.menos.C, 16);
  assert.equal(result.saldo.I, 16);
  assert.equal(result.saldo.C, -16);
  assert.equal(result.percent.I, 100);
  assert.equal(result.percent.C, 0);
  assert.equal(result.percent.D, 50);
  assert.equal(result.predominant, 'I');
});

test('2. Validação bloqueia envio incompleto e aponta primeiro cenário pendente', () => {
  const answers = buildUniformAnswers('D', 'S');
  answers[5] = { mais: 'D', menos: null };

  const radar: Record<string, number | null> = {};
  for (const item of RADAR_ITEMS) {
    radar[item.id] = 4;
  }

  const validation = validateDiscRadarSubmission({
    candidateInput: 'Marina (@marina_rpg)',
    assessmentDate: '2026-12-29',
    answers,
    radar,
  });

  assert.equal(validation.valid, false);
  assert.equal(validation.firstErrorAnchor, 'scenario-5');
  assert.deepEqual(validation.missingScenarios, [5]);
});

test('3. Exclusão mútua impede marcar a mesma opção (D/I/S/C) em "+" e "−"', () => {
  const answers = buildUniformAnswers('S', 'D');
  answers[3] = { mais: 'I', menos: 'I' };

  assert.throws(() => calculateDiscResult(answers), /Cenário 3/);

  const radar: Record<string, number | null> = {};
  for (const item of RADAR_ITEMS) radar[item.id] = 3;

  const validation = validateDiscRadarSubmission({
    candidateInput: '@teste_exclusao',
    assessmentDate: '2026-12-29',
    answers,
    radar,
  });
  assert.equal(validation.valid, false);
  assert.equal(validation.firstErrorAnchor, 'scenario-3');
});

test('4. Top 3 do Radar oficial (R1..R8) ordena pelas maiores notas respeitando ordem estável em empate', () => {
  const radar = {
    r1: 5,
    r2: 2,
    r3: 5,
    r4: 3,
    r5: 4,
    r6: 4,
    r7: 1,
    r8: 3,
  };

  const top3 = getTopRadarItems(radar, 3);
  assert.equal(top3.length, 3);
  assert.deepEqual(
    top3.map((entry) => entry.item.id),
    ['r1', 'r3', 'r5']
  );
  assert.deepEqual(
    top3.map((entry) => entry.score),
    [5, 5, 4]
  );
});

test('5. Regra de checkpoint oficial (C1..C5) aprova somente com 5 notas, média >= 3,20, sem nota 1 e C5 = 4', () => {
  assert.deepEqual(
    CHECKPOINT_CRITERIA.map((c) => c.id),
    ['c1', 'c2', 'c3', 'c4', 'c5']
  );

  const approvedEntry = {
    ...createEmptyCheckpoint(),
    scores: { c1: 3, c2: 3, c3: 3, c4: 3, c5: 4 },
  };
  const evalOk = evaluateCheckpoint(approvedEntry);
  assert.equal(evalOk.average, 3.2);
  assert.equal(evalOk.approved, true);
  assert.equal(evalOk.status, 'aprovado');
  assert.equal(evalOk.decisionTier, 'apto');
  assert.equal(evalOk.issues.length, 0);

  const complianceFailEntry = {
    ...createEmptyCheckpoint(),
    scores: { c1: 4, c2: 4, c3: 3, c4: 3, c5: 3 },
  };
  const evalComplianceFail = evaluateCheckpoint(complianceFailEntry);
  assert.equal(evalComplianceFail.average, 3.4);
  assert.equal(evalComplianceFail.approved, false);
  assert.equal(evalComplianceFail.status, 'atencao');
  assert.equal(evalComplianceFail.decisionTier, 'meta_smart_30d');
  assert.equal(evalComplianceFail.checks.complianceFour, false);

  const lowAvgEntry = {
    ...createEmptyCheckpoint(),
    scores: { c1: 2, c2: 2, c3: 2, c4: 2, c5: 4 },
  };
  const evalLowAvg = evaluateCheckpoint(lowAvgEntry);
  assert.equal(evalLowAvg.average, 2.4);
  assert.equal(evalLowAvg.decisionTier, 'encerrar');

  const scoreOneEntry = {
    ...createEmptyCheckpoint(),
    scores: { c1: 4, c2: 4, c3: 1, c4: 4, c5: 4 },
  };
  const evalScoreOne = evaluateCheckpoint(scoreOneEntry);
  assert.equal(evalScoreOne.average, 3.4);
  assert.equal(evalScoreOne.approved, false);
  assert.equal(evalScoreOne.hasScoreOne, true);
});

test('6. Upsert cria nova ficha quando o nick do Discord não existe na pasta', () => {
  const seed = createSeedMembers();
  const disc = calculateDiscResult(buildUniformAnswers('D', 'S'));
  const radar = { r1: 3, r2: 4, r3: 5, r4: 5, r5: 4, r6: 4, r7: 2, r8: 5 };

  const res = upsertMemberFromAssessment(seed, {
    candidateInput: 'Rafael "Lobo" Dias (@lobo_batedor)',
    ageBracket: '18+',
    assessmentDate: '2026-12-29',
    disc,
    radar,
  });

  assert.equal(res.isUpdate, false);
  assert.equal(res.members.length, seed.length + 1);
  assert.equal(res.member.name, 'Rafael "Lobo" Dias');
  assert.equal(res.member.discordNick, '@lobo_batedor');
  assert.equal(res.member.disc.predominant, 'D');
});

test('7. Upsert atualiza DISC/Radar preservando checkpoints e alocação em "T" para nick existente', () => {
  const seed = createSeedMembers();
  const disc = calculateDiscResult(buildUniformAnswers('C', 'I'));
  const radar = { r1: 4, r2: 5, r3: 5, r4: 4, r5: 3, r6: 4, r7: 4, r8: 5 };

  const res = upsertMemberFromAssessment(seed, {
    candidateInput: 'Lívia "Tupã" Mendes (TUPA_MESTRA)',
    ageBracket: '18+',
    assessmentDate: '2026-12-29',
    disc,
    radar,
  });

  assert.equal(res.isUpdate, true);
  assert.equal(res.members.length, seed.length);
  assert.equal(res.member.disc.predominant, 'C');
  assert.equal(res.member.checkpoints[30].scores.c5, 4);
  assert.equal(res.member.checkpoints[60].scores.c4, 4);
  assert.equal(res.member.tAllocation.useManualOverride, false);
  assert.ok(res.member.tAllocation.notes.includes('Destaque natural'));
});

test('8. Motor Dinâmico v4: pesos progressivos (Dia 1, CP30, CP60, CP90) e recência (20%/30%/50%)', () => {
  // Estágio 0 (DIA_1): 100% T
  const memberDay1 = makeTestMember({
    disc: {
      mais: { D: 2, I: 10, S: 4, C: 0 },
      menos: { D: 2, I: 0, S: 2, C: 12 },
      saldo: { D: 0, I: 10, S: 2, C: -12 },
      percent: { D: 50, I: 81, S: 56, C: 13 },
      predominant: 'I',
      secondary: 'S',
    },
    radar: { r1: 5, r2: 4, r3: 2, r4: 2, r5: 3, r6: 3, r7: 4, r8: 2 },
  });

  const repDay1 = analyzeMemberCrossReference(memberDay1);
  assert.equal(repDay1.estagio_atual, 'DIA_1');
  assert.deepEqual(repDay1.weights, { theoretical: 100, practical: 0 });
  assert.equal(repDay1.hipotese_inicial_dia1, 'FOCO_A');
  assert.equal(repDay1.linha_vertical_recomendada, 'FOCO_A');
  assert.equal(repDay1.pilares.FOCO_A.score_pratico, null);
  assert.equal(repDay1.pilares.FOCO_A.score_final, repDay1.pilares.FOCO_A.score_teorico);

  // Estágio 1 (CP30): 60% T + 40% P
  const memberCp30 = makeTestMember({
    disc: {
      mais: { D: 8, I: 4, S: 2, C: 2 },
      menos: { D: 0, I: 4, S: 6, C: 6 },
      saldo: { D: 8, I: 0, S: -4, C: -4 },
      percent: { D: 80, I: 80, S: 80, C: 80 },
      predominant: 'D',
      secondary: 'I',
    },
    radar: { r1: 4, r2: 4, r3: 4, r4: 4, r5: 4, r6: 4, r7: 4, r8: 4 }, // T = 80 em todos
    checkpoints: {
      30: { scores: { c1: 4, c2: 4, c3: 4, c4: 4, c5: 4 }, notes: '', updatedAt: '2026-12-01' }, // P = 100
      60: createEmptyCheckpoint(),
      90: createEmptyCheckpoint(),
    },
  });
  const rep30 = analyzeMemberCrossReference(memberCp30);
  assert.equal(rep30.estagio_atual, 'CP30');
  assert.deepEqual(rep30.weights, { theoretical: 60, practical: 40 });
  // 0.6*80 + 0.4*100 = 88.0
  assert.equal(rep30.pilares.FOCO_A.score_teorico, 80);
  assert.equal(rep30.pilares.FOCO_A.score_pratico, 100);
  assert.equal(rep30.pilares.FOCO_A.score_final, 88);

  // Estágio 2 (CP60): 35% T + 65% P, com recência CP30=20% e CP60=30% -> pesos 0.4 e 0.6
  const memberCp60: TeamMember = {
    ...memberCp30,
    checkpoints: {
      30: { scores: { c1: 3, c2: 3, c3: 3, c4: 3, c5: 4 }, notes: '', updatedAt: '2026-12-01' }, // c1..c4=75, c5=100
      60: { scores: { c1: 4, c2: 4, c3: 4, c4: 4, c5: 4 }, notes: '', updatedAt: '2026-12-15' }, // all=100
      90: createEmptyCheckpoint(),
    },
  };
  const rep60 = analyzeMemberCrossReference(memberCp60);
  assert.equal(rep60.estagio_atual, 'CP60');
  assert.deepEqual(rep60.weights, { theoretical: 35, practical: 65 });
  // Weighted c1..c4 = 0.4*75 + 0.6*100 = 90 => P(FOCO_A) = 90 => S_final = 0.35*80 + 0.65*90 = 86.5
  assert.equal(rep60.pilares.FOCO_A.score_pratico, 90);
  assert.equal(rep60.pilares.FOCO_A.score_final, 86.5);

  // Estágio 3 (CP90): 20% T + 80% P, recência 20% / 30% / 50%
  const memberCp90: TeamMember = {
    ...memberCp60,
    checkpoints: {
      30: { scores: { c1: 3, c2: 3, c3: 3, c4: 3, c5: 4 }, notes: '', updatedAt: '2026-10-01' }, // 75
      60: { scores: { c1: 3, c2: 3, c3: 3, c4: 3, c5: 4 }, notes: '', updatedAt: '2026-11-01' }, // 75
      90: { scores: { c1: 4, c2: 4, c3: 4, c4: 4, c5: 4 }, notes: '', updatedAt: '2026-12-01' }, // 100
    },
  };
  const rep90 = analyzeMemberCrossReference(memberCp90);
  assert.equal(rep90.estagio_atual, 'CP90');
  assert.deepEqual(rep90.weights, { theoretical: 20, practical: 80 });
  // Weighted c1..c4 = 0.2*75 + 0.3*75 + 0.5*100 = 87.5 => S_final = 0.2*80 + 0.8*87.5 = 86.0
  assert.equal(rep90.pilares.FOCO_A.score_pratico, 87.5);
  assert.equal(rep90.pilares.FOCO_A.score_final, 86);
});

test('9. Motor Dinâmico v4: Travas horizontais (Foco A, B e C), RESTRITO no CP30, Mudança de Rota e NENHUMA', () => {
  const [livia, caio] = createSeedMembers();

  // Caio (seed): Dia 1 aponta FOCO_B (Portaria/Compliance), mas CP30 tem C5=3 e faixa 14-17 -> Bloqueio + Mudança de Rota para FOCO_C
  const caioCross = analyzeMemberCrossReference(caio);
  assert.equal(caioCross.estagio_atual, 'CP30');
  assert.equal(caioCross.hipotese_inicial_dia1, 'FOCO_B');
  assert.equal(caioCross.pilares.FOCO_B.status_horizontal, 'BLOQUEADO');
  assert.equal(caioCross.pilares.FOCO_B.blockedForVertical, true);
  assert.ok(caioCross.pilares.FOCO_B.motivo_bloqueio?.includes('Compliance'));
  assert.equal(caioCross.linha_vertical_recomendada, 'FOCO_C');
  assert.equal(caioCross.houve_mudanca_de_rota, true);
  assert.ok(caioCross.mensagem_mudanca?.includes('Mudança de Rota'));

  // FOCO_A bloqueia quando C2 < 3 ou C1 < 3; FOCO_C fica RESTRITO no CP30 quando C4 < 3
  const cp30Restricted = makeTestMember({
    checkpoints: {
      30: { scores: { c1: 3, c2: 2, c3: 3, c4: 2, c5: 3 }, notes: '', updatedAt: '2026-12-20' },
      60: createEmptyCheckpoint(),
      90: createEmptyCheckpoint(),
    },
  });
  const rep30Rest = analyzeMemberCrossReference(cp30Restricted);
  assert.equal(rep30Rest.pilares.FOCO_A.status_horizontal, 'BLOQUEADO');
  assert.equal(rep30Rest.pilares.FOCO_B.status_horizontal, 'BLOQUEADO');
  assert.equal(rep30Rest.pilares.FOCO_C.status_horizontal, 'RESTRITO');

  // No CP60, C4 < 3 vira BLOQUEADO -> todos os 3 bloqueados -> NENHUMA (Plano de Ajuste / Pausa)
  const cp60AllBlocked: TeamMember = {
    ...cp30Restricted,
    checkpoints: {
      30: { scores: { c1: 3, c2: 3, c3: 3, c4: 3, c5: 4 }, notes: '', updatedAt: '2026-11-20' },
      60: { scores: { c1: 2, c2: 2, c3: 2, c4: 2, c5: 3 }, notes: '', updatedAt: '2026-12-20' },
      90: createEmptyCheckpoint(),
    },
  };
  const repAllBlocked = analyzeMemberCrossReference(cp60AllBlocked);
  assert.equal(repAllBlocked.pilares.FOCO_A.status_horizontal, 'BLOQUEADO');
  assert.equal(repAllBlocked.pilares.FOCO_B.status_horizontal, 'BLOQUEADO');
  assert.equal(repAllBlocked.pilares.FOCO_C.status_horizontal, 'BLOQUEADO');
  assert.equal(repAllBlocked.linha_vertical_recomendada, null);
  assert.equal(repAllBlocked.linha_vertical_label, 'NENHUMA (Plano de Ajuste / Pausa)');

  // Integrante 18+ com nota 1 em C3 no último checkpoint também bloqueia FOCO_B
  const memberWithScoreOne: TeamMember = {
    ...livia,
    checkpoints: {
      ...livia.checkpoints,
      60: {
        scores: { c1: 4, c2: 4, c3: 1, c4: 4, c5: 4 },
        notes: 'Falha grave de postura',
        updatedAt: '2026-12-29',
      },
    },
  };
  const scoreOneCross = analyzeMemberCrossReference(memberWithScoreOne);
  assert.equal(scoreOneCross.pilares.FOCO_B.status_horizontal, 'BLOQUEADO');
  assert.equal(scoreOneCross.scoreOneEvents.length, 1);
});

test('10. Motor Dinâmico v4: Convergência vs. Distanciamento (Δ = P - T) classifica os 4 estados corretamente', () => {
  // FOCO_A: T alto (90) e P baixo (60, C2=2 bloqueia) -> DISTANCIAMENTO_NEGATIVO
  // FOCO_B: T moderado (57.5) e P alto (91.25) -> Δ = +33.8 > +15 e P >= 75 -> DESCOBERTA_PRATICA
  // FOCO_C: T alto (80) e P alto (86.25) -> |Δ| <= 15 -> CONVERGENTE
  const member = makeTestMember({
    disc: {
      mais: { D: 6, I: 6, S: 2, C: 2 },
      menos: { D: 2, I: 0, S: 8, C: 6 },
      saldo: { D: 4, I: 6, S: -6, C: -4 },
      percent: { D: 90, I: 100, S: 80, C: 70 },
      predominant: 'I',
      secondary: 'D',
    },
    // T(A) = 0.5*90 + 0.5*90 = 90
    // T(B) = 0.5*75 + 0.5*40 = 57.5
    // T(C) = 0.5*80 + 0.5*80 = 80
    radar: { r1: 5, r2: 4, r3: 2, r4: 4, r5: 4, r6: 4, r7: 4.5, r8: 2 },
    checkpoints: {
      30: { scores: { c1: 3, c2: 2, c3: 3, c4: 4, c5: 4 }, notes: '', updatedAt: '2026-12-10' },
      60: { scores: { c1: 3, c2: 2, c3: 3, c4: 4, c5: 4 }, notes: '', updatedAt: '2026-12-25' },
      90: createEmptyCheckpoint(),
    },
  });

  const rep = analyzeMemberCrossReference(member);
  assert.equal(rep.hipotese_inicial_dia1, 'FOCO_A');
  assert.equal(rep.pilares.FOCO_A.alinhamento, 'DISTANCIAMENTO_NEGATIVO');
  assert.equal(rep.pilares.FOCO_B.alinhamento, 'DESCOBERTA_PRATICA');
  assert.equal(rep.pilares.FOCO_B.status_horizontal, 'LIBERADO');
  assert.equal(rep.pilares.FOCO_C.alinhamento, 'CONVERGENTE');
  assert.equal(rep.pilares.FOCO_C.status_horizontal, 'LIBERADO');
  assert.equal(rep.houve_mudanca_de_rota, true);
  assert.notEqual(rep.linha_vertical_recomendada, 'FOCO_A');

  // BAIXA_AFINIDADE: T < 70 e P < 75 (ex.: C1=3, C2=3, C3=2 -> P_A = 67.5)
  const lowAffinity = makeTestMember({
    disc: {
      mais: { D: 4, I: 2, S: 2, C: 8 },
      menos: { D: 2, I: 6, S: 6, C: 2 },
      saldo: { D: 2, I: -4, S: -4, C: 6 },
      percent: { D: 56, I: 38, S: 38, C: 69 },
      predominant: 'C',
      secondary: 'D',
    },
    radar: { r1: 2, r2: 2, r3: 4, r4: 4, r5: 4, r6: 4, r7: 2, r8: 4 },
    checkpoints: {
      30: { scores: { c1: 3, c2: 3, c3: 2, c4: 4, c5: 4 }, notes: '', updatedAt: '2026-12-20' },
      60: createEmptyCheckpoint(),
      90: createEmptyCheckpoint(),
    },
  });
  const repLow = analyzeMemberCrossReference(lowAffinity);
  assert.equal(repLow.pilares.FOCO_A.alinhamento, 'BAIXA_AFINIDADE');
  assert.equal(repLow.pilares.FOCO_A.status_horizontal, 'EM_DESENVOLVIMENTO');
});

test('11. BUG-02: Modo isolado cria múltiplas fichas separadas mesmo para envios consecutivos', () => {
  const seed = createSeedMembers();
  const disc = calculateDiscResult(buildUniformAnswers('S', 'D'));
  const radar = { r1: 5, r2: 4, r3: 4, r4: 3, r5: 4, r6: 3, r7: 4, r8: 5 };

  const first = upsertMemberFromAssessment(seed, {
    candidateInput: 'Lívia "Tupã" Mendes (@tupa_mestra)',
    ageBracket: '18+',
    assessmentDate: '2026-12-29',
    disc,
    radar,
    mode: 'isolate',
    submissionSource: 'link_compartilhado',
    batchLabel: 'Turma Dez/26',
  });

  assert.equal(first.isUpdate, false);
  assert.equal(first.members.length, seed.length + 1);
  assert.equal(first.member.submissionSource, 'link_compartilhado');
  assert.equal(first.member.batchLabel, 'Turma Dez/26');
});

test('12. BUG-02: Busca e ordenação por data, nome, cargo, faixa etária e média funcionam', () => {
  const seed = createSeedMembers();

  const byAvgDesc = filterAndSortMembers(seed, { sortBy: 'average', sortDirection: 'desc' });
  assert.equal(byAvgDesc[0].id, 'seed-livia-tupa');

  const byAvgAsc = filterAndSortMembers(seed, { sortBy: 'average', sortDirection: 'asc' });
  assert.equal(byAvgAsc[0].id, 'seed-caio-corvo');

  const byAgeAsc = filterAndSortMembers(seed, { sortBy: 'ageBracket', sortDirection: 'asc' });
  assert.equal(byAgeAsc[0].ageBracket, '14-17');

  const byNameAsc = filterAndSortMembers(seed, { sortBy: 'name', sortDirection: 'asc' });
  assert.equal(byNameAsc[0].id, 'seed-caio-corvo');

  const filteredMinor = filterAndSortMembers(seed, { ageFilter: '14-17' });
  assert.equal(filteredMinor.length, 1);
  assert.equal(filteredMinor[0].id, 'seed-caio-corvo');
});

test('13. Migração automática (schema v4): converte 4 status antigos, Radar legado, Checkpoints legados e Alocação T', () => {
  assert.equal(migrateLegacyTaskStatus('a_fazer'), 'missao');
  assert.equal(migrateLegacyTaskStatus('em_andamento'), 'em_missao');
  assert.equal(migrateLegacyTaskStatus('bloqueado'), 'falha_critica');
  assert.equal(migrateLegacyTaskStatus('concluido'), 'missao_cumprida');

  const [seedMember] = createSeedMembers();
  const legacyV2 = {
    schemaVersion: 2,
    members: [
      {
        ...seedMember,
        id: 'legacy-member',
        radar: {
          acolhimento: 5,
          mediacao: 4,
          organizacao: 3,
          narracao: 4,
          eventos: 5,
          comunicacao: 3,
          visual: 2,
          constancia: 4,
        },
        checkpoints: {
          30: {
            scores: { presenca: 4, qualidade: 3, comunicacao: 4, cultura: 3, compliance: 4 },
            notes: 'Legado',
            updatedAt: '2026-11-01',
          },
          60: { scores: {}, notes: '', updatedAt: null },
          90: { scores: {}, notes: '', updatedAt: null },
        },
        tAllocation: {
          verticalSpecialty: 'Portaria & Compliance',
          horizontalNotes: 'Notas antigas',
          decision: 'Decisão antiga',
          updatedAt: '2026-11-01',
        },
      },
    ],
    tasks: [
      {
        id: 'legacy-afazer',
        title: 'Tarefa antiga A Fazer',
        day: 'Domingo' as const,
        category: 'Gestão Geral' as const,
        recurringWeekly: true,
        status: 'a_fazer',
        completed: false,
      },
      {
        id: 'legacy-andamento',
        title: 'Tarefa antiga Em Andamento',
        day: 'Quinta' as const,
        category: 'Mestres' as const,
        recurringWeekly: false,
        status: 'em_andamento',
        completed: false,
      },
      {
        id: 'legacy-bloqueado',
        title: 'Tarefa antiga Bloqueado',
        day: 'Sexta' as const,
        category: 'Portaria & Compliance' as const,
        recurringWeekly: false,
        status: 'bloqueado',
        completed: false,
      },
      {
        id: 'legacy-concluido',
        title: 'Tarefa antiga Concluído',
        day: 'Segunda' as const,
        category: 'Comunidade & Eventos' as const,
        recurringWeekly: false,
        status: 'concluido',
        completed: true,
      },
    ],
  };

  const migrated = migratePersistedState(
    legacyV2 as unknown as Parameters<typeof migratePersistedState>[0],
    '2026-12-29'
  );
  assert.equal(migrated.schemaVersion, CURRENT_SCHEMA_VERSION);
  assert.equal(migrated.schemaVersion, 4);

  // Member migration
  const m = migrated.members[0];
  assert.equal(m.radar.r1, 5);
  assert.equal(m.radar.r3, 4);
  assert.equal(m.radar.r6, 2);
  assert.equal(m.radar.r8, 4);
  assert.equal(m.checkpoints[30].scores.c1, 4);
  assert.equal(m.checkpoints[30].scores.c5, 4);
  assert.equal(m.tAllocation.verticalSpecialty, 'FOCO_B');
  assert.equal(m.tAllocation.useManualOverride, false);

  // Task migration
  assert.equal(migrated.tasks[0].dueDate, '2027-01-03');
  assert.equal(migrated.tasks[0].status, 'missao');
  assert.equal(migrated.tasks[0].reviewType, 'nenhuma');
  assert.equal(migrated.tasks[1].status, 'em_missao');
  assert.equal(migrated.tasks[2].status, 'falha_critica');
  assert.equal(migrated.tasks[3].status, 'missao_cumprida');
  assert.equal(migrated.tasks[3].completed, true);
});

test('14. BUG-03: Calendário anual cobre todos os meses e filtra períodos Dia, Semana e Mês incluindo datas anteriores', () => {
  const tasks = createSeedTasks('2026-12-29');

  const dayView = getTasksForPeriod(tasks, 'day', '2026-12-28');
  assert.ok(dayView.tasks.some((t) => t.id === 'task-seg-portaria'));

  const weekView = getTasksForPeriod(tasks, 'week', '2026-12-29');
  assert.equal(weekView.startIso, '2026-12-28');
  assert.equal(weekView.endIso, '2027-01-03');
  assert.equal(weekView.tasks.some((t) => t.id === 'task-hist-semana-passada'), false);

  const prevWeekView = getTasksForPeriod(tasks, 'week', '2026-12-24');
  assert.equal(prevWeekView.tasks.some((t) => t.id === 'task-hist-semana-passada'), true);

  const febGrid = getMonthGridDatesIso(2026, 1);
  assert.equal(febGrid.length % 7, 0);
  assert.equal(febGrid.filter((c) => c.inCurrentMonth).length, 28);
});

test('15. BUG-04: Observações registram data e preservam histórico de edições anteriores', () => {
  const [task] = createSeedTasks('2026-12-29');
  const withObs = addTaskObservation(
    task,
    'Primeira anotação da Sawa',
    'Mestra Sawa',
    '2026-12-29T10:00:00.000Z'
  );
  assert.equal(withObs.observations.length, task.observations.length + 1);
  const createdObs = withObs.observations[0];
  assert.equal(createdObs.createdAt, '2026-12-29T10:00:00.000Z');
  assert.equal(createdObs.history.length, 0);

  const edited = editTaskObservation(
    withObs,
    createdObs.id,
    'Anotação atualizada após reunião',
    '2026-12-29T11:30:00.000Z'
  );
  const updatedObs = edited.observations[0];
  assert.equal(updatedObs.text, 'Anotação atualizada após reunião');
  assert.equal(updatedObs.updatedAt, '2026-12-29T11:30:00.000Z');
  assert.equal(updatedObs.history.length, 1);
  assert.equal(updatedObs.history[0].text, 'Primeira anotação da Sawa');
  assert.equal(updatedObs.history[0].editedAt, '2026-12-29T10:00:00.000Z');
});

test('16. Board 7 Etapas: ordem oficial, Missão Cumprida (completed=true), Falha Crítica com motivo obrigatório e reações', () => {
  assert.deepEqual(
    TASK_STATUS_COLUMNS.map((c) => c.id),
    [
      'missao',
      'na_mochila',
      'em_missao',
      'crivo_conselho',
      'teste_percepcao',
      'falha_critica',
      'missao_cumprida',
    ]
  );

  const tasks = createSeedTasks('2026-12-29');
  const target = tasks.find((t) => t.id === 'task-sex-comunidade')!;
  assert.equal(target.status, 'na_mochila');
  assert.equal(target.completed, false);

  const viaSword = applyReactionShortcut(target, '⚔️');
  assert.equal(viaSword.status, 'em_missao');
  assert.ok(viaSword.reactions.includes('⚔️'));

  assert.throws(() => moveTaskToCriticalFailure(viaSword, '   ', 'Mestra Sawa'), /motivo/i);

  const failed = moveTaskToCriticalFailure(
    viaSword,
    'Faltou validar lista de sugestões antes da publicação',
    'Mestra Sawa',
    viaSword.dueDate,
    '2026-12-29T15:40:00.000Z'
  );
  assert.equal(failed.status, 'falha_critica');
  assert.equal(failed.completed, false);
  assert.equal(
    failed.observations[0].text,
    '[💥 Falha Crítica] Faltou validar lista de sugestões antes da publicação'
  );
  assert.equal(failed.observations[0].createdAt, '2026-12-29T15:40:00.000Z');

  const doneViaFlag = applyReactionShortcut(failed, '🏁');
  assert.equal(doneViaFlag.status, 'missao_cumprida');
  assert.equal(doneViaFlag.completed, true);
  assert.ok(doneViaFlag.completedDates.includes(doneViaFlag.dueDate));

  const councilTask = { ...target, reviewType: 'conselho' as const, reactions: [] };
  const toCouncil = applyReactionShortcut(councilTask, '🏁');
  assert.equal(toCouncil.status, 'crivo_conselho');
  assert.equal(toCouncil.completed, false);

  const doneDirect = moveTaskToStatus(toCouncil, 'missao_cumprida');
  assert.equal(doneDirect.status, 'missao_cumprida');
  assert.equal(doneDirect.completed, true);
});

test('17. Documento oficial (Parte 3.1/3.2) & sigilo da Seção 3.3: opções (D)(I)(S)(C) exatas e 8 itens R1..R8 sem gabarito', () => {
  assert.equal(PUBLIC_DISC_SCENARIOS.length, 16);
  for (const scenario of PUBLIC_DISC_SCENARIOS) {
    assert.deepEqual(
      scenario.options.map((o) => o.letter),
      ['D', 'I', 'S', 'C']
    );
    for (const opt of scenario.options) {
      assert.equal('trait' in opt, false);
      assert.doesNotMatch(opt.text, /Red flag|Gabarito|Dominância|Influência|Estabilidade|Conformidade/i);
    }
  }

  assert.deepEqual(
    RADAR_ITEMS.map((i) => i.id),
    ['r1', 'r2', 'r3', 'r4', 'r5', 'r6', 'r7', 'r8']
  );
  assert.equal(RADAR_ITEMS[0].label, 'Anfitrião de Chat e Calls');
  assert.equal(RADAR_ITEMS[7].label, 'Mediação e Proteção');
});

test('18. Payload de ingestão anônima e comprovante portátil (TOCA1:<base64>) preservam dados brutos sem gabarito', () => {
  const rawAnswers = buildUniformCompletedRawAnswers('I', 'C');
  const radar: Record<string, number> = {};
  for (const item of RADAR_ITEMS) radar[item.id] = 4;

  const record = buildRawSubmissionRecord({
    candidateInput: 'Marina "Coruja" (@marina_pub)',
    ageBracket: '18+',
    assessmentDate: '2026-12-29',
    batchLabel: 'Turma Pública',
    discord_id: '555666777888999000',
    ticket_id: 'ticket-0108',
    rawAnswers,
    radar,
    source: 'public_link',
  });

  assert.equal(record.status, 'pending_triage');
  assert.equal('disc' in record, false);

  const supabasePayload = buildSupabaseIngestionPayload(record);
  assert.equal(supabasePayload.nome_candidato, 'Marina "Coruja"');
  assert.equal(supabasePayload.discord_nick, '@marina_pub');
  assert.equal(supabasePayload.lote_codigo, 'Turma Pública');
  assert.equal(supabasePayload.faixa_etaria, '18+');
  assert.equal(supabasePayload.discord_id, '555666777888999000');
  assert.equal(supabasePayload.ticket_id, 'ticket-0108');
  assert.equal(supabasePayload.origem, 'public_link');
  assert.equal(supabasePayload.status, 'pending_triage');
  assert.equal('disc' in supabasePayload, false);
  assert.equal(Object.keys(supabasePayload.respostas_disc).length, 16);
  assert.equal(Object.keys(supabasePayload.radar_scores).length, 8);

  const portable = encodePortableSubmissionCode(record);
  assert.ok(portable.startsWith('TOCA1:'));
  assert.equal(portable.includes('Dominância'), false);

  const decoded = decodePortableSubmissionCode(portable);
  assert.equal(decoded.candidateInput, 'Marina "Coruja" (@marina_pub)');
  assert.equal(decoded.discord_id, '555666777888999000');
  assert.equal(decoded.ticket_id, 'ticket-0108');
  assert.equal(decoded.rawAnswers[1].mais, 'I');
  assert.equal(decoded.radar.r1, 4);
});

test('19. Processamento na Liderança apura payload bruto (D/I/S/C e legado A/B/C/D), cria ficha isolada e bloqueia Foco B para 14-17', () => {
  const seed = createSeedMembers();
  const rawAnswers = buildUniformCompletedRawAnswers('C', 'I');
  const radar: Record<string, number> = {
    r1: 3,
    r2: 2,
    r3: 5,
    r4: 4,
    r5: 3,
    r6: 4,
    r7: 4,
    r8: 5,
  };

  const rawSub = buildRawSubmissionRecord({
    candidateInput: 'Bruno "Coruja" (@bruno_triagem)',
    ageBracket: '14-17',
    assessmentDate: '2026-12-29',
    batchLabel: 'Lote Dez/26',
    discord_id: '987654321098765432',
    ticket_id: 'ticket-0042',
    rawAnswers,
    radar,
    source: 'public_link',
  });

  const processed = processRawSubmissionRecord(seed, rawSub, 'isolate');
  assert.equal(processed.isUpdate, false);
  assert.equal(processed.members.length, seed.length + 1);
  assert.equal(processed.member.disc.predominant, 'C');
  assert.equal(processed.member.discord_id, '987654321098765432');
  assert.equal(processed.member.ticket_id, 'ticket-0042');
  assert.equal(processed.member.submissionSource, 'link_compartilhado');
  assert.equal(processed.processedSubmission.status, 'processed');

  // Foco B (Portaria/Compliance/<13) bloqueado para faixa 14-17 mesmo no Dia 1
  const cross = analyzeMemberCrossReference(processed.member);
  assert.equal(cross.pilares.FOCO_B.status_horizontal, 'BLOQUEADO');
  assert.notEqual(cross.linha_vertical_recomendada, 'FOCO_B');

  // Retrocompatibilidade com comprovante antigo em letras A/B/C/D (embaralhamento v2.1/v3 preservado por cenário)
  const legacyRawAnswers: Record<number, { mais: OptionLetter; menos: OptionLetter }> = {};
  for (let id = 1; id <= 16; id += 1) {
    legacyRawAnswers[id] = { mais: 'A' as unknown as OptionLetter, menos: 'B' as unknown as OptionLetter };
  }
  const legacySub = {
    ...rawSub,
    id: 'sub-legacy-abcd',
    candidateInput: 'Legado (@legado_abcd)',
    rawAnswers: legacyRawAnswers,
  };
  const legacyProcessed = processRawSubmissionRecord(seed, legacySub, 'isolate');
  const totalMais =
    legacyProcessed.member.disc.mais.D +
    legacyProcessed.member.disc.mais.I +
    legacyProcessed.member.disc.mais.S +
    legacyProcessed.member.disc.mais.C;
  const totalMenos =
    legacyProcessed.member.disc.menos.D +
    legacyProcessed.member.disc.menos.I +
    legacyProcessed.member.disc.menos.S +
    legacyProcessed.member.disc.menos.C;
  assert.equal(totalMais, 16);
  assert.equal(totalMenos, 16);
  assert.equal(legacyProcessed.member.disc.mais.D, 4);
  assert.equal(legacyProcessed.member.disc.mais.I, 4);
  assert.equal(legacyProcessed.member.disc.mais.S, 4);
  assert.equal(legacyProcessed.member.disc.mais.C, 4);
});

test('20. Hash de PIN leve da Liderança é determinístico e diferencia senhas distintas', () => {
  const h1 = hashLeadershipPin('toca2026');
  const h2 = hashLeadershipPin('toca2026');
  const h3 = hashLeadershipPin('outra123');
  assert.equal(h1, h2);
  assert.notEqual(h1, h3);
  assert.match(h1, /^pin_[0-9a-f]{8}$/);
});

test('21. Supabase INSERT público (public.disc_submissions): envia colunas oficiais e omite TOCA1: quando nuvem responde OK', async () => {
  const captured: Array<{ url: string; method: string; headers: Headers; body: Record<string, unknown> }> = [];
  const mockFetch: typeof fetch = async (input, init) => {
    const url = typeof input === 'string' ? input : input.toString();
    captured.push({
      url,
      method: init?.method ?? 'GET',
      headers: new Headers(init?.headers),
      body: init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : {},
    });
    return new Response(null, { status: 201 });
  };

  const radar: Record<string, number> = { r1: 5, r2: 4, r3: 3, r4: 4, r5: 5, r6: 3, r7: 4, r8: 5 };
  const { receipt } = await submitPublicDiscSubmission(
    {
      candidateInput: 'Helena "Brisa" (@brisa_toca)',
      ageBracket: '18+',
      assessmentDate: '2026-12-30',
      batchLabel: 'Lote-2026-12',
      discord_id: '123456789012345678',
      ticket_id: 'ticket-0777',
      rawAnswers: buildUniformCompletedRawAnswers('I', 'C'),
      radar,
      source: 'public_link',
    },
    {
      supabaseUrl: 'https://demo-toca.supabase.co',
      supabaseAnonKey: 'anon-test-key',
      mode: 'supabase_anon_insert',
      tableName: 'disc_submissions',
      fetchImpl: mockFetch,
    }
  );

  assert.equal(captured.length, 1);
  assert.equal(captured[0].url, 'https://demo-toca.supabase.co/rest/v1/disc_submissions');
  assert.equal(captured[0].method, 'POST');
  assert.equal(captured[0].headers.get('apikey'), 'anon-test-key');
  assert.equal(captured[0].headers.get('authorization'), 'Bearer anon-test-key');
  assert.equal(captured[0].body.lote_codigo, 'Lote-2026-12');
  assert.equal(captured[0].body.discord_id, '123456789012345678');
  assert.equal(captured[0].body.ticket_id, 'ticket-0777');
  assert.equal(captured[0].body.faixa_etaria, '18+');
  assert.equal(Object.keys(captured[0].body.respostas_disc as object).length, 16);
  assert.equal((captured[0].body.radar_scores as Record<string, number>).r1, 5);

  assert.equal(receipt.deliveredToCloud, true);
  assert.equal(receipt.fallbackUsed, false);
  assert.equal(receipt.networkError, null);
  assert.equal(receipt.portableCode, null);
});

test('22. Contingência TOCA1: em falha de rede no INSERT do Supabase gera backup copiável sem perder dados', async () => {
  const failingFetch: typeof fetch = async () => {
    throw new TypeError('Failed to fetch');
  };

  const radar: Record<string, number> = { r1: 4, r2: 5, r3: 4, r4: 3, r5: 4, r6: 4, r7: 5, r8: 4 };
  const { receipt } = await submitPublicDiscSubmission(
    {
      candidateInput: 'Lucas "Chama" (@chama_offline)',
      ageBracket: '14-17',
      assessmentDate: '2026-12-30',
      batchLabel: 'Lote-Offline',
      discord_id: '999888777666555444',
      ticket_id: 'ticket-offline-1',
      rawAnswers: buildUniformCompletedRawAnswers('S', 'D'),
      radar,
      source: 'public_link',
    },
    {
      supabaseUrl: 'https://demo-toca.supabase.co',
      supabaseAnonKey: 'anon-test-key',
      mode: 'supabase_anon_insert',
      tableName: 'disc_submissions',
      fetchImpl: failingFetch,
    }
  );

  assert.equal(receipt.deliveredToCloud, false);
  assert.equal(receipt.fallbackUsed, true);
  assert.match(receipt.networkError ?? '', /Sem conexão com o servidor/i);
  assert.ok(receipt.portableCode?.startsWith('TOCA1:'));

  const decoded = decodePortableSubmissionCode(receipt.portableCode!);
  assert.equal(decoded.candidateInput, 'Lucas "Chama" (@chama_offline)');
  assert.equal(decoded.batchLabel, 'Lote-Offline');
  assert.equal(decoded.ageBracket, '14-17');
  assert.equal(decoded.discord_id, '999888777666555444');
  assert.equal(decoded.ticket_id, 'ticket-offline-1');
  assert.equal(decoded.rawAnswers[1].mais, 'S');
});

test('23. Supabase Auth exige role=lideranca: bloqueia conta comum e impede leitura sem sessão', async () => {
  assert.equal(
    hasLeadershipRole({ id: 'u1', email: 'membro@toca.com', role: 'authenticated', app_metadata: {} }),
    false
  );
  assert.equal(
    hasLeadershipRole({
      id: 'u2',
      email: 'sawa@toca.com',
      role: 'authenticated',
      app_metadata: { role: 'lideranca' },
    }),
    true
  );

  const calledUrls: string[] = [];
  const mockFetch: typeof fetch = async (input) => {
    const url = typeof input === 'string' ? input : input.toString();
    calledUrls.push(url);
    if (url.includes('/auth/v1/token?grant_type=password')) {
      return new Response(
        JSON.stringify({
          access_token: 'jwt-common-user',
          refresh_token: 'ref-common',
          expires_in: 3600,
          user: {
            id: 'user-common',
            email: 'visitante@toca.com',
            role: 'authenticated',
            app_metadata: { role: 'batedor' },
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }
    return new Response(null, { status: 204 });
  };

  const repo = new SupabaseTocaRepository({
    supabaseUrl: 'https://demo-toca.supabase.co',
    supabaseAnonKey: 'anon-test-key',
    fetchImpl: mockFetch,
  });

  // Sem sessão, qualquer leitura das tabelas da Liderança é bloqueada antes de tocar na rede
  await assert.rejects(
    () => repo.syncLeadershipData(repo.loadState()),
    /role=lideranca/i
  );
  assert.equal(calledUrls.length, 0);

  // Login de conta comum (role != lideranca) é rejeitado e deslogado
  await assert.rejects(
    () => repo.signInWithPassword('visitante@toca.com', 'senha123'),
    /role=lideranca/i
  );
  assert.ok(calledUrls.some((u) => u.includes('/auth/v1/logout')));
});

test('24. SupabaseTocaRepository autenticado (role=lideranca): carrega tabelas, auto-ingere disc_submissions e persiste CRUD', async () => {
  const requests: Array<{ url: string; method: string; auth: string | null; body?: unknown }> = [];
  const seedTask = createSeedTasks('2026-12-30')[0];

  const mockFetch: typeof fetch = async (input, init) => {
    const url = typeof input === 'string' ? input : input.toString();
    const method = init?.method ?? 'GET';
    const headers = new Headers(init?.headers);
    const body = init?.body ? JSON.parse(String(init.body)) : undefined;
    requests.push({ url, method, auth: headers.get('authorization'), body });

    if (url.includes('/auth/v1/token?grant_type=password')) {
      return new Response(
        JSON.stringify({
          access_token: 'jwt-sawa-lideranca',
          refresh_token: 'ref-sawa',
          expires_in: 3600,
          user: {
            id: 'user-sawa',
            email: 'sawa@atocarpg.com',
            role: 'authenticated',
            app_metadata: { role: 'lideranca' },
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }

    if (url.includes('/rest/v1/disc_submissions') && method === 'GET') {
      return new Response(
        JSON.stringify([
          {
            id: 'sub-cloud-1',
            created_at: '2026-12-30T03:00:00.000Z',
            nome_candidato: 'Dante "Fogo"',
            discord_nick: '@dante_cloud',
            lote_codigo: 'Lote-Cloud-01',
            discord_id: '444555666777888999',
            ticket_id: 'ticket-cloud-9',
            faixa_etaria: '18+',
            data_preenchimento: '2026-12-30',
            respostas_disc: buildUniformCompletedRawAnswers('D', 'S'),
            radar_scores: { r1: 3, r2: 3, r3: 4, r4: 5, r5: 5, r6: 4, r7: 4, r8: 4 },
            origem: 'public_link',
            status: 'pending_triage',
          },
        ]),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }

    if (url.includes('/rest/v1/team_members') && method === 'GET') {
      return new Response(JSON.stringify([]), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    if (url.includes('/rest/v1/weekly_tasks') && method === 'GET') {
      return new Response(
        JSON.stringify([
          {
            id: seedTask.id,
            title: seedTask.title,
            day: seedTask.day,
            due_date: seedTask.dueDate,
            category: seedTask.category,
            recurring_weekly: seedTask.recurringWeekly,
            completed: seedTask.completed,
            completed_dates: seedTask.completedDates,
            status: seedTask.status,
            review_type: seedTask.reviewType,
            reactions: seedTask.reactions,
            priority: seedTask.priority,
            assignee: seedTask.assignee,
            tags: seedTask.tags,
            observations: seedTask.observations,
            created_at: seedTask.createdAt,
            updated_at: seedTask.updatedAt,
          },
        ]),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }

    return new Response(null, { status: 204 });
  };

  const repo = new SupabaseTocaRepository({
    supabaseUrl: 'https://demo-toca.supabase.co',
    supabaseAnonKey: 'anon-test-key',
    fetchImpl: mockFetch,
  });

  const session = await repo.signInWithPassword('sawa@atocarpg.com', 'segredo-guarda');
  assert.equal(session.user.email, 'sawa@atocarpg.com');
  assert.equal(session.user.isLeadership, true);

  const synced = await repo.syncLeadershipData(repo.loadState(), { autoIngest: true, mode: 'isolate' });
  assert.equal(synced.createdMembers.length, 1);
  assert.equal(synced.state.members.length, 1);
  assert.equal(synced.state.tasks.length, 1);
  assert.equal(synced.state.members[0].discordNick, '@dante_cloud');
  assert.equal(synced.state.members[0].discord_id, '444555666777888999');
  assert.equal(synced.state.members[0].ticket_id, 'ticket-cloud-9');
  assert.equal(synced.state.members[0].disc.predominant, 'D');
  assert.equal(synced.queue[0].status, 'processed');

  // Motor dinâmico em "T" funciona direto sobre a ficha ingerida da nuvem (D + R4/R5/R6 altos -> FOCO_C)
  const cross = analyzeMemberCrossReference(synced.state.members[0]);
  assert.equal(cross.estagio_atual, 'DIA_1');
  assert.equal(cross.linha_vertical_recomendada, 'FOCO_C');

  // Verifica que enviou Bearer JWT da Liderança no upsert de team_members e patch de disc_submissions
  const memberPost = requests.find((r) => r.url.includes('/rest/v1/team_members') && r.method === 'POST');
  const subPatch = requests.find((r) => r.url.includes('/rest/v1/disc_submissions?id=eq.sub-cloud-1') && r.method === 'PATCH');
  assert.ok(memberPost);
  assert.equal(memberPost.auth, 'Bearer jwt-sawa-lideranca');
  assert.ok(subPatch);
  assert.equal(subPatch.auth, 'Bearer jwt-sawa-lideranca');

  // SignOut limpa a sessão e bloqueia novamente leituras
  await repo.signOut();
  await assert.rejects(() => repo.syncLeadershipData(synced.state), /role=lideranca/i);
});

test('25. Factory createTocaRepository alterna entre Supabase e fallback localStorage conforme env vars', () => {
  const localRepo = createTocaRepository(null);
  assert.equal(localRepo instanceof LocalStorageTocaRepository, true);
  assert.equal(localRepo.requiresSupabaseAuth(), false);
  assert.equal(localRepo.getAdapterInfo().provider, 'localStorage');

  const cloudRepo = createTocaRepository({
    supabaseUrl: 'https://demo-toca.supabase.co',
    supabaseAnonKey: 'anon-key',
  });
  assert.equal(cloudRepo instanceof SupabaseTocaRepository, true);
  assert.equal(cloudRepo.requiresSupabaseAuth(), true);
  assert.equal(cloudRepo.getAdapterInfo().provider, 'supabase');
});

test('26. Regressão browser fetch: não passa params/instância como `this` ao invocar fetch (evita Illegal invocation)', async () => {
  // Simula o comportamento estrito de Window.fetch no Chromium/Firefox
  function strictWindowFetch(this: unknown, input: RequestInfo | URL): Promise<Response> {
    if (this !== undefined && this !== globalThis) {
      throw new TypeError("Failed to execute 'fetch' on 'Window': Illegal invocation");
    }
    const url = typeof input === 'string' ? input : input.toString();
    if (url.includes('/auth/v1/token')) {
      return Promise.resolve(
        new Response(
          JSON.stringify({
            access_token: 'jwt-ok',
            refresh_token: 'ref-ok',
            expires_in: 3600,
            user: {
              id: 'u-ok',
              email: 'sawa@atocarpg.com',
              role: 'authenticated',
              app_metadata: { role: 'lideranca' },
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        )
      );
    }
    return Promise.resolve(new Response(null, { status: 201 }));
  }

  const { receipt } = await submitPublicDiscSubmission(
    {
      candidateInput: 'Teste Binding (@binding_ok)',
      ageBracket: '18+',
      assessmentDate: '2026-12-30',
      batchLabel: 'Lote-Bind',
      rawAnswers: buildUniformCompletedRawAnswers('I', 'C'),
      radar: { r1: 5, r2: 4, r3: 4, r4: 4, r5: 4, r6: 4, r7: 4, r8: 4 },
      source: 'public_link',
    },
    {
      supabaseUrl: 'https://demo-toca.supabase.co',
      supabaseAnonKey: 'sb_publishable_demo_key',
      mode: 'supabase_anon_insert',
      fetchImpl: strictWindowFetch as typeof fetch,
    }
  );
  assert.equal(receipt.deliveredToCloud, true);
  assert.equal(receipt.portableCode, null);

  const repo = new SupabaseTocaRepository({
    supabaseUrl: 'https://demo-toca.supabase.co',
    supabaseAnonKey: 'sb_publishable_demo_key',
    fetchImpl: strictWindowFetch as typeof fetch,
  });
  const session = await repo.signInWithPassword('sawa@atocarpg.com', 'senha');
  assert.equal(session.user.isLeadership, true);
});

test('27. SEC-01: user_metadata { role: "lideranca" } é REJEITADO (apenas app_metadata concede permissão)', async () => {
  // Usuário malicioso tenta autopromoção via user_metadata editável pelo cliente
  assert.equal(
    hasLeadershipRole({
      id: 'u-evil',
      email: 'intruso@exemplo.com',
      role: 'authenticated',
      app_metadata: {},
      user_metadata: { role: 'lideranca', roles: ['lideranca'] },
    }),
    false
  );

  // Apenas app_metadata é aceito
  assert.equal(
    hasLeadershipRole({
      id: 'u-sawa',
      email: 'sawa@atocarpg.com',
      role: 'authenticated',
      app_metadata: { role: 'lideranca' },
      user_metadata: {},
    }),
    true
  );

  const mockFetch: typeof fetch = async (input) => {
    const url = typeof input === 'string' ? input : input.toString();
    if (url.includes('/auth/v1/token?grant_type=password')) {
      return new Response(
        JSON.stringify({
          access_token: 'jwt-escalated-attempt',
          refresh_token: 'ref-attempt',
          expires_in: 3600,
          user: {
            id: 'u-evil',
            email: 'intruso@exemplo.com',
            role: 'authenticated',
            app_metadata: {},
            user_metadata: { role: 'lideranca' },
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }
    return new Response(null, { status: 204 });
  };

  const repo = new SupabaseTocaRepository({
    supabaseUrl: 'https://demo-toca.supabase.co',
    supabaseAnonKey: 'sb_publishable_demo',
    fetchImpl: mockFetch,
  });

  await assert.rejects(
    () => repo.signInWithPassword('intruso@exemplo.com', 'senha123'),
    /app_metadata/i
  );
});

test('28. SEC-04: Erro HTTP 401 do Postgres no envio público é sanitizado (não vaza SQL/hints na UI)', async () => {
  const deniedFetch: typeof fetch = async () =>
    new Response(
      JSON.stringify({
        code: '42501',
        hint: 'Grant the required privileges: GRANT INSERT ON public.disc_submissions TO anon;',
        message: 'permission denied for table disc_submissions',
      }),
      { status: 401, headers: { 'Content-Type': 'application/json' } }
    );

  const { receipt } = await submitPublicDiscSubmission(
    {
      candidateInput: 'Candidato Seguro (@seguro)',
      ageBracket: '18+',
      assessmentDate: '2026-12-30',
      batchLabel: 'Lote-Sec',
      rawAnswers: buildUniformCompletedRawAnswers('D', 'C'),
      radar: { r1: 4, r2: 4, r3: 4, r4: 4, r5: 4, r6: 4, r7: 4, r8: 4 },
      source: 'public_link',
    },
    {
      supabaseUrl: 'https://demo-toca.supabase.co',
      supabaseAnonKey: 'sb_publishable_demo',
      mode: 'supabase_anon_insert',
      fetchImpl: deniedFetch,
    }
  );

  assert.equal(receipt.deliveredToCloud, false);
  assert.equal(receipt.fallbackUsed, true);
  assert.ok(receipt.portableCode?.startsWith('TOCA1:'));
  assert.match(receipt.networkError ?? '', /HTTP 401/);
  assert.equal((receipt.networkError ?? '').includes('GRANT INSERT'), false);
  assert.equal((receipt.networkError ?? '').includes('disc_submissions'), false);
});

test('29. Micro-hardening TOCA1: rejeita códigos acima de 16 KB, formatos inválidos e descarta chaves estranhas', () => {
  // Acima de 16 KB é rejeitado antes de decodificar
  const oversized = `TOCA1:${'A'.repeat(17000)}`;
  assert.throws(() => decodePortableSubmissionCode(oversized), /limite permitido/i);

  // Array JSON ou objeto sem respostas válidas é rejeitado
  assert.throws(() => decodePortableSubmissionCode('[]'), /inválido/i);

  // Chaves extras/estranhas no JSON são filtradas e comprimentos são limitados
  const noisyPayload = JSON.stringify({
    candidate_input: `${'X'.repeat(220)}`,
    lote_codigo: 'L'.repeat(120),
    faixa_etaria: '18+',
    respostas_disc: {
      1: { mais: 'D', menos: 'C' },
      99: { mais: 'D', menos: 'C' },
      constructor: { mais: 'D', menos: 'C' },
    },
    radar_scores: {
      r1: 5,
      r2: 99,
      estranha: 4,
      __proto__: 5,
    },
  });

  const decoded = decodePortableSubmissionCode(noisyPayload);
  assert.equal(decoded.candidateInput.length, 160);
  assert.equal(decoded.batchLabel.length, 80);
  assert.deepEqual(Object.keys(decoded.rawAnswers), ['1']);
  assert.deepEqual(Object.keys(decoded.radar), ['r1']);
  assert.equal(decoded.radar.r1, 5);
});
