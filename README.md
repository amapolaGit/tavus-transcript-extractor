# Tavus Transcript Extractor

Aplicacion web con **login por email y contraseña** para descubrir las
conversaciones historicas de un PAL de Tavus y extraer sus transcripciones. Los
datos se guardan en **MySQL** y las siguientes sincronizaciones solo consultan
las conversaciones **nuevas o actualizadas**.

Incluye dashboard de progreso, visor cronologico con pestañas de
**Transcripción**, **Percepción** y **Cliente**, exportaciones a Excel, CSV y TXT,
y una pestaña de **Base de clientes** que lee Google Sheets en modo solo lectura
y cruza los datos por `ID conversacion`.

> Proyecto independiente. Solo realiza lecturas (`GET`) sobre Tavus y Google
> Sheets: no modifica, finaliza ni elimina conversaciones ni filas.

---

## 1. Stack

| Capa | Tecnologias |
| --- | --- |
| Frontend | React 19, Vite 6, TypeScript, Tailwind CSS 4, Lucide |
| Backend | Node.js 20+, Express 4, TypeScript, `fetch` nativo |
| Autenticacion | Email + contraseña, bcryptjs, JWT |
| Base de datos | MySQL 8 (`mysql2`), esquema automatico |
| Datos de clientes | Google Sheets API (solo lectura) + cuenta de servicio / ADC |
| Exportaciones | ExcelJS (XLSX), CSV con BOM UTF-8, TXT |
| Traduccion | Gemini 2.5 Flash Lite (bajo demanda) |
| Despliegue | Docker multi-etapa, Cloud Run, Cloud SQL, Cloud Scheduler |

---

## 2. Estructura

```text
tavus-transcript-extractor/
├── backend/
│   ├── src/
│   │   ├── index.ts                    # Express, arranque, MySQL y estaticos
│   │   ├── routes.ts                   # API, login y sincronizacion programada
│   │   ├── auth.ts                     # bcrypt, JWT, middleware y admin inicial
│   │   ├── db.ts                       # Pool MySQL y esquema automatico
│   │   ├── jobService.ts               # Descubrimiento + incremental + persistencia
│   │   ├── syncService.ts              # Sincronizacion automatica/programada del servidor
│   │   ├── tavusClient.ts              # Cliente Tavus, reintentos y paginacion
│   │   ├── googleSheets.ts             # Lectura de Sheets, cache y cruce
│   │   ├── translation.ts              # Traduccion de percepcion con Gemini
│   │   ├── transcript.ts               # Normalizacion de roles/timestamps
│   │   ├── exporter.ts                 # XLSX, CSV y TXT
│   │   ├── sessionStore.ts             # Sesiones de Tavus en memoria (TTL)
│   │   ├── repositories/
│   │   │   ├── usersRepository.ts
│   │   │   └── conversationsRepository.ts
│   │   ├── scripts/seedUser.ts         # Crear/actualizar usuarios
│   │   ├── validation.ts
│   │   ├── errors.ts
│   │   ├── config.ts
│   │   └── types.ts
│   ├── credentials/                    # JSON de cuenta de servicio (ignorado por Git)
│   ├── .env.example
│   └── package.json
├── frontend/
│   ├── src/
│   │   ├── App.tsx
│   │   ├── api.ts
│   │   ├── components/                 # Login, config, dashboard, conversaciones, etc.
│   │   └── lib/format.ts
│   ├── .env.example
│   └── package.json
├── docs/
│   ├── MySQL.md                        # Esquema y sincronizacion incremental
│   ├── Deployment-Cloud-Run.md         # Guia de despliegue con gcloud
│   ├── CHANGELOG-Auth-MySQL.md         # Respaldo de cambios
│   ├── Tavus-API.md
│   └── Google-Sheets.md
├── deploy/
│   └── gcp/
│       ├── DEPLOY-CONSOLE.md           # Guia paso a paso desde la consola + IP/dominio
│       ├── cloudbuild.yaml             # Construccion de la imagen
│       ├── env.example                 # Variables para Cloud Run
│       └── README.md
├── Dockerfile
├── .dockerignore
├── .gcloudignore
├── .env.example
└── README.md
```

---

## 3. Requisitos

- Node.js **>= 20** (probado con 20.19.4).
- npm 10+.
- **MySQL 8** (local, Docker o Cloud SQL).
- Una API Key de Tavus con acceso a PALs y conversaciones.
- Un **PAL ID** valido (campo `pal_id`, p. ej. `p22f53b7b4b9`).
- Para **Base de clientes**: una hoja de Google Sheets compartida con la cuenta
  de servicio o con la cuenta de Cloud Run.
