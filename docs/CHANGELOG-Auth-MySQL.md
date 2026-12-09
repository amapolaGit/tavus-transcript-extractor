# Cambios: autenticacion y persistencia en MySQL

Resumen de la implementacion realizada sobre `tavus-transcript-extractor`.
Este documento sirve como respaldo de decisiones, archivos y pasos de adopcion.

## 1. Objetivo

1. Login sencillo con **email y contraseña**.
2. Guardar **todo lo extraido de Tavus en MySQL**.
3. Sincronizar **solo conversaciones nuevas o actualizadas**.
4. Dejar lista la guia de despliegue en **Google Cloud Run**.

## 2. Arquitectura resultante

```text
Navegador
   │  login (email + contraseña)
   ▼
Backend Express ──► MySQL (usuarios, conversaciones, turnos, percepcion, sync runs)
   │
   ├──► Tavus API (solo lectura, descubrimiento + detalle de novedades)
   ├──► Google Sheets (solo lectura, datos de clientes)
   └──► Gemini (traduccion de percepcion bajo demanda)
```

- El token de sesion es un **JWT firmado**; se guarda en `localStorage` del
  navegador y se envia como `Authorization: Bearer ...`.
- La API Key de Tavus sigue **solo en memoria** del backend (no se guarda en
  MySQL ni se devuelve al navegador).
- El listado, visor, exportaciones y dashboard leen desde MySQL.
- El job de sincronizacion sigue en memoria para el progreso, pero cada
  conversacion se persiste al terminar su consulta y `sync_runs` conserva el
  ultimo estado tras reinicios.

## 3. Archivos nuevos

### Backend

| Archivo | Funcion |
| --- | --- |
| `backend/src/db.ts` | Pool MySQL, creacion automatica del esquema y cierre ordenado. |
| `backend/src/auth.ts` | bcrypt, JWT, validaciones, middleware `requireAuth`, creacion del admin inicial. |
| `backend/src/repositories/usersRepository.ts` | Consultas y escritura de usuarios. |
| `backend/src/repositories/conversationsRepository.ts` | Persistencia y lectura de conversaciones, turnos, percepcion, estadisticas y `sync_runs`. |
| `backend/src/syncService.ts` | Sesion de servidor y arranque de sincronizaciones automaticas/programadas. |
| `backend/src/scripts/seedUser.ts` | CLI para crear/actualizar usuarios. |

### Documentacion y despliegue

| Archivo | Funcion |
| --- | --- |
| `docs/MySQL.md` | Esquema, sincronizacion incremental, instalacion local, usuarios, respaldos. |
| `docs/Deployment-Cloud-Run.md` | Guia paso a paso de Cloud SQL, Secret Manager, Cloud Run y Cloud Scheduler. |
| `docs/CHANGELOG-Auth-MySQL.md` | Este documento. |
| `Dockerfile` | Build multi-etapa (backend + frontend) para Cloud Run. |
| `.dockerignore` / `.gcloudignore` | Excluyen secretos, dependencias y artefactos. |
| `deploy/gcp/DEPLOY-CONSOLE.md` | Guia paso a paso desde la consola de GCP, con Cloud SQL, secretos, Cloud Run, IP estatica y dominio. |
| `deploy/gcp/cloudbuild.yaml` | Construye y sube la imagen a Artifact Registry. |
| `deploy/gcp/env.example` | Plantilla de variables de entorno para Cloud Run. |
| `deploy/gcp/README.md` | Indice de los archivos de despliegue. |

### Frontend

| Archivo | Funcion |
| --- | --- |
| `frontend/src/components/LoginScreen.tsx` | Pantalla de inicio de sesion. |
| `frontend/src/components/UsersView.tsx` | Gestion de usuarios, roles y estados para administradores. |
| `frontend/src/components/ChangePasswordModal.tsx` | Cambio de contraseña propio. |

## 4. Archivos modificados

