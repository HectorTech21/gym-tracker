-- =====================================================================
-- Gym Tracker · Seed de la rutina inicial
-- 1. Ejecuta antes las migraciones de supabase/migrations/ (0001, 0002…)
-- 2. Crea tu usuario (Authentication → Users → Add user)
-- 3. Cambia el email de abajo por el tuyo y ejecuta este script en el SQL Editor
-- Es seguro ejecutarlo dos veces: si ya tienes rutinas, no hace nada.
-- =====================================================================
do $$
declare
  v_email text := 'TU_EMAIL@ejemplo.com';   -- ← cambia esto
  v_uid   uuid;
  r_a     uuid;
  r_b     uuid;
  e       record;
  ex      jsonb;
  ids     jsonb := '{}'::jsonb;
  pos     int;
begin
  select id into v_uid from auth.users where lower(email) = lower(v_email);
  if v_uid is null then
    raise exception 'No existe ningún usuario con el email %. Créalo primero en Authentication → Users.', v_email;
  end if;

  if exists (select 1 from public.routines where user_id = v_uid) then
    raise notice 'Este usuario ya tiene rutinas; no se hace nada.';
    return;
  end if;

  insert into public.user_settings (user_id) values (v_uid) on conflict (user_id) do nothing;

  -- Ejercicios -------------------------------------------------------------
  -- key, nombre, músculo, categoría, carga, incremento, rangos de reps por serie, notas
  for ex in select * from jsonb_array_elements($j$[
    ["press_inclinado", "Press inclinado en máquina de discos", "pecho", "compound", "per_side", 2.5, [[10,12],[6,8],[4,6]], null],
    ["press_plano", "Press banca plano en máquina de discos", "pecho", "compound", "per_side", 2.5, [[10,12],[6,8],[4,6]], null],
    ["aperturas", "Aperturas en máquina", "pecho", "isolation", "total", 2.5, [[12,15],[10,12],[8,10]], null],
    ["jalon", "Jalón al pecho agarre abierto", "dorsal", "compound", "total", 7, [[10,12],[6,8],[4,6]], "Salto de la pila: 52 → 59 → 66"],
    ["remo_bajo", "Remo bajo en polea agarre cerrado", "dorsal", "compound", "total", 7, [[10,12],[6,8],[4,6]], "Salto de la pila: 52 → 59 → 66"],
    ["remo_t", "Remo T con codos abiertos", "espalda_alta", "isolation", "total", 2.5, [[12,15],[10,12],[8,10]], null],
    ["face_pull", "Face pull o pájaros en contractora", "deltoides_posterior", "isolation", "total", 2.5, [[12,15],[10,12],[8,10]], null],
    ["laterales", "Elevaciones laterales en máquina", "deltoides_lateral", "isolation", "total", 2.5, [[12,15],[10,12],[8,10]], null],
    ["katana", "Extensión de tríceps unilateral tras nuca en polea (katana)", "triceps", "isolation", "total", 2.5, [[12,15],[10,12],[8,10]], null],
    ["ext_triceps", "Extensión de tríceps unilateral en polea", "triceps", "isolation", "total", 2.5, [[12,15],[10,12],[8,10]], null],
    ["curl_inclinado", "Curl inclinado con mancuernas o curl bayesiano en polea", "biceps", "isolation", "total", 2, [[12,15],[10,12],[8,10]], null],
    ["curl_predicador", "Curl predicador en máquina", "biceps", "isolation", "total", 2.5, [[12,15],[10,12],[8,10]], null],
    ["curl_martillo", "Curl martillo en polea baja con cuerda", "braquial", "isolation", "total", 2.5, [[12,15],[10,12],[8,10]], null],
    ["press_militar", "Press militar en máquina de discos", "deltoides_anterior", "compound", "per_side", 2.5, [[10,12],[6,8],[4,6]], null]
  ]$j$::jsonb)
  loop
    insert into public.exercises
      (user_id, name, primary_muscle_id, category, load_type, weight_increment, rep_ranges, notes)
    values (
      v_uid,
      ex->>1,
      (select id from public.muscles where slug = ex->>2),
      (ex->>3)::public.exercise_category,
      (ex->>4)::public.load_type,
      (ex->>5)::numeric,
      ex->6,
      ex->>7
    )
    returning id into e;
    ids := ids || jsonb_build_object(ex->>0, e.id);
  end loop;

  -- Rutinas ----------------------------------------------------------------
  insert into public.routines (user_id, name, description, weekdays, position)
  values (v_uid, 'Día A', 'Pecho, espalda y hombro', '{1,4}', 0)
  returning id into r_a;

  insert into public.routines (user_id, name, description, weekdays, position)
  values (v_uid, 'Día B', 'Brazo y hombro', '{2,5}', 1)
  returning id into r_b;

  -- key, series de trabajo, última en dropset, notas
  pos := 0;
  for ex in select * from jsonb_array_elements($j$[
    ["press_inclinado", 3, false, null],
    ["press_plano", 3, false, null],
    ["aperturas", 3, false, null],
    ["jalon", 3, false, null],
    ["remo_bajo", 3, false, null],
    ["remo_t", 3, false, null],
    ["face_pull", 3, false, null],
    ["laterales", 3, false, null]
  ]$j$::jsonb)
  loop
    insert into public.routine_exercises
      (user_id, routine_id, exercise_id, position, working_sets, last_set_dropset, notes)
    values (v_uid, r_a, (ids->>(ex->>0))::uuid, pos,
            (ex->>1)::smallint, (ex->>2)::boolean, ex->>3);
    pos := pos + 1;
  end loop;

  pos := 0;
  for ex in select * from jsonb_array_elements($j$[
    ["katana", 3, false, null],
    ["ext_triceps", 3, false, null],
    ["curl_inclinado", 3, false, null],
    ["curl_predicador", 3, false, null],
    ["curl_martillo", 3, false, null],
    ["press_militar", 3, false, null],
    ["laterales", 4, true, "Última serie en dropset"]
  ]$j$::jsonb)
  loop
    insert into public.routine_exercises
      (user_id, routine_id, exercise_id, position, working_sets, last_set_dropset, notes)
    values (v_uid, r_b, (ids->>(ex->>0))::uuid, pos,
            (ex->>1)::smallint, (ex->>2)::boolean, ex->>3);
    pos := pos + 1;
  end loop;

  raise notice 'Rutina cargada: 14 ejercicios, Día A (lun/jue) y Día B (mar/vie).';
end $$;
