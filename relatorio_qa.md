# Relatório de QA — Painel da Liderança (A Toca RPG)

- **Status:** Concluído — Base v1 + v2 (`BUG-01`–`BUG-04`) + v2.1 (Sigilo) + v3 (Board 7 Etapas) + v4 (DISC `(D)(I)(S)(C)` + Motor Dinâmico em "T") + v5 (Adapter Real Supabase) + **v6 (Pacote Completo de Hardening de Segurança, Otimização de Assets, Arquitetura Modular & Polimento UI/UX)**
- **Data:** 2026-12-30
- **Runtime de build/testes:** Node.js portátil `v25.6.1` (`tools/node-v25.6.1-win-x64`) via `npm.cmd` *(compatível com Node 22+, `node --test` nativo em TypeScript e Vite `8.4.6`)*
- **Stack validada:** React `19` · TypeScript `5.8` · Vite `8.4.6` · Tailwind CSS `v4` (`@tailwindcss/vite`) · `lucide-react` · Supabase REST / Auth / Realtime

---

## 1. Atualização v6 — Pacote Completo (Segurança · Confiabilidade · Performance · Arquitetura · UI/UX)

| ID | Área | Implementação Realizada | Status & Evidência |
| :-: | :--- | :--- | :---: |
| **`SEC-01`** | Escalação de privilégio (`user_metadata`) | Removido `user_metadata` de `public.is_toca_lideranca()` (`supabase/schema.sql`) e de `extractLeadershipRole()` (`src/services/repositoryHelpers.ts`). Apenas **`app_metadata`** (`raw_app_meta_data`, imutável pelo usuário) concede `role=lideranca`. | **PASS** — Teste unitário `#27` + auditoria de bundle (`user_metadata=False`). |
| **`SEC-02`** | Privilégios SQL (`GRANT`/`REVOKE`) + RLS estrita | `supabase/schema.sql`: `REVOKE ALL` para `anon` em todas as tabelas + `GRANT INSERT ON public.disc_submissions TO anon` + `GRANT` para `authenticated` (filtrados por RLS `is_toca_lideranca()`) + `WITH CHECK` estrito no `INSERT` anônimo (valida `status`, `processed_* is null`, tamanho de `nome_candidato` e `pg_column_size` de JSONB). | **PASS** — Schema SQL pronto para rodar no Supabase SQL Editor (resolve HTTP `401 / 42501` observado no E2E). |
| **`SEC-03`** | Headers de Segurança OWASP + CSP | `vercel.json`: adicionados `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy` e `Content-Security-Policy` estrita (`self`, Google Fonts e `https://*.supabase.co` / `wss://*.supabase.co`). | **PASS** — Configurado em `/(.*)` na Vercel. |
| **`SEC-04`** | Sanitização de erros na rota pública | `src/services/publicIngestion.ts`: erros HTTP/PostgREST não expõem mais nomes internos de tabelas ou hints SQL na tela do candidato, mantendo contingência `TOCA1:` + botão *"Tentar reenviar"*. | **PASS** — Teste unitário `#28`. |
| **`DEV-01`** | Race condition debounce × sync automático | `src/LeadershipApp.tsx`: `pendingMemberSavesRef` + `pendingTaskSavesRef` impedem que polling de 30s / evento `focus` sobrescrevam edições locais em digitação; o botão manual **"Sincronizar"** dá flush nas gravações pendentes antes de buscar; adicionado guard `beforeunload`. | **PASS** — Validado em build/tipagem estrita. |
| **`DEV-02`** | Copy consciente de modo Nuvem vs. Local | `src/components/TeamFolder.tsx`: recebe `isCloudMode` e adapta textos do estado vazio e do painel de contingência `TOCA1:`. | **PASS** |
| **`DEV-03`** | Resiliência de renderização | `src/components/TocaErrorBoundary.tsx` envolvendo `App.tsx` (ambas as rotas `/` e `?modo=candidato`) com tela de recuperação temática. | **PASS** |
| **`DEV-04` / `DEV-05`** | Código morto & tipagem de testes | Removido `src/utils/storage.ts` (não referenciado); criado `tsconfig.test.json` + `src/types/nodeTestAmbient.d.ts` + script `npm run typecheck:tests`. | **PASS** — `npm.cmd run typecheck:tests` com 0 erros. |
| **`PERF-01`** | Otimização da Logo Oficial | `public/assets/A_Toca_RPG_logo.jpeg` otimizada de `1.109,5 KB` (WebP lossless `1024×1024`) para **`21,7 KB`** (JPEG real `256×256` q=88, **−98,0% de peso**), verificada visualmente sem artefatos. | **PASS** — `LOGO_KB=21.7` em `dist/assets/`. |
| **`ARCH-01`–`03`** | Modularização & eliminação de duplicação | Extraídos: `DiscRadarFields.tsx` (−458 linhas duplicadas entre `CandidatePublicPage` e `DiscRadarForm`, 100% livre de gabarito), `LeadershipLoginGate.tsx`, `team/TProfileTab.tsx` (−403 linhas em `TeamFolder`), `checklist/BoardTaskCard.tsx` (`React.memo`) + `checklist/CriticalFailureModal.tsx` (−295 linhas em `WeeklyChecklist`), e divisão de `tocaRepository.ts` em `repositoryHelpers.ts`, `localStorageRepository.ts` e `supabaseRepository.ts`. | **PASS** — Todos os 28 testes e `tsc && vite build` limpos. |
| **`UX-01`–`04`** | Acessibilidade & Micro-UX | Modais/drawers com `role="dialog" aria-modal="true" aria-labelledby`; indicador **`Salvando...` / `Salvo na nuvem`** no cabeçalho; **barra de salto rápido para as 7 etapas** acima do Board com contadores ao vivo; `aria-live="polite"` nos alertas dinâmicos. | **PASS** |

