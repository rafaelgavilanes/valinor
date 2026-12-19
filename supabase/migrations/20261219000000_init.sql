-- Aurinor, first schema. Lives in the `public` schema of a project used only by the game.
--
-- Who writes: only the game server, with the secret key (which bypasses RLS).
-- Who reads from the browser: nobody needs to. The policies below let a signed-in
-- player read their own rows and nothing else; there are no write policies at all.

create table public.accounts (
  id           uuid primary key references auth.users (id) on delete cascade,
  role         text not null default 'player' check (role in ('player', 'admin')),
  banned_at    timestamptz,
  created_at   timestamptz not null default now(),
  last_seen_at timestamptz not null default now()
);

create table public.characters (
  id             uuid primary key default gen_random_uuid(),
  account_id     uuid not null references public.accounts (id) on delete cascade,
  name           text not null,
  -- Name without accents and in lower case: "Ánna" and "anna" are the same character.
  name_key       text not null unique,
  race           text not null,
  class          text not null,
  level          integer not null default 1 check (level between 1 and 50),
  -- Attributes, vitals, inventory, skills, aliases, position. Shape is CharData in the server.
  data           jsonb not null,
  schema_version integer not null default 1,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  deleted_at     timestamptz
);

create index characters_account_id_idx on public.characters (account_id);

create table public.invites (
  email      text primary key check (email = lower(email)),
  invited_by uuid references public.accounts (id) on delete set null,
  created_at timestamptz not null default now()
);

-- Things the world must remember across restarts (corpses, bank of a clan later, and so on).
create table public.world_state (
  key        text primary key,
  value      jsonb not null,
  updated_at timestamptz not null default now()
);

create table public.admin_log (
  id             bigint generated always as identity primary key,
  account_id     uuid references public.accounts (id) on delete set null,
  character_name text not null,
  command        text not null,
  created_at     timestamptz not null default now()
);

create index admin_log_account_id_idx on public.admin_log (account_id);

alter table public.accounts    enable row level security;
alter table public.characters  enable row level security;
alter table public.invites     enable row level security;
alter table public.world_state enable row level security;
alter table public.admin_log   enable row level security;

create policy "players read their own account"
  on public.accounts for select to authenticated
  using (id = (select auth.uid()));

create policy "players read their own characters"
  on public.characters for select to authenticated
  using (account_id = (select auth.uid()));

-- invites, world_state and admin_log have no policies on purpose: with RLS on,
-- that means no access for anyone but the server.

-- Nothing here is for visitors who are not signed in.
revoke all on public.accounts, public.characters, public.invites, public.world_state, public.admin_log from anon;
revoke insert, update, delete, truncate on public.accounts, public.characters from authenticated;
revoke all on public.invites, public.world_state, public.admin_log from authenticated;
