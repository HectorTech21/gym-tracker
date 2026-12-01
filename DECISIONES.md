# Decisiones tomadas sin consultarte

Todas se cambian fácilmente. Si alguna no te encaja, dímelo.

## Entrenamiento (pirámide ascendente desde la migración 0002)
- **Metodología:** el peso sube en cada serie y las reps bajan. Cada ejercicio guarda el rango de cada serie (`rep_ranges`):
  - Básicos (press inclinado, press plano, jalón, remo bajo, press militar): 10–12, 6–8, 4–6.
  - Aislamiento: 12–15, 10–12, 8–10.
  - Los rangos se editan por ejercicio en Ajustes → Ejercicios.
- **"Básico" o "aislamiento"** (`category`) ya solo decide el descanso por defecto (2:30 o 1:30). Al cambiarlo en el formulario se ponen los rangos típicos de ese tipo.
- **Remo T** sigue como aislamiento (12–15, 10–12, 8–10) porque no está en tu lista de básicos.
- **Más series que rangos:** las de sobra usan el último rango. Las elevaciones laterales del Día B son 4 series: S1–S3 con sus rangos y la 4.ª en dropset.
- **Doble progresión por serie:** S1 se compara con la S1 de la última sesión, S2 con S2… Si llegaste al tope de su rango (o lo pasaste), sube un incremento y vuelve al mínimo de reps. Si no, mismo peso y +1 rep. Si no llegaste al mínimo, apunta al mínimo.
- **Sin historial de esa serie:** no hay sugerencia y la apuntas tú. Al abrir la hoja, el peso parte del de tu serie anterior de hoy (solo para pulsar menos +). No se muestra como sugerencia.
- **Dropset:** se compara solo con el dropset de la última sesión de ese ejercicio y se sugiere repetir peso y reps. No tiene rango, así que no hay doble progresión. Si la última vez fue el Día A (sin dropset), va sin sugerencia.
- **"La última vez"** es la última sesión en la que hiciste ese ejercicio, sea del Día A o del B (las elevaciones laterales se comparten entre los dos días).
- **Calentamientos:** la app ya no los planifica, no los muestra y no los cuenta, y la hoja de serie solo ofrece "Efectiva" y "Dropset". Si había alguno guardado de antes, **no se borra**: queda en la base de datos, oculto. El valor `warmup` sigue existiendo en la base de datos solo por esos datos antiguos.
- **Contador del entreno e historial:** cuentan series efectivas + dropsets. El texto dice "N series", no "series efectivas".
- **Incrementos del seed:** 2,5 kg en general, 7 kg en jalón y remo bajo, y 2 kg en curl con mancuernas.
- **No se puede guardar una serie con 0 kg.**
- **Entreno sin terminar de un día anterior:** Inicio lo marca como "sin terminar" y te deja cerrarlo o abrirlo. Si empiezas otro, el anterior se da por terminado y sus series se conservan. Su duración no se muestra en el historial porque no sería real.
- **Fecha del entreno:** la del móvil (hora local), no la del servidor.

## Sin cobertura
- Las series se guardan primero en el móvil y se suben solas, en orden, cuando vuelve la red. El indicador naranja muestra cuántas faltan.
- Se puede **empezar un entreno sin cobertura** si esa rutina se abrió alguna vez con conexión. Al terminar un entreno, la "última vez" se actualiza en el móvil, así que el siguiente sugiere bien aunque tampoco haya red.
- Si al abrir un entreno hay series de otro entreno aún sin subir, esas cuentan como "última vez".
- La app precarga Inicio, Entreno, Historial, Peso y Ajustes (como mucho una vez cada 6 horas) para poder abrirla sin red. Historial, Peso y Ajustes necesitan conexión para mostrar datos.
- **Solo se reintenta sola la falta de red:** la petición no llega al servidor o tarda más de 20 s. Espera 15 s, 30 s, 1 min… hasta 5 min, y también reintenta al volver la red o al abrir la app.
- **Sesión caducada (401):** renueva la sesión y reintenta una vez. Si sigue fallando, pasa a fallidos con el aviso "vuelve a iniciar sesión y pulsa Reintentar".
- **Cualquier otro error** (datos inválidos, clave foránea, permisos, error del servidor 5xx o 429) pasa a **fallidos** con el detalle de Supabase: HTTP, código de Postgres, mensaje y pista. No bloquea al resto de la cola y no se reintenta solo.
- En **Ajustes → Sincronización**:
  - Pendientes: el último error, el detalle de cada operación, "Sincronizar ahora" y "Descartar pendientes" (con confirmación).
  - Fallidos: el error de cada uno, "Reintentar" y "Descartar fallidos" (con confirmación).

