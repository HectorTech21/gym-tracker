-- =====================================================================
-- Gym Tracker · Migración 0005: datos para el calendario y la racha
-- Ejecutar una vez en Supabase → SQL Editor (después de 0004).
-- No crea tablas.
--
-- Una fila por sesión que cuenta como entreno:
--   - terminada (ended_at no nulo), o
--   - con al menos una serie (aunque no esté marcada como terminada).
-- sets = series efectivas + dropsets (los calentamientos antiguos no cuentan).
-- =====================================================================
create or replace function public.training_sessions()
returns table (
  session_id   uuid,
  performed_on date,
  finished     boolean,
  sets         integer
)
language sql
stable
security invoker
set search_path = ''
as $$
  select se.id,
         se.performed_on,
         se.ended_at is not null,
         count(ws.id)::int
    from public.workout_sessions se
    left join public.workout_sets ws
      on ws.session_id = se.id and ws.set_type in ('effective', 'dropset')
   group by se.id, se.performed_on, se.ended_at
  having se.ended_at is not null or count(ws.id) > 0
   order by se.performed_on;
$$;

revoke execute on function public.training_sessions() from public, anon;
grant execute on function public.training_sessions() to authenticated;
