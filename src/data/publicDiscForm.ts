import type { PublicDiscScenario, RadarItem } from '../types/toca.ts';

/**
 * DADOS 100% PÚBLICOS DO FORMULÁRIO (ROTA DO CANDIDATO SEM LOGIN).
 * ATENÇÃO DE SIGILO: este módulo NUNCA deve conter siglas D/I/S/C, gabarito ou regras de cálculo.
 * O mapeamento das letras A–D para o perfil comportamental existe apenas em src/data/discScoringKey.ts
 * (consumido exclusivamente pelo Painel da Liderança ou futura Edge Function / RPC no Supabase).
 */
export const PUBLIC_DISC_SCENARIOS: PublicDiscScenario[] = [
  {
    id: 1,
    prompt: 'Quando entro em um servidor ou grupo novo, eu costumo:',
    options: [
      { letter: 'A', text: 'Puxar papo com todo mundo, fazer amizade rápido e quebrar o gelo.' },
      { letter: 'B', text: 'Ler todas as regras, guias e canais fixados antes de falar qualquer coisa.' },
      { letter: 'C', text: 'Ir direto ao ponto, entender como funciona e já ver onde posso resolver algo.' },
      { letter: 'D', text: 'Observar com calma, acolher quem está quieto e me adaptar ao ritmo do grupo.' },
    ],
  },
  {
    id: 2,
    prompt: 'Diante de um problema inesperado em um evento ou call, minha primeira reação é:',
    options: [
      { letter: 'A', text: 'Acalmar os ânimos, ouvir todos os lados e evitar que vire briga.' },
      { letter: 'B', text: 'Assumir o controle e tomar uma decisão rápida para não travar a galera.' },
      { letter: 'C', text: 'Analisar o que causou o erro para seguir o protocolo exato de correção.' },
      { letter: 'D', text: 'Manter o bom humor e distrair/animar o pessoal enquanto se resolve.' },
    ],
  },
  {
    id: 3,
    prompt: 'No dia a dia de trabalho em equipe, o que mais me motiva é:',
    options: [
      { letter: 'A', text: 'Ter processos bem desenhados, checklists claros e fazer tudo com alta qualidade.' },
      { letter: 'B', text: 'Estar num ambiente seguro, harmonioso e sentir que estou ajudando de verdade.' },
      { letter: 'C', text: 'Trabalhar com gente animada, trocar ideias e receber reconhecimento pelo esforço.' },
      { letter: 'D', text: 'Ter desafios claros, metas para bater e autonomia para entregar resultado.' },
    ],
  },
  {
    id: 4,
    prompt: 'O que mais me incomoda ou drena minha energia é:',
    options: [
      { letter: 'A', text: 'Lentidão, indecisão e muita enrolação para resolver coisa simples.' },
      { letter: 'B', text: 'Isolamento, rotina muito repetitiva e ambiente frio ou rígido demais.' },
      { letter: 'C', text: 'Conflitos constantes, pressão agressiva e mudanças bruscas sem aviso.' },
      { letter: 'D', text: 'Bagunça, falta de padrão, gente que não lê manual e trabalho malfeito.' },
    ],
  },
  {
    id: 5,
    prompt: 'Quando recebo uma tarefa nova na Toca, eu prefiro:',
    options: [
      { letter: 'A', text: 'Ter um passo a passo tranquilo e tempo previsível para fazer sem correria.' },
      { letter: 'B', text: 'Receber todos os detalhes, regras e critérios de qualidade por escrito.' },
      { letter: 'C', text: 'Fazer junto com alguém em call, trocando ideia enquanto produzo.' },
      { letter: 'D', text: 'Saber qual é o objetivo final e ter liberdade para executar rápido.' },
    ],
  },
  {
    id: 6,
    prompt: 'Se um membro ou mestre vem reclamar de algo, eu tendo a:',
    options: [
      { letter: 'A', text: 'Conferir os fatos, prints e regras antes de dar qualquer posicionamento.' },
      { letter: 'B', text: 'Focar logo na solução prática e encerrar o problema o quanto antes.' },
      { letter: 'C', text: 'Ouvir com muita paciência, validar o sentimento da pessoa e acolher.' },
      { letter: 'D', text: 'Usar simpatia e conversa leve para virar o clima a favor da casa.' },
    ],
  },
  {
    id: 7,
    prompt: 'Na hora de movimentar a comunidade (chats e calls), eu me sinto melhor:',
    options: [
      { letter: 'A', text: 'Sendo o(a) anfitrião(ã), contando histórias, rindo e conectando pessoas.' },
      { letter: 'B', text: 'Fazendo companhia constante, dando suporte a novatos tímidos e mantendo o clima leve.' },
      { letter: 'C', text: 'Organizando competições, desafios ou puxando a galera para a ação.' },
      { letter: 'D', text: 'Organizando o cronograma, anotando sugestões e garantindo que nada falhe.' },
    ],
  },
  {
    id: 8,
    prompt: 'Quando preciso dar ou receber um feedback difícil, eu prefiro:',
    options: [
      { letter: 'A', text: 'Direto ao ponto, sem rodeios — prefiro a verdade seca logo de cara.' },
      { letter: 'B', text: 'Baseado em fatos concretos, exemplos claros e critérios objetivos.' },
      { letter: 'C', text: 'Conversa amigável, começando pelos pontos positivos para não pesar o clima.' },
      { letter: 'D', text: 'No privado, com calma, respeito e foco em como melhorar juntos.' },
    ],
  },
  {
    id: 9,
    prompt: 'Em relação às regras e manuais da casa:',
    options: [
      { letter: 'A', text: 'Respeito e sigo direitinho porque traz segurança e evita atrito.' },
      { letter: 'B', text: 'Leio por cima e vou aprendendo mais na prática conversando com a equipe.' },
      { letter: 'C', text: 'Leio do início ao fim, sigo à risca e percebo na hora quando algo está fora do padrão.' },
      { letter: 'D', text: 'Sigo se fizer sentido para o resultado; se achar lento, logo penso em otimizar.' },
    ],
  },
  {
    id: 10,
    prompt: 'Quando tenho uma ideia nova para o servidor, eu costumo:',
    options: [
      { letter: 'A', text: 'Compartilhar animado(a) com todo mundo para ver a reação da galera.' },
      { letter: 'B', text: 'Já querer testar e colocar para rodar o mais rápido possível.' },
      { letter: 'C', text: 'Pensar em como isso vai impactar a equipe antes de sugerir com calma.' },
      { letter: 'D', text: 'Estruturar os prós, contras e o passo a passo antes de apresentar à liderança.' },
    ],
  },
  {
    id: 11,
    prompt: 'Meu ritmo natural de trabalho é:',
    options: [
      { letter: 'A', text: 'Metódico, detalhista e cuidadoso (prefiro demorar um pouco mais e entregar perfeito).' },
      { letter: 'B', text: 'Constante, paciente e previsível (gosto de manter uma cadência estável).' },
      { letter: 'C', text: 'Acelerado, focado em entrega e orientado a resultados.' },
      { letter: 'D', text: 'Dinâmico, criativo e movido a entusiasmo (funciono melhor com gente junto).' },
    ],
  },
  {
    id: 12,
    prompt: 'Se eu fosse escolher um papel em um grupo de RPG, naturalmente eu seria:',
    options: [
      { letter: 'A', text: 'O(a) líder tático(a) que toma as decisões difíceis na hora do aperto.' },
      { letter: 'B', text: 'O(a) bardo(a)/carismático(a) que negocia, anima a taverna e une o grupo.' },
      { letter: 'C', text: 'O(a) estrategista/estudioso(a) que conhece as regras, o mapa e os detalhes do plano.' },
      { letter: 'D', text: 'O(a) suporte/protetor(a) que garante que ninguém fique para trás.' },
    ],
  },
  {
    id: 13,
    prompt: 'Quando a rotina fora do Discord aperta, eu normalmente:',
    options: [
      { letter: 'A', text: 'Fico preocupado(a) em não decepcionar ninguém e tento manter o mínimo combinado.' },
      { letter: 'B', text: 'Prefiro avisar e reorganizar meu cronograma do que entregar algo malfeito.' },
      { letter: 'C', text: 'Corto o que não é prioridade e foco só no essencial que dá resultado.' },
      { letter: 'D', text: 'Posso acabar me distraindo ou adiando tarefas chatas se não tiver alguém junto.' },
    ],
  },
  {
    id: 14,
    prompt: 'Sobre aprender ferramentas novas (bots, VTT, Estúdio Toca, planilhas):',
    options: [
      { letter: 'A', text: 'Aprendo muito melhor vendo alguém fazer ou testando em grupo.' },
      { letter: 'B', text: 'Aprendo o necessário na prática para resolver o problema logo.' },
      { letter: 'C', text: 'Gosto de um tutorial passo a passo e de praticar com calma até pegar confiança.' },
      { letter: 'D', text: 'Exploro todas as configurações e documentação para dominar a ferramenta por completo.' },
    ],
  },
  {
    id: 15,
    prompt: 'O que melhor descreve minha forma de comunicação:',
    options: [
      { letter: 'A', text: 'Precisa, lógica e bem estruturada.' },
      { letter: 'B', text: 'Gentil, diplomática e acolhedora.' },
      { letter: 'C', text: 'Expressiva, calorosa e persuasiva.' },
      { letter: 'D', text: 'Objetiva, firme e orientada à ação.' },
    ],
  },
  {
    id: 16,
    prompt: 'Numa equipe, as pessoas costumam elogiar em mim:',
    options: [
      { letter: 'A', text: 'Minha coragem para resolver pepinos e fazer acontecer.' },
      { letter: 'B', text: 'Minha energia, carisma e facilidade de trazer gente nova para perto.' },
      { letter: 'C', text: 'Minha lealdade, paciência e o fato de nunca gerar climão.' },
      { letter: 'D', text: 'Minha organização, atenção aos detalhes e confiabilidade nos processos.' },
    ],
  },
];