- Opcional: una API Key de Gemini para traducir la percepcion.

---

## 4. Instalacion y ejecucion

### 4.1 Crear la base de datos

Con MySQL local:

```sql
CREATE DATABASE tavus_transcripts
  CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE USER 'tavus'@'localhost' IDENTIFIED BY 'UnaClaveSegura123';
GRANT ALL PRIVILEGES ON tavus_transcripts.* TO 'tavus'@'localhost';
FLUSH PRIVILEGES;
```

Con Docker:

```bash
docker run --name tavus-mysql \
  -e MYSQL_ROOT_PASSWORD=root \
  -e MYSQL_DATABASE=tavus_transcripts \
  -e MYSQL_USER=tavus \
  -e MYSQL_PASSWORD=UnaClaveSegura123 \
  -p 3306:3306 \
  -v tavus_mysql_data:/var/lib/mysql \
  -d mysql:8.0
```

Detalle completo: [`docs/MySQL.md`](docs/MySQL.md).

### 4.2 Configurar el backend

```bash
npm install

# Windows (PowerShell)
Copy-Item backend\.env.example backend\.env
# macOS / Linux
cp backend/.env.example backend/.env
```

Edita `backend/.env` como minimo:

```env
DB_HOST=127.0.0.1
DB_PORT=3306
DB_USER=tavus
DB_PASSWORD=UnaClaveSegura123
DB_NAME=tavus_transcripts

AUTH_JWT_SECRET=un-secreto-largo-y-aleatorio
ADMIN_EMAIL=admin@tuempresa.com
ADMIN_PASSWORD=UnaClaveSegura123
```

`AUTH_JWT_SECRET` puede generarse con `openssl rand -hex 32`. En produccion es
obligatorio: el backend no arranca sin el.

El primer administrador se crea al arrancar **solo si la tabla de usuarios esta
vacia** y existen `ADMIN_EMAIL` / `ADMIN_PASSWORD`. Despues, la gestion se hace
desde la vista **Usuarios**. Para crear mas usuarios por CLI:

```bash
npm --workspace backend run user:create -- analista@empresa.com "ClaveSegura123" "Ana" user
```

### 4.3 Credenciales de Tavus

La API Key se puede pegar en la interfaz (vive solo en memoria del backend) o
definir credenciales por defecto en `backend/.env`:

```env
TAVUS_API_KEY=tu_api_key_de_tavus
TAVUS_PAL_ID=tu_pal_id
```

- `TAVUS_API_KEY` y `TAVUS_PAL_ID` son los necesarios para esta app.
- `TAVUS_REPLICA_ID` es informativo.
- `TAVUS_PERSONA_ID` se admite como compatibilidad legada. Se recomienda
  `TAVUS_PAL_ID`.
- Si estan definidos, la UI muestra **“Credenciales configuradas en el
  servidor”** y permite conectar sin pedir la clave.
- La API Key nunca se devuelve al frontend ni se guarda en MySQL.

### 4.4 Google Sheets

La carpeta `backend/credentials/` esta ignorada por Git. El JSON debe ser de una
**cuenta de servicio**, no de OAuth de usuario:

```powershell
New-Item -ItemType Directory -Force backend\credentials | Out-Null
Copy-Item "C:\ruta\segura\service_account.json" backend\credentials\service_account.json
```

```env
GOOGLE_APPLICATION_CREDENTIALS=./credentials/service_account.json
GOOGLE_SHEETS_SPREADSHEET_ID=1TjCyQylx4Rtnua1WSOcnu4W43Cv-4fW1LyEQWNdlAEE
```

Comparte la hoja como **Lector** con el `client_email` del JSON. En Cloud Run
puedes usar la cuenta de servicio del runtime (Application Default Credentials)
o pasar el JSON en `GOOGLE_APPLICATION_CREDENTIALS_JSON`. Detalle:
[`docs/Google-Sheets.md`](docs/Google-Sheets.md).

### 4.5 Desarrollo

```bash
npm run dev
```

- Frontend: <http://localhost:5173>
- Backend: <http://localhost:8787>
- Vite redirige `/api` al backend.

Tambien puedes ejecutarlos por separado:

```bash
npm --workspace backend run dev
npm --workspace frontend run dev
```