| Archivo | Cambio |
| --- | --- |
| `backend/src/config.ts` | Variables de MySQL, autenticacion, admin inicial y token de Scheduler. |
| `backend/src/index.ts` | Inicializa MySQL antes de escuchar, crea admin, CORS con `Authorization`, temporizadores de sincronizacion automatica y cierre del pool. |
| `backend/src/routes.ts` | Rutas de login, `me`, logout, cambio de contraseña, sincronizacion programada; protege la API y lee desde MySQL. |
| `backend/src/jobService.ts` | Descubrimiento + decision incremental + persistencia transaccional + historial `sync_runs` + estado por PAL. |
| `backend/src/types.ts` | Metricas nuevas del job (`queued`, `skipped`, nuevas/actualizadas). |
| `backend/src/googleSheets.ts` | Soporte de ADC de Cloud Run y JSON en variable de entorno. |
| `backend/package.json` | Dependencias `mysql2`, `bcryptjs`, `jsonwebtoken`; scripts de usuario. |
| `frontend/src/App.tsx` | Estado de autenticacion, restauracion de sesion, login/logout, conexion automatica con Tavus y carga del ultimo estado desde MySQL. |
| `frontend/src/api.ts` | Token Bearer, login, `me`, logout, cambio de contraseña, manejo de 401 de auth. |
| `frontend/src/types.ts` | `AuthUser`, `autoSync` y metricas nuevas. |
| `frontend/src/components/Sidebar.tsx` | Usuario conectado, logout de la app y desconexion de Tavus separadas. |
| `frontend/src/components/Dashboard.tsx` | Metricas de sincronizacion incremental. |
| `frontend/src/components/ConfigPanel.tsx` | Textos, estado de sincronizacion automatica y comportamiento de sincronizacion. |
| `frontend/src/components/ClientsView.tsx` | Indicador de orden por fecha mas reciente. |
| `.env.example`, `backend/.env.example` | Variables nuevas documentadas. |
| `README.md` | Stack, instalacion, seguridad, API y enlaces actualizados. |

## 5. Cambios en la API

### Publicas

| Metodo | Ruta | Descripcion |
| --- | --- | --- |
| `GET` | `/api/health` | Estado del servicio. |
| `POST` | `/api/auth/login` | `{ email, password }` → `{ token, expiresAt, user }`. |

### Requieren `Authorization: Bearer <token>`

| Metodo | Ruta | Descripcion |
| --- | --- | --- |
| `GET` | `/api/auth/me` | Usuario del token. |
| `POST` | `/api/auth/logout` | Cierra la sesion en el cliente (JWT stateless). |
| `POST` | `/api/auth/change-password` | `{ currentPassword, newPassword }`. |
| `GET` | `/api/config` | Credenciales de servidor configuradas. |
| `POST` | `/api/session` | Valida Tavus y crea sesion. |
| `GET`/`DELETE` | `/api/session` | Consulta o cierra la sesion de Tavus. |
| `POST` | `/api/session/extract` | Inicia sincronizacion incremental. |
| `GET` | `/api/session/job` | Estado del job actual o del ultimo guardado. |
| `POST` | `/api/session/job/retry` | Reintenta conversaciones en `error`. |
| `GET` | `/api/session/conversations` | Listado desde MySQL. |
| `GET` | `/api/session/conversations/:id` | Detalle y turnos desde MySQL. |
| `POST` | `/api/session/conversations/:id/perception/translate` | Traduce y **persiste** la traduccion. |
| `GET` | `/api/session/export/excel` | XLSX desde MySQL. |
| `GET` | `/api/session/export/csv` | CSV desde MySQL. |
| `GET` | `/api/session/conversations/:id/txt` | TXT individual. |
| `GET` | `/api/sheets/*` | Google Sheets (solo lectura). |

### Sincronizacion programada

| Metodo | Ruta | Proteccion |
| --- | --- | --- |
| `POST` | `/api/sync/run` | Header `x-sync-token` = `SYNC_SCHEDULER_TOKEN`. |
| `GET` | `/api/sync/status` | Header `x-sync-token`. |

## 6. Decisiones tecnicas

- **Sin ORM**: `mysql2` + SQL explicito. Menos dependencias y control total del
  esquema y de las consultas.
- **bcryptjs** en lugar de bcrypt nativo: evita compilacion nativa en Cloud Run.
- **JWT stateless** para el login: simple y suficiente. El logout descarta el
  token en el cliente; para revocacion inmediata se puede rotar el secreto.
- **Persistencia transaccional por conversacion**: si falla una, las demas
  siguen; turnos y percepcion nunca quedan a medias.
- **No se actualiza `tavus_updated_at` antes de guardar**: si el proceso se
  interrumpe, la conversacion se vuelve a detectar como nueva/actualizada.
- **Bloqueo por PAL en memoria** + `max-instances=1` recomendado: evita dos
  sincronizaciones simultaneas del mismo PAL.
- **Traduccion de percepcion persistida**: al reabrir una conversacion ya no se
  vuelve a llamar a Gemini.
- **ADC para Google Sheets en Cloud Run**: la hoja se comparte con la cuenta de
  servicio del servicio, sin subir JSON a la imagen.

## 7. Pasos de adopcion

1. Crear la base de datos MySQL y el usuario (ver `docs/MySQL.md`).
2. Copiar `backend/.env.example` a `backend/.env` y completar MySQL, auth y
   Tavus.
