# Relatório de QA — Painel da Liderança (A Toca RPG)

- **Status:** Concluído — Base v1 + v2 (`BUG-01`–`BUG-04`) + v2.1 (Ingestão Anônima & Sigilo) + v3 (Board 7 Etapas da Guarda Alta) + **v4 (Conformidade Documento Oficial Parte 3.1/3.2 + Motor Dinâmico do Perfil em "T" + Auto-ingestão & Comprovante Portátil `TOCA1:`)** implementadas e validadas
- **Data:** 2026-12-30
- **Runtime de build/testes:** Node.js portátil `v25.6.1` (`tools/node-v25.6.1-win-x64`) via `npm.cmd` *(compatível com Node 22+, `node --test` nativo em TypeScript e Vite `8.4.6`)*
- **Stack validada:** React `19` · TypeScript `5.8` · Vite `8.4.6` · Tailwind CSS `v4` (`@tailwindcss/vite`) · `lucide-react`
- **URLs validadas no navegador (build de produção `dist/` via `vite preview`):** `http://127.0.0.1:5174/` (Painel da Liderança) e `http://127.0.0.1:5174/?modo=candidato&lote=SawaV4&discord_id=777888999000111222&ticket_id=ticket-v4` (Link público sem login)

---

## 1. Atualização v4 — Feedback Mestra Sawa & Spec Técnica (IA → IA)

| Requisito v4 | Implementação Realizada | Status & Evidência de QA |
| :--- | :--- | :---: |
| **Questionário DISC idêntico à Parte 3.1 (opções `(D)`, `(I)`, `(S)`, `(C)`) sem Seção 3.3** | `src/data/publicDiscForm.ts`, `src/components/CandidatePublicPage.tsx` e `src/components/DiscRadarForm.tsx`: substituídas as letras embaralhadas `A/B/C/D` pelas 4 alternativas oficiais `(D)`, `(I)`, `(S)` e `(C)` na ordem exata do documento, mantendo a **Seção 3.3 (Gabarito Rápido)** 100% fora do formulário público e do bundle de entrada. | **PASS** — Teste `#17`, auditoria do chunk público (`dist/assets/index-*.js` sem `Dominância`/`Influência`/`Estabilidade`/`Conformidade`/`Red flag`) e QA ao vivo confirmando 16 cenários `(D)(I)(S)(C)` e 0 links administrativos. |
| **Radar Oficial `R1`–`R8` (Parte 3.2) e Checkpoints Oficiais `C1`–`C5`** | `src/data/publicDiscForm.ts` e `src/data/discQuestions.ts`: alinhados exatamente aos 8 itens oficiais do Radar (`Anfitrião de Chat e Calls` até `Mediação e Proteção`) e aos 5 critérios oficiais de Checkpoint (`C1` Constância e Confiabilidade, `C2` Proatividade e Presença, `C3` Alinhamento e Zero Ego, `C4` Domínio Técnico do Nível, `C5` Segurança e Compliance) com 3 faixas de decisão (`apto`, `meta_smart_30d`, `encerrar`). | **PASS** — Testes `#4`, `#5`, `#17` e QA ao vivo validando a ordem exata de `R1` a `R8` e os critérios `C1` a `C5`. |
| **Motor Dinâmico do Perfil em "T" (`FOCO_A`, `FOCO_B`, `FOCO_C`)** | `src/utils/tocaLogic.ts` (`analyzeMemberCrossReference`) e `src/components/TeamFolder.tsx` (Aba 3): implementada na íntegra a Spec Técnica (IA → IA) com pesos progressivos (`DIA_1` 100/0, `CP30` 60/40, `CP60` 35/65, `CP90` 20/80), ponderação por recência (`20%`/`30%`/`50%`), convergência vs. distanciamento (`Δ = P − T`: `CONVERGENTE`, `DESCOBERTA_PRATICA`, `DISTANCIAMENTO_NEGATIVO`, `BAIXA_AFINIDADE`), travas horizontais (`🔒 BLOQUEADO`, `🟡 RESTRITO` no CP30, `🟡 EM DESENVOLVIMENTO`, `🟢 LIBERADO`), seleção dinâmica da haste vertical (ou `NENHUMA (Plano de Ajuste / Pausa)`), banner `🔄 Mudança de Rota` e atualização **ao vivo** no diagrama em "T" a cada edição de DISC, Radar ou Checkpoint. | **PASS** — Testes `#8`, `#9`, `#10` + QA ao vivo: Caio (`CP30`) exibiu `Foco B 🔒 BLOQUEADO` + `🔄 Mudança de Rota` para `Foco C`; em Lívia (`CP60`), alterar `C2 → 2` e `C5 → 3` fez `Foco A` e `Foco B` bloquearem instantaneamente e moveu a haste vertical de `Foco A` para `Foco C` (`S_final = 86,4`). |
| **Auto-ingestão imediata + Comprovante Portátil `TOCA1:` (entre aparelhos)** | `src/LeadershipApp.tsx`, `src/services/publicIngestion.ts`, `src/services/tocaRepository.ts` e `src/components/TeamFolder.tsx`: (a) submissões feitas no mesmo navegador são ingeridas automaticamente ao abrir/focar o painel ou via evento `storage`, exibindo banner `"Nova submissão recebida do link público"` + `"Abrir ficha agora"`; (b) no fim do formulário público é gerado o comprovante portátil `TOCA1:<base64>` (apenas payload bruto, sem gabarito) para copiar e importar no Módulo B (`"Importar comprovante"`) quando preenchido em outro celular/PC antes da conexão com Supabase. | **PASS** — Testes `#18`, `#19` + QA ao vivo: `Sawa Teste (@sawa_teste_v4)` entrou automaticamente no Módulo B com `ticket-v4` e `777888999000111222`, e a importação via código `TOCA1:` criou ficha isolada com feedback de sucesso. |
| **Migração automática `schemaVersion: 4`** | `src/services/tocaRepository.ts`: migração retrocompatível preservando dados salvos anteriormente em `localStorage` (4 status antigos → 7 etapas, chaves legadas de Radar → `r1..r8`, Checkpoints → `c1..c5`, 4 áreas T → `FOCO_A/B/C`, e respostas brutas antigas `A/B/C/D` → `D/I/S/C`). | **PASS** — Testes `#13` e `#19` validando todas as conversões legadas sem perda de dados. |