### 4.6 Produccion local

```bash
npm run build
npm start
```

Abre <http://localhost:8787>. El backend sirve el frontend compilado
(`frontend/dist`) y la API bajo `/api`.

### 4.7 Comprobacion de tipos

```bash
npm run typecheck
```

---

## 5. Login, roles y usuarios

1. Abre la aplicacion. Veras la pantalla **Iniciar sesion**.
2. Ingresa el correo y la contraseña.
3. El token JWT se guarda en `localStorage` y se envia como
   `Authorization: Bearer ...` en cada solicitud.
4. El icono de llave del panel lateral abre **Cambiar mi contraseña**.
5. El boton de logout cierra la sesion de la aplicacion. El boton **Unplug** de
   la tarjeta del PAL solo desconecta Tavus y solo lo ve un administrador.

### Roles

| Accion | Administrador | Usuario |
| --- | --- | --- |
| Ver conversaciones, percepcion y clientes | Si | Si |
| Exportar Excel, CSV y TXT | Si | Si |
| Traducir percepcion con Gemini | Si | Si |
| Cambiar su propia contraseña | Si | Si |
| Conectar Tavus con credenciales manuales | Si | No |
| Iniciar o reintentar sincronizaciones | Si | No |
| Desconectar Tavus desde el panel lateral | Si | No |
| Crear, activar/desactivar usuarios y cambiar roles | Si | No |
| Restablecer contraseñas de otros usuarios | Si | No |

El backend valida el rol en cada solicitud contra MySQL, no solo contra el JWT.
Si un administrador desactiva a un usuario, su token deja de funcionar de
inmediato. Un administrador no puede quitarse su propio rol ni desactivarse, y
siempre debe quedar al menos un administrador activo.

### Gestion desde la interfaz

Un administrador entra a **Usuarios** y puede:

- crear una cuenta con nombre, correo, contraseña inicial y rol,
- cambiar el rol entre **Usuario** y **Administrador**,
- activar o desactivar cuentas,
- restablecer la contraseña de cualquier usuario.

Cada usuario puede cambiar su propia contraseña con el icono de llave del panel
lateral o mediante `POST /api/auth/change-password`.

### CLI (alternativa)

```bash
# Crear administrador
npm --workspace backend run user:create -- admin@empresa.com "ClaveSegura123" "Admin" admin

# Crear usuario normal
npm --workspace backend run user:create -- analista@empresa.com "ClaveSegura123" "Ana" user
```

Si el correo ya existe, el comando actualiza la contraseña y el rol.

---

## 6. Uso

1. Inicia sesion.
2. Si el servidor tiene `TAVUS_API_KEY` y `TAVUS_PAL_ID`, la app **conecta con
   Tavus automaticamente** al entrar. Si no, valida la conexion manualmente en
   **Configuracion**.
3. La sincronizacion tambien es automatica:
   - al arrancar el backend (unos segundos despues),
   - cada `AUTO_SYNC_INTERVAL_MINUTES` minutos (30 por defecto).
   Tambien puedes lanzarla a mano con **Sincronizar novedades**. El backend:
   - descubre todo el historial del PAL,
   - compara con MySQL,
   - consulta en Tavus solo lo nuevo o actualizado,
   - guarda cada conversacion, sus turnos y su percepcion.
4. Sigue el progreso en **Panel**. Veras nuevas, actualizadas, ya al dia y el
   total almacenado.
5. En **Conversaciones**, filtra, busca y abre el visor con pestañas
   **Transcripción**, **Percepción** y **Cliente**.
6. En **Base de clientes**, consulta **Enviados**, **Leads** y **Novedades**,
   ordenados siempre por fecha mas reciente.
7. Exporta todo a **Excel** o **CSV**, o descarga un **TXT** individual.

Las siguientes sincronizaciones son rapidas: si no hay conversaciones nuevas ni
cambios, no se consulta el detalle de ninguna.

---

## 7. Como se obtienen las transcripciones

La API de Tavus **no expone un endpoint de transcripciones de conversaciones**.
El endpoint `/v2/transcriptions` pertenece a trabajos de video asincronos y no se
usa aqui.

Flujo:

1. **Descubrimiento:** `GET /v2/conversations?page=N&limit=100` hasta agotar
   `total_count`. Se recorren todas las paginas y se filtra localmente por
   `pal_id`.
2. **Comparacion con MySQL:** se decide que conversaciones son nuevas,
   actualizadas o ya estan al dia (ver seccion 8).
