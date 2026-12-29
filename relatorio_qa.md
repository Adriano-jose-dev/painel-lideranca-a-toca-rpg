# Relatório de QA — Painel da Liderança (A Toca RPG)

- **Status:** Concluído — Base v1 + v2 (`BUG-01`–`BUG-04`) + v2.1 (Ingestão Anônima & Sigilo) + **v3 (Board Oficial de 7 Etapas da Guarda Alta + Preparo Bot Discord/Tickets)** implementadas e validadas
- **Data:** 2026-12-29
- **Runtime de build/testes:** Node.js portátil `v25.6.1` (`tools/node-v25.6.1-win-x64`) via `npm.cmd` *(compatível com Node 22+, `node --test` nativo em TypeScript e Vite `8.4.6`)*
- **Stack validada:** React `19` · TypeScript `5.8` · Vite `8.4.6` · Tailwind CSS `v4` (`@tailwindcss/vite`) · `lucide-react`
- **URLs validadas no navegador:** `http://127.0.0.1:5173/` (Painel da Liderança) e `http://127.0.0.1:5173/?modo=candidato&lote=...&discord_id=...&ticket_id=...` (Link público sem login)

---

## 1. Atualização v3 — Board de 7 Etapas Oficiais da Guarda Alta & Preparo Discord/Supabase

