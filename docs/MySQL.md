# Persistencia en MySQL

Este documento describe el modelo de datos y la sincronizacion incremental que
evita volver a consultar en Tavus conversaciones que ya estan guardadas.

## 1. Por que MySQL

Antes las transcripciones vivian en memoria y se perdian al cerrar la sesion o
reiniciar el backend. Ahora:

- Cada conversacion extraida se guarda en MySQL.
- Cada sincronizacion descubre el historial, pero **solo consulta el detalle de
  las conversaciones nuevas o modificadas**.
- El dashboard, el listado, el visor y las exportaciones leen desde MySQL.
- La API Key de Tavus sigue viviendo solo en memoria del backend.

## 2. Tablas

El esquema se crea automaticamente al arrancar (`DB_AUTO_MIGRATE=true`). Las
sentencias estan en `backend/src/db.ts` (constante `SCHEMA_STATEMENTS`).

> Cada conexion ejecuta `SET time_zone = '+00:00'` y las fechas de auditoria se
> escriben con `UTC_TIMESTAMP(3)` cuando corresponde. Asi las fechas no se
> desplazan si el servidor MySQL/MariaDB no esta configurado en UTC. El proyecto
> apunta a MySQL 8 (Cloud SQL) y se valido tambien en MariaDB 10.4.

### `users`

| Columna | Tipo | Notas |
| --- | --- | --- |
| `id` | CHAR(36) | UUID |
| `email` | VARCHAR(254) | Unico, en minusculas |
| `password_hash` | VARCHAR(255) | bcrypt (10 rondas) |
| `name` | VARCHAR(120) | Nombre visible |
| `role` | ENUM('admin','user') | `admin` gestiona todo; `user` consulta, traduce y exporta |
| `is_active` | TINYINT(1) | 1 = puede iniciar sesion; 0 = acceso revocado |
| `last_login_at` | DATETIME(3) | Ultimo acceso correcto |
| `created_at` / `updated_at` | DATETIME(3) | Auditoria |

### `pals`

| Columna | Tipo | Notas |
| --- | --- | --- |
| `pal_id` | VARCHAR(64) | PK |
| `pal_name` | VARCHAR(255) | Nombre del PAL |
| `last_synced_at` | DATETIME(3) | Ultima sincronizacion completada |

### `conversations`

Una fila por conversacion de Tavus.

| Columna | Tipo | Notas |
| --- | --- | --- |
| `conversation_id` | VARCHAR(64) | PK, ID de Tavus |
| `pal_id` | VARCHAR(64) | PAL o persona asociada |
| `name` | VARCHAR(512) | `conversation_name` |
| `status` | VARCHAR(64) | Estado en Tavus |
| `tavus_created_at` | DATETIME(3) | `created_at` remoto |
| `tavus_updated_at` | DATETIME(3) | `updated_at` remoto; base del incremental |
| `extraction_status` | VARCHAR(32) | `pending`, `processing`, `completed`, `no_transcript`, `active`, `error` |
| `error` | TEXT | Ultimo error individual |
| `attempts` | INT | Veces consultada |
| `turns_count` | INT | Numero de turnos |
| `participants_json` | TEXT | JSON con roles presentes |
| `duration_seconds` | DOUBLE | Duracion calculada |
| `has_transcript` | TINYINT(1) | 1 si hay turnos |
| `transcript_source` | VARCHAR(120) | Origen del transcript |
| `processed_at` | DATETIME(3) | Ultima consulta a Tavus |
| `last_seen_at` | DATETIME(3) | Ultima vez vista en el listado |
| `created_at` / `updated_at` | DATETIME(3) | Auditoria local |

Indices: `(pal_id, tavus_created_at)` y `(extraction_status)`.

### `transcript_turns`

| Columna | Tipo | Notas |
| --- | --- | --- |
| `id` | BIGINT UNSIGNED | Autoincremental |
| `conversation_id` | VARCHAR(64) | FK a `conversations`, `ON DELETE CASCADE` |
| `turn_index` | INT | Orden cronologico |
| `role` / `role_label` | VARCHAR | `assistant`, `user`, etc. |
| `content` | LONGTEXT | Texto del turno |
| `turn_timestamp` | DOUBLE | Epoch en segundos |
| `seconds_from_start` | DOUBLE | Segundos desde el inicio |
| `duration` | DOUBLE | Duracion del turno |

