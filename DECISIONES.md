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