| Requisito v3 | Implementação Realizada | Status & Evidência de QA |
| :--- | :--- | :---: |
| **7 Etapas Oficiais do Board (ordem exata)** | `src/types/toca.ts`, `src/data/discQuestions.ts` e `src/components/WeeklyChecklist.tsx`: substituídas as 4 colunas antigas pelas 7 etapas oficiais em board horizontal rolável estilo Trello/Jira/Azure DevOps: `1) 📜 Missão (missao)`, `2) 🎒 Na Mochila (na_mochila)`, `3) ⚔️ Em Missão (em_missao)`, `4) 👑 Crivo do Conselho (crivo_conselho)`, `5) 👁️ Teste de Percepção (teste_percepcao)`, `6) 💥 Falha Crítica (falha_critica)` e `7) 🏆 Missão Cumprida (missao_cumprida)`. | **PASS** — Teste unitário `#14` + QA ao vivo em `1366×900` confirmando as 7 colunas na ordem exata, drag-and-drop, seletor rápido `<select>` no card e no Drawer, e setas `←`/`→`. |
| **Tipo de revisão (`nenhuma`, `conselho`, `percepcao`, `ambas`) + filtro** | Campo `reviewType` nas tarefas, editável no modal de criação e no Drawer, exibido como badge nos cards (`👑 Conselho`, `👁️ Percepção`, `👑+👁️ Ambas`) e filtrável na barra superior (`Revisão: Todas \| Sem revisão \| 👑 Conselho \| 👁️ Percepção \| 👑+👁️ Ambas`) tanto no Board quanto no Calendário. | **PASS** — QA ao vivo validou contagens exatas para `👑 Conselho` (1), `👁️ Percepção` (2), `👑+👁️ Ambas` (1) e `Todas` (6). |
| **Atalhos visuais de reações (`👀`, `🎒`, `⚔️`, `🏁`)** | `applyReactionShortcut` em `src/utils/tocaLogic.ts` + barra de 4 botões táteis em cada card e no Drawer: `👀` confirma ciência; `🎒` marca e move para `🎒 Na Mochila`; `⚔️` marca e move para `⚔️ Em Missão`; `🏁` marca e avança para `👑 Crivo do Conselho` (`conselho`/`ambas`), `👁️ Teste de Percepção` (`percepcao`) ou `🏆 Missão Cumprida` (`nenhuma`). | **PASS** — Teste unitário `#14` + QA ao vivo clicando `⚔️` em `"Coletar sugestões no Acampamento..."` (moveu de `🎒 Na Mochila` para `⚔️ Em Missão` com estado ativo). |
| **Regra obrigatória de `💥 Falha Crítica` + `🏆 Missão Cumprida`** | Qualquer tentativa de mover um card para `falha_critica` (drag-and-drop, `<select>` do card, setas ou Drawer) abre o modal obrigatório **`💥 Registrar Motivo da Falha Crítica`**, bloqueia motivo vazio e grava `[💥 Falha Crítica] <motivo>` no histórico de observações com data/hora (`moveTaskToCriticalFailure`). Mover para `missao_cumprida` marca `completed = true` (`concluida = true`) e registra `completedDates`. | **PASS** — Teste unitário `#14` + QA ao vivo: validou bloqueio de envio vazio, registro no Drawer com timestamp (`29/12/2026 às 04:37`) e incremento do contador de concluídas (`2 -> 3 de 6`) ao mover para `🏆 Missão Cumprida`. |
| **Nomes legíveis (zero IDs crus do Discord)** | Revisados tags, textos e seed em `src/` para exibir apenas nomes legíveis (ex.: `Acampamento`, `Portaria`, `Guarda Alta`, `Avisos`) sem `<@&...>` ou `<#...>`. | **PASS** — Varredura estática em `src/**/*.{ts,tsx}` (`Raw Discord ID matches: 0`) + QA no navegador (`hasRawDiscordIds: false`). |
| **Compatibilidade com Calendário Anual (`Dia` / `Semana` / `Mês`)** | Calendário anual mantido integralmente compatível com as 7 etapas (badges de etapa + revisão nas escalas `Dia`, `Semana` 4+3 e `Mês`, navegação para datas anteriores e filtros sincronizados). | **PASS** — Teste unitário `#12` + QA ao vivo alternando entre `Board (7 Etapas)` e `Calendário` (`Semana`, `Dia`, `Mês`). |
| **Migração automática 4 status antigos → 7 etapas (`schemaVersion: 3`)** | `migrateLegacyTaskStatus` em `src/services/tocaRepository.ts` converte automaticamente qualquer dado antigo em `localStorage`: `a_fazer -> missao`, `em_andamento -> em_missao`, `bloqueado -> falha_critica`, `concluido -> missao_cumprida` (com `completed = true`), inicializando `reviewType: 'nenhuma'` e `reactions: []`. | **PASS** — Teste unitário `#11` validando todos os 4 mapeamentos legados para schema v3. |
| **Campos opcionais `discord_id` e `ticket_id` (futuro bot de tickets)** | Adicionados em `RawDiscSubmissionInput`, `PublicDiscSubmissionRecord`, `SupabaseIngestionPayload` (`src/services/publicIngestion.ts`) e `TeamMember`, lidos automaticamente da URL pública (`?modo=candidato&...&discord_id=...&ticket_id=...`), propagados na triagem da Liderança e exibidos/editáveis na ficha (`TeamFolder.tsx`). | **PASS** — Teste unitário `#17` + QA ao vivo via `?modo=candidato&lote=TicketBot&discord_id=112233445566778899&ticket_id=ticket-0099` exibindo `Ticket: ticket-0099` e `Discord ID: 112233445566778899` na Fila de Triagem e no cabeçalho da ficha gerada. |

---

## 2. Resultado de Build, Testes Unitários e QA no Navegador (v3)

- **Testes Unitários (`npm.cmd test` via Node portátil `v25.6.1`):** **18/18 aprovados (0 falhas)** em `src/utils/tocaLogic.test.ts` (`778 ms`).
- **Build de Produção (`npm.cmd run build` — `tsc && vite build`):** **Aprovado com 0 erros** (`13,19 s`), preservando code-splitting entre entrada pública e painel administrativo:
  - `dist/index.html` (`0,91 kB`)
  - `dist/assets/index-uejs2SE4.css` (`60,54 kB`)
  - `dist/assets/index-Dz1SmrGh.js` (`254,66 kB` — chunk público do candidato sem gabarito nem módulos administrativos)
  - `dist/assets/LeadershipApp-DdKS_0E2.js` (`190,40 kB` — chunk lazy da Liderança)
  - `dist/assets/A_Toca_RPG_logo.jpeg` e `dist/assets/fonts/TocaRpg-Regular.ttf` copiados corretamente.
