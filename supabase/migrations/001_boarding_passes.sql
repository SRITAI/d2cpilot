-- D2C Airlines — Free Boarding Pass Lead Storage Schema (Supabase / PostgreSQL)
-- Follows Supabase Postgres best practices: identity PK, text/timestamptz types, strict RLS.

create table if not exists public.boarding_passes (
  id bigint generated always as identity primary key,
  booking_id text not null unique,
  verify_ref text not null unique,
  passenger_name text not null,
  first_name text not null,
  brand_name text not null,
  boarding_location text not null,
  contact_number text not null,
  email text not null,
  email_norm text generated always as (lower(trim(email))) stored,
  brand_norm text generated always as (lower(regexp_replace(trim(brand_name), '\s+', ' ', 'g'))) stored,
  ad_spend text not null default 'Not specified',
  turbulence text[] not null default '{}',
  lead_source text not null default 'd2c_airlines_header_free_ticket',
  consent boolean not null check (consent = true),
  client_ip_hash text,
  google_sheets_synced boolean not null default false,
  agency_email_sent boolean not null default false,
  customer_email_sent boolean not null default false,
  issued_on text not null,
  created_at timestamptz not null default now()
);

-- Fast duplicate check & booking verification lookups
create index if not exists boarding_passes_email_brand_created_idx
  on public.boarding_passes (email_norm, brand_norm, created_at desc);

create index if not exists boarding_passes_created_at_idx
  on public.boarding_passes (created_at desc);

-- Lock down PII completely: no public anon/authenticated reads or direct inserts.
-- Server endpoints authenticate exclusively with SUPABASE_SERVICE_ROLE_KEY.
alter table public.boarding_passes enable row level security;
alter table public.boarding_passes force row level security;

revoke all on public.boarding_passes from anon, authenticated, public;
