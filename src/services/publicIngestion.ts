import type {
  IngestionProcessingMode,
  IngestionReceipt,
  PublicDiscSubmissionRecord,
  RawDiscSubmissionInput,
} from '../types/toca.ts';

/**
 * CAMADA DE INGESTÃO ANÔNIMA (WRITE-ONLY) PARA O FORMULÁRIO PÚBLICO (?modo=candidato).
 *
 * - Não importa gabarito interpretativo (Seção 3.3), lógica de cálculo nem fichas da equipe.
 * - No MVP local (sem Supabase configurado), grava na fila isolada `toca_rpg_public_submissions_queue_v1`
 *   e gera também um código portátil (`TOCA1:...`) para envio entre dispositivos diferentes até o Supabase entrar.
 */
export const INGESTION_QUEUE_STORAGE_KEY = 'toca_rpg_public_submissions_queue_v1';

export interface SupabaseIngestionPayload {
  submission_id: string;
  submitted_at: string;
  candidate_input: string;
  age_bracket: '14-17' | '18+';
  assessment_date: string;
  batch_label: string;
  discord_id: string | null;
  ticket_id: string | null;
  raw_answers: Record<number, { mais: string; menos: string }>;
  radar_scores: Record<string, number>;
  source: 'public_link' | 'leadership_form';
  status: 'pending_triage';
}

export interface PublicIngestionConfig {
  supabaseUrl?: string;
  supabaseAnonKey?: string;
  mode?: 'local_queue' | 'supabase_anon_insert' | 'supabase_edge_rpc';
  edgeFunctionPath?: string;
  tableName?: string;
}

