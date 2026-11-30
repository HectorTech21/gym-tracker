-- =====================================================================
-- Gym Tracker · Migración 0002: pirámide ascendente y sin calentamientos
-- Ejecutar una vez en Supabase → SQL Editor (después de 0001_init.sql).
--
-- - exercises.scheme (pirámide inversa / rectas) → exercises.category
--   (básico / aislamiento: solo decide el descanso por defecto).
-- - exercises.rep_min, rep_max y backoff_drop_pct → exercises.rep_ranges:
--   el rango de reps de cada serie, en orden. Ej.: [[10,12],[6,8],[4,6]].
-- - routine_exercises.warmup_sets se elimina: la app ya no planifica calentamientos.
-- - Las series de calentamiento ya guardadas NO se borran (la app las oculta).
-- =====================================================================
begin;

create type public.exercise_category as enum ('compound', 'isolation');

-- Valida que rep_ranges sea una lista de 1 a 10 pares [mín, máx] con 1 ≤ mín ≤ máx ≤ 100.
create or replace function public.valid_rep_ranges(r jsonb)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select jsonb_typeof(r) = 'array'
     and jsonb_array_length(r) between 1 and 10
     and not exists (
       select 1
         from jsonb_array_elements(r) as e(pair)
        where jsonb_typeof(pair) <> 'array'
           or jsonb_array_length(pair) <> 2
           or jsonb_typeof(pair -> 0) <> 'number'
           or jsonb_typeof(pair -> 1) <> 'number'
           or (pair ->> 0)::numeric not between 1 and 100
           or (pair ->> 1)::numeric not between 1 and 100
           or (pair ->> 0)::numeric > (pair ->> 1)::numeric
     );
$$;

alter table public.exercises
  add column category public.exercise_category not null default 'isolation',
  add column rep_ranges jsonb not null default '[[12,15],[10,12],[8,10]]';

-- Los básicos eran los de pirámide inversa (press inclinado, press plano, jalón, remo bajo, press militar).
update public.exercises
   set category = 'compound',
       rep_ranges = '[[10,12],[6,8],[4,6]]'
 where scheme = 'reverse_pyramid';

update public.exercises
   set category = 'isolation',
       rep_ranges = '[[12,15],[10,12],[8,10]]'
 where scheme = 'straight';

alter table public.exercises
  add constraint exercises_rep_ranges_valid check (public.valid_rep_ranges(rep_ranges));

alter table public.exercises
  drop constraint exercises_rep_range,
  drop column scheme,
  drop column rep_min,
  drop column rep_max,
  drop column backoff_drop_pct;

drop type public.exercise_scheme;

alter table public.routine_exercises drop column warmup_sets;

commit;

-- Comprobación
select e.name, e.category, e.rep_ranges
  from public.exercises e
 order by e.category, e.name;