3. **Detalle:** `GET /v2/conversations/{conversation_id}?verbose=true` solo para
   la cola.
4. **Transcripcion:** se busca el evento `application.transcription_ready` y se
   lee `properties.transcript`.
5. **Normalizacion:** se conservan solo los turnos del **PAL (`assistant`)** y
   del **usuario (`user`)**. Se descartan `system`, `tool`, prompts e
   instrucciones, y se ordenan cronologicamente.
6. **Percepcion:** se extrae `application.perception_analysis`. Si no existe o
   Tavus devuelve `application.perception_unavailable`, se conserva el estado y
   el motivo.

La percepcion se muestra en una **pestaña separada** dentro del visor y se puede
traducir al español con Gemini bajo demanda. La traduccion se guarda en MySQL,
por lo que no se vuelve a llamar a Gemini al reabrir la conversacion.

---

## 8. Persistencia y sincronizacion incremental

Tablas principales (`docs/MySQL.md` tiene el detalle):

- `users`: login.
- `pals`: PALs sincronizados y ultima fecha.
- `conversations`: metadatos, estado de extraccion y percepcion resumida.
- `transcript_turns`: un registro por turno.
- `perceptions`: analisis original y traduccion.
- `sync_runs`: historial de sincronizaciones.

Regla incremental:

- **Nueva** (no existe en MySQL) → se consulta.
- **Incompleta** (`pending`/`processing`) → se consulta.
- **Actualizada**: `updated_at` de Tavus es mayor que el guardado → se consulta.
- **Activa que termino** → se consulta para obtener el transcript final.
- **Resto** → se omite y se lee desde MySQL.

Escritura transaccional por conversacion: metadatos + turnos + percepcion. Si
una falla, las demas continuan. Si el proceso se interrumpe, las conversaciones
no guardadas se vuelven a detectar en la siguiente sincronizacion.

Reintentos: `POST /api/session/job/retry` vuelve a consultar solo las
conversaciones en `error`.

Sincronizacion automatica:

- **En la propia app:** si `TAVUS_API_KEY` y `TAVUS_PAL_ID` estan definidos y
  `AUTO_SYNC_ENABLED=true` (por defecto), el backend sincroniza al arrancar
  (`AUTO_SYNC_ON_START=true`) y cada `AUTO_SYNC_INTERVAL_MINUTES` minutos
  (30 por defecto). No requiere que haya un usuario conectado.
- **Cloud Scheduler:** tambien puedes llamar `POST /api/sync/run` con
  `SYNC_SCHEDULER_TOKEN`. Es la opcion recomendada en Cloud Run si usas
  `min-instances=0`, porque los temporizadores internos solo corren mientras la
  instancia esta activa.
- Si coinciden una sincronizacion automatica y una manual, solo se ejecuta una;
  la otra recibe `409 JOB_RUNNING`.

---

## 9. Paginacion, concurrencia y limites

- **Paginacion completa:** se usa `total_count` para recorrer todas las paginas.
  `MAX_PAGES` (default 500) evita bucles infinitos y marca `truncated`.
- **Concurrencia configurable:** 1 a 5 desde la UI; `MAX_CONCURRENCY` la limita.
- **Espaciado:** `TAVUS_RATE_LIMIT_MS` (default 150 ms) entre solicitudes.
- **Reintentos:** hasta `TAVUS_MAX_RETRIES` (default 3) con backoff exponencial
  y respeto de `Retry-After` ante `429`, `5xx` o fallos de red.
- **Timeout:** `TAVUS_REQUEST_TIMEOUT_MS` (default 30 s).

---

## 10. Base de clientes (Google Sheets)

La pestaña **Base de clientes** lee en tiempo real, y solo en modo lectura, las
tres pestañas de la hoja configurada:

| Pestaña | Contenido |
| --- | --- |
| **Enviados** | Cotizaciones enviadas |
| **Leads** | Contactos que no completaron la cotizacion |
| **Novedades** | Fallos de envio con canal y motivo |

Reglas del cruce:

- La union usa **`ID conversación`** y `conversation_id`.
- Prioridad: **Enviados** sobre **Leads**.
- Si hay varias filas del mismo tipo, gana la mas reciente.
- Las **Novedades** se agregan como incidencias.
- Si no hay registro, se muestra “Sin registro de cliente”.