3. `npm install`
4. `npm run dev`
5. Iniciar sesion con `ADMIN_EMAIL` / `ADMIN_PASSWORD`.
6. Conectar Tavus y pulsar **Iniciar sincronizacion**.
7. Para desplegar, seguir `docs/Deployment-Cloud-Run.md`.

## 8. Verificacion realizada

- `npm --workspace backend run typecheck` → sin errores.
- `npm --workspace frontend run typecheck` → sin errores.
- `npm run build` (backend + frontend) → correcto.
- **Base de datos real:** se levanto una instancia limpia de MariaDB 10.4
  (compatible con MySQL, incluida en XAMPP) en un puerto y directorio temporales
  y se valido:
  - creacion automatica de todas las tablas,
  - login, `me`, cambio de contraseña y rutas protegidas,
  - persistencia y lectura de conversaciones, turnos, percepcion y traduccion,
  - exportaciones CSV, XLSX y TXT desde MySQL,
  - `sync_runs` y estado del ultimo proceso tras reconectar.
- **Sincronizacion incremental:** con un stub local de Tavus se comprobo:
  primera corrida `2 nuevas / 0 omitidas`; segunda `0 nuevas / 2 omitidas` sin
  llamadas de detalle; tras avanzar `updated_at`, `2 actualizadas` con el
  transcript actualizado en MySQL; cuarta `0 nuevas / 2 omitidas`.
- **Cloud Scheduler:** `/api/sync/run` respondio correctamente con token valido,
  rechazo token invalido con 401 y `/api/sync/status` devolvio el estado.
- **Sincronizacion automatica:** con una base limpia y un stub de Tavus se
  verifico que, 5 segundos despues de arrancar, el backend crea un `sync_run`
  con `triggered_by='auto'`, descubre 1 conversacion, guarda 2 turnos y deja
  `available=1`; `GET /api/session/job` devuelve ese job para una sesion nueva.
- **Orden de clientes:** se probo `sortRowsByDateDesc` con fechas
  `aaaa-mm-dd` y `dd/mm/aaaa`; el resultado queda de mas reciente a mas antiguo y
  las filas sin fecha van al final.
- **Tavus real:** se valido la conexion real con las credenciales del servidor.
  No se ejecuto la sincronizacion masiva para no consumir cuota.
- **Zona horaria:** se forzo `time_zone = '+00:00'` en cada conexion y
  `UTC_TIMESTAMP(3)` en las escrituras SQL para que MySQL/MariaDB no desplacen
  las fechas cuando el servidor no esta en UTC.

## 9. Actualizacion: sincronizacion automatica y orden de clientes

### Sincronizacion automatica

- El backend arranca una sincronizacion **5 segundos despues de iniciar**
  (`AUTO_SYNC_ON_START=true`) si hay `TAVUS_API_KEY` y `TAVUS_PAL_ID`.
- Repite cada `AUTO_SYNC_INTERVAL_MINUTES` minutos (`30` por defecto; `0` deja
  solo la corrida inicial).
- Se puede desactivar con `AUTO_SYNC_ENABLED=false`.
- Usa la misma sesion de servidor que Cloud Scheduler (`scheduler-<pal>`), por lo
  que los bloqueos por PAL evitan solapamientos.
- `GET /api/session/job` ahora tambien devuelve el estado de una sincronizacion
  automatica en curso para el mismo PAL, aunque el usuario tenga otra sesion.
- **Conexion automatica en la UI:** despues del login, si el servidor tiene
  credenciales, el frontend llama a `POST /api/session` con `useDefaults: true`
  sin que el usuario pulse nada.

### Base de clientes por fecha

- `googleSheetsService.getTable` ordena las filas por la columna de fecha mas
  reciente antes de paginar, buscar o exportar.
- Detecta `Fecha y hora`, `Fecha`, `Fecha de envio`, `Fecha registro`,
  `Created at` y `Date`.
- Soporta `aaaa-mm-dd`, `dd/mm/aaaa` y formatos interpretables por `Date.parse`.
- La UI muestra la insignia **Mas recientes primero** y una flecha en la columna
  de fecha. El CSV tambien se exporta ordenado.

### Variables nuevas

| Variable | Default | Descripcion |
| --- | --- | --- |
| `AUTO_SYNC_ENABLED` | `true` | Activa la sincronizacion automatica del servidor |
| `AUTO_SYNC_INTERVAL_MINUTES` | `30` | Intervalo entre sincronizaciones (`0` = solo al iniciar) |
| `AUTO_SYNC_ON_START` | `true` | Sincroniza al arrancar el backend |

