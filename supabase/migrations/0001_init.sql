-- =====================================================================
-- Gym Tracker · Migración inicial
-- Ejecutar una vez en Supabase → SQL Editor.
-- =====================================================================

-- ---------------------------------------------------------------------
-- Tipos
-- ---------------------------------------------------------------------
create type public.load_type as enum ('per_side', 'total');
create type public.exercise_scheme as enum ('reverse_pyramid', 'straight');
create type public.set_type as enum ('warmup', 'effective', 'dropset');

-- ---------------------------------------------------------------------
-- Músculos (tabla global de referencia, solo lectura para usuarios)
-- ---------------------------------------------------------------------
create table public.muscles (
  id         smallint generated always as identity primary key,
  slug       text not null unique,
  name       text not null,
  muscle_group text not null,
  position   smallint not null default 0
);

insert into public.muscles (slug, name, muscle_group, position) values
  ('pecho',               'Pecho',               'Empuje', 1),
  ('deltoides_anterior',  'Deltoides anterior',  'Hombro', 2),
  ('deltoides_lateral',   'Deltoides lateral',   'Hombro', 3),
  ('deltoides_posterior', 'Deltoides posterior', 'Hombro', 4),
  ('dorsal',              'Espalda (dorsal)',    'Tirón',  5),
  ('espalda_alta',        'Espalda alta',        'Tirón',  6),
  ('triceps',             'Tríceps',             'Brazo',  7),
  ('biceps',              'Bíceps',              'Brazo',  8),
  ('braquial',            'Braquial/antebrazo',  'Brazo',  9),
  ('cuadriceps',          'Cuádriceps',          'Pierna', 10),
  ('isquios',             'Isquiotibiales',      'Pierna', 11),
  ('gluteo',              'Glúteo',              'Pierna', 12),
  ('gemelo',              'Gemelo',              'Pierna', 13),
  ('abdomen',             'Abdomen',             'Core',   14);