Unico por `(conversation_id, turn_index)`.

### `perceptions`

| Columna | Tipo | Notas |
| --- | --- | --- |
| `conversation_id` | VARCHAR(64) | PK, FK a `conversations` |
| `status` | VARCHAR(16) | `available`, `unavailable`, `absent` |
| `analysis` | LONGTEXT | Texto original de percepcion |
| `reason` | VARCHAR(191) | Motivo cuando no esta disponible |
| `perception_timestamp` | VARCHAR(64) | Timestamp del evento |
| `translation_text` | LONGTEXT | Traduccion al español (Gemini) |
| `translation_language` | VARCHAR(16) | `es` |
| `translation_provider` | VARCHAR(64) | `gemini` |
| `translation_model` | VARCHAR(128) | Modelo usado |
| `translated_at` | DATETIME(3) | Fecha de traduccion |

Al resincronizar, si el analisis no cambio se conserva la traduccion existente.
Si el analisis cambio, la traduccion anterior se descarta para evitar textos
obsoletos.

### `sync_runs`

Historial de sincronizaciones. Permite que el panel muestre el ultimo proceso
incluso despues de reiniciar el backend.

| Columna | Notas |
| --- | --- |
| `id` | UUID del job |
| `pal_id` | PAL sincronizado |
| `triggered_by` | `manual`, `retry`, `scheduler` |
| `status` | `running`, `completed`, `failed` |
| `started_at` / `finished_at` | Duracion |
| `discovered` | Conversaciones descubiertas |
| `queued` | Conversaciones que se consultaron |
| `processed` | Consultadas efectivamente |
| `skipped` | Ya estaban al dia |
| `new_conversations` | Nuevas |
| `updated_conversations` | Actualizadas |
| `available` / `errors` | Totales al cerrar |
| `error` | Mensaje si fallo |

## 3. Sincronizacion incremental

En cada sincronizacion (`POST /api/session/extract` o `POST /api/sync/run`):

1. **Descubrimiento completo**: se recorren todas las paginas de
   `GET /v2/conversations` y se filtran por PAL, igual que antes.
2. **Comparacion local**: se cargan los estados existentes con
   `SELECT ... WHERE conversation_id IN (...)`.
3. **Decision**:
   - No existe en MySQL → **nueva**, se consulta.
   - `extraction_status` es `pending` o `processing` → se consulta.
   - `tavus_updated_at` remoto es mayor que el guardado (o no habia fecha) →
     **actualizada**, se consulta.
   - Estaba `active` y en Tavus ya no lo esta → se consulta para obtener el
     transcript final.
   - Cualquier otro caso → **ya al dia**, se omite.
4. **Detalle**: solo las de la cola se piden con
   `GET /v2/conversations/{id}?verbose=true`.
5. **Persistencia transaccional**: por cada conversacion se guardan metadatos,
   turnos y percepcion en una transaccion.
6. **Metricas**: `sync_runs` y `pals.last_synced_at` se actualizan al terminar.

Consecuencia: la primera sincronizacion procesa todo el historial; las
siguientes solo procesan novedades. El listado y las exportaciones siempre leen
la base completa.

### Reintentos

`POST /api/session/job/retry` vuelve a consultar solo las conversaciones con
`extraction_status = 'error'`. Los datos ya guardados no se borran.

### Interrupciones

Si el proceso se interrumpe:

- Las conversaciones ya guardadas permanecen.
- Las que estaban en la cola no actualizan `tavus_updated_at` antes de guardarse,
  por lo que la siguiente sincronizacion las vuelve a detectar como nuevas o
  actualizadas.
- El job en memoria se pierde al reiniciar, pero `sync_runs` conserva el ultimo
  estado y el listado sigue disponible al reconectar.

## 4. Configuracion local

### Opcion A: MySQL instalado en Windows

