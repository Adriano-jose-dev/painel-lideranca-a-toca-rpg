import type { PublicDiscScenario, RadarItem } from '../types/toca.ts';

/**
 * PARTE 3.1 e 3.2 DO DOCUMENTO OFICIAL (docs/guia_de_checkpoints_cruzamento_de_dados_e_disc_a_toca_rpg.md).
 *
 * Idêntico ao texto oficial:
 * - 16 Cenários DISC com alternativas (D), (I), (S), (C) exatamente na ordem do documento.
 * - 8 itens oficiais do Radar de Aptidões Práticas (R1 a R8), nota de 1 a 5.
 * - NÃO contém o Gabarito Rápido (Seção 3.3), que permanece restrito a src/data/discScoringKey.ts.
 */
export const PUBLIC_DISC_SCENARIOS: PublicDiscScenario[] = [
  {
    id: 1,
    prompt: 'Quando entro em um servidor ou grupo novo, eu costumo:',
    options: [
      { letter: 'D', text: 'Ir direto ao ponto, entender como funciona e já ver onde posso resolver algo.' },
      { letter: 'I', text: 'Puxar papo com todo mundo, fazer amizade rápido e quebrar o gelo.' },
      { letter: 'S', text: 'Observar com calma, acolher quem está quieto e me adaptar ao ritmo do grupo.' },
      { letter: 'C', text: 'Ler todas as regras, guias e canais fixados antes de falar qualquer coisa.' },
    ],
  },
  {
    id: 2,
    prompt: 'Diante de um problema inesperado em um evento ou call, minha primeira reação é:',
    options: [
      { letter: 'D', text: 'Assumir o controle e tomar uma decisão rápida para não travar a galera.' },
      { letter: 'I', text: 'Manter o bom humor e distrair/animar o pessoal enquanto se resolve.' },
      { letter: 'S', text: 'Acalmar os ânimos, ouvir todos os lados e evitar que vire briga.' },
      { letter: 'C', text: 'Analisar o que causou o erro para seguir o protocolo exato de correção.' },
    ],
  },
  {
    id: 3,
    prompt: 'No dia a dia de trabalho em equipe, o que mais me motiva é:',
    options: [
      { letter: 'D', text: 'Ter desafios claros, metas para bater e autonomia para entregar resultado.' },
      { letter: 'I', text: 'Trabalhar com gente animada, trocar ideias e receber reconhecimento pelo esforço.' },
      { letter: 'S', text: 'Estar num ambiente seguro, harmonioso e sentir que estou ajudando de verdade.' },
      { letter: 'C', text: 'Ter processos bem desenhados, checklists claros e fazer tudo com alta qualidade.' },
    ],
  },
  {
    id: 4,
    prompt: 'O que mais me incomoda ou drena minha energia é:',
    options: [
      { letter: 'D', text: 'Lentidão, indecisão e muita enrolação para resolver coisa simples.' },
      { letter: 'I', text: 'Isolamento, rotina muito repetitiva e ambiente frio ou rígido demais.' },
      { letter: 'S', text: 'Conflitos constantes, pressão agressiva e mudanças bruscas sem aviso.' },
      { letter: 'C', text: 'Bagunça, falta de padrão, gente que não lê manual e trabalho malfeito.' },
    ],
  },
  {
    id: 5,
    prompt: 'Quando recebo uma tarefa nova na Toca, eu prefiro:',
    options: [
      { letter: 'D', text: 'Saber qual é o objetivo final e ter liberdade para executar rápido.' },
      { letter: 'I', text: 'Fazer junto com alguém em call, trocando ideia enquanto produzo.' },
      { letter: 'S', text: 'Ter um passo a passo tranquilo e tempo previsível para fazer sem correria.' },
      { letter: 'C', text: 'Receber todos os detalhes, regras e critérios de qualidade por escrito.' },
    ],
  },
  {
    id: 6,
    prompt: 'Se um membro ou mestre vem reclamar de algo, eu tendo a:',
    options: [
      { letter: 'D', text: 'Focar logo na solução prática e encerrar o problema o quanto antes.' },
      { letter: 'I', text: 'Usar simpatia e conversa leve para virar o clima a favor da casa.' },
      { letter: 'S', text: 'Ouvir com muita paciência, validar o sentimento da pessoa e acolher.' },
      { letter: 'C', text: 'Conferir os fatos, prints e regras antes de dar qualquer posicionamento.' },
    ],
  },
  {
    id: 7,
    prompt: 'Na hora de movimentar a comunidade (chats e calls), eu me sinto melhor:',
    options: [
      { letter: 'D', text: 'Organizando competições, desafios ou puxando a galera para a ação.' },
      { letter: 'I', text: 'Sendo o(a) anfitrião(ã), contando histórias, rindo e conectando pessoas.' },
      { letter: 'S', text: 'Fazendo companhia constante, dando suporte a novatos tímidos e mantendo o clima leve.' },
      { letter: 'C', text: 'Organizando o cronograma, anotando sugestões e garantindo que nada falhe.' },
    ],
  },
  {
    id: 8,
    prompt: 'Quando preciso dar ou receber um feedback difícil, eu prefiro:',
    options: [
      { letter: 'D', text: 'Direto ao ponto, sem rodeios — prefiro a verdade seca logo de cara.' },
      { letter: 'I', text: 'Conversa amigável, começando pelos pontos positivos para não pesar o clima.' },
      { letter: 'S', text: 'No privado, com calma, respeito e foco em como melhorar juntos.' },
      { letter: 'C', text: 'Baseado em fatos concretos, exemplos claros e critérios objetivos.' },
    ],
  },
  {
    id: 9,
    prompt: 'Em relação às regras e manuais da casa:',
    options: [
      { letter: 'D', text: 'Sigo se fizer sentido para o resultado; se achar lento, logo penso em otimizar.' },
      { letter: 'I', text: 'Leio por cima e vou aprendendo mais na prática conversando com a equipe.' },
      { letter: 'S', text: 'Respeito e sigo direitinho porque traz segurança e evita atrito.' },
      { letter: 'C', text: 'Leio do início ao fim, sigo à risca e percebo na hora quando algo está fora do padrão.' },
    ],
  },
  {
    id: 10,
    prompt: 'Quando tenho uma ideia nova para o servidor, eu costumo:',
    options: [
      { letter: 'D', text: 'Já querer testar e colocar para rodar o mais rápido possível.' },
      { letter: 'I', text: 'Compartilhar animado(a) com todo mundo para ver a reação da galera.' },
      { letter: 'S', text: 'Pensar em como isso vai impactar a equipe antes de sugerir com calma.' },
      { letter: 'C', text: 'Estruturar os prós, contras e o passo a passo antes de apresentar à liderança.' },
    ],
  },
  {
    id: 11,
    prompt: 'Meu ritmo natural de trabalho é:',
    options: [
      { letter: 'D', text: 'Acelerado, focado em entrega e orientado a resultados.' },
      { letter: 'I', text: 'Dinâmico, criativo e movido a entusiasmo (funciono melhor com gente junto).' },
      { letter: 'S', text: 'Constante, paciente e previsível (gosto de manter uma cadência estável).' },
      { letter: 'C', text: 'Metódico, detalhista e cuidadoso (prefiro demorar um pouco mais e entregar perfeito).' },
    ],
  },
  {
    id: 12,
    prompt: 'Se eu fosse escolher um papel em um grupo de RPG, naturalmente eu seria:',
    options: [
      { letter: 'D', text: 'O(a) líder tático(a) que toma as decisões difíceis na hora do aperto.' },
      { letter: 'I', text: 'O(a) bardo(a)/carismático(a) que negocia, anima a taverna e une o grupo.' },
      { letter: 'S', text: 'O(a) suporte/protetor(a) que garante que ninguém fique para trás.' },
      { letter: 'C', text: 'O(a) estrategista/estudioso(a) que conhece as regras, o mapa e os detalhes do plano.' },
    ],
  },
  {
    id: 13,
    prompt: 'Quando a rotina fora do Discord aperta, eu normalmente:',
    options: [
      { letter: 'D', text: 'Corto o que não é prioridade e foco só no essencial que dá resultado.' },
      { letter: 'I', text: 'Posso acabar me distraindo ou adiando tarefas chatas se não tiver alguém junto.' },
      { letter: 'S', text: 'Fico preocupado(a) em não decepcionar ninguém e tento manter o mínimo combinado.' },
      { letter: 'C', text: 'Prefiro avisar e reorganizar meu cronograma do que entregar algo malfeito.' },
    ],
  },
  {
    id: 14,
    prompt: 'Sobre aprender ferramentas novas (bots, VTT, Estúdio Toca, planilhas):',
    options: [
      { letter: 'D', text: 'Aprendo o necessário na prática para resolver o problema logo.' },
      { letter: 'I', text: 'Aprendo muito melhor vendo alguém fazer ou testando em grupo.' },
      { letter: 'S', text: 'Gosto de um tutorial passo a passo e de praticar com calma até pegar confiança.' },
      { letter: 'C', text: 'Exploro todas as configurações e documentação para dominar a ferramenta por completo.' },
    ],
  },
  {
    id: 15,
    prompt: 'O que melhor descreve minha forma de comunicação:',
    options: [
      { letter: 'D', text: 'Objetiva, firme e orientada à ação.' },
      { letter: 'I', text: 'Expressiva, calorosa e persuasiva.' },
      { letter: 'S', text: 'Gentil, diplomática e acolhedora.' },
      { letter: 'C', text: 'Precisa, lógica e bem estruturada.' },
    ],
  },
  {
    id: 16,
    prompt: 'Numa equipe, as pessoas costumam elogiar em mim:',
    options: [
      { letter: 'D', text: 'Minha coragem para resolver pepinos e fazer acontecer.' },
      { letter: 'I', text: 'Minha energia, carisma e facilidade de trazer gente nova para perto.' },
      { letter: 'S', text: 'Minha lealdade, paciência e o fato de nunca gerar climão.' },
      { letter: 'C', text: 'Minha organização, atenção aos detalhes e confiabilidade nos processos.' },
    ],
  },
];