export const PUBLIC_RADAR_ITEMS: RadarItem[] = [
  {
    id: 'acolhimento',
    label: 'Acolhimento & Hospitalidade',
    shortLabel: 'Acolhimento',
    description: 'Receber novatos com calor humano, puxar papo no #acampamento e incluir quem é tímido.',
  },
  {
    id: 'mediacao',
    label: 'Mediação de Conflitos',
    shortLabel: 'Mediação',
    description: 'Acalmar ânimos em situações tensas, ouvir todos os lados e proteger a ala <13.',
  },
  {
    id: 'organizacao',
    label: 'Organização & Processos',
    shortLabel: 'Organização',
    description: 'Manter logs, checklists, permissões de Discord e rotinas padronizadas sem falhas.',
  },
  {
    id: 'narracao',
    label: 'Narração & Sistemas de RPG',
    shortLabel: 'Narração & RPG',
    description: 'Apoiar narradores, estruturar mesas, conhecer sistemas e facilitar sessões na Toca.',
  },
  {
    id: 'eventos',
    label: 'Dinamização de Eventos',
    shortLabel: 'Eventos',
    description: 'Puxar calls, sorteios de domingo, noites de filmes/jogos e ações de engajamento.',
  },
  {
    id: 'comunicacao',
    label: 'Comunicação & Escrita',
    shortLabel: 'Comunicação',
    description: 'Redigir avisos claros, responder dúvidas de mestres/artesãos e divulgar a Toca.',
  },
  {
    id: 'visual',
    label: 'Criação Visual & Estúdio',
    shortLabel: 'Visual & Estúdio',
    description: 'Produzir banners de avisos no Estúdio Toca e zelar pela estética oficial da casa.',
  },
  {
    id: 'constancia',
    label: 'Constância & Cumprimento de Regras',
    shortLabel: 'Constância',
    description: 'Cumprir combinados semanais, conferir critérios etários e seguir protocolos à risca.',
  },
];

export const RADAR_SCALE_LABELS: Record<number, string> = {
  1: 'Sem aptidão',
  2: 'Básico',
  3: 'Confortável',
  4: 'Muito bom',
  5: 'Adoro fazer',
};
