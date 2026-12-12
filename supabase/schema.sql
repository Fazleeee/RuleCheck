-- ==========================================================================
-- RuleCheck — Supabase Cloud Database Schema & Row Level Security (RLS)
-- Copy-paste & run this entire script in the Supabase Dashboard -> SQL Editor
-- ==========================================================================

create table if not exists public.strategies (
  id uuid primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null default 'Untitled Strategy',
  description text not null default '',
  rules_logic text not null default 'AND',
  rules jsonb not null default '[]'::jsonb,
  market_config jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_strategies_user_updated_at
  on public.strategies (user_id, updated_at desc);

alter table public.strategies enable row level security;

drop policy if exists "Users can view own strategies" on public.strategies;
create policy "Users can view own strategies"
  on public.strategies
  for select
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists "Users can insert own strategies" on public.strategies;
create policy "Users can insert own strategies"
  on public.strategies
  for insert
  to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "Users can update own strategies" on public.strategies;
create policy "Users can update own strategies"
  on public.strategies
  for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "Users can delete own strategies" on public.strategies;
create policy "Users can delete own strategies"
  on public.strategies
  for delete
  to authenticated
  using (auth.uid() = user_id);