export const PUBLIC_RADAR_ITEMS: RadarItem[] = [
  {
    id: 'r1',
    code: 'R1',
    label: 'Anfitrião de Chat e Calls',
    shortLabel: 'Anfitrião',
    description: 'Puxar papo, animar filmes/jogos, acolher tímidos.',
  },
  {
    id: 'r2',
    code: 'R2',
    label: 'Captação e Conversão',
    shortLabel: 'Captação',
    description: 'Convidar amigos/familiares, falar da Toca fora, engajar redes.',
  },
  {
    id: 'r3',
    code: 'R3',
    label: 'Portaria e Dados',
    shortLabel: 'Portaria',
    description: 'Atender tickets, conferir CPF/idade, registrar logs com rigor.',
  },
  {
    id: 'r4',
    code: 'R4',
    label: 'Engenharia de Discord',
    shortLabel: 'Eng. Discord',
    description: 'Criar categorias, cargos e permissões de mesas no padrão.',
  },
  {
    id: 'r5',
    code: 'R5',
    label: 'Atendimento a Mestres e Artesãos',
    shortLabel: 'Mestres/Artesãos',
    description: 'Tirar dúvidas, acolher portfólios, mediar.',
  },
  {
    id: 'r6',
    code: 'R6',
    label: 'Design e Visual',
    shortLabel: 'Design/Visual',
    description: 'Criar banners de avisos no Estúdio Toca, cuidar da estética.',
  },
  {
    id: 'r7',
    code: 'R7',
    label: 'Escrita e Organização',
    shortLabel: 'Escrita/Org.',
    description: 'Redigir avisos claros, coletar sugestões, organizar agendas.',
  },
  {
    id: 'r8',
    code: 'R8',
    label: 'Mediação e Proteção',
    shortLabel: 'Mediação/<13',
    description: 'Lidar com conflitos com calma, zelar pela ala <13.',
  },
];

export const RADAR_SCALE_LABELS: Record<number, string> = {
  1: 'Não gosto',
  2: 'Básico',
  3: 'Confortável',
  4: 'Muito bom',
  5: 'Adoro fazer',
};