1. Instala MySQL Server 8.x y MySQL Workbench (o usa XAMPP/WAMP).
2. Crea la base y un usuario dedicado:

```sql
CREATE DATABASE tavus_transcripts
  CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE USER 'tavus'@'localhost' IDENTIFIED BY 'UnaClaveSegura123';
GRANT ALL PRIVILEGES ON tavus_transcripts.* TO 'tavus'@'localhost';
FLUSH PRIVILEGES;
```

3. Copia `backend/.env.example` a `backend/.env` y ajusta:

```env
DB_HOST=127.0.0.1
DB_PORT=3306
DB_USER=tavus
DB_PASSWORD=UnaClaveSegura123
DB_NAME=tavus_transcripts
```

### Opcion B: MySQL con Docker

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

Espera a que el contenedor este listo:

```bash
docker logs -f tavus-mysql
# Cuando aparezca "ready for connections", deten el follow con Ctrl+C
```

### Opcion C: una sola cadena

```env
DATABASE_URL=mysql://tavus:UnaClaveSegura123@127.0.0.1:3306/tavus_transcripts
```

## 5. Crear usuarios

El primer administrador se crea al arrancar si defines `ADMIN_EMAIL` y
`ADMIN_PASSWORD` y la tabla `users` esta vacia. Despues, un administrador puede
gestionar el resto desde la vista **Usuarios** de la aplicacion:

- crear cuentas,
- cambiar entre rol **Administrador** y **Usuario**,
- activar o desactivar cuentas,
- restablecer contraseñas.

Tambien se puede usar el CLI:

```bash
# Crear un administrador
npm --workspace backend run user:create -- admin@empresa.com "ClaveSegura123" "Administrador" admin

# Crear un usuario normal
npm --workspace backend run user:create -- analista@empresa.com "ClaveSegura123" "Ana" user
```

Si el correo ya existe, el comando actualiza la contraseña y el rol.

Roles:

- **Administrador:** todo lo anterior, conexion manual con Tavus, sincronizacion,
  reintentos y gestion de usuarios.
- **Usuario:** consulta conversaciones, percepcion y clientes; traduce y exporta;
  cambia su propia contraseña. No puede conectar Tavus ni sincronizar.

La aplicacion impide que un administrador se desactive o se quite su rol, y que
se elimine el ultimo administrador activo.

Tambien se puede cambiar la contraseña desde la API autenticada:

```bash
curl -X POST https://TU_SERVICIO/api/auth/change-password \
  -H "Authorization: Bearer TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"currentPassword":"actual","newPassword":"nueva-clave"}'
```

## 6. Consultas utiles

```sql
-- Conversaciones por estado
SELECT extraction_status, COUNT(*) FROM conversations GROUP BY extraction_status;

-- Ultimas sincronizaciones
SELECT pal_id, status, started_at, finished_at, discovered, queued, skipped,
       new_conversations, updated_conversations
  FROM sync_runs ORDER BY started_at DESC LIMIT 10;

-- Conversaciones con error
SELECT conversation_id, name, attempts, error
  FROM conversations WHERE extraction_status = 'error' ORDER BY attempts DESC;

-- Tamano de las tablas
SELECT table_name, table_rows, ROUND(data_length / 1024 / 1024, 2) AS mb
  FROM information_schema.tables
 WHERE table_schema = 'tavus_transcripts';
```

## 7. Respaldos

- **Local**: `mysqldump -u tavus -p tavus_transcripts > backup.sql`
- **Cloud SQL**: activa respaldos automaticos y point-in-time recovery:

```bash
gcloud sql instances patch INSTANCIA \
  --backup-start-time=03:00 \
  --enable-point-in-time-recovery
```

## 8. Notas de seguridad

- Las contraseñas se guardan con bcrypt; nunca en texto plano.
- El token JWT se firma con `AUTH_JWT_SECRET` y expira segun
  `AUTH_TOKEN_TTL_HOURS`.
- En produccion `AUTH_JWT_SECRET` es obligatorio; el backend no arranca sin el.
- La API Key de Tavus no se guarda en MySQL.
- Los datos de Google Sheets no se copian a MySQL: se leen en modo solo lectura.
