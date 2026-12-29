import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DISC_SCENARIOS,
  PUBLIC_DISC_SCENARIOS,
  RADAR_ITEMS,
  TASK_STATUS_COLUMNS,
} from '../data/discQuestions.ts';
import { createSeedMembers, createSeedTasks } from '../data/seedData.ts';
import {
  CURRENT_SCHEMA_VERSION,
  buildRawSubmissionRecord,
  buildSupabaseIngestionPayload,
  hashLeadershipPin,
  migrateLegacyTaskStatus,
  migratePersistedState,
  processRawSubmissionRecord,
} from '../services/tocaRepository.ts';
import type { DiscAnswer, DiscTrait } from '../types/toca.ts';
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
    const maisOpt = scenario.options.find((o) => o.trait === maisTrait)!;
    const menosOpt = scenario.options.find((o) => o.trait === menosTrait)!;
    answers[scenario.id] = { mais: maisOpt.letter, menos: menosOpt.letter };
  }
  return answers;
}

test('1. Cálculo DISC contabiliza mais, menos, saldo, percentual e predominância corretamente', () => {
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
  answers[5] = { mais: 'A', menos: null };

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

test('3. Exclusão mútua impede marcar a mesma alternativa em "+" e "−"', () => {
  const answers = buildUniformAnswers('S', 'D');
  answers[3] = { mais: 'B', menos: 'B' };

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

test('4. Top 3 do Radar ordena pelas maiores notas respeitando ordem estável em empate', () => {
  const radar = {
    acolhimento: 5,
    mediacao: 2,
    organizacao: 5,
    narracao: 3,
    eventos: 4,
    comunicacao: 4,
    visual: 1,
    constancia: 3,
  };

  const top3 = getTopRadarItems(radar, 3);
  assert.equal(top3.length, 3);
  assert.deepEqual(
    top3.map((entry) => entry.item.id),
    ['acolhimento', 'organizacao', 'eventos']
  );
  assert.deepEqual(
    top3.map((entry) => entry.score),
    [5, 5, 4]
  );
});

test('5. Regra de checkpoint aprova somente com 5 notas, média >= 3,20, sem nota 1 e Compliance = 4', () => {
  const approvedEntry = {
    ...createEmptyCheckpoint(),
    scores: {
      compliance: 4,
      presenca: 3,
      qualidade: 3,
      comunicacao: 3,
      cultura: 3,
    },
  };
  const evalOk = evaluateCheckpoint(approvedEntry);
  assert.equal(evalOk.average, 3.2);
  assert.equal(evalOk.approved, true);
  assert.equal(evalOk.status, 'aprovado');
  assert.equal(evalOk.issues.length, 0);

  const complianceFailEntry = {
    ...createEmptyCheckpoint(),
    scores: {
      compliance: 3,
      presenca: 4,
      qualidade: 4,
      comunicacao: 3,
      cultura: 3,
    },
  };
  const evalComplianceFail = evaluateCheckpoint(complianceFailEntry);
  assert.equal(evalComplianceFail.average, 3.4);
  assert.equal(evalComplianceFail.approved, false);
  assert.equal(evalComplianceFail.status, 'atencao');
  assert.equal(evalComplianceFail.checks.complianceFour, false);

  const scoreOneEntry = {
    ...createEmptyCheckpoint(),
    scores: {
      compliance: 4,
      presenca: 4,
      qualidade: 4,
      comunicacao: 4,
      cultura: 1,
    },
  };
  const evalScoreOne = evaluateCheckpoint(scoreOneEntry);
  assert.equal(evalScoreOne.average, 3.4);
  assert.equal(evalScoreOne.approved, false);
  assert.equal(evalScoreOne.hasScoreOne, true);
});

test('6. Upsert cria nova ficha quando o nick do Discord não existe na pasta', () => {
  const seed = createSeedMembers();
  const disc = calculateDiscResult(buildUniformAnswers('D', 'S'));
  const radar = {
    acolhimento: 3,
    mediacao: 4,
    organizacao: 5,
    narracao: 5,
    eventos: 4,
    comunicacao: 4,
    visual: 2,
    constancia: 5,
  };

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
  const radar = {
    acolhimento: 4,
    mediacao: 5,
    organizacao: 5,
    narracao: 4,
    eventos: 3,
    comunicacao: 4,
    visual: 4,
    constancia: 5,
  };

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
  assert.equal(res.member.checkpoints[30].scores.compliance, 4);
  assert.equal(res.member.checkpoints[60].scores.qualidade, 4);
  assert.equal(res.member.tAllocation.verticalSpecialty, 'Mestres');
});

test('8. BUG-01: Cruzamento bloqueia Portaria & Compliance quando há Compliance < 4, nota 1 ou faixa 14–17', () => {
  const [livia, caio] = createSeedMembers();

  // Caio tem autopercepção C + Organização/Constância 5/5, mas Compliance = 3 e faixa 14–17
  const caioCross = analyzeMemberCrossReference(caio);
  const caioPortaria = caioCross.areaAssessments.find((a) => a.area === 'Portaria & Compliance')!;
  assert.equal(caioPortaria.blocked, true);
  assert.notEqual(caioCross.recommendedPrimary, 'Portaria & Compliance');
  assert.ok(caioCross.currentSelectionConflict);
  assert.ok(caioCross.summaryReason.length > 20);

  // Integrante 18+ com nota 1 em cultura também não pode ser recomendado para Portaria & Compliance
  const memberWithScoreOne = {
    ...livia,
    checkpoints: {
      ...livia.checkpoints,
      30: {
        scores: {
          compliance: 4,
          presenca: 4,
          qualidade: 4,
          comunicacao: 4,
          cultura: 1,
        },
        notes: 'Falha grave de postura',
        updatedAt: '2026-12-29',
      },
    },
  };
  const scoreOneCross = analyzeMemberCrossReference(memberWithScoreOne);
  const portariaAfterOne = scoreOneCross.areaAssessments.find(
    (a) => a.area === 'Portaria & Compliance'
  )!;
  assert.equal(portariaAfterOne.blocked, true);
  assert.equal(scoreOneCross.scoreOneEvents.length, 1);
});

test('9. BUG-02: Modo isolado cria múltiplas fichas separadas mesmo para envios consecutivos', () => {
  const seed = createSeedMembers();
  const disc = calculateDiscResult(buildUniformAnswers('S', 'D'));
  const radar = {
    acolhimento: 5,
    mediacao: 5,
    organizacao: 4,
    narracao: 3,
    eventos: 4,
    comunicacao: 4,
    visual: 3,
    constancia: 4,
  };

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

test('10. BUG-02: Busca e ordenação por data, nome, cargo, faixa etária e média funcionam', () => {
  const seed = createSeedMembers();

  const byAvgDesc = filterAndSortMembers(seed, { sortBy: 'average', sortDirection: 'desc' });
  assert.equal(byAvgDesc[0].id, 'seed-livia-tupa'); // 4,00 > 3,40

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

test('11. BUG-02 + v3: Migração automática converte os 4 status antigos para as 7 etapas oficiais (schema v3)', () => {
  assert.equal(migrateLegacyTaskStatus('a_fazer'), 'missao');
  assert.equal(migrateLegacyTaskStatus('em_andamento'), 'em_missao');
  assert.equal(migrateLegacyTaskStatus('bloqueado'), 'falha_critica');
  assert.equal(migrateLegacyTaskStatus('concluido'), 'missao_cumprida');

  const legacyV2 = {
    schemaVersion: 2,
    members: createSeedMembers(),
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
  assert.equal(migrated.tasks[0].dueDate, '2027-01-03');
  assert.equal(migrated.tasks[0].status, 'missao');
  assert.equal(migrated.tasks[0].completed, false);
  assert.equal(migrated.tasks[0].reviewType, 'nenhuma');
  assert.deepEqual(migrated.tasks[0].reactions, []);
  assert.equal(migrated.tasks[1].status, 'em_missao');
  assert.equal(migrated.tasks[2].status, 'falha_critica');
  assert.equal(migrated.tasks[3].status, 'missao_cumprida');
  assert.equal(migrated.tasks[3].completed, true);
});

test('12. BUG-03: Calendário anual cobre todos os meses e filtra períodos Dia, Semana e Mês incluindo datas anteriores', () => {
  const tasks = createSeedTasks('2026-12-29');

  const dayView = getTasksForPeriod(tasks, 'day', '2026-12-28');
  assert.ok(dayView.tasks.some((t) => t.id === 'task-seg-portaria'));

  const weekView = getTasksForPeriod(tasks, 'week', '2026-12-29');
  assert.equal(weekView.startIso, '2026-12-28');
  assert.equal(weekView.endIso, '2027-01-03');
  assert.equal(weekView.tasks.some((t) => t.id === 'task-hist-semana-passada'), false);

  // Consulta semana anterior encontra o registro histórico da semana passada
  const prevWeekView = getTasksForPeriod(tasks, 'week', '2026-12-24');
  assert.equal(prevWeekView.tasks.some((t) => t.id === 'task-hist-semana-passada'), true);

  // Grade mensal cobre o mês inteiro em múltiplos de 7 dias
  const febGrid = getMonthGridDatesIso(2026, 1);
  assert.equal(febGrid.length % 7, 0);
  assert.equal(febGrid.filter((c) => c.inCurrentMonth).length, 28);
});

test('13. BUG-04: Observações registram data e preservam histórico de edições anteriores', () => {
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

test('14. Board 7 Etapas: ordem oficial, Missão Cumprida (completed=true), Falha Crítica com motivo obrigatório e reações', () => {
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

  // Atalho de reação ⚔️ move para Em Missão
  const viaSword = applyReactionShortcut(target, '⚔️');
  assert.equal(viaSword.status, 'em_missao');
  assert.ok(viaSword.reactions.includes('⚔️'));

  // Falha Crítica exige motivo não vazio e registra no histórico de observações com data/hora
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
  assert.equal(failed.observations[0].text, '[💥 Falha Crítica] Faltou validar lista de sugestões antes da publicação');
  assert.equal(failed.observations[0].createdAt, '2026-12-29T15:40:00.000Z');

  // Atalho 🏁 em tarefa sem revisão move para 🏆 Missão Cumprida e marca completed = true
  const doneViaFlag = applyReactionShortcut(failed, '🏁');
  assert.equal(doneViaFlag.status, 'missao_cumprida');
  assert.equal(doneViaFlag.completed, true);
  assert.ok(doneViaFlag.completedDates.includes(doneViaFlag.dueDate));

  // Atalho 🏁 em tarefa com revisão 'conselho' avança para 👑 Crivo do Conselho
  const councilTask = { ...target, reviewType: 'conselho' as const, reactions: [] };
  const toCouncil = applyReactionShortcut(councilTask, '🏁');
  assert.equal(toCouncil.status, 'crivo_conselho');
  assert.equal(toCouncil.completed, false);

  // moveTaskToStatus direto para missao_cumprida marca completed = true
  const doneDirect = moveTaskToStatus(toCouncil, 'missao_cumprida');
  assert.equal(doneDirect.status, 'missao_cumprida');
  assert.equal(doneDirect.completed, true);
});

test('15. Sigilo do formulário público: PUBLIC_DISC_SCENARIOS não expõe propriedade trait nem gabarito D/I/S/C', () => {
  assert.equal(PUBLIC_DISC_SCENARIOS.length, 16);
  for (const scenario of PUBLIC_DISC_SCENARIOS) {
    assert.equal(scenario.options.length, 4);
    for (const opt of scenario.options) {
      assert.equal('trait' in opt, false);
      assert.doesNotMatch(opt.text, /\((D|I|S|C)\)/);
    }
  }
});

test('16. Payload de ingestão anônima (Supabase INSERT / Edge RPC) contém apenas respostas brutas sem cálculo DISC', () => {
  const rawAnswers = buildUniformAnswers('I', 'C') as Record<
    number,
    { mais: 'A' | 'B' | 'C' | 'D'; menos: 'A' | 'B' | 'C' | 'D' }
  >;
  const radar: Record<string, number> = {};
  for (const item of RADAR_ITEMS) radar[item.id] = 4;

  const record = buildRawSubmissionRecord({
    candidateInput: 'Marina "Coruja" (@marina_pub)',
    ageBracket: '18+',
    assessmentDate: '2026-12-29',
    batchLabel: 'Turma Pública',
    rawAnswers,
    radar,
    source: 'public_link',
  });

  assert.equal(record.status, 'pending_triage');
  assert.equal('disc' in record, false);

  const supabasePayload = buildSupabaseIngestionPayload(record);
  assert.equal(supabasePayload.candidate_input, 'Marina "Coruja" (@marina_pub)');
  assert.equal(supabasePayload.source, 'public_link');
  assert.equal(supabasePayload.status, 'pending_triage');
  assert.equal('disc' in supabasePayload, false);
  assert.equal(Object.keys(supabasePayload.raw_answers).length, 16);
});

test('17. Processamento na Liderança apura payload bruto da fila, cria ficha isolada e mantém cruzamento Aba 3', () => {
  const seed = createSeedMembers();
  const rawAnswers = buildUniformAnswers('C', 'I') as Record<
    number,
    { mais: 'A' | 'B' | 'C' | 'D'; menos: 'A' | 'B' | 'C' | 'D' }
  >;
  const radar: Record<string, number> = {
    acolhimento: 3,
    mediacao: 4,
    organizacao: 5,
    narracao: 3,
    eventos: 2,
    comunicacao: 4,
    visual: 5,
    constancia: 5,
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

  const supaPayload = buildSupabaseIngestionPayload(rawSub);
  assert.equal(supaPayload.discord_id, '987654321098765432');
  assert.equal(supaPayload.ticket_id, 'ticket-0042');

  const processed = processRawSubmissionRecord(seed, rawSub, 'isolate');
  assert.equal(processed.isUpdate, false);
  assert.equal(processed.members.length, seed.length + 1);
  assert.equal(processed.member.disc.predominant, 'C');
  assert.equal(processed.member.discord_id, '987654321098765432');
  assert.equal(processed.member.ticket_id, 'ticket-0042');
  assert.equal(processed.member.submissionSource, 'link_compartilhado');
  assert.equal(processed.processedSubmission.status, 'processed');
  assert.equal(processed.processedSubmission.processedMemberId, processed.member.id);

  // Cruzamento Aba 3 continua bloqueando Portaria & Compliance para faixa 14-17
  const cross = analyzeMemberCrossReference(processed.member);
  const portaria = cross.areaAssessments.find((a) => a.area === 'Portaria & Compliance')!;
  assert.equal(portaria.blocked, true);
});

test('18. Hash de PIN leve da Liderança é determinístico e diferencia senhas distintas', () => {
  const h1 = hashLeadershipPin('toca2026');
  const h2 = hashLeadershipPin('toca2026');
  const h3 = hashLeadershipPin('outra123');
  assert.equal(h1, h2);
  assert.notEqual(h1, h3);
  assert.match(h1, /^pin_[0-9a-f]{8}$/);
});
