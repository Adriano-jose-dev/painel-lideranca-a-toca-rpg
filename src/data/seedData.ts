import type { PersistedAppState, TeamMember, WeeklyTask } from '../types/toca.ts';
import {
  addDaysIso,
  createEmptyCheckpoint,
  getDateForCurrentWeekDay,
  getTodayIsoDate,
  getWeekdayFromIsoDate,
} from '../utils/tocaLogic.ts';

export function createSeedMembers(): TeamMember[] {
  return [
    {
      id: 'seed-livia-tupa',
      name: 'Lívia "Tupã" Mendes',
      discordNick: '@tupa_mestra',
      discord_id: null,
      ticket_id: null,
      ageBracket: '18+',
      currentRole: 'Sentinela · Pleno (Dia 60)',
      entryDate: '2026-10-15',
      assessmentDate: '2026-10-15',
      submissionSource: 'seed',
      batchLabel: 'Turma Outubro/26',
      createdAt: '2026-10-15T14:00:00.000Z',
      updatedAt: '2026-12-14T18:30:00.000Z',
      disc: {
        mais: { D: 4, I: 9, S: 2, C: 1 },
        menos: { D: 3, I: 1, S: 5, C: 7 },
        saldo: { D: 1, I: 8, S: -3, C: -6 },
        percent: { D: 53, I: 75, S: 41, C: 31 },
        predominant: 'I',
        secondary: 'D',
      },
      radar: {
        r1: 5, // Anfitrião de Chat e Calls
        r2: 5, // Captação e Conversão
        r3: 3, // Portaria e Dados
        r4: 4, // Engenharia de Discord
        r5: 5, // Atendimento a Mestres e Artesãos
        r6: 3, // Design e Visual
        r7: 5, // Escrita e Organização
        r8: 4, // Mediação e Proteção
      },
      checkpoints: {
        30: {
          scores: {
            c1: 4,
            c2: 4,
            c3: 4,
            c4: 4,
            c5: 4,
          },
          notes:
            'Excelente constância no Acampamento e acolhimento de novatos. Zero desvios em segurança e grande iniciativa nas calls.',
          updatedAt: '2026-11-14',
        },
        60: {
          scores: {
            c1: 4,
            c2: 4,
            c3: 4,
            c4: 4,
            c5: 4,
          },
          notes:
            'Aprovada nos 2 tickets simulados sem nenhum erro de protocolo. Estruturou 3 novas mesas no padrão da Toca e apoiou narradores iniciantes.',
          updatedAt: '2026-12-14',
        },
        90: createEmptyCheckpoint(),
      },
      tAllocation: {
        verticalSpecialty: '',
        horizontalSupport: [],
        useManualOverride: false,
        notes:
          'Destaque natural em comunidade e apoio a narradores; todas as frentes horizontais liberadas para cobertura.',
      },
    },
    {
      id: 'seed-caio-corvo',
      name: 'Caio "Corvo" Arantes',
      discordNick: '@corvo_portaria',
      discord_id: null,
      ticket_id: null,
      ageBracket: '14-17',
      currentRole: 'Batedor · Trainee (Dia 30)',
      entryDate: '2026-11-25',
      assessmentDate: '2026-11-25',
      submissionSource: 'seed',
      batchLabel: 'Turma Novembro/26',
      createdAt: '2026-11-25T15:00:00.000Z',
      updatedAt: '2026-12-25T19:00:00.000Z',
      disc: {
        mais: { D: 1, I: 2, S: 5, C: 8 },
        menos: { D: 7, I: 6, S: 2, C: 1 },
        saldo: { D: -6, I: -4, S: 3, C: 7 },
        percent: { D: 31, I: 38, S: 59, C: 72 },
        predominant: 'C',
        secondary: 'S',
      },
      radar: {
        r1: 2, // Anfitrião de Chat e Calls
        r2: 2, // Captação e Conversão
        r3: 5, // Portaria e Dados
        r4: 5, // Engenharia de Discord
        r5: 3, // Atendimento a Mestres e Artesãos
        r6: 4, // Design e Visual
        r7: 4, // Escrita e Organização
        r8: 5, // Mediação e Proteção
      },
      checkpoints: {
        30: {
          scores: {
            c1: 4, // Constância e Confiabilidade
            c2: 3, // Proatividade e Presença
            c3: 3, // Alinhamento e Zero Ego
            c4: 4, // Domínio Técnico do Nível
            c5: 3, // Segurança e Compliance (trava crítica < 4)
          },
          notes:
            'Boa organização e leitura cuidadosa dos guias (média 3,40), porém esqueceu de anexar a mensagem padrão de encerramento em uma simulação — Compliance (C5) ficou em 3 e faixa 14–17 mantém teto em Batedor.',
          updatedAt: '2026-12-25',
        },
        60: createEmptyCheckpoint(),
        90: createEmptyCheckpoint(),
      },
      tAllocation: {
        verticalSpecialty: '',
        horizontalSupport: [],
        useManualOverride: false,
        notes:
          'No Dia 1 o DISC/Radar apontava Foco B (Portaria), mas a trava de Compliance (C5 < 4) e faixa 14–17 bloqueiam Foco B e redirecionam a recomendação dinâmica para Foco C.',
      },
    },
  ];
}

