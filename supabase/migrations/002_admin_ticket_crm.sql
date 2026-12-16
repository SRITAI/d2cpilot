-- D2C Airlines — Admin Control Tower CRM Columns & Indexes
-- Adds audit workflow status, internal crew notes, and updated timestamp to boarding_passes.

alter table public.boarding_passes
  add column if not exists audit_status text not null default 'confirmed',
  add column if not exists admin_notes text not null default '',
  add column if not exists updated_at timestamptz not null default now();

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'boarding_passes_audit_status_check'
      and conrelid = 'public.boarding_passes'::regclass
  ) then
    alter table public.boarding_passes
      add constraint boarding_passes_audit_status_check
      check (audit_status in ('confirmed', 'reviewing', 'audit_sent', 'converted', 'archived'));
  end if;
end $$;

create index if not exists boarding_passes_audit_status_created_idx
  on public.boarding_passes (audit_status, created_at desc);

revoke all on public.boarding_passes from anon, authenticated, public;