## Peso corporal
- Un pesaje por día: si vuelves a pesarte el mismo día, se sobrescribe.
- El aviso de ritmo usa semanas completas (lunes a domingo): compara la última semana completa con la de dos semanas antes. También avisa si subes más de 0,5 kg/semana.
- Con el aviso de ritmo lento, la app sugiere subir unas 150–250 kcal al día. Es una orientación general, no una pauta personalizada.

## Técnicas
- **Next.js 16** (la última estable). En esta versión el *middleware* se llama `proxy.ts`. Las páginas son componentes cliente para que el shell sea estático y rápido, y el service worker pueda guardarlo.
- **Tipos de la base de datos** escritos a mano en `lib/types.ts`. Si más adelante instalas la CLI de Supabase, se pueden generar.
- **Lint:** la regla `react-hooks/set-state-in-effect` está desactivada porque marcaba como error la carga normal de datos al abrir cada pantalla.
- **Seguridad:** RLS en todas las tablas, claves foráneas compuestas `(id, user_id)` para que no se puedan mezclar datos entre usuarios y sin permisos para `anon`.

## Tanda 1: progreso, saludo, récords y resumen (migración 0003)
- **Barra de progreso:** muestra "hechas/planificadas", contando series efectivas y dropsets. Las series extra suben a la vez lo hecho y el total.
- **Saludo:**
  - Horario: 6:00–13:59 "Buenos días", 14:00–20:59 "Buenas tardes", el resto "Buenas noches".
  - El nombre se escribe en Ajustes (`user_settings.display_name`) y se guarda en el móvil para verlo sin red. No está en el código ni en el SQL.
  - Sin nombre, sale solo el saludo.
- **Frase del día:**
  - 64 frases propias en `lib/quotes.ts`.
  - Se elige por la fecha local (días desde 1970 mod 64): la misma todo el día, cambia a medianoche y no se repite hasta pasar por todas.
- **Récords:**
  - Solo series efectivas con ≥1 rep; los dropsets no cuentan.
  - Solo si el ejercicio tiene al menos una sesión anterior terminada. La primera vez nunca hay récord, y las sesiones sin terminar no cuentan.
  - Récord de peso: más peso que nunca, con cualquier número de reps.
  - Récord de 1RM: Epley `peso × (1 + reps/30)` mayor que el mejor de siempre, solo con series de **12 reps o menos**. Si no hay ningún 1RM previo con el que comparar, no hay récord de 1RM.
  - Igualar no es récord.
  - "De siempre" incluye las series anteriores del mismo entreno, así que en una pirámide ascendente pueden saltar varios récords seguidos.
  - El peso se compara tal cual se apunta (por lado o total, según el ejercicio).
- **Aviso de récord:**
  - 🔥 + confeti CSS de 1,5 s.
  - No bloquea la pantalla (`pointer-events: none`), no suena y se va solo a los 2,8 s.
  - Sin confeti si el móvil tiene "Reducir movimiento".
  - Solo al guardar una serie nueva, no al editarla.
- **Récords sin red:**
  - Las marcas históricas se guardan en el móvil en claves nuevas: `gt.bests.v1` y `gt.prevtotals.v1.<rutina>`.
  - No se ha cambiado el formato de ninguna clave existente ni de la cola.
  - Al terminar un entreno se actualizan en el móvil, así que el siguiente también acierta sin red.
  - Con red, se combina lo del servidor con lo local (máximo), por si hay entrenos terminados que aún no se han subido.