- **QA Interativo no Navegador (`http://127.0.0.1:5173/`, `1366×900`):**
  - **Erros de console / runtime:** **0**.
  - **Falhas HTTP (`status >= 400`):** **0** (`50` requisições verificadas, todas `200`/`304`).
  - **Arquivos preservados intactos:** `docs/` (3 documentos) e `src/ai_studio_code.txt`.

---

## 3. Histórico Consolidado — v2 (`BUG-01` a `BUG-04`) e v2.1 (Ingestão Anônima & Sigilo)

| Item | Escopo | Status Final |
| :-: | :--- | :---: |
| **BUG-01** | Aba 3 — Cruzamento DISC + Radar × Checkpoints 30/60/90 com bloqueio de `Portaria & Compliance` para `Compliance < 4`, nota `1`, baixa constância (`≤ 2`) ou faixa `14–17` e exibição explícita do motivo | **PASS** |
| **BUG-02** | Compartilhamento (`?modo=candidato&lote=...`), múltiplas fichas isoladas, busca + filtro de faixa + ordenação (Data, Nome/Nick, Cargo, Faixa, Média) e camada `TocaDataRepository` pronta para Supabase/Firebase | **PASS** |
| **BUG-03** | Calendário anual completo (todos os meses/anos + consulta a datas anteriores) com escalas `Dia`, `Semana` (4+3 Segunda–Domingo) e `Mês` | **PASS** |
| **BUG-04** | Observações com edição e histórico completo de data/hora + Board Kanban com Drawer de detalhes (evoluído na v3 para as 7 etapas oficiais da Guarda Alta) | **PASS** |
| **v2.1 (Sigilo)** | Candidato sem login, remoção total de atalho de retorno ao painel admin, separação `publicDiscForm.ts` × `discScoringKey.ts`, code-splitting (`React.lazy`), ingestão anônima write-only (`toca_rpg_public_submissions_queue_v1` / Supabase `INSERT` / Edge RPC), Fila de Triagem e PIN leve opcional | **PASS** |

---

## 4. Achados nos Assets e Inconsistências Conhecidas com `/docs`

### Assets Oficiais
1. **`public\assets\fonts\TocaRpg-Regular.ttf`:** possui 56 glifos BMP (sem acentos pt-BR nem dígitos) e mapeia minúsculas `a`–`j` para `1`–`0`. Contornado no CSS com `.font-display { text-transform: uppercase; }` aplicada apenas na marca **`A TOCA RPG`**, mantendo `Cinzel` para títulos e `Inter` para corpo.
2. **`public\assets\A_Toca_RPG_logo.jpeg`:** arquivo WebP lossless (`1,14 MB`) salvo com extensão `.jpeg`. Renderiza normalmente com HTTP `200`; recomenda-se otimizar para `< 80 KB` antes da publicação final.

### Pontos de Alinhamento com `/docs` & Backend Real (Fase Supabase)
- **Alinhamentos opcionais de conteúdo com `docs/guia`:** os 16 cenários DISC já são os oficiais fechados (`docs/guia` §3.1); os 8 rótulos do Radar, os 5 rótulos dos Checkpoints, a consolidação de 3 vs. 4 focos em `"T"` e o enum oficial de cargos (`Batedor`, `Atalaia`, `Sentinela`, `Guardião`) continuam documentados para fechamento final com Mestra Sawa.
- **Pronto para conectar Supabase/Bot Discord quando desejado:** basta configurar `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` e `VITE_SUPABASE_INGESTION_MODE` (`supabase_anon_insert` ou `supabase_edge_rpc`), publicar tabela `public_disc_submissions` (RLS com `INSERT` anônimo sem `SELECT`) com colunas `discord_id` e `ticket_id`, e conectar um adapter `SupabaseTocaRepository` implementando `TocaDataRepository` com Supabase Auth para a área da Liderança.