La lectura se cachea `GOOGLE_SHEETS_CACHE_TTL_SECONDS` (default 60). No se
escribe ni se copia la hoja a MySQL. Las filas se devuelven **ordenadas por la
columna de fecha mas reciente primero** (soporta `Fecha y hora`, `Fecha` y
formatos `aaaa-mm-dd` o `dd/mm/aaaa`). Contrato:
[`docs/Google-Sheets.md`](docs/Google-Sheets.md).

---

## 11. Exportaciones

- **Excel (`.xlsx`)**: hojas **Resumen**, **Clientes**, **Novedades**,
  **Percepción** y **Transcripciones**.
- **CSV**: UTF-8 con BOM, una fila por turno.
- **CSV de Base de clientes**: exportacion de la pestaña activa de Sheets.
- **TXT individual**: cabecera, datos del cliente, percepcion original y
  traduccion, y turnos con `[mm:ss] Rol: texto`.

Todo se genera desde MySQL, salvo los datos de cliente que se leen de Sheets.

---

## 12. Seguridad y privacidad

- Login con email y contraseña; contraseñas con **bcrypt**.
- Token **JWT** firmado con `AUTH_JWT_SECRET`; expira segun
  `AUTH_TOKEN_TTL_HOURS`.
- Todas las rutas de datos requieren `Authorization: Bearer ...`.
- El rol se valida contra MySQL en cada solicitud: un usuario desactivado pierde
  el acceso de inmediato y las acciones de administracion exigen `role=admin`.
- Un administrador no puede desactivarse ni quitarse su propio rol, y no se
  permite eliminar el ultimo administrador activo.
- La API Key de Tavus se envia al backend y **nunca se devuelve** al frontend ni
  se guarda en disco ni en MySQL. Vive solo en memoria de la sesion.
- Las transcripciones, turnos y percepciones se guardan en **MySQL**. La
  traduccion de percepcion tambien.
- Google Sheets se usa con scope **`spreadsheets.readonly`**.
- Solo se ejecutan lecturas (`GET`) contra Tavus y Google Sheets.
- Validacion de entradas: credenciales, PAL, concurrencia, IDs y contraseñas.
- CORS restringido y Helmet con CSP cuando se sirve el frontend compilado.
- El JSON de cuenta de servicio queda en `backend/credentials/`, ignorado por
  Git, y nunca se envia al navegador.

> Para produccion, publica detras de HTTPS. En HTTP local la API Key viaja sin
> cifrar en la red local.

---

## 13. Variables de entorno

Archivo base: `backend/.env.example`.

### Base de datos y autenticacion

| Variable | Default | Descripcion |
| --- | --- | --- |
| `DB_HOST` | `127.0.0.1` | Host MySQL |
| `DB_PORT` | `3306` | Puerto MySQL |
| `DB_USER` | `root` | Usuario MySQL |
| `DB_PASSWORD` | — | Contraseña MySQL |
| `DB_NAME` | `tavus_transcripts` | Base de datos |
| `DB_SOCKET_PATH` | — | Socket de Cloud SQL |
| `DB_SSL` | `false` | TLS para MySQL gestionado |
| `DB_CONNECTION_LIMIT` | `10` | Conexiones del pool |
| `DB_AUTO_MIGRATE` | `true` | Crea el esquema al arrancar |
| `DATABASE_URL` | — | Alternativa a las variables DB_* |
| `AUTH_JWT_SECRET` | — | Secreto de firma del JWT (obligatorio en produccion) |
| `AUTH_TOKEN_TTL_HOURS` | `168` | Duracion del token |
| `ADMIN_EMAIL` | — | Admin inicial |
| `ADMIN_PASSWORD` | — | Contraseña del admin inicial |
| `ADMIN_NAME` | `Administrador` | Nombre visible |
| `SYNC_SCHEDULER_TOKEN` | — | Token de `/api/sync/run` |

### Tavus

