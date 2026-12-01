-- Uzbek Boys notifications, sent through the same Supabase project as MITAK and Villa 21.
-- The expenses stay in Firebase; Supabase only keeps which phones want notifications.
--
-- Run once in Supabase › SQL Editor (paste this whole file, Run). Safe to run again.
-- It adds one table and doesn't touch MITAK's or Villa 21's data.

-- Phones that turned notifications on. "trip" is a SHA-256 fingerprint of the trip code,
-- never the code itself.
create table if not exists public.trip_push (
  endpoint   text primary key check (char_length(endpoint) <= 1000),
  trip       text not null check (trip ~ '^[0-9a-f]{64}$'),
  person     text not null check (person in ('regin', 'muhavya', 'fayaz', 'mohsin')),
  p256dh     text not null check (char_length(p256dh) <= 200),
  auth       text not null check (char_length(auth) <= 100),
  user_agent text not null default '' check (char_length(user_agent) <= 300),
  created_at timestamptz not null default now()
);
create index if not exists trip_push_trip on public.trip_push (trip);

-- Notification keys, shared with MITAK's "notify" and Villa 21's "villa-notify" (already there).
create table if not exists public.push_config (
  id          int primary key default 1 check (id = 1),
  public_key  text not null,
  private_jwk jsonb not null,
  subject     text not null,
  created_at  timestamptz not null default now()
);

-- Only the Edge Function (with the project's service key) can read or change these.
alter table public.trip_push   enable row level security;
alter table public.push_config enable row level security;
revoke all on public.trip_push, public.push_config from anon, authenticated;
