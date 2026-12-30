import type {
  IngestionProcessingMode,
  IngestionReceipt,
  OptionLetter,
  PublicDiscSubmissionRecord,
  RawDiscSubmissionInput,
} from '../types/toca.ts';

/**
 * CAMADA DE INGESTÃO ANÔNIMA (WRITE-ONLY) PARA O FORMULÁRIO PÚBLICO (?modo=candidato).
 *
 * - Não importa gabarito interpretativo (Seção 3.3), lógica de cálculo nem fichas da equipe.
 * - Quando VITE_SUPABASE_URL e VITE_SUPABASE_ANON_KEY estão configurados, envia INSERT anônimo
 *   direto para `public.disc_submissions` (lote_codigo, discord_id, ticket_id, respostas_disc,
 *   radar_scores, faixa_etaria) — mantendo o comprovante `TOCA1:` apenas como contingência
 *   caso falhe a rede.
 * - Quando as env vars do Supabase não estão configuradas, faz fallback limpo em localStorage.
 */
export const INGESTION_QUEUE_STORAGE_KEY = 'toca_rpg_public_submissions_queue_v1';

export interface SupabaseDiscSubmissionPayload {
  lote_codigo: string | null;
  nome_candidato: string;
  discord_nick: string;
  discord_id: string | null;
  ticket_id: string | null;
  faixa_etaria: '14-17' | '18+';
  data_preenchimento: string;
  respostas_disc: Record<number, { mais: OptionLetter; menos: OptionLetter }>;
  radar_scores: Record<string, number>;
  origem: 'public_link' | 'leadership_form';
  status: 'pending_triage';
}

/** Alias mantido por retrocompatibilidade */
export type SupabaseIngestionPayload = SupabaseDiscSubmissionPayload;

export interface PublicIngestionConfig {
  supabaseUrl?: string;
  supabaseAnonKey?: string;
  mode?: 'local_queue' | 'supabase_anon_insert' | 'supabase_edge_rpc';
  edgeFunctionPath?: string;
  tableName?: string;
  fetchImpl?: typeof fetch;
}

function extractLocalDiscordNick(rawInput: string): string {
  const cleaned = rawInput.trim();
  if (!cleaned) return '';
  const parenMatch = cleaned.match(/\((@?[^()]+)\)\s*$/);
  if (parenMatch) {
    const raw = parenMatch[1].trim().toLowerCase().replace(/^@+/, '').replace(/\s+/g, '_');
    return raw ? `@${raw}` : '';
  }
  const inlineHandle = cleaned.match(/@([a-zA-Z0-9._-]+)/);
  if (inlineHandle) {
    return `@${inlineHandle[1].toLowerCase()}`;
  }
  return `@${cleaned.toLowerCase().replace(/^@+/, '').replace(/\s+/g, '_')}`;
}

function extractLocalCandidateName(rawInput: string): string {
  const cleaned = rawInput.trim();
  const parenMatch = cleaned.match(/^(.+?)\s*\(@?[^()]+\)\s*$/);
  if (parenMatch && parenMatch[1].trim()) return parenMatch[1].trim();
  return cleaned;
}