export function buildRawSubmissionRecord(
  input: RawDiscSubmissionInput,
  processingMode: IngestionProcessingMode = 'triage_queue',
  timestampIso: string = new Date().toISOString()
): PublicDiscSubmissionRecord {
  const id = `sub-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  return {
    ...input,
    candidateInput: input.candidateInput.trim(),
    batchLabel: input.batchLabel.trim(),
    discord_id: input.discord_id?.trim() || null,
    ticket_id: input.ticket_id?.trim() || null,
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
): SupabaseIngestionPayload {
  return {
    submission_id: record.id,
    submitted_at: record.submittedAt,
    candidate_input: record.candidateInput,
    age_bracket: record.ageBracket,
    assessment_date: record.assessmentDate,
    batch_label: record.batchLabel,
    discord_id: record.discord_id ?? null,
    ticket_id: record.ticket_id ?? null,
    raw_answers: record.rawAnswers,
    radar_scores: record.radar,
    source: record.source,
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
 * copiável (`TOCA1:<base64>`) para permitir testar entre dispositivos antes do Supabase.
 */
export function encodePortableSubmissionCode(record: PublicDiscSubmissionRecord): string {
  const payload = buildSupabaseIngestionPayload(record);
  return `TOCA1:${encodeBase64Utf8(JSON.stringify(payload))}`;
}

export function decodePortableSubmissionCode(code: string): PublicDiscSubmissionRecord {
  const trimmed = code.trim();
  const rawJson = trimmed.startsWith('TOCA1:')
    ? decodeBase64Utf8(trimmed.slice('TOCA1:'.length).trim())
    : trimmed;

  const parsed = JSON.parse(rawJson) as Partial<SupabaseIngestionPayload>;
  if (!parsed.candidate_input || !parsed.raw_answers || !parsed.radar_scores) {
    throw new Error('Código de comprovante inválido ou incompleto.');
  }

  return {
    id: parsed.submission_id || `sub-imp-${Date.now()}`,
    submittedAt: parsed.submitted_at || new Date().toISOString(),
    candidateInput: String(parsed.candidate_input).trim(),
    ageBracket: parsed.age_bracket === '14-17' ? '14-17' : '18+',
    assessmentDate: parsed.assessment_date || new Date().toISOString().slice(0, 10),
    batchLabel: parsed.batch_label ?? '',
    discord_id: parsed.discord_id ?? null,
    ticket_id: parsed.ticket_id ?? null,
    rawAnswers: parsed.raw_answers as PublicDiscSubmissionRecord['rawAnswers'],
    radar: parsed.radar_scores,
    source: parsed.source === 'leadership_form' ? 'leadership_form' : 'public_link',
    status: 'pending_triage',
    processingMode: 'triage_queue',
    processedAt: null,
    processedMemberId: null,
  };
}

function readEnvIngestionConfig(): PublicIngestionConfig {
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
      tableName: env?.VITE_SUPABASE_SUBMISSIONS_TABLE?.trim() || 'public_disc_submissions',
    };
  }

  return { mode: 'local_queue' };
}

function appendToLocalIngestionQueue(record: PublicDiscSubmissionRecord): void {
  if (typeof window === 'undefined') return;
  try {
    const raw = window.localStorage.getItem(INGESTION_QUEUE_STORAGE_KEY);
    const parsed = raw ? (JSON.parse(raw) as unknown) : [];
    const current = Array.isArray(parsed) ? (parsed as PublicDiscSubmissionRecord[]) : [];
    window.localStorage.setItem(
      INGESTION_QUEUE_STORAGE_KEY,
      JSON.stringify([record, ...current])
    );
  } catch {
    // Ignora falha de quota em navegação privada no MVP local
  }
}

export async function submitPublicDiscSubmission(
  input: RawDiscSubmissionInput,
  configOverride?: PublicIngestionConfig
): Promise<{ record: PublicDiscSubmissionRecord; receipt: IngestionReceipt }> {
  const config = configOverride ?? readEnvIngestionConfig();
  const processingMode: IngestionProcessingMode =
    config.mode === 'supabase_edge_rpc' ? 'supabase_edge_rpc' : 'triage_queue';

  const record = buildRawSubmissionRecord(input, processingMode);
  const supabasePayload = buildSupabaseIngestionPayload(record);
  const portableCode = encodePortableSubmissionCode(record);

  if (config.supabaseUrl && config.supabaseAnonKey && config.mode === 'supabase_edge_rpc') {
    const endpoint = `${config.supabaseUrl}${config.edgeFunctionPath ?? '/functions/v1/submit-disc-assessment'}`;
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        apikey: config.supabaseAnonKey,
        Authorization: `Bearer ${config.supabaseAnonKey}`,
      },
      body: JSON.stringify(supabasePayload),
    });

    if (!response.ok) {
      throw new Error(`Falha ao enviar para Edge Function (${response.status}).`);
    }

    return {
      record,
      receipt: {
        submissionId: record.id,
        submittedAt: record.submittedAt,
        status: 'pending_triage',
        processingMode: 'supabase_edge_rpc',
        destination: 'Supabase Edge Function / RPC (cálculo no servidor)',
        portableCode,
      },
    };
  }

  if (config.supabaseUrl && config.supabaseAnonKey && config.mode === 'supabase_anon_insert') {
    const table = config.tableName ?? 'public_disc_submissions';
    const endpoint = `${config.supabaseUrl}/rest/v1/${table}`;
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        apikey: config.supabaseAnonKey,
        Authorization: `Bearer ${config.supabaseAnonKey}`,
        Prefer: 'return=minimal',
      },
      body: JSON.stringify(supabasePayload),
    });

    if (!response.ok) {
      throw new Error(`Falha no INSERT anônimo no Supabase (${response.status}).`);
    }

    return {
      record,
      receipt: {
        submissionId: record.id,
        submittedAt: record.submittedAt,
        status: 'pending_triage',
        processingMode: 'triage_queue',
        destination: `Supabase INSERT anônimo (${table})`,
        portableCode,
      },
    };
  }

  appendToLocalIngestionQueue(record);

  return {
    record,
    receipt: {
      submissionId: record.id,
      submittedAt: record.submittedAt,
      status: 'pending_triage',
      processingMode: 'triage_queue',
      destination: 'Fila local de triagem da Liderança (pronta para Supabase INSERT anônimo)',
      portableCode,
    },
  };
}
