-- Anulare de catre client prin link (foloseste cancel_token din programare).
-- Rulare: Supabase > SQL Editor (Database) > Run. O singura data.

create or replace function get_booking(p_token uuid)
returns table (
  salon_name text, salon_slug text, salon_phone text, salon_address text, salon_city text,
  service_name text, staff_name text, price_lei numeric,
  starts_at timestamptz, ends_at timestamptz, status text
)
language sql stable security definer set search_path = public as $$
  select s.name, s.slug, s.phone, s.address, s.city,
         sv.name, st.name, sv.price_lei::numeric,
         a.starts_at, a.ends_at, a.status
  from appointments a
  join salons s on s.id = a.salon_id
  join services sv on sv.id = a.service_id
  join staff st on st.id = a.staff_id
  where a.cancel_token = p_token;
$$;

create or replace function cancel_booking(p_token uuid)
returns text
language plpgsql security definer set search_path = public as $$
declare
  v_status text; v_start timestamptz;
begin
  select status, starts_at into v_status, v_start from appointments where cancel_token = p_token;
  if not found then return 'not_found'; end if;
  if v_status <> 'confirmed' then return v_status; end if;
  if v_start <= now() then return 'past'; end if;
  update appointments set status = 'cancelled' where cancel_token = p_token;
  return 'cancelled';
end $$;

grant execute on function get_booking(uuid) to anon, authenticated;
grant execute on function cancel_booking(uuid) to anon, authenticated;
