# Relatório de QA — Painel da Liderança (A Toca RPG)

- **Status:** Concluído — Base v1 + v2 (`BUG-01`–`BUG-04`) + v2.1 (Ingestão Anônima & Sigilo) + v3 (Board 7 Etapas) + v4 (DISC `(D)(I)(S)(C)` + Motor Dinâmico em "T") + **v5 (Adapter Real Supabase — `public.disc_submissions`, Auth `role=lideranca`, CRUD `team_members` / `weekly_tasks`, Realtime/Sync e Fallback Automático `localStorage`)**
- **Data:** 2026-12-30
- **Runtime de build/testes:** Node.js portátil `v25.6.1` (`tools/node-v25.6.1-win-x64`) via `npm.cmd` *(compatível com Node 22+, `node --test` nativo em TypeScript e Vite `8.4.6`)*
- **Stack validada:** React `19` · TypeScript `5.8` · Vite `8.4.6` · Tailwind CSS `v4` (`@tailwindcss/vite`) · `lucide-react` · Supabase REST / Auth / Realtime (`fetch` + WebSocket nativo, zero dependências extras no bundle)

---

## 1. Atualização v5 — Adapter Real do Supabase & Fallback em `localStorage`

| Requisito v5 | Implementação Realizada | Status & Evidência de QA |
| :--- | :--- | :---: |
| **Rota pública (`?modo=candidato&...&discord_id=...&ticket_id=...`) — INSERT em `public.disc_submissions`** | `src/services/publicIngestion.ts` (`submitPublicDiscSubmission`, `buildSupabaseIngestionPayload`): sem login e sem Seção `3.3` no bundle. Quando `VITE_SUPABASE_URL` e `VITE_SUPABASE_ANON_KEY` estão definidos, faz `POST /rest/v1/disc_submissions` (com `apikey` + `Authorization: Bearer <anonKey>`) gravando `lote_codigo`, `discord_id`, `ticket_id`, `respostas_disc`, `radar_scores` e `faixa_etaria` (além de `nome_candidato`, `discord_nick`, `data_preenchimento`, `origem`, `status` com tolerância automática a variações de schema `PGRST204`/`23514`). | **PASS** — Teste unitário `#21` + auditoria estática confirmando ausência de gabarito, `team_members`, `weekly_tasks` e `signInWithPassword` no chunk público `dist/assets/index-*.js`. |
| **Comprovante `TOCA1:` somente como contingência em falha de rede (ou fallback local)** | `src/services/publicIngestion.ts` e `src/components/CandidatePublicPage.tsx`: quando o `INSERT` no Supabase conclui com sucesso, retorna `deliveredToCloud: true` e `portableCode: null` (tela limpa sem bloco `TOCA1:`). Em caso de falha de rede/HTTP, captura o erro sem perder as respostas, exibe alerta de contingência com botão **"Tentar reenviar"** e libera o código **`TOCA1:`** copiável para importação no Módulo B. | **PASS** — Testes unitários `#21` (`portableCode === null` em sucesso) e `#22` (`deliveredToCloud === false`, `fallbackUsed === true`, `TOCA1:` válido em falha de rede). |
| **Painel da Liderança — Supabase Auth obrigatório com `role=lideranca`** | `src/services/tocaRepository.ts` (`SupabaseTocaRepository`, `extractLeadershipRole`, `hasLeadershipRole`), `src/LeadershipApp.tsx` e `src/components/Sidebar.tsx`: exige sessão autenticada do Supabase com `role=lideranca` (`app_metadata.role` / `user_metadata.role` / claims JWT; contas padrão `authenticated` são bloqueadas e deslogadas automaticamente) antes de carregar `disc_submissions`, `team_members` e `weekly_tasks`. Inclui tela de login simples (`E-mail` + `Senha`), renovação automática de `refresh_token` e botão **"Sair"** no cabeçalho e na barra lateral. | **PASS** — Testes unitários `#23` (bloqueio sem sessão e rejeição de conta sem `role=lideranca` com logout) e `#24` (login `role=lideranca`, leitura/gravação com Bearer JWT e bloqueio pós-`signOut`). |
| **Auto-ingestão, Realtime & botão Sincronizar preservando Motor em "T" e Board 7 Etapas** | `SupabaseTocaRepository.syncLeadershipData` + `subscribeToRealtimeUpdates` (`WebSocket` `postgres_changes` em `public:disc_submissions`) + sincronização ao focar janela, polling leve de segurança (30s) e botão **"Sincronizar"**: apura novas submissões pendentes no ambiente autenticado da Liderança, faz upsert da ficha em `public.team_members`, atualiza status em `public.disc_submissions`, persiste edições de fichas/checkpoints/tarefas em `team_members` e `weekly_tasks` (com debounce de 350ms em digitação) mantendo intactos o Motor Dinâmico do Perfil em "T" e o Board de 7 etapas. | **PASS** — Teste unitário `#24` validando auto-ingestão de `disc_submissions` → `team_members` + cálculo do Motor Dinâmico em "T" + carregamento de `weekly_tasks` no Board de 7 etapas. |
| **Fallback automático em `localStorage` + Schema SQL de referência** | `createTocaRepository()` seleciona `LocalStorageTocaRepository` automaticamente quando `VITE_SUPABASE_URL` / `VITE_SUPABASE_ANON_KEY` não estão configurados, preservando PIN leve, seed local e migração `schemaVersion: 4`. Incluído DDL + políticas RLS prontas em `supabase/schema.sql` e atualizado `.env.example`. | **PASS** — Teste unitário `#25` validando seleção automática de adapter (`LocalStorageTocaRepository` vs. `SupabaseTocaRepository`). |

