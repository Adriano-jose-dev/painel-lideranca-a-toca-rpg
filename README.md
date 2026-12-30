# Painel da Liderança — A Toca RPG

Aplicação web interna criada para a gestão operacional da **Guarda Alta** da comunidade **A Toca RPG**, reunindo mapeamento comportamental (**DISC + Radar de Aptidões**), trilha de acompanhamento de **90 dias com cruzamento comportamental** e **Calendário Anual + Board Kanban de 7 etapas** na identidade visual oficial da casa.

---

## Destaques Técnicos e Funcionais

### Módulo A — Formulário DISC + Radar com Ingestão Anônima e Sigilo Real
- **Link público sem login (`?modo=candidato&lote=...`):** abre apenas a página de coleta do candidato, sem sidebar, sem acesso a fichas e sem nenhum atalho de retorno ao painel administrativo.
- **Isolamento de sigilo via code-splitting (`React.lazy`):** o formulário público (`src/data/publicDiscForm.ts`) segue integralmente a Parte 3.1/3.2 do documento oficial (16 cenários com alternativas `(D)`, `(I)`, `(S)`, `(C)` e 8 aptidões `R1`–`R8`), mantendo a **Seção 3.3 (Gabarito Rápido)** (`src/data/discScoringKey.ts`) e os módulos da Liderança fora do bundle inicial do candidato.
- **Payload pronto para Supabase, Bot de Tickets e Comprovante Portátil (`TOCA1:`):** grava apenas respostas brutas com suporte opcional a `discord_id` e `ticket_id` via URL, preparado para `INSERT` anônimo com RLS ou Edge Function / RPC (`src/services/publicIngestion.ts`), além de gerar um comprovante portátil `TOCA1:<base64>` para importação entre aparelhos no MVP sem banco em nuvem.

### Módulo B — Pasta / Fichas da Guarda Alta (Trilha de 90 Dias)
- **Auto-ingestão imediata + Importar comprovante:** submissões do link público no mesmo navegador entram automaticamente na Pasta da Equipe; envios vindos de outro celular/PC podem ser importados na hora colando o comprovante `TOCA1:...`.
- **Busca, filtro e ordenação:** busca em tempo real por nome, `@nick`, cargo ou lote, filtro de faixa etária (`18+` / `14-17`) e ordenação por **Data, Nome/Nick, Cargo, Faixa Etária e Média**.
- **Checkpoints 30 / 60 / 90 (`C1`–`C5`):** cálculo automático de média e validação estrita (`5 critérios oficiais`, média `≥ 3,20`, nenhuma nota `1` e `C5 Segurança e Compliance = 4`), com classificação em 3 faixas (`Apto`, `Meta SMART 30d` e `Encerrar ciclo`).
- **Aba 3 — Motor Dinâmico do Perfil em "T" (`Foco A`, `Foco B`, `Foco C`):** cruza DISC + Radar (`T`) com desempenho real ponderado por recência (`P`, pesos progressivos `Dia 1` 100/0 → `CP30` 60/40 → `CP60` 35/65 → `CP90` 20/80), calcula convergência/distanciamento (`Δ = P − T`), aplica travas horizontais (`🔒 BLOQUEADO`, `🟡 RESTRITO`, `🟡 EM DESENVOLVIMENTO`, `🟢 LIBERADO`), recalcula **ao vivo** a Linha Vertical e exibe alerta de **`🔄 Mudança de Rota`**.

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
- **Persistência desacoplada:** `TocaDataRepository` (`src/services/tocaRepository.ts`) rodando em `localStorage` no MVP (com migração automática de schema até v4, backup JSON e PIN leve opcional para a Liderança), pronto para trocar o adapter para **Supabase** ou **Firebase**.
- **Testes automatizados:** `20` testes unitários com `node:test` + `node:assert/strict` (`src/utils/tocaLogic.test.ts`).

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