---

## 2. Resultado de Build, Testes Unitários, Typecheck e Auditoria de Bundle (v6)

- **Testes Unitários (`npm.cmd test` via Node portátil `v25.6.1`):** **28/28 aprovados (0 falhas)** em `src/utils/tocaLogic.test.ts` (`612 ms`).
- **Typecheck dos Testes (`npm.cmd run typecheck:tests`):** **Aprovado com 0 erros**.
- **Build de Produção (`npm.cmd run build` — `tsc && vite build`):** **Aprovado com 0 erros** (`1,54 s`):
  - `dist/index.html` (`0,91 kB`)
  - `dist/assets/index-BLgfwjpa.css` (`56,99 kB`)
  - `dist/assets/index-CPrqp-AN.js` (`264,63 kB` — chunk público isolado)
  - `dist/assets/LeadershipApp-r8HysMyn.js` (`224,96 kB` — chunk lazy da Liderança)
  - `dist/assets/A_Toca_RPG_logo.jpeg` (**`21,7 KB`**)
- **Auditoria Estática de Sigilo & Discord no Bundle Público (`dist/assets/index-*.js`):**
  - `Dominância=False`, `Influência=False`, `Estabilidade=False`, `Conformidade=False`, `Red flag=False`, `seed-livia-tupa=False`, `toca_rpg_painel_lideranca_v1=False`, `Voltar ao Painel=False`, `team_members=False`, `weekly_tasks=False`, `signInWithPassword=False`, `user_metadata=False`.
  - IDs crus do Discord (`<@&...>` / `<#...>`) em `src/**/*.{ts,tsx}`: **0 ocorrências**.
- **Arquivos preservados intactos:** `docs/` (3 documentos) e `src/ai_studio_code.txt`.

---

## 3. Histórico Consolidado — v2 a v5

| Fase / Item | Escopo | Status Final |
| :-: | :--- | :---: |
| **BUG-01 + v4** | DISC `(D)(I)(S)(C)`, Radar `R1`–`R8`, Checkpoints `C1`–`C5` e Motor Dinâmico do Perfil em "T" (`Foco A/B/C`, `Dia 1 → CP90`, `Δ = P − T`, travas e `🔄 Mudança de Rota`) | **PASS** |
| **BUG-02 + v5** | Adapter real Supabase (`public.disc_submissions`, Auth `role=lideranca`, `team_members`, `weekly_tasks`, Realtime/sync) + fallback automático `localStorage` | **PASS** |
| **BUG-03 + v3** | Calendário anual (`Dia` / `Semana` 4+3 / `Mês`) + Board de **7 Etapas Oficiais da Guarda Alta** + observações com histórico + `💥 Falha Crítica` obrigatória | **PASS** |
| **E2E Produção (Vercel + Supabase)** | Validado em `https://painel-lideranca-a-toca-rpg.vercel.app/`: fix `Window.fetch` (`75a383e`) confirmado; resta apenas aplicar o bloco SQL de `GRANT`/`SEC-01` em `supabase/schema.sql` no SQL Editor do Supabase para concluir o `POST 201` em produção | **PRONTO P/ SQL** |
