-- Notificari push catre frizer: abonamente (telefoane) si marcaje ca sa nu se trimita de doua ori.
-- Rulare: Supabase > SQL Editor (Database) > Run. O singura data.

create table if not exists push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null references salons(id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  label text,
  created_at timestamptz not null default now()
);

alter table push_subscriptions enable row level security;
drop policy if exists owner_all on push_subscriptions;
create policy owner_all on push_subscriptions
  for all using (is_salon_owner(salon_id)) with check (is_salon_owner(salon_id));
grant select, insert, update, delete on push_subscriptions to authenticated;

alter table appointments add column if not exists notified_new_at timestamptz;
alter table appointments add column if not exists notified_cancel_at timestamptz;

-- Marcheaza evenimentul ca trimis (o singura data) si intoarce telefoanele care trebuie anuntate.
create or replace function claim_notification(p_token uuid, p_event text)
returns table (
  endpoint text, p256dh text, auth text,
  client_name text, service_name text, staff_name text, starts_at timestamptz
)
language plpgsql security definer set search_path = public as $$
#variable_conflict use_column
declare v_id uuid;
begin
  if p_event = 'new' then
    update appointments a set notified_new_at = now()
      where a.cancel_token = p_token and a.status = 'confirmed' and a.notified_new_at is null
      returning a.id into v_id;
  elsif p_event = 'cancel' then
    update appointments a set notified_cancel_at = now()
      where a.cancel_token = p_token and a.status = 'cancelled' and a.notified_cancel_at is null
      returning a.id into v_id;
  else
    return;
  end if;
  if v_id is null then return; end if;

  return query
    select ps.endpoint, ps.p256dh, ps.auth, c.name, sv.name, st.name, a.starts_at
    from appointments a
    join clients c on c.id = a.client_id
    join services sv on sv.id = a.service_id
    join staff st on st.id = a.staff_id
    join push_subscriptions ps on ps.salon_id = a.salon_id
    where a.id = v_id;
end $$;

create or replace function drop_push_subscription(p_endpoint text)
returns void
language sql security definer set search_path = public as $$
  delete from push_subscriptions where endpoint = p_endpoint;
$$;

grant execute on function claim_notification(uuid, text) to anon, authenticated;
grant execute on function drop_push_subscription(text) to anon, authenticated;
