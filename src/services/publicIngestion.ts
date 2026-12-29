import type {
  IngestionProcessingMode,
  IngestionReceipt,
  PublicDiscSubmissionRecord,
  RawDiscSubmissionInput,
} from '../types/toca.ts';

/**
 * CAMADA DE INGESTÃO ANÔNIMA (WRITE-ONLY) PARA O FORMULÁRIO PÚBLICO (?modo=candidato).
 *
 * Princípios de sigilo e arquitetura:
 * - Este módulo NÃO importa gabarito DISC, lógica de cálculo, dados mockados nem fichas da equipe.
 * - No MVP local, grava apenas na fila isolada de triagem (`toca_rpg_public_submissions_queue_v1`)
 *   sem jamais ler `toca_rpg_painel_lideranca_v1`.
 * - Quando `VITE_SUPABASE_URL` e `VITE_SUPABASE_ANON_KEY` estiverem configurados, envia via:
 *   (a) Supabase Edge Function / RPC (`submit_disc_assessment`) com cálculo 100% server-side; OU
 *   (b) INSERT anônimo write-only em `public_disc_submissions` (`Prefer: return=minimal`, RLS sem SELECT).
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

/**
 * Converte o registro bruto para o formato snake_case esperado pelo Supabase
 * (tabela `public_disc_submissions` com RLS de INSERT anônimo ou Edge Function `submit-disc-assessment`).
 */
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
      edgeFunctionPath: env?.VITE_SUPABASE_EDGE_FN_PATH?.trim() || '/functions/v1/submit-disc-assessment',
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

/**
 * Ponto único de ingestão anônima do Módulo A (sem autenticação, sem leitura de fichas e sem gabarito).
 */
export async function submitPublicDiscSubmission(
  input: RawDiscSubmissionInput,
  configOverride?: PublicIngestionConfig
): Promise<{ record: PublicDiscSubmissionRecord; receipt: IngestionReceipt }> {
  const config = configOverride ?? readEnvIngestionConfig();
  const processingMode: IngestionProcessingMode =
    config.mode === 'supabase_edge_rpc' ? 'supabase_edge_rpc' : 'triage_queue';

  const record = buildRawSubmissionRecord(input, processingMode);
  const supabasePayload = buildSupabaseIngestionPayload(record);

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
        // Write-only: não tenta retornar linhas nem exige política SELECT para anon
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
      },
    };
  }

  // Fallback MVP local: grava somente na fila isolada de triagem (sem ler nem alterar fichas da Liderança)
  appendToLocalIngestionQueue(record);

  return {
    record,
    receipt: {
      submissionId: record.id,
      submittedAt: record.submittedAt,
      status: 'pending_triage',
      processingMode: 'triage_queue',
      destination: 'Fila local de triagem da Liderança (pronta para Supabase INSERT anônimo)',
    },
  };
}
