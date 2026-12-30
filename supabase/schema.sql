-- ============================================================================
-- Painel da Liderança — A Toca RPG (Schema Supabase + RLS Hardened)
-- ============================================================================
-- 1) Rota pública (?modo=candidato): INSERT anônimo apenas em public.disc_submissions
--    (sem SELECT/UPDATE/DELETE para anon, e sem acesso a team_members/weekly_tasks).
-- 2) Painel da Liderança (/): acesso exclusivo para contas autenticadas com role=lideranca
--    exclusivamente em auth.users.raw_app_meta_data (app_metadata — imutável pelo cliente).

create extension if not exists pgcrypto;

-- SEC-01: Confia EXCLUSIVAMENTE em app_metadata (nunca em user_metadata, que é editável pelo usuário)
create or replace function public.is_toca_lideranca()
returns boolean
language sql
stable
as $$
  select coalesce(auth.jwt() -> 'app_metadata' ->> 'role', '') = 'lideranca';
$$;

-- 1) Submissões públicas brutas do DISC + Radar (write-only para anon)
create table if not exists public.disc_submissions (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  lote_codigo text,
  nome_candidato text not null check (char_length(nome_candidato) between 1 and 160),
  discord_nick text,
  discord_id text,
  ticket_id text,
  faixa_etaria text not null check (faixa_etaria in ('14-17', '18+')),
  data_preenchimento date not null default current_date,
  respostas_disc jsonb not null,
  radar_scores jsonb not null,
  origem text not null default 'public_link',
  status text not null default 'pending_triage' check (status in ('pending_triage', 'processed', 'pendente', 'processado')),
  processed_at timestamptz,
  processed_member_id text
);

-- 2) Fichas da Equipe (Módulo B — Trilha de 90 Dias + Perfil em "T")
create table if not exists public.team_members (
  id text primary key,
  name text not null,
  discord_nick text not null,
  discord_id text,
  ticket_id text,
  age_bracket text not null check (age_bracket in ('14-17', '18+')),
  member_role text not null,
  entry_date date not null,
  assessment_date date not null,
  disc jsonb not null,
  radar jsonb not null,
  checkpoints jsonb not null,
  t_allocation jsonb not null,
  submission_source text default 'lideranca',
  batch_label text default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 3) Board de 7 Etapas & Calendário Anual (Módulo C)
create table if not exists public.weekly_tasks (
  id text primary key,
  title text not null,
  day text not null,
  due_date date not null,
  category text not null,
  recurring_weekly boolean not null default false,
  completed boolean not null default false,
  completed_dates jsonb not null default '[]'::jsonb,
  status text not null default 'missao',
  review_type text not null default 'nenhuma',
  reactions jsonb not null default '[]'::jsonb,
  priority text not null default 'media',
  assignee text not null default 'Mestra Sawa',
  tags jsonb not null default '[]'::jsonb,
  observations jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- SEC-02: Privilégios mínimos explícitos por role (Defense in Depth junto com RLS)
grant usage on schema public to anon, authenticated;

revoke all on table public.disc_submissions from anon;
revoke all on table public.team_members from anon;
revoke all on table public.weekly_tasks from anon;

grant insert on table public.disc_submissions to anon;
grant select, insert, update, delete on table public.disc_submissions to authenticated;
grant select, insert, update, delete on table public.team_members to authenticated;
grant select, insert, update, delete on table public.weekly_tasks to authenticated;

-- Ativar RLS em todas as tabelas
alter table public.disc_submissions enable row level security;
alter table public.team_members enable row level security;
alter table public.weekly_tasks enable row level security;

-- Políticas: public.disc_submissions (INSERT anônimo com validação estrita de estado e tamanho)
drop policy if exists "public_insert_disc_submissions" on public.disc_submissions;
create policy "public_insert_disc_submissions"
  on public.disc_submissions
  for insert
  to anon, authenticated
  with check (
    status in ('pending_triage', 'pendente')
    and processed_at is null
    and processed_member_id is null
    and char_length(nome_candidato) between 1 and 160
    and jsonb_typeof(respostas_disc) = 'object'
    and jsonb_typeof(radar_scores) = 'object'
    and pg_column_size(respostas_disc) <= 8192
    and pg_column_size(radar_scores) <= 2048
  );

drop policy if exists "lideranca_all_disc_submissions" on public.disc_submissions;
create policy "lideranca_all_disc_submissions"
  on public.disc_submissions
  for all
  to authenticated
  using (public.is_toca_lideranca())
  with check (public.is_toca_lideranca());

-- Políticas: public.team_members (exclusivo role=lideranca via app_metadata)
drop policy if exists "lideranca_all_team_members" on public.team_members;
create policy "lideranca_all_team_members"
  on public.team_members
  for all
  to authenticated
  using (public.is_toca_lideranca())
  with check (public.is_toca_lideranca());

-- Políticas: public.weekly_tasks (exclusivo role=lideranca via app_metadata)
drop policy if exists "lideranca_all_weekly_tasks" on public.weekly_tasks;
create policy "lideranca_all_weekly_tasks"
  on public.weekly_tasks
  for all
  to authenticated
  using (public.is_toca_lideranca())
  with check (public.is_toca_lideranca());

-- Habilita Realtime em disc_submissions de forma idempotente (seguro rodar mais de uma vez)
do $$
begin
  alter publication supabase_realtime add table public.disc_submissions;
exception
  when duplicate_object then null;
end $$;

-- Exemplo para conceder role=lideranca em app_metadata (após criar usuários em Authentication > Users):
-- update auth.users
-- set raw_app_meta_data = coalesce(raw_app_meta_data, '{}'::jsonb) || '{"role": "lideranca"}'::jsonb
-- where email in ('seu-email@exemplo.com', 'sawa@atocarpg.com');
