# 🔥 Briefing Técnico (PRD) — Painel da Liderança (A Toca RPG)

**Para:** Mestre Sumi (Dev / Liderança Técnica)  
**De:** Mestra Sawa (Gestão / Liderança)  
**Objetivo:** Criar uma solução interna enxuta (local ou web privada) no padrão visual oficial d'**A Toca RPG** para centralizar a gestão da **Guarda Alta** sem depender de planilhas soltas ou Google Forms — mantendo o escopo leve para não competir com o foco principal nos produtos do estúdio (**VTT Workspace** e **MOBA da Toca**).

---

## 1. 🎨 Padrão Visual Oficial da Casa (Obrigatório para Soluções Internas)

A interface deve fugir 100% de estética corporativa fria, fundo branco chapado, neon futurista ou tons pastéis. O clima é **brasileiro, tropical, acolhedor e sombrio na medida certa** (luz quente de fogueira/aldeia, nanquim e grafismos geométricos brasileiros).

### Paleta de Cores (HEX)
* **Preto Nanquim (`#141210`):** Base escura principal, fundos de tela, contornos e áreas de respiro.
* **Marrom Taverna (`#4A2B18`):** Fundos secundários, cards, sidebars e divisórias.
* **Pergaminho Antigo (`#EDE0D1`):** Blocos de leitura, selos e texto principal sobre fundo escuro.
* **Dourado Fogueira (`#D99B26`):** Títulos, bordas finas, ícones ativos e destaques.
* **Vermelho Urucum (`#8C2318`):** Botões de ação (CTA), faixas de selo e tags de alerta/prioridade.
* **Terracota (`#9E532B`):** Acentos secundários, estados de *hover* e detalhes de textura.
* *(Verde musgo/folhagem entra apenas como detalhe sutil em ilustrações botânicas, como costela-de-adão e hibiscos).*

### Tipografia & Assets
* **Logo Oficial:** `A_Toca_RPG_logo.jpg` (onça-pintada com d20, arte do Ferr).
* **Fonte Própria da Casa:** `TocaRpg-Regular` (usar em títulos de capa/cabeçalho principal).
* **Títulos de Seção:** `Cinzel` (Bold `700` / ExtraBold `800` — Google Fonts).
* **Corpo de Texto e Formulários:** `Inter` (Regular `400` / Medium `500` / SemiBold `600` — Google Fonts).

---

## 2. 🧩 Módulos do Sistema (Escopo Enxuto — MVP)

### Módulo A — Formulário DISC + Radar de Aptidões (Link Externo)
* **Fluxo do Integrante:** A Mestra Sawa gera/envia um link limpo (sem gabarito visível) para o novo **Batedor · Trainee** preencher:
  1. Nome / Nick no Discord e Data;
  2. **16 cenários do DISC adaptado à Toca** (em cada cenário, escolhe 1 opção que **MAIS** tem a ver `+` e 1 que **MENOS** tem a ver `-`);
  3. **8 itens do Radar de Aptidões Práticas** (nota de `1` a `5`).
* **Processamento Automático (Back-end):**
  * Ao enviar, o sistema soma automaticamente as pontuações de **D, I, S e C**, identifica o perfil predominante e destaca as **3 maiores notas do Radar**.
  * **Salvamento Automático:** Cria/atualiza automaticamente a ficha daquele integrante dentro da **Pasta da Equipe** (Módulo B), notificando ou exibindo na tela da Liderança.

### Módulo B — Pasta / Fichas da Equipe (Trilha de 90 Dias)
Uma visão organizada por integrante (acesso exclusivo da Liderança), onde cada membro da Guarda Alta tem sua própria ficha contendo:
* **Cabeçalho:** Nome/Nick, Idade/Faixa (`14–17` ou `18+`), Cargo Atual (`Batedor`, `Atalaia`, `Sentinela`, `Guardião`) e Data de Entrada.
* **Aba 1 — Perfil Comportamental:** Resultado automático do DISC (gráfico simples ou barras de D/I/S/C) + notas do Radar de Aptidões.
* **Aba 2 — Checkpoints (Dias 30, 60 e 90):** Espaço para a Sawa lançar as notas (`1` a `4`) dos 5 critérios da Ficha de Avaliação Mensal e anotações de fatos reais (com cálculo automático da média).
* **Aba 3 — Alocação Final (Perfil em "T"):** Campo para registrar o **Foco Principal** escolhido ao virar Guardião (`Comunidade & Eventos`, `Portaria & Compliance` ou `Mestres, Artesãos & Estúdio Toca`).

### Módulo C — Checklist Semanal & Calendário da Liderança (CRUD)
Painel prático para a Mestra Sawa organizar a própria rotina sem se perder:
* **Visão de Calendário / Semana:** Exibição clara dos dias da semana (Segunda a Domingo).
* **CRUD Completo de Tarefas:**
  * **Criar:** Adicionar tarefa com título, dia/data, categoria (ex.: *Guarda Alta*, *Portaria*, *Eventos/Domingo*, *Produtos*) e opção de recorrência semanal (ex.: *"Domingo: Rolar dados com o Valen para sortear o cronograma"*).
  * **Marcar como Feito:** Checkbox visual que risca/conclui a tarefa.
  * **Editar:** Alterar texto, data ou categoria facilmente.
  * **Excluir:** Remover tarefas que não fazem mais sentido.

---

## 3. ⚙️ Diretrizes Técnicas (Sugestão para o Sumi)

* **Privacidade:** Apenas a tela do formulário DISC (Módulo A) precisa ser acessível para quem recebe o link. Os Módulos B e C são de uso exclusivo da Liderança (protegidos por login simples ou rodando localmente).
* **Simplicidade em 1º lugar:** Pode ser feito na stack mais rápida para você (ex.: web app leve com banco local/SQLite/JSON ou Supabase), priorizando **velocidade de entrega** e **visual fiel à identidade da Toca**.
* **Conteúdo pronto:** Todas as 16 perguntas do DISC, os 8 itens do Radar e os 5 critérios da Ficha de Avaliação já estão escritos e fechados no arquivo `guia_checkpoints_cruzamento_disc.md`.