export function createSeedTasks(referenceIsoDate: string = getTodayIsoDate()): WeeklyTask[] {
  const seg = getDateForCurrentWeekDay('Segunda', referenceIsoDate);
  const ter = getDateForCurrentWeekDay('Terça', referenceIsoDate);
  const qua = getDateForCurrentWeekDay('Quarta', referenceIsoDate);
  const qui = getDateForCurrentWeekDay('Quinta', referenceIsoDate);
  const sex = getDateForCurrentWeekDay('Sexta', referenceIsoDate);
  const dom = getDateForCurrentWeekDay('Domingo', referenceIsoDate);
  const lastWeekThu = addDaysIso(qui, -7);
  const prevMonthDate = addDaysIso(seg, -24);

  return [
    {
      id: 'task-seg-portaria',
      title: 'Auditar fila de tickets e conferir logs de validação da Portaria',
      day: 'Segunda',
      dueDate: seg,
      category: 'Portaria & Compliance',
      recurringWeekly: true,
      completed: true,
      completedDates: [seg, addDaysIso(seg, -7)],
      status: 'missao_cumprida',
      reviewType: 'percepcao',
      reactions: ['👀', '⚔️', '🏁'],
      priority: 'alta',
      assignee: 'Mestra Sawa',
      tags: ['Portaria', 'Compliance'],
      observations: [
        {
          id: 'obs-seed-1',
          text: 'Todos os 14 tickets da semana validados com conferência etária e logs sem desvios.',
          author: 'Mestra Sawa',
          createdAt: `${seg}T14:20:00.000Z`,
          updatedAt: null,
          history: [],
        },
      ],
      createdAt: `${seg}T09:00:00.000Z`,
      updatedAt: `${seg}T14:20:00.000Z`,
    },
    {
      id: 'task-ter-revisao-manual',
      title: 'Validar checklist de boas-vindas dos novos Batedores na Operação Portaria',
      day: 'Terça',
      dueDate: ter,
      category: 'Portaria & Compliance',
      recurringWeekly: false,
      completed: false,
      completedDates: [],
      status: 'teste_percepcao',
      reviewType: 'percepcao',
      reactions: ['👀', '🎒', '⚔️'],
      priority: 'alta',
      assignee: 'Guarda Alta',
      tags: ['Portaria', 'Qualidade'],
      observations: [
        {
          id: 'obs-seed-ter-1',
          text: 'Texto revisado e enviado para Teste de Percepção antes de publicar no canal de guias.',
          author: 'Mestra Sawa',
          createdAt: `${ter}T10:15:00.000Z`,
          updatedAt: null,
          history: [],
        },
      ],
      createdAt: `${ter}T08:30:00.000Z`,
      updatedAt: `${ter}T10:15:00.000Z`,
    },
    {
      id: 'task-qua-mestres',
      title: 'Acompanhar abertura de novas mesas e validar cargos de narradores',
      day: 'Quarta',
      dueDate: qua,
      category: 'Mestres',
      recurringWeekly: true,
      completed: true,
      completedDates: [qua],
      status: 'missao_cumprida',
      reviewType: 'nenhuma',
      reactions: ['👀', '🏁'],
      priority: 'media',
      assignee: 'Lívia "Tupã"',
      tags: ['Mestres', 'Guarda Alta'],
      observations: [
        {
          id: 'obs-seed-2',
          text: 'Duas mesas de Tormenta20 e uma de Ordem Paranormal configuradas com permissões padrão.',
          author: 'Mestra Sawa',
          createdAt: `${qua}T18:10:00.000Z`,
          updatedAt: null,
          history: [],
        },
      ],
      createdAt: `${qua}T10:00:00.000Z`,
      updatedAt: `${qua}T18:10:00.000Z`,
    },
    {
      id: 'task-qui-estudio',
      title: 'Revisar banners da semana e triar portfólios de artesãos no Estúdio Toca',
      day: 'Quinta',
      dueDate: qui,
      category: 'Artesãos & Estúdio Toca',
      recurringWeekly: true,
      completed: false,
      completedDates: [lastWeekThu],
      status: 'em_missao',
      reviewType: 'ambas',
      reactions: ['👀', '⚔️'],
      priority: 'media',
      assignee: 'Mestre Sumi',
      tags: ['Estúdio Toca', 'Artesãos'],
      observations: [
        {
          id: 'obs-seed-3',
          text: 'Faltando aprovação final do banner do sorteio de domingo e de 2 portfólios de ilustradores.',
          author: 'Mestre Sumi',
          createdAt: `${qui}T11:30:00.000Z`,
          updatedAt: null,
          history: [],
        },
      ],
      createdAt: `${qui}T09:30:00.000Z`,
      updatedAt: `${qui}T11:30:00.000Z`,
    },
    {
      id: 'task-sex-comunidade',
      title: 'Coletar sugestões no Acampamento e aquecer a programação de fim de semana',
      day: 'Sexta',
      dueDate: sex,
      category: 'Comunidade & Eventos',
      recurringWeekly: true,
      completed: false,
      completedDates: [],
      status: 'na_mochila',
      reviewType: 'nenhuma',
      reactions: ['👀', '🎒'],
      priority: 'alta',
      assignee: 'Guarda Alta',
      tags: ['Eventos', 'Sorteio'],
      observations: [],
      createdAt: `${sex}T08:00:00.000Z`,
      updatedAt: `${sex}T08:00:00.000Z`,
    },
    {
      id: 'task-dom-conselho',
      title: 'Conselho da Fogueira: revisar checkpoints 30/60/90 e fechar pauta da semana',
      day: 'Domingo',
      dueDate: dom,
      category: 'Gestão Geral',
      recurringWeekly: true,
      completed: false,
      completedDates: [addDaysIso(dom, -7)],
      status: 'crivo_conselho',
      reviewType: 'conselho',
      reactions: ['👀'],
      priority: 'urgente',
      assignee: 'Mestra Sawa',
      tags: ['Domingo', 'Checkpoints', 'Guarda Alta'],
      observations: [
        {
          id: 'obs-seed-4',
          text: 'Pauta principal: revisar simulação de portaria do Caio (Dia 30) e planejar Dia 90 da Lívia.',
          author: 'Mestra Sawa',
          createdAt: `${seg}T19:00:00.000Z`,
          updatedAt: null,
          history: [],
        },
      ],
      createdAt: `${seg}T19:00:00.000Z`,
      updatedAt: `${seg}T19:00:00.000Z`,
    },
    {
      id: 'task-hist-semana-passada',
      title: 'Rolar dados com o Valen para sortear cronograma comunitário (arquivo anterior)',
      day: getWeekdayFromIsoDate(lastWeekThu),
      dueDate: lastWeekThu,
      category: 'Comunidade & Eventos',
      recurringWeekly: false,
      completed: true,
      completedDates: [lastWeekThu],
      status: 'missao_cumprida',
      reviewType: 'nenhuma',
      reactions: ['👀', '🏁'],
      priority: 'media',
      assignee: 'Mestra Sawa',
      tags: ['Sorteio', 'Eventos'],
      observations: [
        {
          id: 'obs-seed-hist-1',
          text: 'Sorteio realizado com 18 sugestões da comunidade; cronograma publicado nos Avisos.',
          author: 'Mestra Sawa',
          createdAt: `${lastWeekThu}T21:00:00.000Z`,
          updatedAt: null,
          history: [],
        },
      ],
      createdAt: `${lastWeekThu}T15:00:00.000Z`,
      updatedAt: `${lastWeekThu}T21:00:00.000Z`,
    },
    {
      id: 'task-hist-mes-anterior',
      title: 'Fechamento de auditoria mensal da Ala <13 e revisão de permissões',
      day: getWeekdayFromIsoDate(prevMonthDate),
      dueDate: prevMonthDate,
      category: 'Portaria & Compliance',
      recurringWeekly: false,
      completed: true,
      completedDates: [prevMonthDate],
      status: 'missao_cumprida',
      reviewType: 'ambas',
      reactions: ['👀', '⚔️', '🏁'],
      priority: 'urgente',
      assignee: 'Mestra Sawa',
      tags: ['Compliance', 'Portaria'],
      observations: [
        {
          id: 'obs-seed-hist-2',
          text: 'Nenhuma ocorrência crítica no mês anterior; 100% dos canais da Clareira revisados.',
          author: 'Mestra Sawa',
          createdAt: `${prevMonthDate}T20:15:00.000Z`,
          updatedAt: null,
          history: [],
        },
      ],
      createdAt: `${prevMonthDate}T13:00:00.000Z`,
      updatedAt: `${prevMonthDate}T20:15:00.000Z`,
    },
  ];
}

export function createSeedState(referenceIsoDate: string = getTodayIsoDate()): PersistedAppState {
  return {
    schemaVersion: 4,
    members: createSeedMembers(),
    tasks: createSeedTasks(referenceIsoDate),
    updatedAt: new Date().toISOString(),
  };
}
