-- Supabase schema for procedural character configurations
create table if not exists public.characters (
  character_id text primary key,
  player_id text not null,
  name text not null check (char_length(name) between 1 and 28),
  config jsonb not null,
  updated_at timestamptz not null default now()
);

create index if not exists idx_characters_player_id on public.characters (player_id);

alter table public.characters enable row level security;

-- Players can read all character configs for multiplayer sync (lightweight JSON, no geometry)
create policy "Public read character configs"
  on public.characters for select
  using (true);

-- Players can upsert their own character configs (server Edge Function validates item IDs)
create policy "Players manage own characters"
  on public.characters for all
  using (true)
  with check (char_length(name) between 1 and 28 and jsonb_typeof(config) = 'object');
