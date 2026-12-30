# Painel da Liderança — A Toca RPG

Aplicação web interna criada para a gestão operacional da **Guarda Alta** da comunidade **A Toca RPG**, reunindo mapeamento comportamental (**DISC + Radar de Aptidões**), trilha de acompanhamento de **90 dias com cruzamento comportamental** e **Calendário Anual + Board Kanban de 7 etapas** na identidade visual oficial da casa.

---

## Destaques Técnicos e Funcionais

### Módulo A — Formulário DISC + Radar com Ingestão Anônima e Sigilo Real
- **Link público sem login (`?modo=candidato&lote=...`):** abre apenas a página de coleta do candidato, sem sidebar, sem acesso a fichas e sem nenhum atalho de retorno ao painel administrativo.
- **Segurança & Isolamento de Bundle (`React.lazy` + OWASP Headers):** o formulário público (`src/data/publicDiscForm.ts` + `src/components/DiscRadarFields.tsx`) segue a Parte 3.1/3.2 do documento oficial (`(D)`, `(I)`, `(S)`, `(C)` e `R1`–`R8`), mantendo a **Seção 3.3 (Gabarito Rápido)**, tabelas internas e Auth da Liderança fora do bundle inicial do candidato. `vercel.json` aplica CSP, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy` e `Permissions-Policy`.
- **Payload real em `public.disc_submissions` + Backup `TOCA1:` de contingência:** quando `VITE_SUPABASE_URL` e `VITE_SUPABASE_ANON_KEY` estão configurados, faz `INSERT` anônimo direto em `public.disc_submissions` (`lote_codigo`, `discord_id`, `ticket_id`, `respostas_disc`, `radar_scores` e `faixa_etaria`), exibindo erros sanitizados e o código portátil `TOCA1:` **somente como contingência em falha de rede** (ou no fallback local sem Supabase).

### Módulo B — Pasta / Fichas da Guarda Alta (Trilha de 90 Dias)
- **Autenticação Supabase (`app_metadata.role=lideranca`) + Auto-ingestão & Realtime:** quando conectado ao Supabase, exige login de conta com `role=lideranca` em `app_metadata` antes de carregar `disc_submissions`, `team_members` e `weekly_tasks`, recebe submissões automaticamente (via Realtime + botão **Sincronizar** com proteção anti-race-condition e badge *"Salvando / Salvo na nuvem"*) e mantém importação de comprovante `TOCA1:` para contingência offline.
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
- **Persistência modular (Supabase + Fallback localStorage):** `TocaDataRepository` (`src/services/tocaRepository.ts`, `supabaseRepository.ts`, `localStorageRepository.ts`, `repositoryHelpers.ts`) usa automaticamente **`SupabaseTocaRepository`** (Auth `app_metadata.role=lideranca` + PostgREST + Realtime; schema/RLS em `supabase/schema.sql`) quando `VITE_SUPABASE_URL` e `VITE_SUPABASE_ANON_KEY` estão definidos, e cai automaticamente para **`LocalStorageTocaRepository`** (migração até v4 + PIN leve opcional) quando ausentes.
- **Testes automatizados & Typecheck:** `28` testes unitários com `node:test` + `node:assert/strict` (`src/utils/tocaLogic.test.ts`), validados também por `npm run typecheck:tests`.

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
| `VITE_SUPABASE_URL` | Produção Supabase | URL do projeto Supabase (ativa automaticamente o adapter real com Auth `role=lideranca` e `public.disc_submissions`). |
| `VITE_SUPABASE_ANON_KEY` | Produção Supabase | Chave `anon` pública do Supabase (RLS: `INSERT` anônimo em `disc_submissions`; demais operações apenas `role=lideranca`). |
| `VITE_SUPABASE_INGESTION_MODE` | Opcional | `supabase_anon_insert` *(padrão)* ou `supabase_edge_rpc`. |
| `VITE_LEADERSHIP_PIN` | Opcional *(fallback local)* | Ativa PIN leve na Liderança quando o app roda em fallback `localStorage` (sem env vars do Supabase). |

---

## Identidade Visual e Direitos

Paleta oficial **A Toca RPG** (`#141210`, `#4A2B18`, `#EDE0D1`, `#D99B26`, `#8C2318`, `#9E532B`), tipografia `TocaRpg-Regular`, `Cinzel` e `Inter`, e emblema oficial da casa. Todos os direitos da marca, ilustração e tipografia proprietária pertencem à **A Toca RPG**.