export function buildRawSubmissionRecord(
  input: RawDiscSubmissionInput,
  processingMode: IngestionProcessingMode = 'triage_queue',
  timestampIso: string = new Date().toISOString()
): PublicDiscSubmissionRecord {
  const id =
    typeof globalThis.crypto?.randomUUID === 'function'
      ? globalThis.crypto.randomUUID()
      : `sub-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

  return {
    ...input,
    candidateInput: input.candidateInput.trim().slice(0, 160),
    batchLabel: input.batchLabel.trim().slice(0, 80),
    discord_id: input.discord_id?.trim().slice(0, 64) || null,
    ticket_id: input.ticket_id?.trim().slice(0, 80) || null,
    id,
    submittedAt: timestampIso,
    status: 'pending_triage',
    processingMode,
    processedAt: null,
    processedMemberId: null,
  };
}

export function buildSupabaseIngestionPayload(
  record: PublicDiscSubmissionRecord
): SupabaseDiscSubmissionPayload {
  return {
    lote_codigo: record.batchLabel.trim() || null,
    nome_candidato: extractLocalCandidateName(record.candidateInput),
    discord_nick: extractLocalDiscordNick(record.candidateInput),
    discord_id: record.discord_id?.trim() || null,
    ticket_id: record.ticket_id?.trim() || null,
    faixa_etaria: record.ageBracket,
    data_preenchimento: record.assessmentDate,
    respostas_disc: record.rawAnswers,
    radar_scores: record.radar,
    origem: record.source,
    status: 'pending_triage',
  };
}

function encodeBase64Utf8(str: string): string {
  const bytes = new TextEncoder().encode(str);
  let bin = '';
  for (let i = 0; i < bytes.length; i += 1) {
    bin += String.fromCharCode(bytes[i]);
  }
  return globalThis.btoa(bin);
}

function decodeBase64Utf8(b64: string): string {
  const bin = globalThis.atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) {
    bytes[i] = bin.charCodeAt(i);
  }
  return new TextDecoder().decode(bytes);
}

/**
 * Codifica apenas o payload bruto de submissão (sem gabarito!) em um comprovante portátil
 * copiável (`TOCA1:<base64>`) usado como backup de contingência em caso de falha de rede
 * ou no modo fallback em localStorage.
 */
export function encodePortableSubmissionCode(record: PublicDiscSubmissionRecord): string {
  const payload = {
    ...buildSupabaseIngestionPayload(record),
    submission_id: record.id,
    submitted_at: record.submittedAt,
    candidate_input: record.candidateInput,
  };
  return `TOCA1:${encodeBase64Utf8(JSON.stringify(payload))}`;
}

const MAX_PORTABLE_CODE_LENGTH = 16384;
const ALLOWED_DISC_LETTERS = new Set(['D', 'I', 'S', 'C', 'A', 'B']);
const ALLOWED_RADAR_KEYS = new Set([
  'r1',
  'r2',
  'r3',
  'r4',
  'r5',
  'r6',
  'r7',
  'r8',
  'acolhimento',
  'eventos',
  'constancia',
  'organizacao',
  'narracao',
  'visual',
  'comunicacao',
  'mediacao',
]);

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function sanitizeImportedRawAnswers(
  raw: unknown
): Record<number, { mais: OptionLetter; menos: OptionLetter }> {
  if (!isPlainObject(raw)) {
    throw new Error('Respostas DISC ausentes ou inválidas no comprovante.');
  }
  const clean: Record<number, { mais: OptionLetter; menos: OptionLetter }> = {};
  let validCount = 0;

  for (let id = 1; id <= 16; id += 1) {
    const entry = raw[String(id)];
    if (!isPlainObject(entry)) continue;
    const mais = typeof entry.mais === 'string' ? entry.mais.trim().toUpperCase() : '';
    const menos = typeof entry.menos === 'string' ? entry.menos.trim().toUpperCase() : '';
    if (
      ALLOWED_DISC_LETTERS.has(mais) &&
      ALLOWED_DISC_LETTERS.has(menos) &&
      mais !== menos
    ) {
      clean[id] = { mais: mais as OptionLetter, menos: menos as OptionLetter };
      validCount += 1;
    }
  }

  if (validCount === 0) {
    throw new Error('Nenhuma resposta DISC válida encontrada no comprovante.');
  }
  return clean;
}

function sanitizeImportedRadar(raw: unknown): Record<string, number> {
  if (!isPlainObject(raw)) {
    throw new Error('Notas do Radar ausentes ou inválidas no comprovante.');
  }
  const clean: Record<string, number> = {};
  let validCount = 0;

  for (const key of Object.keys(raw)) {
    if (!ALLOWED_RADAR_KEYS.has(key)) continue;
    const val = Number(raw[key]);
    if (Number.isInteger(val) && val >= 1 && val <= 5) {
      clean[key] = val;
      validCount += 1;
    }
  }

  if (validCount === 0) {
    throw new Error('Nenhuma nota válida do Radar (1 a 5) encontrada no comprovante.');
  }
  return clean;
}

export function decodePortableSubmissionCode(code: string): PublicDiscSubmissionRecord {
  const trimmed = code.trim();
  if (!trimmed || trimmed.length > MAX_PORTABLE_CODE_LENGTH) {
    throw new Error('Código de comprovante vazio ou acima do limite permitido (16 KB).');
  }

  const rawJson = trimmed.startsWith('TOCA1:')
    ? decodeBase64Utf8(trimmed.slice('TOCA1:'.length).trim())
    : trimmed;

  const parsedUnknown: unknown = JSON.parse(rawJson);
  if (!isPlainObject(parsedUnknown)) {
    throw new Error('Formato de comprovante inválido.');
  }
  const parsed = parsedUnknown;

  const candidateFromFields =
    typeof parsed.candidate_input === 'string' && parsed.candidate_input.trim()
      ? parsed.candidate_input.trim()
      : typeof parsed.nome_candidato === 'string' && parsed.nome_candidato.trim()
      ? typeof parsed.discord_nick === 'string' &&
        parsed.discord_nick.trim() &&
        !parsed.nome_candidato.includes(parsed.discord_nick)
        ? `${parsed.nome_candidato.trim()} (${parsed.discord_nick.trim()})`
        : parsed.nome_candidato.trim()
      : typeof parsed.discord_nick === 'string'
      ? parsed.discord_nick.trim()
      : '';

  if (!candidateFromFields) {
    throw new Error('Código de comprovante inválido ou sem identificação do candidato.');
  }

  const rawAnswers = sanitizeImportedRawAnswers(parsed.respostas_disc ?? parsed.raw_answers);
  const radar = sanitizeImportedRadar(parsed.radar_scores ?? parsed.radar);

  const rawAge = parsed.faixa_etaria ?? parsed.age_bracket;
  const rawBatch = parsed.lote_codigo ?? parsed.batch_label;
  const rawDate = parsed.data_preenchimento ?? parsed.assessment_date;
  const rawSource = parsed.origem ?? parsed.source;

  return {
    id:
      typeof parsed.submission_id === 'string' && parsed.submission_id.trim()
        ? parsed.submission_id.trim().slice(0, 80)
        : typeof parsed.id === 'string' && parsed.id.trim()
        ? parsed.id.trim().slice(0, 80)
        : `sub-imp-${Date.now()}`,
    submittedAt:
      typeof parsed.submitted_at === 'string' && parsed.submitted_at.trim()
        ? parsed.submitted_at.trim().slice(0, 40)
        : new Date().toISOString(),
    candidateInput: candidateFromFields.slice(0, 160),
    ageBracket: rawAge === '14-17' ? '14-17' : '18+',
    assessmentDate:
      typeof rawDate === 'string' && /^\d{4}-\d{2}-\d{2}/.test(rawDate)
        ? rawDate.slice(0, 10)
        : new Date().toISOString().slice(0, 10),
    batchLabel: typeof rawBatch === 'string' ? rawBatch.trim().slice(0, 80) : '',
    discord_id:
      typeof parsed.discord_id === 'string' && parsed.discord_id.trim()
        ? parsed.discord_id.trim().slice(0, 64)
        : null,
    ticket_id:
      typeof parsed.ticket_id === 'string' && parsed.ticket_id.trim()
        ? parsed.ticket_id.trim().slice(0, 80)
        : null,
    rawAnswers,
    radar,
    source: rawSource === 'leadership_form' ? 'leadership_form' : 'public_link',
    status: 'pending_triage',
    processingMode: 'triage_queue',
    processedAt: null,
    processedMemberId: null,
  };
}

export function readEnvIngestionConfig(): PublicIngestionConfig {
  const env = (import.meta as ImportMeta & { env?: Record<string, string | undefined> }).env;
  const supabaseUrl = env?.VITE_SUPABASE_URL?.trim();
  const supabaseAnonKey = env?.VITE_SUPABASE_ANON_KEY?.trim();
  const rawMode = env?.VITE_SUPABASE_INGESTION_MODE?.trim();

  if (supabaseUrl && supabaseAnonKey) {
    const mode =
      rawMode === 'supabase_edge_rpc' ? 'supabase_edge_rpc' : 'supabase_anon_insert';
    return {
      supabaseUrl: supabaseUrl.replace(/\/+$/, ''),
      supabaseAnonKey,
      mode,
      edgeFunctionPath:
        env?.VITE_SUPABASE_EDGE_FN_PATH?.trim() || '/functions/v1/submit-disc-assessment',
      tableName: env?.VITE_SUPABASE_SUBMISSIONS_TABLE?.trim() || 'disc_submissions',
    };
  }

  return { mode: 'local_queue' };
}

export function isSupabaseIngestionConfigured(configOverride?: PublicIngestionConfig): boolean {
  const cfg = configOverride ?? readEnvIngestionConfig();
  return Boolean(cfg.supabaseUrl && cfg.supabaseAnonKey && cfg.mode !== 'local_queue');
}

function appendToLocalIngestionQueue(record: PublicDiscSubmissionRecord): void {
  if (typeof window === 'undefined') return;
  try {
    const raw = window.localStorage.getItem(INGESTION_QUEUE_STORAGE_KEY);
    const parsed = raw ? (JSON.parse(raw) as unknown) : [];
    const current = Array.isArray(parsed) ? (parsed as PublicDiscSubmissionRecord[]) : [];
    window.localStorage.setItem(
      INGESTION_QUEUE_STORAGE_KEY,
      JSON.stringify([record, ...current.filter((item) => item.id !== record.id)])
    );
  } catch {
    // Ignora falha de quota em navegação privada
  }
}

const REQUIRED_SUBMISSION_COLUMNS = new Set([
  'lote_codigo',
  'discord_id',
  'ticket_id',
  'respostas_disc',
  'radar_scores',
  'faixa_etaria',
]);

function buildSupabasePublicHeaders(
  anonKey: string,
  extra: Record<string, string> = {}
): Record<string, string> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    apikey: anonKey,
    ...extra,
  };
  // Novas chaves Publishable do Supabase (sb_publishable_...) não são JWT e não devem ir em Authorization: Bearer
  if (!anonKey.startsWith('sb_publishable_')) {
    headers.Authorization = `Bearer ${anonKey}`;
  }
  return headers;
}

function resolveFetch(customFetch?: typeof fetch): typeof fetch {
  if (customFetch) {
    return (input, init) => customFetch(input, init);
  }
  return (input, init) => globalThis.fetch(input, init);
}

async function postInsertWithSchemaTolerance(params: {
  endpoint: string;
  anonKey: string;
  payload: SupabaseDiscSubmissionPayload;
  fetchImpl: typeof fetch;
}): Promise<void> {
  const body: Record<string, unknown> = { ...params.payload };
  const doFetch = params.fetchImpl;

  for (let attempt = 0; attempt < 6; attempt += 1) {
    const response = await doFetch(params.endpoint, {
      method: 'POST',
      headers: buildSupabasePublicHeaders(params.anonKey, { Prefer: 'return=minimal' }),
      body: JSON.stringify(body),
    });

    if (response.ok) return;

    let errorText = '';
    try {
      errorText = await response.text();
    } catch {
      errorText = '';
    }

    // Se a tabela existente no Supabase usar nomes ligeiramente diferentes em colunas auxiliares
    // (ex.: `nome` no lugar de `nome_candidato`, ou sem `origem`), adapta automaticamente sem perder
    // as 6 colunas obrigatórias (lote_codigo, discord_id, ticket_id, respostas_disc, radar_scores, faixa_etaria).
    if (response.status === 400 && errorText.includes('PGRST204')) {
      const missingColMatch = errorText.match(/Could not find the '([^']+)' column/i);
      const missingCol = missingColMatch?.[1];
      if (missingCol && !REQUIRED_SUBMISSION_COLUMNS.has(missingCol) && missingCol in body) {
        if (missingCol === 'nome_candidato') {
          body.nome = body.nome_candidato;
        } else if (missingCol === 'nome') {
          body.candidate_input = body.nome;
        }
        delete body[missingCol];
        continue;
      }
    }

    // Se `status` tiver CHECK constraint diferente (ex.: 'pendente' default no banco), deixa o DEFAULT do Postgres preencher
    if (
      (response.status === 400 || response.status === 409) &&
      errorText.includes('23514') &&
      errorText.toLowerCase().includes('status') &&
      'status' in body
    ) {
      delete body.status;
      continue;
    }

    // SEC-04: Não expor hints/nomes internos do PostgreSQL na interface pública do candidato
    throw new Error(
      response.status === 401 || response.status === 403
        ? `Servidor recusou a gravação no momento (HTTP ${response.status}).`
        : response.status >= 500
        ? `Instabilidade temporária no servidor (HTTP ${response.status}).`
        : `Não foi possível concluir o envio ao servidor (HTTP ${response.status}).`
    );
  }

  throw new Error('Não foi possível concluir o envio ao servidor no momento.');
}

export async function submitPublicDiscSubmission(
  input: RawDiscSubmissionInput,
  configOverride?: PublicIngestionConfig
): Promise<{ record: PublicDiscSubmissionRecord; receipt: IngestionReceipt }> {
  const config = configOverride ?? readEnvIngestionConfig();
  const fetchImpl = resolveFetch(config.fetchImpl);
  const processingMode: IngestionProcessingMode =
    config.mode === 'supabase_edge_rpc' ? 'supabase_edge_rpc' : 'triage_queue';

  const record = buildRawSubmissionRecord(input, processingMode);
  const supabasePayload = buildSupabaseIngestionPayload(record);

  if (config.supabaseUrl && config.supabaseAnonKey && config.mode === 'supabase_edge_rpc') {
    const endpoint = `${config.supabaseUrl}${
      config.edgeFunctionPath ?? '/functions/v1/submit-disc-assessment'
    }`;
    try {
      const response = await fetchImpl(endpoint, {
        method: 'POST',
        headers: buildSupabasePublicHeaders(config.supabaseAnonKey),
        body: JSON.stringify(supabasePayload),
      });

      if (!response.ok) {
        throw new Error(`Falha ao enviar para Edge Function (HTTP ${response.status}).`);
      }

      return {
        record,
        receipt: {
          submissionId: record.id,
          submittedAt: record.submittedAt,
          status: 'pending_triage',
          processingMode: 'supabase_edge_rpc',
          destination: 'Supabase Edge Function / RPC (cálculo no servidor)',
          deliveredToCloud: true,
          fallbackUsed: false,
          networkError: null,
          portableCode: null,
        },
      };
    } catch (err) {
      const networkError =
        err instanceof Error && /^Falha ao enviar|^Servidor recusou|^Instabilidade/.test(err.message)
          ? err.message
          : 'Sem conexão com o servidor no momento do envio.';
      appendToLocalIngestionQueue(record);
      return {
        record,
        receipt: {
          submissionId: record.id,
          submittedAt: record.submittedAt,
          status: 'pending_triage',
          processingMode: 'triage_queue',
          destination: 'Contingência offline (backup TOCA1: gerado após falha de rede)',
          deliveredToCloud: false,
          fallbackUsed: true,
          networkError,
          portableCode: encodePortableSubmissionCode(record),
        },
      };
    }
  }

  if (config.supabaseUrl && config.supabaseAnonKey && config.mode === 'supabase_anon_insert') {
    const table = config.tableName ?? 'disc_submissions';
    const endpoint = `${config.supabaseUrl}/rest/v1/${table}`;
    try {
      await postInsertWithSchemaTolerance({
        endpoint,
        anonKey: config.supabaseAnonKey,
        payload: supabasePayload,
        fetchImpl,
      });

      return {
        record,
        receipt: {
          submissionId: record.id,
          submittedAt: record.submittedAt,
          status: 'pending_triage',
          processingMode: 'triage_queue',
          destination: `Supabase (public.${table})`,
          deliveredToCloud: true,
          fallbackUsed: false,
          networkError: null,
          portableCode: null,
        },
      };
    } catch (err) {
      const networkError =
        err instanceof Error && /^Servidor recusou|^Instabilidade|^Não foi possível/.test(err.message)
          ? err.message
          : 'Sem conexão com o servidor no momento do envio.';
      appendToLocalIngestionQueue(record);
      return {
        record,
        receipt: {
          submissionId: record.id,
          submittedAt: record.submittedAt,
          status: 'pending_triage',
          processingMode: 'triage_queue',
          destination: 'Contingência offline (backup TOCA1: gerado após falha de rede)',
          deliveredToCloud: false,
          fallbackUsed: true,
          networkError,
          portableCode: encodePortableSubmissionCode(record),
        },
      };
    }
  }

  // Fallback localStorage quando VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY não estão setados
  appendToLocalIngestionQueue(record);

  return {
    record,
    receipt: {
      submissionId: record.id,
      submittedAt: record.submittedAt,
      status: 'pending_triage',
      processingMode: 'triage_queue',
      destination: 'Fila local de triagem da Liderança (fallback localStorage)',
      deliveredToCloud: false,
      fallbackUsed: true,
      networkError: null,
      portableCode: encodePortableSubmissionCode(record),
    },
  };
}
