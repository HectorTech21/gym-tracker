# Gym · registro de entrenamientos

PWA personal para apuntar series en el gimnasio en menos de 5 segundos. Calcula la doble progresión y lleva el seguimiento del peso corporal.

**Stack:** Next.js 16 (App Router) + TypeScript + Tailwind 4 · Supabase (Postgres + Auth + RLS) · Vercel.

## Puesta en marcha

### 1. Base de datos (Supabase → SQL Editor)
1. Pega y ejecuta, en orden, `supabase/migrations/0001_init.sql` y `supabase/migrations/0002_ascending_pyramid.sql`.
2. **Authentication → Users → Add user → Create new user**: tu email y una contraseña, con *Auto Confirm User* marcado.
3. **Authentication → Sign In / Providers**: desactiva *Allow new users to sign up*. La app es solo para ti.
4. Abre `supabase/seed.sql`, cambia `TU_EMAIL@ejemplo.com` por tu email y ejecútalo. Carga 14 ejercicios, el Día A (lunes y jueves) y el Día B (martes y viernes).

### 2. Local
```bash
npm install
npm run dev        # http://localhost:3000
npm test           # tests de la lógica de progresión y del peso
```
Las variables van en `.env.local`, que no se sube a Git. Tienes una plantilla en `.env.example`.

## Despliegue

### GitHub
1. Crea un repositorio **privado** vacío en github.com, por ejemplo `gym-tracker`, sin README.
2. En la carpeta del proyecto:
   ```bash
   git init
   git add .
   git commit -m "Gym tracker: fase 1"
   git branch -M main
   git remote add origin https://github.com/TU_USUARIO/gym-tracker.git
   git push -u origin main
   ```
3. Comprueba que `.env.local` **no** aparece en GitHub.

### Vercel
1. En vercel.com → **Add New… → Project** → importa el repo `gym-tracker`. Detecta Next.js solo.
2. En **Environment Variables**, añade las dos variables (para Production, Preview y Development):
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`
3. **Deploy**. Obtendrás una URL del tipo `https://gym-tracker-xxx.vercel.app`.
4. En Supabase → **Authentication → URL Configuration**, pon esa URL en *Site URL*.
5. Cada `git push` a `main` vuelve a desplegar automáticamente.

### iPhone
1. Abre la URL de Vercel en **Safari** (tiene que ser Safari).
2. Inicia sesión.
3. Pulsa **Compartir → Añadir a pantalla de inicio → Añadir**.
4. Abre la app desde el icono: se ejecuta a pantalla completa, sin barras de Safari.
5. La sesión dura mucho tiempo: Supabase la renueva sola mientras uses la app.

> La app instalada guarda su sesión aparte de Safari. Si borras los datos de Safari, tendrás que volver a iniciar sesión.

## Cómo funciona

### Entrenamiento
- **Inicio** detecta el día (Día A los lunes y jueves; Día B los martes y viernes) y lo abre con un toque. También puedes elegir el día a mano.
- Cada ejercicio muestra **lo de la última vez** y una fila por serie con la **sugerencia de hoy**. Con **✓** la guardas tal cual (un toque). Si tocas la fila, se abre la hoja con −/+ grandes, tipo de serie y RIR.
- Al guardar arranca el **descanso**: 2:30 en básicos y 1:30 en aislamiento. Se cambia en Ajustes, por ejercicio o por rutina.
- **Offline:** las series se guardan al instante en el móvil y se suben solas cuando hay cobertura. El indicador naranja "N pendientes" te avisa de lo que falta por subir. Puedes empezar un entreno sin red si esa rutina se abrió antes con conexión.
- **Entreno olvidado:** si no pulsaste "Terminar", al día siguiente Inicio te ofrece cerrarlo.

Las decisiones de diseño que tomé sin consultarte están en [DECISIONES.md](DECISIONES.md).

### Doble progresión (`lib/training/plan.ts`)
- **Pirámide ascendente:** sube el peso en cada serie y bajan las reps. Cada ejercicio tiene un rango por serie:
  - Básicos (press inclinado, press plano, jalón, remo bajo, press militar): S1 10–12, S2 6–8, S3 4–6.
  - Aislamiento: S1 12–15, S2 10–12, S3 8–10.
  - Elevaciones laterales del Día B: 4 series, la última en dropset.
