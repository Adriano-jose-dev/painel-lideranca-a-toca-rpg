-- ============================================================================
-- Painel da Liderança — A Toca RPG (Schema Supabase + RLS role=lideranca)
-- ============================================================================
-- Execute no SQL Editor do Supabase caso as tabelas ainda não existam.
-- 1) Rota pública (?modo=candidato): INSERT anônimo apenas em public.disc_submissions (sem SELECT).
-- 2) Painel da Liderança (/): acesso exclusivo para contas autenticadas com role=lideranca
--    (definido em auth.users.raw_app_meta_data -> {"role": "lideranca"}).

create extension if not exists pgcrypto;

-- Helper RLS para validar role=lideranca no JWT do Supabase Auth
create or replace function public.is_toca_lideranca()
returns boolean
language sql
stable
as $$
  select
    coalesce(auth.jwt() -> 'app_metadata' ->> 'role', '') = 'lideranca'
    or coalesce(auth.jwt() -> 'user_metadata' ->> 'role', '') = 'lideranca';
$$;

-- 1) Submissões públicas brutas do DISC + Radar (write-only para anon)
create table if not exists public.disc_submissions (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  lote_codigo text,
  nome_candidato text not null,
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

-- Ativar RLS em todas as tabelas
alter table public.disc_submissions enable row level security;
alter table public.team_members enable row level security;
alter table public.weekly_tasks enable row level security;

-- Políticas: public.disc_submissions
drop policy if exists "public_insert_disc_submissions" on public.disc_submissions;
create policy "public_insert_disc_submissions"
  on public.disc_submissions
  for insert
  to anon, authenticated
  with check (true);

drop policy if exists "lideranca_all_disc_submissions" on public.disc_submissions;
create policy "lideranca_all_disc_submissions"
  on public.disc_submissions
  for all
  to authenticated
  using (public.is_toca_lideranca())
  with check (public.is_toca_lideranca());

-- Políticas: public.team_members (exclusivo role=lideranca)
drop policy if exists "lideranca_all_team_members" on public.team_members;
create policy "lideranca_all_team_members"
  on public.team_members
  for all
  to authenticated
  using (public.is_toca_lideranca())
  with check (public.is_toca_lideranca());

-- Políticas: public.weekly_tasks (exclusivo role=lideranca)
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

-- Exemplo para conceder role=lideranca a uma conta já criada em Authentication > Users:
-- update auth.users
-- set raw_app_meta_data = coalesce(raw_app_meta_data, '{}'::jsonb) || '{"role": "lideranca"}'::jsonb
-- where email = 'sawa@atocarpg.com';
