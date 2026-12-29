# Painel da Liderança — A Toca RPG

Aplicação web interna criada para a gestão operacional da **Guarda Alta** da comunidade **A Toca RPG**, reunindo mapeamento comportamental (**DISC + Radar de Aptidões**), trilha de acompanhamento de **90 dias com cruzamento comportamental** e **Calendário Anual + Board Kanban de 7 etapas** na identidade visual oficial da casa.

---

## Destaques Técnicos e Funcionais

### Módulo A — Formulário DISC + Radar com Ingestão Anônima e Sigilo Real
- **Link público sem login (`?modo=candidato&lote=...`):** abre apenas a página de coleta do candidato, sem sidebar, sem acesso a fichas e sem nenhum atalho de retorno ao painel administrativo.
- **Isolamento de sigilo via code-splitting (`React.lazy`):** os textos públicos (`src/data/publicDiscForm.ts`) são separados fisicamente do gabarito (`src/data/discScoringKey.ts`). O bundle inicial carregado pelo candidato não contém regras de cálculo, siglas `D/I/S/C` nem módulos da Liderança.
- **Payload pronto para Supabase e Bot de Tickets:** grava apenas respostas brutas (`A–D` + notas `1–5` do Radar) com suporte opcional a `discord_id` e `ticket_id` via URL, preparado para `INSERT` anônimo com RLS ou Edge Function / RPC (`src/services/publicIngestion.ts`).

### Módulo B — Pasta / Fichas da Guarda Alta (Trilha de 90 Dias)
- **Fila de Triagem da Liderança:** recebe submissões brutas anônimas (com sincronização cross-tab), apura o DISC exclusivamente no ambiente da Liderança e gera fichas isoladas.
- **Busca, filtro e ordenação:** busca em tempo real por nome, `@nick`, cargo ou lote, filtro de faixa etária (`18+` / `14-17`) e ordenação por **Data, Nome/Nick, Cargo, Faixa Etária e Média**.
- **Checkpoints 30 / 60 / 90:** cálculo automático de média e validação estrita (`5 critérios`, média `≥ 3,20`, nenhuma nota `1` e `Compliance = 4`).
- **Aba 3 — Motor de Cruzamento (`Autopercepção × Entrega Real`):** cruza DISC + Radar com as notas reais dos checkpoints, exibe o motivo explícito da recomendação e **bloqueia** alocar `Portaria & Compliance` como foco principal em caso de `Compliance < 4`, nota `1`, baixa constância (`≤ 2`) ou faixa etária `14–17`.

### Módulo C — Board de 7 Etapas da Guarda Alta & Calendário Anual
- **7 etapas oficiais (estilo Trello / Jira / Azure DevOps):**
  1. `📜 Missão`
  2. `🎒 Na Mochila`
  3. `⚔️ Em Missão`
  4. `👑 Crivo do Conselho`
  5. `👁️ Teste de Percepção`
  6. `💥 Falha Crítica` *(exige registro obrigatório do motivo no histórico de observações com data/hora)*
  7. `🏆 Missão Cumprida` *(marca a tarefa como concluída automaticamente)*
- **Recursos do Board:** drag-and-drop entre colunas, seletor rápido de etapa, filtro por **tipo de revisão** (`nenhuma`, `conselho`, `percepcao`, `ambas`), **atalhos visuais de reações** (`👀`, `🎒`, `⚔️`, `🏁`) e **Drawer de Detalhes** com observações editáveis e histórico versionado com data/hora.
- **Calendário anual completo:** alternância entre **Dia**, **Semana** (grade 4+3 Segunda–Domingo) e **Mês** (12 meses + anos), com navegação para datas anteriores e recorrência semanal.

---

## Stack & Arquitetura

- **Front-end:** React 19 · TypeScript 5.8 · Vite 8 · Tailwind CSS v4 (`@tailwindcss/vite`) · `lucide-react`
- **Persistência desacoplada:** `TocaDataRepository` (`src/services/tocaRepository.ts`) rodando em `localStorage` no MVP (com migração automática de schema até v3, backup JSON e PIN leve opcional para a Liderança), pronto para trocar o adapter para **Supabase** ou **Firebase**.
- **Testes automatizados:** `18` testes unitários com `node:test` + `node:assert/strict` (`src/utils/tocaLogic.test.ts`).

---

## Como Executar Localmente

> **Requisito:** Node.js `>= 22.0.0`

```bash
npm install
npm test
npm run dev
```

Build de produção:

```bash
npm run build
npm run preview
```

---

## Deploy na Vercel & Variáveis de Ambiente

O projeto inclui `vercel.json` configurado para Vite (`npm run build` → `dist`). Consulte `.env.example` para as variáveis suportadas:

| Variável | Obrigatória | Descrição |
| :--- | :---: | :--- |
| `VITE_LEADERSHIP_PIN` | Opcional *(recomendada na Vercel)* | Ativa proteção por PIN leve no Painel da Liderança (`/`), mantendo `?modo=candidato` aberto sem login. |
| `VITE_SUPABASE_URL` | Fase 2 | URL do projeto Supabase para ingestão anônima / Edge Function. |
| `VITE_SUPABASE_ANON_KEY` | Fase 2 | Chave `anon` pública do Supabase (com RLS write-only). |
| `VITE_SUPABASE_INGESTION_MODE` | Fase 2 | `supabase_anon_insert` ou `supabase_edge_rpc`. |

---

## Identidade Visual e Direitos

Paleta oficial **A Toca RPG** (`#141210`, `#4A2B18`, `#EDE0D1`, `#D99B26`, `#8C2318`, `#9E532B`), tipografia `TocaRpg-Regular`, `Cinzel` e `Inter`, e emblema oficial da casa. Todos os direitos da marca, ilustração e tipografia proprietária pertencem à **A Toca RPG**.
