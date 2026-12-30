import { LocalStorageTocaRepository } from './localStorageRepository.ts';
import {
  INGESTION_QUEUE_STORAGE_KEY,
  buildRawSubmissionRecord,
  buildSupabaseIngestionPayload,
  decodePortableSubmissionCode,
  encodePortableSubmissionCode,
  submitPublicDiscSubmission,
} from './publicIngestion.ts';
import {
  CURRENT_SCHEMA_VERSION,
  LEADERSHIP_ACCESS_STORAGE_KEY,
  LEADERSHIP_SESSION_KEY,
  STORAGE_KEY,
  SUPABASE_AUTH_SESSION_KEY,
  extractLeadershipRole,
  hasLeadershipRole,
  hashLeadershipPin,
  migrateCheckpointEntry,
  migrateLegacyTaskStatus,
  migratePersistedState,
  migrateRadarScores,
  processRawSubmissionRecord,
  type RawSupabaseUser,
  type RepositoryAdapterInfo,
  type RepositorySyncResult,
  type SupabaseRepositoryConfig,
  type TocaDataRepository,
} from './repositoryHelpers.ts';
import { SupabaseTocaRepository } from './supabaseRepository.ts';

export {
  CURRENT_SCHEMA_VERSION,
  INGESTION_QUEUE_STORAGE_KEY,
  LEADERSHIP_ACCESS_STORAGE_KEY,
  LEADERSHIP_SESSION_KEY,
  LocalStorageTocaRepository,
  STORAGE_KEY,
  SUPABASE_AUTH_SESSION_KEY,
  SupabaseTocaRepository,
  buildRawSubmissionRecord,
  buildSupabaseIngestionPayload,
  decodePortableSubmissionCode,
  encodePortableSubmissionCode,
  extractLeadershipRole,
  hasLeadershipRole,
  hashLeadershipPin,
  migrateCheckpointEntry,
  migrateLegacyTaskStatus,
  migratePersistedState,
  migrateRadarScores,
  processRawSubmissionRecord,
  submitPublicDiscSubmission,
  type RawSupabaseUser,
  type RepositoryAdapterInfo,
  type RepositorySyncResult,
  type SupabaseRepositoryConfig,
  type TocaDataRepository,
};

export function readSupabaseRepositoryConfig(): SupabaseRepositoryConfig | null {
  const env = (import.meta as ImportMeta & { env?: Record<string, string | undefined> }).env;
  const supabaseUrl = env?.VITE_SUPABASE_URL?.trim();
  const supabaseAnonKey = env?.VITE_SUPABASE_ANON_KEY?.trim();

  if (!supabaseUrl || !supabaseAnonKey) {
    return null;
  }

  return {
    supabaseUrl,
    supabaseAnonKey,
    submissionsTable: env?.VITE_SUPABASE_SUBMISSIONS_TABLE?.trim() || 'disc_submissions',
    membersTable: env?.VITE_SUPABASE_MEMBERS_TABLE?.trim() || 'team_members',
    tasksTable: env?.VITE_SUPABASE_TASKS_TABLE?.trim() || 'weekly_tasks',
    ingestionMode:
      env?.VITE_SUPABASE_INGESTION_MODE?.trim() === 'supabase_edge_rpc'
        ? 'supabase_edge_rpc'
        : 'supabase_anon_insert',
    edgeFunctionPath:
      env?.VITE_SUPABASE_EDGE_FN_PATH?.trim() || '/functions/v1/submit-disc-assessment',
  };
}

export function createTocaRepository(
  supabaseConfigOverride?: SupabaseRepositoryConfig | null
): TocaDataRepository {
  const cfg =
    supabaseConfigOverride !== undefined
      ? supabaseConfigOverride
      : readSupabaseRepositoryConfig();

  if (cfg && cfg.supabaseUrl && cfg.supabaseAnonKey) {
    return new SupabaseTocaRepository(cfg);
  }
  return new LocalStorageTocaRepository();
}

export const tocaRepository: TocaDataRepository = createTocaRepository();