-- ---------------------------------------------------------------------
-- Ajustes del usuario
-- ---------------------------------------------------------------------
create table public.user_settings (
  user_id          uuid primary key default auth.uid() references auth.users on delete cascade,
  rest_compound_s  integer not null default 150 check (rest_compound_s between 0 and 1800),
  rest_isolation_s integer not null default 90  check (rest_isolation_s between 0 and 1800),
  bw_target_min    numeric(5,2) not null default 80,
  bw_target_max    numeric(5,2) not null default 85,
  bw_rate_min      numeric(4,2) not null default 0.25,  -- kg/semana
  bw_rate_max      numeric(4,2) not null default 0.50,
  updated_at       timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- Ejercicios
-- ---------------------------------------------------------------------
create table public.exercises (
  id               uuid primary key default gen_random_uuid(),
  user_id          uuid not null default auth.uid() references auth.users on delete cascade,
  name             text not null check (length(trim(name)) > 0),
  primary_muscle_id smallint not null references public.muscles(id),
  scheme           public.exercise_scheme not null default 'straight',
  load_type        public.load_type not null default 'total',
  weight_increment numeric(5,2) not null default 2.5 check (weight_increment > 0),
  weight_steps     numeric(6,2)[],             -- opcional: pesos exactos de la pila
  rep_min          smallint not null default 8  check (rep_min between 1 and 100),
  rep_max          smallint not null default 12 check (rep_max between 1 and 100),
  backoff_drop_pct numeric(4,1) not null default 10 check (backoff_drop_pct between 0 and 50),
  rest_seconds     integer check (rest_seconds between 0 and 1800),  -- null = valor por defecto
  notes            text,
  archived_at      timestamptz,
  created_at       timestamptz not null default now(),
  constraint exercises_rep_range check (rep_min <= rep_max),
  constraint exercises_id_user unique (id, user_id)
);
create index exercises_user_idx on public.exercises (user_id) where archived_at is null;

-- ---------------------------------------------------------------------
-- Rutinas (Día A, Día B…)
-- ---------------------------------------------------------------------
create table public.routines (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users on delete cascade,
  name        text not null check (length(trim(name)) > 0),
  description text,
  weekdays    smallint[] not null default '{}',   -- ISO: 1 = lunes … 7 = domingo
  position    integer not null default 0,
  archived_at timestamptz,
  created_at  timestamptz not null default now(),
  constraint routines_weekdays_valid check (weekdays <@ array[1,2,3,4,5,6,7]::smallint[]),
  constraint routines_id_user unique (id, user_id)
);
create index routines_user_idx on public.routines (user_id, position);

create table public.routine_exercises (
  id               uuid primary key default gen_random_uuid(),
  user_id          uuid not null default auth.uid() references auth.users on delete cascade,
  routine_id       uuid not null,
  exercise_id      uuid not null,
  position         integer not null default 0,
  warmup_sets      smallint not null default 0 check (warmup_sets between 0 and 5),
  working_sets     smallint not null default 3 check (working_sets between 1 and 10),  -- series de trabajo (incluye el dropset)
  last_set_dropset boolean not null default false,
  rest_seconds     integer check (rest_seconds between 0 and 1800),
  notes            text,
  created_at       timestamptz not null default now(),
  foreign key (routine_id, user_id)  references public.routines (id, user_id) on delete cascade,
  foreign key (exercise_id, user_id) references public.exercises (id, user_id) on delete restrict
);
create index routine_exercises_routine_idx on public.routine_exercises (routine_id, position);

-- ---------------------------------------------------------------------
-- Sesiones y series
-- ---------------------------------------------------------------------
create table public.workout_sessions (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null default auth.uid() references auth.users on delete cascade,
  routine_id   uuid,
  routine_name text,                      -- copia por si la rutina cambia de nombre
  performed_on date not null default current_date,
  started_at   timestamptz not null default now(),
  ended_at     timestamptz,
  notes        text,
  constraint workout_sessions_id_user unique (id, user_id),
  foreign key (routine_id, user_id) references public.routines (id, user_id) on delete set null (routine_id)
);
create index workout_sessions_user_date_idx on public.workout_sessions (user_id, performed_on desc, started_at desc);

create table public.workout_sets (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users on delete cascade,
  session_id  uuid not null,
  exercise_id uuid not null,
  set_index   smallint not null default 0,      -- orden dentro del ejercicio en la sesión
  set_type    public.set_type not null default 'effective',
  weight      numeric(6,2) not null check (weight >= 0),
  reps        smallint not null check (reps between 0 and 200),
  rir         smallint check (rir between 0 and 5),
  is_per_side boolean not null default false,   -- copia de exercises.load_type al guardar
  -- 1RM estimado (Epley) del peso tal cual se apunta; para la fase 2
  e1rm        numeric(7,2) generated always as (
                case when reps between 1 and 12 then round(weight * (1 + reps / 30.0), 2) end
              ) stored,
  created_at  timestamptz not null default now(),
  foreign key (session_id, user_id)  references public.workout_sessions (id, user_id) on delete cascade,
  foreign key (exercise_id, user_id) references public.exercises (id, user_id) on delete restrict
);
create index workout_sets_exercise_idx on public.workout_sets (user_id, exercise_id, created_at desc);
create index workout_sets_session_idx  on public.workout_sets (session_id, exercise_id, set_index);

-- ---------------------------------------------------------------------
-- Peso corporal
-- ---------------------------------------------------------------------
create table public.body_weights (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users on delete cascade,
  measured_on date not null default current_date,
  weight_kg   numeric(5,2) not null check (weight_kg between 20 and 300),
  fasted      boolean not null default true,
  notes       text,
  created_at  timestamptz not null default now(),
  constraint body_weights_one_per_day unique (user_id, measured_on)
);

-- ---------------------------------------------------------------------
-- Vistas
-- ---------------------------------------------------------------------
-- Media de peso por semana ISO (lunes-domingo) y variación con la anterior.
create view public.v_bodyweight_weekly
with (security_invoker = true) as
select
  user_id,
  week_start,
  avg_kg,
  n_weighins,
  avg_kg - lag(avg_kg) over (partition by user_id order by week_start) as delta_kg
from (
  select
    user_id,
    date_trunc('week', measured_on)::date as week_start,
    round(avg(weight_kg), 2)              as avg_kg,
    count(*)::int                         as n_weighins
  from public.body_weights
  group by user_id, date_trunc('week', measured_on)
) w;

-- ---------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------
alter table public.muscles           enable row level security;
alter table public.user_settings     enable row level security;
alter table public.exercises         enable row level security;
alter table public.routines          enable row level security;
alter table public.routine_exercises enable row level security;
alter table public.workout_sessions  enable row level security;
alter table public.workout_sets      enable row level security;
alter table public.body_weights      enable row level security;

create policy "muscles: lectura" on public.muscles
  for select to authenticated using (true);

do $$
declare
  t text;
begin
  foreach t in array array[
    'user_settings', 'exercises', 'routines', 'routine_exercises',
    'workout_sessions', 'workout_sets', 'body_weights'
  ] loop
    execute format(
      'create policy "%1$s: ver propios" on public.%1$I for select to authenticated
         using (user_id = (select auth.uid()))', t);
    execute format(
      'create policy "%1$s: crear propios" on public.%1$I for insert to authenticated
         with check (user_id = (select auth.uid()))', t);
    execute format(
      'create policy "%1$s: editar propios" on public.%1$I for update to authenticated
         using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()))', t);
    execute format(
      'create policy "%1$s: borrar propios" on public.%1$I for delete to authenticated
         using (user_id = (select auth.uid()))', t);
  end loop;
end $$;

-- Permisos de API (por si el proyecto no los concede automáticamente)
grant select on public.muscles to authenticated;
grant select, insert, update, delete on
  public.user_settings, public.exercises, public.routines, public.routine_exercises,
  public.workout_sessions, public.workout_sets, public.body_weights
  to authenticated;
grant select on public.v_bodyweight_weekly to authenticated;
revoke all on
  public.muscles, public.user_settings, public.exercises, public.routines, public.routine_exercises,
  public.workout_sessions, public.workout_sets, public.body_weights, public.v_bodyweight_weekly
  from anon;

-- ---------------------------------------------------------------------
-- Reordenar en bloque (lo usa la pantalla de rutinas)
-- ---------------------------------------------------------------------
create or replace function public.reorder_routine_exercises(p_routine_id uuid, p_ids uuid[])
returns void
language sql
security invoker
set search_path = ''
as $$
  update public.routine_exercises re
     set position = o.ord
    from unnest(p_ids) with ordinality as o(id, ord)
   where re.id = o.id
     and re.routine_id = p_routine_id;
$$;
revoke execute on function public.reorder_routine_exercises(uuid, uuid[]) from public, anon;
grant execute on function public.reorder_routine_exercises(uuid, uuid[]) to authenticated;

-- ---------------------------------------------------------------------
-- Última sesión de cada ejercicio (lo usa la pantalla de entrenamiento)
-- ---------------------------------------------------------------------
create or replace function public.last_exercise_sets(p_exercise_ids uuid[], p_exclude_session uuid default null)
returns table (
  exercise_id  uuid,
  session_id   uuid,
  performed_on date,
  set_index    smallint,
  set_type     public.set_type,
  weight       numeric,
  reps         smallint,
  rir          smallint
)
language sql
stable
security invoker
set search_path = ''
as $$
  with latest as (
    select distinct on (ws.exercise_id) ws.exercise_id, ws.session_id, se.performed_on
      from public.workout_sets ws
      join public.workout_sessions se on se.id = ws.session_id
     where ws.exercise_id = any(p_exercise_ids)
       and (p_exclude_session is null or ws.session_id <> p_exclude_session)
     order by ws.exercise_id, se.performed_on desc, se.started_at desc
  )
  select s.exercise_id, s.session_id, l.performed_on, s.set_index, s.set_type, s.weight, s.reps, s.rir
    from public.workout_sets s
    join latest l on l.exercise_id = s.exercise_id and l.session_id = s.session_id
   order by s.exercise_id, s.set_index, s.created_at;
$$;
revoke execute on function public.last_exercise_sets(uuid[], uuid) from public, anon;
grant execute on function public.last_exercise_sets(uuid[], uuid) to authenticated;