| Variable | Default | Descripcion |
| --- | --- | --- |
| `PORT` | `8787` | Puerto del backend |
| `TAVUS_BASE_URL` | `https://tavusapi.com` | Base URL oficial |
| `TAVUS_API_KEY` | — | API Key por defecto (solo backend) |
| `TAVUS_PAL_ID` | — | PAL ID por defecto |
| `TAVUS_REPLICA_ID` | — | Replica/face ID opcional |
| `TAVUS_PERSONA_ID` | — | Identificador legado |
| `CORS_ORIGIN` | localhost | Origenes permitidos (coma) |
| `SESSION_TTL_MINUTES` | `60` | TTL de la sesion de Tavus en memoria |
| `TAVUS_REQUEST_TIMEOUT_MS` | `30000` | Timeout por solicitud |
| `TAVUS_MAX_RETRIES` | `3` | Reintentos ante 429/5xx/red |
| `TAVUS_RATE_LIMIT_MS` | `150` | Espaciado minimo |
| `MAX_CONCURRENCY` | `5` | Tope de concurrencia |
| `DEFAULT_CONCURRENCY` | `3` | Concurrencia por defecto |
| `TAVUS_PAGE_SIZE` | `100` | Page size solicitado |
| `MAX_PAGES` | `500` | Tope de paginas |
| `AUTO_SYNC_ENABLED` | `true` | Sincronizacion automatica del servidor |
| `AUTO_SYNC_INTERVAL_MINUTES` | `30` | Intervalo automatico (0 = solo al iniciar) |
| `AUTO_SYNC_ON_START` | `true` | Sincronizar al arrancar el backend |

### Google Sheets y Gemini

| Variable | Default | Descripcion |
| --- | --- | --- |
| `GOOGLE_APPLICATION_CREDENTIALS` | `./credentials/service_account.json` | JSON de cuenta de servicio |
| `GOOGLE_APPLICATION_CREDENTIALS_JSON` | — | JSON completo en variable (Cloud Run) |
| `GOOGLE_SHEETS_SPREADSHEET_ID` | — | ID de la hoja |
| `GOOGLE_SHEETS_CACHE_TTL_SECONDS` | `60` | Cache en memoria |
| `GOOGLE_SHEETS_TIMEOUT_MS` | `20000` | Timeout contra Sheets |
| `GOOGLE_SHEETS_MAX_ROWS` | `5000` | Tope de filas por pestaña |
| `PERCEPTION_TRANSLATION_PROVIDER` | `gemini` | `gemini` o `none` |
| `GEMINI_API_KEY` | — | API Key de Google AI Studio |
| `GEMINI_MODEL` | `gemini-2.5-flash-lite` | Modelo de traduccion |
| `GEMINI_TIMEOUT_MS` | `60000` | Timeout de traduccion |
| `GEMINI_BASE_URL` | `https://generativelanguage.googleapis.com/v1beta` | Opcional para pruebas |

Frontend (`frontend/.env.example`):

| Variable | Default | Descripcion |
| --- | --- | --- |
| `VITE_API_URL` | `/api` | URL de la API si el frontend esta en otro origen |
| `VITE_PROXY_TARGET` | `http://localhost:8787` | Destino del proxy de Vite |

---

## 14. API interna

Todas las rutas de datos requieren `Authorization: Bearer <token>`. Las rutas de
Tavus (salvo login y health) requieren ademas `x-session-id`.

| Metodo | Ruta | Descripcion |
| --- | --- | --- |
| `GET` | `/api/health` | Estado del servicio |
| `POST` | `/api/auth/login` | Inicia sesion |
| `GET` | `/api/auth/me` | Usuario del token |
| `POST` | `/api/auth/logout` | Cierra sesion |
| `POST` | `/api/auth/change-password` | Cambia la contraseña propia |
| `GET` | `/api/admin/users` | Lista usuarios (solo admin) |
| `POST` | `/api/admin/users` | Crea usuario (solo admin) |
| `PATCH` | `/api/admin/users/:id` | Rol, nombre o estado (solo admin) |
| `POST` | `/api/admin/users/:id/reset-password` | Restablece contraseña (solo admin) |
| `GET` | `/api/config` | Credenciales Tavus del servidor |
| `POST` | `/api/session` | Valida API Key + PAL |
| `GET` | `/api/session` | Sesion actual |
| `DELETE` | `/api/session` | Cierra la sesion de Tavus |
| `POST` | `/api/session/extract` | Sincronizacion incremental (solo admin) |
| `GET` | `/api/session/job` | Estado del job actual o ultimo |
| `POST` | `/api/session/job/retry` | Reintenta errores (solo admin) |
| `GET` | `/api/session/conversations` | Listado desde MySQL |
| `GET` | `/api/session/conversations/:id` | Detalle desde MySQL |
| `POST` | `/api/session/conversations/:id/perception/translate` | Traduce y guarda |
| `GET` | `/api/session/export/excel` | XLSX |
| `GET` | `/api/session/export/csv` | CSV |
| `GET` | `/api/session/conversations/:id/txt` | TXT |
| `GET` | `/api/sheets/*` | Google Sheets |
| `POST` | `/api/sync/run` | Sincronizacion programada (`x-sync-token`) |
| `GET` | `/api/sync/status` | Estado programado (`x-sync-token`) |

