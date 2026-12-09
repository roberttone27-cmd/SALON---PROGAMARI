-- Programări salon: schema inițială pentru Supabase (PostgreSQL)
-- Rulează tot fișierul o singură dată în Supabase → SQL Editor.

create extension if not exists btree_gist;

-- ============ TABELE ============

create table salons (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  slug text not null unique check (slug ~ '^[a-z0-9-]{3,40}$'),
  city text not null default 'Craiova',
  address text,
  phone text,
  timezone text not null default 'Europe/Bucharest',
  created_at timestamptz not null default now()
);

create table staff (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null references salons(id) on delete cascade,
  name text not null,
  active boolean not null default true
);

create table services (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null references salons(id) on delete cascade,
  name text not null,
  duration_min int not null check (duration_min between 5 and 480),
  price_lei numeric(8,2) not null default 0 check (price_lei >= 0),
  active boolean not null default true
);

-- Ce servicii face fiecare specialist
create table staff_services (
  staff_id uuid not null references staff(id) on delete cascade,
  service_id uuid not null references services(id) on delete cascade,
  salon_id uuid not null references salons(id) on delete cascade,
  primary key (staff_id, service_id)
);

-- Program de lucru: weekday 1 = luni ... 7 = duminică
create table working_hours (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null references salons(id) on delete cascade,
  staff_id uuid not null references staff(id) on delete cascade,
  weekday smallint not null check (weekday between 1 and 7),
  start_time time not null,
  end_time time not null check (end_time > start_time)
);

-- Concedii și zile libere
create table time_off (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null references salons(id) on delete cascade,
  staff_id uuid not null references staff(id) on delete cascade,
  starts_at timestamptz not null,
  ends_at timestamptz not null check (ends_at > starts_at),
  reason text
);

create table clients (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null references salons(id) on delete cascade,
  name text not null,
  phone text not null,
  email text,
  notes text,
  no_show_count int not null default 0,
  created_at timestamptz not null default now(),
  unique (salon_id, phone)
);

create table appointments (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null references salons(id) on delete cascade,
  staff_id uuid not null references staff(id),
  service_id uuid not null references services(id),
  client_id uuid not null references clients(id),
  starts_at timestamptz not null,
  ends_at timestamptz not null check (ends_at > starts_at),
  status text not null default 'confirmed'
    check (status in ('confirmed','cancelled','completed','no_show')),
  source text not null default 'online' check (source in ('online','manual')),
  cancel_token uuid not null default gen_random_uuid(),
  created_at timestamptz not null default now(),
  -- Baza de date refuză singură două programări suprapuse la același specialist
  constraint no_overlap exclude using gist (
    staff_id with =,
    tstzrange(starts_at, ends_at) with &&
  ) where (status = 'confirmed')
);

-- ============ REGULI DE ACCES (RLS) ============

create function is_salon_owner(sid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from salons where id = sid and owner_id = auth.uid());
$$;

-- Saloanele: oricine le poate vedea (pagina publică), doar proprietarul le modifică
alter table salons enable row level security;
create policy "salons_public_read" on salons for select using (true);
create policy "salons_owner_insert" on salons for insert with check (owner_id = auth.uid());
create policy "salons_owner_update" on salons for update using (owner_id = auth.uid());
create policy "salons_owner_delete" on salons for delete using (owner_id = auth.uid());

-- Restul: proprietarul are acces complet doar la datele salonului lui
do $$
declare t text;
begin
  foreach t in array array['staff','services','staff_services','working_hours','time_off','clients','appointments'] loop
    execute format('alter table %I enable row level security', t);
    execute format(
      'create policy "owner_all" on %I for all using (is_salon_owner(salon_id)) with check (is_salon_owner(salon_id))', t);
  end loop;
end $$;

-- Pagina publică poate citi specialiștii, serviciile și programul.
-- Clienții și programările NU sunt vizibile public.
create policy "staff_public_read" on staff for select using (active);
create policy "services_public_read" on services for select using (active);
create policy "staff_services_public_read" on staff_services for select using (true);
create policy "working_hours_public_read" on working_hours for select using (true);

-- ============ FUNCȚII PENTRU PAGINA PUBLICĂ ============

-- Intervalele ocupate ale unui specialist (fără date despre clienți)
create function busy_slots(p_staff uuid, p_from timestamptz, p_to timestamptz)
returns table (starts_at timestamptz, ends_at timestamptz)
language sql stable security definer set search_path = public as $$
  select a.starts_at, a.ends_at
  from appointments a
  where a.staff_id = p_staff and a.status = 'confirmed'
    and a.starts_at < p_to and a.ends_at > p_from;
$$;

-- Rezervare făcută de client. Returnează cod-ul de anulare.
create function book_appointment(
  p_salon uuid, p_staff uuid, p_service uuid,
  p_start timestamptz, p_name text, p_phone text
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_dur int; v_client uuid; v_token uuid;
begin
  if length(trim(p_name)) < 2 or length(regexp_replace(p_phone, '\D', '', 'g')) < 9 then
    raise exception 'Nume sau telefon invalid';
  end if;
  if p_start < now() then
    raise exception 'Ora aleasă a trecut deja';
  end if;

  select duration_min into v_dur
  from services where id = p_service and salon_id = p_salon and active;
  if v_dur is null then
    raise exception 'Serviciul nu există';
  end if;

  if not exists (select 1 from staff_services
                 where staff_id = p_staff and service_id = p_service and salon_id = p_salon) then
    raise exception 'Specialistul nu face acest serviciu';
  end if;

  insert into clients (salon_id, name, phone)
  values (p_salon, trim(p_name), trim(p_phone))
  on conflict (salon_id, phone) do update set name = excluded.name
  returning id into v_client;

  insert into appointments (salon_id, staff_id, service_id, client_id, starts_at, ends_at)
  values (p_salon, p_staff, p_service, v_client, p_start, p_start + make_interval(mins => v_dur))
  returning cancel_token into v_token;

  return v_token;
end $$;

grant execute on function busy_slots(uuid, timestamptz, timestamptz) to anon, authenticated;
grant execute on function book_appointment(uuid, uuid, uuid, timestamptz, text, text) to anon, authenticated;

-- ============ PERMISIUNI PE TABELE (adăugat după prima rulare) ============

grant usage on schema public to anon, authenticated;

-- Pagina publică poate citi doar datele de prezentare ale salonului
grant select on salons, staff, services, staff_services, working_hours to anon;

-- Proprietarii autentificați pot lucra cu datele lor (RLS limitează la salonul propriu)
grant select, insert, update, delete on all tables in schema public to authenticated;