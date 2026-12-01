-- =====================================================================
-- Gym Tracker · Migración 0004: nuevos rangos de reps en aislamiento
-- Ejecutar una vez en Supabase → SQL Editor (después de 0003).
--
-- Pasan a [[10,12],[8,10],[6,8]] (S1 10–12, S2 8–10, S3 6–8):
--   katana, extensión de tríceps en polea, curl inclinado/bayesiano,
--   curl predicador, curl martillo, aperturas en máquina y remo T.
-- NO cambian: elevaciones laterales [[12,15],[10,12],[8,10]] y los básicos.
-- Se buscan por nombre exacto (los del seed). Si alguno no aparece en la
-- lista final con los rangos nuevos, es que lo renombraste en la app.
-- =====================================================================
do $$
declare
  n int;
begin
  update public.exercises
     set rep_ranges = '[[10,12],[8,10],[6,8]]'::jsonb
   where name in (
     'Extensión de tríceps unilateral tras nuca en polea (katana)',
     'Extensión de tríceps unilateral en polea',
     'Curl inclinado con mancuernas o curl bayesiano en polea',
     'Curl predicador en máquina',
     'Curl martillo en polea baja con cuerda',
     'Aperturas en máquina',
     'Remo T con codos abiertos'
   );
  get diagnostics n = row_count;
  raise notice 'Ejercicios actualizados: % (deberían ser 7)', n;
end $$;

-- Comprobación: todos los ejercicios con su tipo y rangos.
select name, category, rep_ranges
  from public.exercises
 order by category, name;