Formato de error:

```json
{
  "error": {
    "code": "AUTH_INVALID_CREDENTIALS",
    "message": "Correo o contraseña incorrectos."
  }
}
```

---

## 15. Despliegue en Google Cloud

Guia completa con `gcloud`: [`docs/Deployment-Cloud-Run.md`](docs/Deployment-Cloud-Run.md).

Guia paso a paso desde la consola, con Cloud SQL, secretos, Cloud Run, **IP
estatica** y dominio:
[`deploy/gcp/DEPLOY-CONSOLE.md`](deploy/gcp/DEPLOY-CONSOLE.md).

Archivos de despliegue:

- `deploy/gcp/cloudbuild.yaml` — construye y sube la imagen a Artifact Registry.
- `deploy/gcp/env.example` — variables de entorno para Cloud Run.
- `deploy/gcp/README.md` — indice de la carpeta.

Resumen:

1. Crear Cloud SQL MySQL 8, base y usuario.
2. Guardar `AUTH_JWT_SECRET`, `DB_PASSWORD`, `TAVUS_API_KEY`,
   `ADMIN_PASSWORD` y `GEMINI_API_KEY` en Secret Manager.
3. Construir la imagen con `gcloud builds submit --tag ...`.
4. Desplegar en Cloud Run con `--add-cloudsql-instances`,
   `--no-cpu-throttling`, `--min-instances 1` y `--max-instances 1`.
5. La app se sincroniza sola con `AUTO_SYNC_ENABLED=true` y
   `AUTO_SYNC_INTERVAL_MINUTES=30`. Si prefieres `min-instances=0`, desactiva el
   temporizador interno y usa Cloud Scheduler llamando a `/api/sync/run`.
6. Para el dominio con IP estatica: reservar una IP global, crear un Application
   Load Balancer global con serverless NEG y certificado administrado, apuntar el
   registro A del dominio a esa IP y restringir el ingress de Cloud Run a
   **Internal and Cloud Load Balancing**. Detalle en
   [`deploy/gcp/DEPLOY-CONSOLE.md`](deploy/gcp/DEPLOY-CONSOLE.md).

Cloud Functions es posible, pero Cloud Run es preferible porque sirve el
frontend, maneja respuestas grandes y mantiene la CPU durante la sincronizacion.

---

## 16. Estado de verificacion

- **Backend:** `npm --workspace backend run typecheck` y `npm run build` sin errores.
- **Frontend:** `npm --workspace frontend run typecheck` sin errores y `vite build`
  correcto.
- **MySQL-compatible:** validado de punta a punta contra una instancia limpia de
  MariaDB 10.4 (incluida en XAMPP) en un puerto y directorio temporales:
  - creacion automatica del esquema,
  - login, `me`, cambio de contraseña y proteccion de rutas,
  - guardado y lectura de conversaciones, turnos, percepcion y traduccion,
  - exportaciones CSV, XLSX y TXT desde MySQL,
  - `sync_runs` y recuperacion del ultimo estado.
  El objetivo de produccion es **MySQL 8** en Cloud SQL; el SQL usado es
  compatible con ambos.
- **Sincronizacion incremental:** validada contra un stub local de Tavus:
  1. primera corrida: `2 nuevas`, `0 omitidas`;
  2. segunda sin cambios: `0 nuevas`, `2 omitidas` y **cero** llamadas de detalle;
  3. tras modificar `updated_at`: `2 actualizadas` y transcripcion actualizada en
     MySQL;
  4. cuarta sin cambios: `0 nuevas`, `2 omitidas`, sin llamadas extra.
- **Scheduler:** `POST /api/sync/run` validado con token correcto, token invalido
  (401) y estado en `/api/sync/status`.
- **Sincronizacion automatica:** con una base limpia y un stub de Tavus se
  comprobo que el backend sincroniza solo a los pocos segundos de arrancar,
  registra `triggered_by='auto'` y deja la conversacion y sus turnos en MySQL.
- **Base de clientes:** se probo el orden por fecha con formatos `aaaa-mm-dd` y
  `dd/mm/aaaa`; las filas quedan de mas reciente a mas antigua y las que no
  tienen fecha valida van al final.