> En Cloud Run con `min-instances=0` los temporizadores internos no son fiables
> porque la instancia se apaga. En ese caso usa Cloud Scheduler con
> `SYNC_SCHEDULER_TOKEN` y desactiva `AUTO_SYNC_ENABLED`.

## 10. Roles reales: administrador y usuario

Se implementaron dos roles con diferencias visibles y efectivas:

| Accion | Administrador | Usuario |
| --- | --- | --- |
| Ver/exportar/traducir | Si | Si |
| Cambiar su propia contraseña | Si | Si |
| Conectar Tavus manualmente | Si | No |
| Sincronizar/reintentar | Si | No |
| Desconectar Tavus desde la interfaz | Si | No |
| Gestionar usuarios y roles | Si | No |
| Restablecer contraseñas de otros | Si | No |

### Backend

- `requireAuth` ahora consulta MySQL en cada solicitud y aplica el rol y el
  estado `is_active` actuales, no solo lo que diga el JWT.
- Nuevo middleware `requireAdmin`.
- Rutas exclusivas de administrador:
  - `POST /api/session/extract`
  - `POST /api/session/job/retry`
  - `POST /api/session` con credenciales manuales
  - `GET/POST/PATCH /api/admin/users...`
- Rutas nuevas:
  - `GET /api/admin/users`
  - `POST /api/admin/users`
  - `PATCH /api/admin/users/:id`
  - `POST /api/admin/users/:id/reset-password`
- Guardas:
  - no desactivarse a uno mismo,
  - no quitarse el rol de administrador,
  - no dejar la aplicacion sin administradores activos.
- `POST /api/auth/change-password` sigue disponible para cualquier usuario y
  ahora devuelve `INVALID_CURRENT_PASSWORD` (400) si la contraseña actual falla,
  sin cerrar la sesion.

### Frontend

- Nueva vista **Usuarios** visible solo para administradores.
- Insignia de rol en el panel lateral.
- Modal **Cambiar mi contraseña** para todos los usuarios.
- Para usuarios normales se ocultan:
  - conexion manual y desconexion de Tavus,
  - iniciar/reintentar sincronizaciones,
  - la vista de usuarios.
- Los usuarios conservan acceso a conversaciones, percepcion, clientes,
  exportaciones y traduccion.

### Verificacion

Con una base limpia y un stub de Tavus se comprobo:

- administrador: login, creacion de usuario, listado, activacion/desactivacion,
  reset de contraseña y sincronizacion;
- usuario: login, sesion con credenciales del servidor, lectura de
  conversaciones y exportacion CSV;
- usuario: `403` en `/admin/users`, sesion manual, extraccion y reintento;
- usuario desactivado: su token existente recibe `401` y no puede volver a
  iniciar sesion;
- administrador: `400` al intentar quitarse el rol o desactivarse;
- cambio de contraseña propio y restablecimiento por administrador.

## 11. Despliegue desde consola e IP estatica

- Se agrego `deploy/gcp/DEPLOY-CONSOLE.md` con el flujo completo en la consola:
  APIs, Cloud SQL, base/usuario, Secret Manager, cuenta de servicio, Artifact
  Registry, Cloud Run, variables/secretos, CPU y escalado.
- Se documenta como asignar una **IP estatica** con un Application Load Balancer
  global y un **serverless NEG**, certificado administrado por Google y registro
  DNS tipo A.
- Se documenta el error `caching_sha2_password`: en Cloud Run se usa
  `DB_SOCKET_PATH`; en local se usa Cloud SQL Auth Proxy. No se recomienda
  conectar el backend a la IP publica sin TLS.
- `deploy/gcp/cloudbuild.yaml` permite construir la imagen con:
  `gcloud builds submit --config deploy/gcp/cloudbuild.yaml --substitutions=... .`
- El backend ahora escucha explicitamente en `0.0.0.0:PORT` y registra
  diagnostico de arranque (`[startup]`) con puerto, host, destino de MySQL,
  presencia de `AUTH_JWT_SECRET` y ruta del frontend compilado.
- Si MySQL falla al iniciar, el mensaje indica que en Cloud Run se debe usar
  `DB_SOCKET_PATH` y conectar la instancia, en lugar de `DB_HOST` con IP publica.

## 12. Pendientes recomendados

- Anadir una pantalla de administracion de usuarios (hoy se usa el CLI).
- Anadir rate limit distribuido si se escala a varias instancias.
- Mover la sincronizacion larga a un Cloud Run Job si el volumen crece mucho.
- Anadir tests automatizados del repositorio con una base MySQL de prueba.
