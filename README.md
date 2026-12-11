# SismoAlert EA

**Sistema web y PWA para la coordinación y trazabilidad de la respuesta logística multiagencia ante sismos en el distrito de El Agustino, Lima.**

Prototipo funcional del proyecto de Taller de Proyectos 2 (Universidad Continental).
Equipo: Keicy Carla Carhuas Huayhua · Julio César Guillermo Colca.

> Todos los datos son ficticios. **Evaluación Final:** la app se conecta a una base de datos real en **Supabase** (PostgreSQL + Auth + Realtime) cuando el despliegue define `VITE_SUPABASE_URL` y `VITE_SUPABASE_ANON_KEY`. Sin esas variables funciona en modo local (simula el servidor con `localStorage`), como el prototipo del PA3. La cola del celular sin señal sigue en IndexedDB en ambos modos.

## Base de datos en Supabase

| Archivo | Para qué sirve |
|---|---|
| `supabase/migrations/20261210000000_sismoalert.sql` | Tablas (3FN), CHECK, triggers, funciones de dominio y seguridad por rol (Row Level Security). Se ejecuta una vez en el SQL Editor. |
| `supabase/seed.sql` | Crea las 10 cuentas de demostración en Supabase Auth (contraseña `Sismo2026!`), sus perfiles y rol, y la función `reiniciar_demo()`. Se genera con `npm run seed`. |
| `supabase/tests/pruebas_bd.sql` | 27 pruebas de caja blanca y de seguridad (RNF) que se ejecutan y se deshacen. |
| `src/data/supabase.ts` | Conexión de la app: inicio de sesión, descarga, envío de cambios y tiempo real. |

1. Cree un proyecto en [supabase.com](https://supabase.com) (plan gratuito).
2. **SQL Editor → New query**: pegue y ejecute la migración; luego `supabase/seed.sql`.
3. **Project Settings → API**: copie *Project URL* y la clave pública *anon*.
4. Cloudflare Pages → su proyecto → **Settings → Variables and Secrets**: cree `VITE_SUPABASE_URL` y `VITE_SUPABASE_ANON_KEY` y vuelva a desplegar.
5. Al iniciar sesión, la barra superior muestra **En línea · Supabase · sincronizado hh:mm:ss**.

`npm run test:db` ejecuta las pruebas de la base en un PostgreSQL local (variable `PGURL`); GitHub Actions lo hace en cada push (job `base-de-datos`).

## Cuentas de demostración (contraseña `Sismo2026!`)

| Cuenta | Rol | Qué puede hacer |
|---|---|---|
| coordinador@sismoalert.pe | Coordinadora de emergencias | Reportes, clasificación, asignación, tareas, mapa, historial |
| almacen@sismoalert.pe | Responsable de almacén | Inventario y movimientos |
| bomberos@sismoalert.pe · salud@sismoalert.pe | Representante de institución | Actualizar el estado de sus tareas |
| campo@sismoalert.pe | Brigadista (PWA) | Reportar y actualizar tareas **sin conexión** |
| admin@sismoalert.pe | Administrador | Todo, incluidos usuarios e instituciones |
| supervisor@sismoalert.pe · consulta@sismoalert.pe | Solo lectura | Consultar |

## Pantallas e historias de usuario

| Pantalla | HU |
|---|---|
| Inicio de sesión · Usuarios y roles | HU13 |
| Reportes y solicitudes | HU01, HU02, HU03 |
| Inventario | HU04, HU05 |
| Asignación de recursos | HU06 |
| Instituciones | HU07 |
| Coordinación multiagencia | HU08, HU09 |
| Mapa y trazabilidad | HU10, HU09 |
| App de campo (PWA, sin conexión) | HU11, HU12 |
| Rendimiento y accesibilidad | HU14, HU15 |

## Publicar en Cloudflare Pages (gratis)

1. Sube **todo** este repositorio a GitHub (ver abajo).
2. En Cloudflare: **Workers & Pages → Create → Pages → Connect to Git** y elige el repositorio.
3. Configuración de compilación:
   - Framework preset: **Vite**
   - Build command: `npm run build`
   - Build output directory: `dist`
   - Variable de entorno: `NODE_VERSION` = `22`
4. **Save and Deploy.** En 1–2 minutos tendrás la URL `https://<proyecto>.pages.dev`.
5. Cada `git push` a `main` vuelve a publicar automáticamente; otras ramas generan vistas previas.

### Subir a GitHub desde la computadora

```bash
cd sismoalert-ea
git init
git add .
git commit -m "Prototipo SismoAlert EA"
git branch -M main
git remote add origin https://github.com/keicy-20/sismoalert-ea.git
git push -u origin main
```

También puedes crear el repositorio vacío en github.com y usar **Add file → Upload files** arrastrando el contenido de la carpeta (sin `node_modules`).

## Comandos locales

```bash
npm ci               # instala exactamente las versiones de package-lock.json
npm run dev          # http://localhost:5173
npm run typecheck    # TypeScript en modo estricto
npm test             # 34 pruebas unitarias + cobertura (Vitest) → reports/cobertura
npm run build        # versión de producción en dist/
npx playwright install chromium
npm run test:e2e     # 16 pruebas: 14 de aceptación + 2 de calidad (Playwright + axe-core)
```

## Estructura

- `src/domain` — reglas de negocio puras y probadas: validaciones, duplicados ≤ 100 m, stock nunca negativo, máquina de estados, sincronización idempotente por UUID, indicadores.
- `src/data` — datos de demostración, "API" del prototipo (equivale a los servicios REST), IndexedDB y sincronizador.
- `src/ui`, `src/pages` — interfaz en React (12 pantallas web + app de campo).
- `tests/e2e` — pruebas de aceptación de HU01, HU02, HU06, HU13 (PA3, Ítem 10), de la PWA sin conexión (HU11, HU12) y de calidad (CAL-01 accesibilidad con axe-core, CAL-02 rendimiento).
- `reports/` — evidencias: una captura por escenario (`evidencias/HU01-E01.png`…), reporte HTML de Playwright, mediciones (`medidas.jsonl`, `metricas.json`), auditoría de accesibilidad antes/después y salida de Vitest. GitHub Actions las vuelve a generar en cada push (artefacto «reportes»).
- `scripts/` — scripts de medición de métricas (PA3, Ítem 11) y de auditoría de accesibilidad.
- `docs/capturas` — capturas de las interfaces usadas en el informe (PA3, Ítem 9).
- `database/esquema.sql` — modelo lógico en MySQL 8.4 (PA2, Ítem 5.1).
- `public/sw.js`, `public/manifest.webmanifest` — PWA instalable que abre sin conexión.

## Probar el modo sin conexión

Ingresa como `campo@sismoalert.pe`, marca **Simular trabajo sin señal** (o activa el modo avión del celular), registra un reporte y revisa la pestaña **Pendientes**. Al desmarcar la casilla (o recuperar la señal) el registro se sincroniza solo y recibe su código definitivo (REP-xxxx).
