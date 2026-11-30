-- =====================================================================
-- Gym Tracker · Reparar tildes corrompidas (UTF-8 leído como MacRoman)
-- Ejemplo: "m√°quina" → "máquina", "Jal√≥n" → "Jalón", "52 ‚Üí 59" → "52 → 59".
-- Recorre TODAS las columnas de texto de las tablas de public y solo toca
-- las filas que contienen secuencias corruptas. Es seguro ejecutarlo dos veces.
-- Ejecutar en Supabase → SQL Editor, de una vez (usa una función temporal).
-- =====================================================================
begin;

create or replace function pg_temp.fix_mojibake(t text)
returns text
language plpgsql
immutable
as $fn$
declare
  pair text[];
begin
  if t is null then
    return null;
  end if;
  -- [secuencia corrupta, carácter correcto]
  foreach pair slice 1 in array array[
      ['¬†', ' '],
      ['¬°', '¡'],
      ['¬¢', '¢'],
      ['¬£', '£'],
      ['¬§', '¤'],
      ['¬•', '¥'],
      ['¬¶', '¦'],
      ['¬ß', '§'],
      ['¬®', '¨'],
      ['¬©', '©'],
      ['¬™', 'ª'],
      ['¬´', '«'],
      ['¬¨', '¬'],
      ['¬≠', '­'],
      ['¬Æ', '®'],
      ['¬Ø', '¯'],
      ['¬∞', '°'],
      ['¬±', '±'],
      ['¬≤', '²'],
      ['¬≥', '³'],
      ['¬¥', '´'],
      ['¬µ', 'µ'],
      ['¬∂', '¶'],
      ['¬∑', '·'],
      ['¬∏', '¸'],
      ['¬π', '¹'],
      ['¬∫', 'º'],
      ['¬ª', '»'],
      ['¬º', '¼'],
      ['¬Ω', '½'],
      ['¬æ', '¾'],
      ['¬ø', '¿'],
      ['√Ä', 'À'],
      ['√Å', 'Á'],
      ['√Ç', 'Â'],
      ['√É', 'Ã'],
      ['√Ñ', 'Ä'],
      ['√Ö', 'Å'],
      ['√Ü', 'Æ'],
      ['√á', 'Ç'],
      ['√à', 'È'],
      ['√â', 'É'],
      ['√ä', 'Ê'],
      ['√ã', 'Ë'],
      ['√å', 'Ì'],
      ['√ç', 'Í'],
      ['√é', 'Î'],
      ['√è', 'Ï'],
      ['√ê', 'Ð'],
      ['√ë', 'Ñ'],
      ['√í', 'Ò'],
      ['√ì', 'Ó'],
      ['√î', 'Ô'],
      ['√ï', 'Õ'],
      ['√ñ', 'Ö'],
      ['√ó', '×'],
      ['√ò', 'Ø'],
      ['√ô', 'Ù'],
      ['√ö', 'Ú'],
      ['√õ', 'Û'],
      ['√ú', 'Ü'],
      ['√ù', 'Ý'],
      ['√û', 'Þ'],
      ['√ü', 'ß'],
      ['√†', 'à'],
      ['√°', 'á'],
      ['√¢', 'â'],
      ['√£', 'ã'],
      ['√§', 'ä'],
      ['√•', 'å'],
      ['√¶', 'æ'],
      ['√ß', 'ç'],
      ['√®', 'è'],
      ['√©', 'é'],
      ['√™', 'ê'],
      ['√´', 'ë'],
      ['√¨', 'ì'],
      ['√≠', 'í'],
      ['√Æ', 'î'],
      ['√Ø', 'ï'],
      ['√∞', 'ð'],
      ['√±', 'ñ'],
      ['√≤', 'ò'],
      ['√≥', 'ó'],
      ['√¥', 'ô'],
      ['√µ', 'õ'],
      ['√∂', 'ö'],
      ['√∑', '÷'],
      ['√∏', 'ø'],
      ['√π', 'ù'],
      ['√∫', 'ú'],
      ['√ª', 'û'],
      ['√º', 'ü'],
      ['√Ω', 'ý'],
      ['√æ', 'þ'],
      ['√ø', 'ÿ'],
      ['‚Äú', '“'],
      ['‚Äù', '”'],
      ['‚Äò', '‘'],
      ['‚Äô', '’'],
      ['‚Äì', '–'],
      ['‚Äî', '—'],
      ['‚Ä¶', '…'],
      ['‚Ä¢', '•'],
      ['‚Üí', '→'],
      ['‚Üê', '←'],
      ['‚Ç¨', '€'],
      ['¬∑', '·']
  ] loop
    t := replace(t, pair[1], pair[2]);
  end loop;
  return t;
end
$fn$;

do $$
declare
  col record;
  n   bigint;
  total bigint := 0;
begin
  for col in
    select c.table_name, c.column_name
      from information_schema.columns c
      join information_schema.tables t
        on t.table_schema = c.table_schema and t.table_name = c.table_name
     where c.table_schema = 'public'
       and t.table_type = 'BASE TABLE'
       and c.data_type in ('text', 'character varying', 'character')
       and c.is_generated = 'NEVER'
     order by c.table_name, c.column_name
  loop
    execute format(
      'update public.%I set %I = pg_temp.fix_mojibake(%I) where %I is distinct from pg_temp.fix_mojibake(%I)',
      col.table_name, col.column_name, col.column_name, col.column_name, col.column_name
    );
    get diagnostics n = row_count;
    if n > 0 then
      raise notice '%.%: % filas corregidas', col.table_name, col.column_name, n;
      total := total + n;
    end if;
  end loop;
  raise notice 'Total: % valores corregidos', total;
end
$$;

commit;

-- Comprobación: debería devolver los nombres ya con tildes correctas.
select 'muscles' as tabla, name as texto from public.muscles where name ~ '[^ -~]' or muscle_group ~ '[^ -~]'
union all select 'exercises', name from public.exercises where name ~ '[^ -~]' or notes ~ '[^ -~]'
union all select 'routines', name from public.routines
union all select 'routine_exercises', notes from public.routine_exercises where notes is not null
order by 1, 2;
