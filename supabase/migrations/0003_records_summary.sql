-- =====================================================================
-- Gym Tracker · Migración 0003: récords, resumen del entreno y nombre
-- Ejecutar una vez en Supabase → SQL Editor (después de 0001 y 0002).
-- No crea tablas: los récords y totales se calculan a partir de workout_sets.
-- =====================================================================
begin;

-- Nombre para el saludo de Inicio (se escribe desde Ajustes).
alter table public.user_settings
  add column if not exists display_name text check (display_name is null or length(display_name) <= 40);

-- ---------------------------------------------------------------------
-- Mejores marcas por ejercicio ANTES de una sesión.
-- - Solo sesiones TERMINADAS (ended_at no nulo) y anteriores a p_session_id
--   (si esa sesión aún no está en el servidor, se excluye y no hay límite de fecha).
-- - Solo series efectivas con al menos 1 rep (los dropsets no cuentan).
-- - Peso máximo: con cualquier nº de reps.
-- - 1RM estimado con Epley, peso × (1 + reps / 30): solo series de 1 a 12 reps
--   (null si el ejercicio no tiene ninguna).
-- ---------------------------------------------------------------------
create or replace function public.exercise_bests(p_exercise_ids uuid[], p_session_id uuid default null)
returns table (
  exercise_id       uuid,
  max_weight        numeric,
  max_e1rm          numeric,
  finished_sessions integer
)
language sql
stable
security invoker
set search_path = ''
as $$
  with ref as (
    select performed_on, started_at from public.workout_sessions where id = p_session_id
  ),
  prev as (
    select se.id
      from public.workout_sessions se
     where se.ended_at is not null
       and se.id is distinct from p_session_id
       and (not exists (select 1 from ref)
            or (se.performed_on, se.started_at) < (select r.performed_on, r.started_at from ref r))
  )
  select ws.exercise_id,
         max(ws.weight)                                  as max_weight,
         round(max(case when ws.reps <= 12 then ws.weight * (1 + ws.reps / 30.0) end), 2) as max_e1rm,
         count(distinct ws.session_id)::int              as finished_sessions
    from public.workout_sets ws
    join prev on prev.id = ws.session_id
   where ws.exercise_id = any(p_exercise_ids)
     and ws.set_type = 'effective'
     and ws.reps >= 1
   group by ws.exercise_id;
$$;

-- ---------------------------------------------------------------------
-- Totales de la sesión TERMINADA anterior de la misma rutina (para comparar).
-- Series = efectivas + dropsets. Kilos = Σ peso × reps, ×2 si es "por lado".
-- ---------------------------------------------------------------------
create or replace function public.previous_session_totals(p_routine_id uuid, p_session_id uuid default null)
returns table (
  session_id   uuid,
  performed_on date,
  sets         integer,
  volume       numeric
)
language sql
stable
security invoker
set search_path = ''
as $$
  with ref as (
    select performed_on, started_at from public.workout_sessions where id = p_session_id
  ),
  prev as (
    select se.id, se.performed_on
      from public.workout_sessions se
     where se.routine_id = p_routine_id
       and se.ended_at is not null
       and se.id is distinct from p_session_id
       and (not exists (select 1 from ref)
            or (se.performed_on, se.started_at) < (select r.performed_on, r.started_at from ref r))
     order by se.performed_on desc, se.started_at desc
     limit 1
  )
  select prev.id,
         prev.performed_on,
         count(ws.id)::int,
         coalesce(sum(ws.weight * ws.reps * case when ws.is_per_side then 2 else 1 end), 0)
    from prev
    left join public.workout_sets ws
      on ws.session_id = prev.id and ws.set_type in ('effective', 'dropset')
   group by prev.id, prev.performed_on;
$$;

revoke execute on function public.exercise_bests(uuid[], uuid) from public, anon;
revoke execute on function public.previous_session_totals(uuid, uuid) from public, anon;
grant execute on function public.exercise_bests(uuid[], uuid) to authenticated;
grant execute on function public.previous_session_totals(uuid, uuid) to authenticated;

commit;