---

## 2. Resultado de Build, Testes Unitários, Auditoria de Bundle e QA no Navegador (v4)

- **Testes Unitários (`npm.cmd test` via Node portátil `v25.6.1`):** **20/20 aprovados (0 falhas)** em `src/utils/tocaLogic.test.ts` (`580 ms`).
- **Build de Produção (`npm.cmd run build` — `tsc && vite build`):** **Aprovado com 0 erros** (`1,37 s`), mantendo code-splitting limpo:
  - `dist/index.html` (`0,91 kB`)
  - `dist/assets/index-DwFmMc4F.css` (`56,60 kB`)
  - `dist/assets/index-BSzHXICs.js` (`257,75 kB` — chunk público sem Seção 3.3 nem módulos administrativos)
  - `dist/assets/LeadershipApp-Bn0MnYyq.js` (`193,61 kB` — chunk lazy da Liderança)
- **Auditoria Estática de Sigilo & Discord:**
  - Termos sensíveis ausentes do chunk público `dist/assets/index-*.js`: `Dominância=False`, `Influência=False`, `Estabilidade=False`, `Conformidade=False`, `Red flag=False`, `seed-livia-tupa=False`, `toca_rpg_painel_lideranca_v1=False`, `Voltar ao Painel=False`.
  - IDs crus do Discord (`<@&...>` / `<#...>`) em `src/**/*.{ts,tsx}`: **0 ocorrências**.