- **Kilos movidos:** peso × reps de efectivas y dropsets, ×2 en las series "por lado". Los calentamientos antiguos no cuentan.
- **Resumen:**
  - Se calcula en el móvil al pulsar "Terminar" (funciona sin red) y se guarda en `gt.summary.v1.<sesión>`.
  - Desde Historial → sesión → "Ver resumen" se usa esa copia o, si no existe, se calcula con los datos del servidor con la misma lógica.
  - Si editas o borras series de esa sesión, o la reabres, el resumen guardado se invalida y se recalcula.
  - La duración no se muestra si pasa de 5 h (entreno olvidado).
  - Se compara con la sesión **terminada** anterior de la misma rutina.
- **Si el SQL 0003 aún no está en Supabase:** el entreno funciona igual, pero sin récords ni comparación hasta ejecutarlo. Guardar Ajustes fallaría porque falta la columna del nombre.

## Rangos de aislamiento y "Marcar como terminado" (migración 0004)
- **Rangos:** katana, extensión de tríceps en polea, curl inclinado/bayesiano, curl predicador, curl martillo, aperturas en máquina y remo T pasan a S1 10–12, S2 8–10, S3 6–8.
  - Las elevaciones laterales siguen en 12–15 / 10–12 / 8–10, y los básicos no cambian.
  - **Face pull / pájaros** no estaba en la lista: se queda en 12–15 / 10–12 / 8–10.
  - Un ejercicio de aislamiento nuevo creado en la app sigue empezando con 12–15 / 10–12 / 8–10; se cambia en su ficha.
- **Marcar como terminado** (detalle de una sesión sin `ended_at` y con series):
  - Pide la hora de inicio y la de fin, sobre la fecha del entreno y en hora local.
  - Por defecto: el inicio es el guardado si es de ese día (si no, 18:00), y el fin es la hora de la última serie si es de ese día y al menos 10 min después (si no, inicio + 75 min).
  - Valida que el fin sea posterior al inicio y que no pase de 5 h.
  - Guarda `started_at` y `ended_at`, así que la sesión pasa a contar para récords y comparaciones.
  - El resumen guardado se recalcula.
- **Calendario/racha:** se añadió en la tanda 2 (ver abajo). Las sesiones marcadas como terminadas cuentan.

## Tanda 2: calendario y racha (migración 0005)
- **Qué cuenta como entreno:**
  - Sesiones con `ended_at`.
  - Sesiones con al menos una serie (efectiva o dropset), aunque no estén terminadas.
  - Sesiones con series que solo están en la cola del móvil (pendientes o rechazadas), para que un entreno sin cobertura cuente igual.
  - Una sesión vacía sin terminar no cuenta.
  - Los datos salen de la función SQL `training_sessions()`, con una copia offline en la clave nueva `gt.calendar.v1`. Las claves existentes no cambian.
- **Calendario:**
  - 53 semanas, de lunes a domingo, con scroll horizontal. En un Pro Max se ven unas 24 semanas, y se abre en la semana actual.
  - Los días futuros no se pintan y hoy lleva un borde.
- **Niveles de verde** por series del día (suma de las sesiones de ese día):
  - 1–8 series.
  - 9–15 series.
  - 16–21 series.
  - 22 o más.
  - Una sesión terminada sin series se pinta en el nivel más claro.
- **Tocar un día:**
  - Abre su sesión; si hubo dos, la de más series.
  - Si la sesión solo está en el móvil, lleva a Ajustes → Sincronización, porque su detalle aún no existe en el servidor.
  - Un día vacío no hace nada.
- **Racha por semanas:**
  - Objetivo = suma de días asignados en las rutinas activas (ahora 4), calculado a partir de ellas.
  - Una semana cuenta si tiene al menos ese número de entrenos (sesiones, no días: dos el mismo día cuentan dos).
  - La semana actual suma en cuanto cumple y no rompe la racha mientras no termine.
  - La mejor racha se calcula sobre todo el historial.
  - Sin días asignados en ninguna rutina, no hay racha y se avisa.
- **Este mes:** número de entrenos del mes natural en curso.
- **Inicio:** "🔥 N semanas seguidas · esta semana X/4", o "Racha: 0 semanas · esta semana X/4".

