-- Permite clienti fara telefon (programari adaugate manual, "fara client").
-- Rulare: Supabase > SQL Editor (Database) > Run. O singura data.
alter table clients alter column phone drop not null;