- **QA Interativo no Navegador (`http://127.0.0.1:5174/`, `1366×900`, build `dist/`):**
  - **Erros de console / exceções:** **0**.
  - **Falhas HTTP (`status >= 400`):** **0** (`17` requisições verificadas, todas `200`/`304`).
  - **Arquivos preservados intactos:** `docs/` (3 documentos) e `src/ai_studio_code.txt`.

---

## 3. Histórico Consolidado — v2 (`BUG-01`–`BUG-04`), v2.1 (Sigilo) e v3 (Board 7 Etapas)

| Fase / Item | Escopo | Status Final |
| :-: | :--- | :---: |
| **BUG-01** | Aba 3 — Cruzamento DISC + Radar × Checkpoints 30/60/90 (evoluído na v4 para o Motor Dinâmico oficial em 3 pilares com pesos progressivos, `Δ = P − T`, travas horizontais e `🔄 Mudança de Rota`) | **PASS** |
| **BUG-02** | Compartilhamento (`?modo=candidato&lote=...`), múltiplas fichas isoladas, busca + filtro de faixa + ordenação e camada `TocaDataRepository` pronta para Supabase | **PASS** |
| **BUG-03** | Calendário anual completo (consulta a datas anteriores) com escalas `Dia`, `Semana` (4+3 Segunda–Domingo) e `Mês` | **PASS** |
| **BUG-04** | Observações com edição e histórico de data/hora + Board Kanban com Drawer de detalhes | **PASS** |
| **v2.1 (Sigilo)** | Candidato sem login, sem atalho de retorno ao painel admin, separação `publicDiscForm.ts` × `discScoringKey.ts`, code-splitting (`React.lazy`), ingestão write-only e PIN leve (`VITE_LEADERSHIP_PIN`) | **PASS** |
| **v3 (Board 7 Etapas)** | 7 etapas oficiais da Guarda Alta (`📜 Missão` → `🏆 Missão Cumprida`), drag-and-drop + seletor rápido, filtro de revisão (`nenhuma`/`conselho`/`percepcao`/`ambas`), reações (`👀`, `🎒`, `⚔️`, `🏁`), motivo obrigatório em `💥 Falha Crítica` e campos `discord_id`/`ticket_id` | **PASS** |

---

## 4. Assets Oficiais & Próxima Fase (Supabase em Nuvem)

### Assets Oficiais
1. **`public\assets\fonts\TocaRpg-Regular.ttf`:** possui 56 glifos BMP (sem acentos pt-BR nem dígitos) e mapeia minúsculas `a`–`j` para `1`–`0`. Contornado no CSS com `.font-display { text-transform: uppercase; }` aplicada exclusivamente à marca **`A TOCA RPG`**, mantendo `Cinzel` para títulos e `Inter` para corpo.
2. **`public\assets\A_Toca_RPG_logo.jpeg`:** arquivo WebP lossless (`1,14 MB`) salvo com extensão `.jpeg`. Renderiza normalmente com HTTP `200`; recomenda-se otimizar para `< 80 KB` futuramente.

### O que ainda depende de Backend Real (Fase Supabase)
- **Sincronização automática entre dispositivos distintos:** enquanto o app roda em `localStorage` (sem banco em nuvem), submissões feitas no link público em **outro aparelho ou navegador** usam o **Comprovante Portátil (`TOCA1:...`)** copiado pelo candidato e colado em **"Importar comprovante"** no Módulo B.
- **Ativação do Supabase quando desejado:** basta configurar `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` e `VITE_SUPABASE_INGESTION_MODE` (`supabase_anon_insert` ou `supabase_edge_rpc`) na Vercel, criar a tabela `public_disc_submissions` (RLS com `INSERT` anônimo sem `SELECT`) com `discord_id` e `ticket_id`, e plugar o adapter `SupabaseTocaRepository` + Supabase Auth na camada `TocaDataRepository`.