- **Roles:** con una base limpia y un stub de Tavus se verifico que el usuario
  normal recibe `403` al gestionar usuarios, conectar Tavus manualmente,
  sincronizar o reintentar; que puede leer y exportar; que un usuario
  desactivado pierde el acceso de inmediato; y que el administrador no puede
  quitarse su rol ni desactivarse. El cambio de contraseña propio y el
  restablecimiento por administrador tambien se probaron.
- **Tavus real:** se valido la conexion real con las credenciales configuradas en
  el servidor (`Get PAL` y `List Conversations`). No se ejecuto la sincronizacion
  masiva para no consumir cuota innecesaria.
- **Google Sheets real:** el modo solo lectura ya estaba verificado; ahora
  tambien soporta ADC de Cloud Run y JSON en variable de entorno.

---

## 17. Solucion de problemas

| Sintoma | Causa probable / solucion |
| --- | --- |
| El backend no arranca: `No se pudo conectar a MySQL` | Revisa `DB_*`, que MySQL este activo y que la base exista. |
| `AUTH_JWT_SECRET es obligatorio` | Define el secreto en `backend/.env` o en Secret Manager. |
| No puedo iniciar sesion | Verifica `ADMIN_EMAIL`/`ADMIN_PASSWORD` o crea el usuario con `user:create`. |
| 401 al validar Tavus | API Key invalida, revocada o con IP restringida. |
| 404 al validar PAL | El `pal_id` no existe o se uso un `persona_id` incorrecto. |
| 0 conversaciones | El PAL no tiene conversaciones o el ID no coincide. |
| Conversacion activa sin transcript | Tavus genera la transcripcion al finalizar; vuelve a sincronizar. |
| 429 | Baja la concurrencia o aumenta `TAVUS_RATE_LIMIT_MS`. |
| El panel marca `truncated` | Se alcanzo `MAX_PAGES`. Aumentalo si hay mas de ~50.000 conversaciones. |
| La sincronizacion no avanza en Cloud Run | Falta `--no-cpu-throttling` o hay varias instancias. |
| No se sincroniza automaticamente | Revisa `AUTO_SYNC_ENABLED`, `AUTO_SYNC_INTERVAL_MINUTES`, `TAVUS_API_KEY`/`TAVUS_PAL_ID` y los logs `[auto-sync]`. En Cloud Run con `min-instances=0` usa Cloud Scheduler. |
| La base de clientes no aparece ordenada | La hoja se cachea 60 s; pulsa **Actualizar**. Verifica que exista una columna `Fecha`/`Fecha y hora` con formato reconocible. |
| 403 en Base de clientes | Comparte la hoja como Lector con la cuenta de servicio. |
| Falta `GEMINI_API_KEY` | Agrega la clave y reinicia el backend. |
| 429 de Gemini | Se agoto la cuota; espera unos minutos. |
| Error CORS | Usa el mismo origen o agrega el dominio a `CORS_ORIGIN`. |

---

## 18. Comandos resumidos

```bash
npm install                                  # instalar
npm run dev                                  # backend + frontend
npm run build                                # compilar todo
npm start                                    # servir en http://localhost:8787
npm run typecheck                            # verificar TypeScript
npm --workspace backend run user:create -- correo clave "Nombre" user
```

Documentacion:

- [`docs/MySQL.md`](docs/MySQL.md)
- [`docs/Deployment-Cloud-Run.md`](docs/Deployment-Cloud-Run.md)
- [`deploy/gcp/DEPLOY-CONSOLE.md`](deploy/gcp/DEPLOY-CONSOLE.md)
- [`deploy/gcp/cloudbuild.yaml`](deploy/gcp/cloudbuild.yaml)
- [`docs/CHANGELOG-Auth-MySQL.md`](docs/CHANGELOG-Auth-MySQL.md)
- [`docs/Tavus-API.md`](docs/Tavus-API.md)
- [`docs/Google-Sheets.md`](docs/Google-Sheets.md)

Fuentes oficiales: [docs.tavus.io](https://docs.tavus.io/) ·
[Authentication](https://docs.tavus.io/api-reference/authentication) ·
[List Conversations](https://docs.tavus.io/api-reference/conversations/get-conversations) ·
[Get Conversation](https://docs.tavus.io/api-reference/conversations/get-conversation) ·
[PALs](https://docs.tavus.io/api-reference/pals/list-pals)