- Cada serie se compara con **la misma serie de la última sesión**. Si llegaste al **tope de su rango**, la app sugiere **subir un incremento** y volver al mínimo de reps. Si no, **mismo peso y +1 rep**.
- Si no hay historial de esa serie, no hay sugerencia: la apuntas tú.
- La app no gestiona calentamientos: solo aparecen y cuentan las series efectivas y los dropsets.
- Incrementos del seed: 2,5 kg en general, 7 kg en jalón y remo bajo (pila 52 → 59 → 66) y 2 kg en curl con mancuernas. Rangos, incrementos y pesos de la pila se cambian en Ajustes → Ejercicios.

### Peso corporal
Medias por semana (lunes a domingo) y su variación. El **aviso** compara la media de la última semana completa con la de dos semanas antes. Si sube menos de 0,25 kg/semana, te avisa; si sube más de 0,5, también. El objetivo y los ritmos se editan en Ajustes.

### Limitaciones del iPhone
- **Safari no permite vibrar** desde una web. Al terminar el descanso suena un pitido (si el modo silencio está desactivado) y la pantalla parpadea.
- Si la app está en segundo plano o la pantalla bloqueada, iOS congela el temporizador. Al volver, ves el aviso. Durante el entreno la app pide mantener la pantalla encendida.

## Modelo de datos

| Tabla | Para qué |
|---|---|
| `muscles` | Catálogo global de músculos (solo lectura) |
| `user_settings` | Descansos por defecto, objetivo y ritmo de peso |
| `exercises` | Músculo principal, básico/aislamiento, por lado/total, incremento, pila, rango de reps de cada serie (`rep_ranges`), descanso. Se archivan, nunca se borran |
| `routines` | Día A, Día B… con los días de la semana (ISO 1–7) |
| `routine_exercises` | Orden, número de series, dropset final, descanso y nota por rutina |
| `workout_sessions` | Cada entreno (fecha local, inicio, fin) |
| `workout_sets` | Cada serie: tipo (efectiva/dropset; `warmup` solo en datos antiguos), peso, reps, RIR, `is_per_side` y `e1rm` (Epley, columna generada) |
| `body_weights` | Un pesaje por día |

**Seguridad:** RLS en todas las tablas con `user_id = auth.uid()`. Las claves foráneas compuestas `(id, user_id)` impiden enlazar datos de otro usuario aunque se conozca su id. `anon` no tiene acceso.

### Fase 2 (preparada, sin implementar)
Todo se añade sin tocar las tablas actuales:
- **Series efectivas por músculo y semana:** vista sobre `workout_sets` (`set_type`) + `exercises.primary_muscle_id` + `workout_sessions.performed_on`. Si quieres músculos secundarios, se añade una tabla `exercise_muscles(exercise_id, muscle_id, factor)`.
- **Gráficas por ejercicio:** consultas sobre `workout_sets` (peso máximo, volumen y e1RM por sesión). El volumen real de las máquinas por lado es peso × 2, gracias a `is_per_side`.
- **Récords y 1RM estimado:** `workout_sets.e1rm` ya se calcula. Falta una vista `v_exercise_prs`.
- **Fotos de progreso:** tabla `progress_photos(taken_on, storage_path, pose)` + bucket privado de Storage con políticas por carpeta `auth.uid()/…`.
- **Resumen semanal:** vista que junte sesiones, series efectivas, volumen y `v_bodyweight_weekly`, que ya existe.

## Estructura
```
app/login                 Login (email + contraseña)
app/(app)/page.tsx        Inicio
app/(app)/entreno         Entrenamiento (la sesión activa se guarda en el dispositivo)
app/(app)/historial       Lista y detalle de sesiones
app/(app)/peso            Peso corporal
app/(app)/ajustes         Ajustes, rutinas y ejercicios
components/               UI, temporizador, tarjetas de ejercicio
lib/training              Doble progresión y redondeo de pesos (+ tests)
lib/bodyweight            Medias semanales y ritmo (+ tests)
lib/outbox.ts             Cola de escrituras offline
proxy.ts                  Refresco de sesión y protección de rutas
public/sw.js              Service worker (caché de la app)
supabase/                 Migración y seed
scripts/generate-icons.mjs  Regenera los iconos
```