---

## 2. Resultado de Build, Testes Unitários e Auditoria de Bundle (v5)

- **Testes Unitários (`npm.cmd test` via Node portátil `v25.6.1`):** **25/25 aprovados (0 falhas)** em `src/utils/tocaLogic.test.ts` (`597 ms`).
- **Build de Produção (`npm.cmd run build` — `tsc && vite build`):** **Aprovado com 0 erros** (`1,05 s`), preservando code-splitting estrito:
  - `dist/index.html` (`0,91 kB`)
  - `dist/assets/index-Duij3lWd.css` (`56,76 kB`)
  - `dist/assets/index-DjAVWjGI.js` (`262,35 kB` — chunk público isolado sem gabarito, sem Auth da Liderança e sem tabelas internas)
  - `dist/assets/LeadershipApp-CtSVCgCT.js` (`225,74 kB` — chunk lazy da Liderança com Supabase Auth + PostgREST + Realtime)
- **Auditoria Estática de Sigilo & Discord no Bundle Público (`dist/assets/index-*.js`):**
  - `Dominância=False`, `Influência=False`, `Estabilidade=False`, `Conformidade=False`, `Red flag=False`, `seed-livia-tupa=False`, `toca_rpg_painel_lideranca_v1=False`, `Voltar ao Painel=False`, `team_members=False`, `weekly_tasks=False`, `signInWithPassword=False`.
  - IDs crus do Discord (`<@&...>` / `<#...>`) em `src/**/*.{ts,tsx}`: **0 ocorrências**.
- **Arquivos preservados intactos:** `docs/` (3 documentos) e `src/ai_studio_code.txt`.

---

## 3. Histórico Consolidado — v2 a v4

| Fase / Item | Escopo | Status Final |
| :-: | :--- | :---: |
| **BUG-01 + v4** | DISC oficial `(D)(I)(S)(C)` (Parte 3.1), Radar oficial `R1`–`R8` (Parte 3.2), Checkpoints `C1`–`C5` e **Motor Dinâmico do Perfil em "T"** (3 pilares, pesos progressivos `Dia 1 → CP90`, `Δ = P − T`, travas horizontais e `🔄 Mudança de Rota` ao vivo) | **PASS** |
| **BUG-02** | Link público `?modo=candidato&lote=...&discord_id=...&ticket_id=...`, múltiplas fichas isoladas, busca + filtro de faixa + ordenação e persistência desacoplada | **PASS** |
| **BUG-03** | Calendário anual completo (consulta a datas anteriores) com escalas `Dia`, `Semana` (4+3 Segunda–Domingo) e `Mês` | **PASS** |
| **BUG-04 + v3** | Board de **7 Etapas Oficiais da Guarda Alta** (`📜 Missão` → `🏆 Missão Cumprida`), drag-and-drop + seletor rápido, filtro de revisão, reações (`👀`, `🎒`, `⚔️`, `🏁`), motivo obrigatório em `💥 Falha Crítica` e observações com histórico | **PASS** |
| **v2.1 + v4 (QA Navegador)** | Validado no build de produção `dist/` (`1366×900`, `0` erros de console, `0` falhas HTTP `>= 400`), incluindo auto-ingestão, comprovante `TOCA1:` e recálculo ao vivo da Aba 3 | **PASS** |

---

## 4. Assets Oficiais & Checklist para Ativar o Supabase na Vercel

### Assets Oficiais
1. **`public\assets\fonts\TocaRpg-Regular.ttf`:** 56 glifos BMP; contornado com `.font-display { text-transform: uppercase; }` apenas na marca **`A TOCA RPG`** (`Cinzel` para títulos e `Inter` para corpo).
2. **`public\assets\A_Toca_RPG_logo.jpeg`:** WebP lossless (`1,14 MB`) com extensão `.jpeg`; carrega com HTTP `200`.

### Ativação na Vercel / Supabase
1. Executar `supabase/schema.sql` no SQL Editor do projeto Supabase (caso as tabelas/políticas RLS ainda não estejam criadas) e conceder `{"role": "lideranca"}` em `auth.users.raw_app_meta_data` para as contas da Liderança.
2. Configurar na Vercel (`Settings > Environment Variables`):
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_ANON_KEY`
3. Fazer redeploy: o app troca automaticamente do fallback `localStorage` para o modo **Supabase Cloud**.
