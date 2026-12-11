-- Programari recurente: legam programarile unei serii printr-un identificator.
-- Rulare: Supabase > SQL Editor (Database) > Run. O singura data.
alter table appointments add column if not exists series_id uuid;
create index if not exists appointments_series_idx on appointments (series_id);
