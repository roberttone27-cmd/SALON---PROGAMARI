-- Programari recurente nelimitate (saptamanal / la 2 / la 4 saptamani).
-- Rulare: Supabase > SQL Editor (Database) > Run. O singura data. Se poate rula si de doua ori.

alter table appointments add column if not exists series_id uuid;
create index if not exists appointments_series_idx on appointments (series_id);

create table if not exists recurring_series (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null references salons(id) on delete cascade,
  staff_id uuid not null references staff(id) on delete cascade,
  service_id uuid not null references services(id) on delete cascade,
  client_id uuid not null references clients(id) on delete cascade,
  first_date date not null,
  start_time time not null,
  interval_days int not null check (interval_days in (7, 14, 28)),
  generated_until date not null,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

alter table recurring_series enable row level security;

drop policy if exists owner_all on recurring_series;
create policy owner_all on recurring_series
  for all using (is_salon_owner(salon_id)) with check (is_salon_owner(salon_id));

grant select, insert, update, delete on recurring_series to authenticated;
