begin;

create table public.game_players (
  id uuid primary key,
  name text not null,
  merged_into uuid references public.game_players(id),
  created_at timestamptz not null default now()
);

create table public.game_identities (
  provider text not null check (provider in ('supabase', 'crazygames')),
  subject text not null,
  player_id uuid not null references public.game_players(id),
  primary key (provider, subject)
);

create table public.game_sessions (
  token_hash text primary key,
  player_id uuid not null references public.game_players(id),
  expires_at timestamptz not null
);
create index game_sessions_player on public.game_sessions(player_id);

create table public.game_links (
  id uuid primary key,
  code_hash text not null unique,
  source_id uuid not null references public.game_players(id),
  destination_id uuid references public.game_players(id),
  expires_at timestamptz not null,
  consumed boolean not null default false
);

create table public.game_rooms (
  code text primary key,
  state jsonb not null,
  touched_at timestamptz not null
);

create table public.game_matches (
  id uuid primary key,
  room_code text not null,
  rules_version text not null,
  state jsonb not null,
  players jsonb not null,
  updated_at timestamptz not null default now()
);

create table public.game_actions (
  match_id uuid not null references public.game_matches(id),
  request_id uuid not null,
  revision integer not null,
  player text not null check (player in ('P1', 'P2')),
  action jsonb not null,
  primary key (match_id, request_id),
  unique (match_id, revision)
);

create table public.game_outbox (
  id bigint generated always as identity primary key,
  room_code text not null,
  created_at timestamptz not null default now()
);

-- All game data is accessed through the authenticated Node API, not PostgREST.
alter table public.game_players enable row level security;
alter table public.game_identities enable row level security;
alter table public.game_sessions enable row level security;
alter table public.game_links enable row level security;
alter table public.game_rooms enable row level security;
alter table public.game_matches enable row level security;
alter table public.game_actions enable row level security;
alter table public.game_outbox enable row level security;
revoke all on public.game_players, public.game_identities, public.game_sessions,
  public.game_links, public.game_rooms, public.game_matches, public.game_actions,
  public.game_outbox from anon, authenticated;

commit;
