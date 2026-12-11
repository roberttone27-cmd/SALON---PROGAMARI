-- Concedii si zile libere: blocheaza orele si la rezervarea online.
-- Rulare: Supabase > SQL Editor (Database) > Run. O singura data.

-- 1) Orele ocupate includ si concediile
create or replace function busy_slots(p_staff uuid, p_from timestamptz, p_to timestamptz)
returns table (starts_at timestamptz, ends_at timestamptz)
language sql stable security definer set search_path = public as $$
  select a.starts_at, a.ends_at
  from appointments a
  where a.staff_id = p_staff and a.status = 'confirmed'
    and a.starts_at < p_to and a.ends_at > p_from
  union all
  select t.starts_at, t.ends_at
  from time_off t
  where t.staff_id = p_staff
    and t.starts_at < p_to and t.ends_at > p_from;
$$;

-- 2) Rezervarea online refuza si ea orele din concediu (de exemplu daca pagina era deschisa de mai demult)
create or replace function book_appointment(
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

  if exists (select 1 from time_off t
             where t.staff_id = p_staff
               and t.starts_at < p_start + make_interval(mins => v_dur)
               and t.ends_at > p_start) then
    raise exception 'Specialistul nu este disponibil la ora aleasă';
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
