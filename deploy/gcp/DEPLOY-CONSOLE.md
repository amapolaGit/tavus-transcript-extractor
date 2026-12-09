# Despliegue paso a paso desde la consola de Google Cloud

Esta guia usa la **consola de GCP** para desplegar el backend + frontend en
Cloud Run, conectar Cloud SQL MySQL, guardar secretos y asignar una **IP
estatica** para apuntar un dominio.

> Si solo quieres la version con `gcloud`, revisa
> [`docs/Deployment-Cloud-Run.md`](../../docs/Deployment-Cloud-Run.md).
> Esta guia es la ruta de consola y load balancer.

## 0. Datos de ejemplo

Reemplaza estos valores por los tuyos:

| Variable | Ejemplo |
| --- | --- |
| `PROJECT_ID` | `mi-proyecto` |
| `REGION` | `us-central1` |
| `INSTANCE` | `tavus-mysql` |
| `CONNECTION_NAME` | `mi-proyecto:us-central1:tavus-mysql` |
| `DB_NAME` | `tavus_transcripts` |
| `DB_USER` | `tavus` |
| `SERVICE` | `tavus-transcripts` |
| `REPO` | `tavus` |
| `DOMAIN` | `app.tudominio.com` |
| `SA` | `tavus-run@mi-proyecto.iam.gserviceaccount.com` |

---

## 1. Habilitar APIs

Consola → **APIs y servicios → Biblioteca**. Habilita:

- Cloud Run Admin API
- Cloud SQL Admin API
- Secret Manager API
- Artifact Registry API
- Cloud Build API
- Compute Engine API (la necesita el balanceador y la IP estatica)
- Google Sheets API (solo si usas Base de clientes)
- Identity and Access Management (IAM) API

Tambien puedes hacerlo desde Cloud Shell:

```bash
gcloud services enable \
  run.googleapis.com \
  sqladmin.googleapis.com \
  secretmanager.googleapis.com \
  artifactregistry.googleapis.com \
  cloudbuild.googleapis.com \
  compute.googleapis.com \
  sheets.googleapis.com
```

---

## 2. Crear Cloud SQL MySQL 8

Consola → **SQL → Crear instancia → MySQL**.

Configuracion recomendada:

- **ID de instancia:** `tavus-mysql`
- **Version:** MySQL 8.0
- **Edicion:** Enterprise (para produccion) o Sandbox (para pruebas)
- **Region:** la misma de Cloud Run (`us-central1`)
- **Zona:** alta disponibilidad si es produccion
- **Contraseña root:** guardala en un lugar seguro
- **IP publica:** habilitada si vas a probar desde local con Cloud SQL Auth Proxy
- **IP privada:** opcional
- **Redes autorizadas:** no agregues `0.0.0.0/0`. Para Cloud Run no hace falta.
- **Respaldos:** activados
- **Point-in-time recovery:** recomendado en produccion

Espera a que la instancia este disponible.

### 2.1 Crear base de datos

En la instancia → **Bases de datos → Crear base de datos**:

```text
tavus_transcripts
```

### 2.2 Crear usuario

En la instancia → **Usuarios → Agregar usuario**:

- Nombre: `tavus`
- Contraseña: una clave larga
- Host: `%` (si la consola lo pide)

Guarda la contraseña; la usaras en el secreto `db-password`.

### 2.3 Nombre de conexion

En **Descripcion general** de la instancia, copia el **nombre de conexion**:

```text
mi-proyecto:us-central1:tavus-mysql
```

Lo necesitas para `DB_SOCKET_PATH` y para el balanceador.

---

## 3. Crear los secretos en Secret Manager

Consola → **Security → Secret Manager → Crear secreto**.

Crea uno por uno:

| Nombre del secreto | Contenido |
| --- | --- |
| `db-password` | contraseña del usuario `tavus` |
| `auth-jwt-secret` | secreto largo, por ejemplo `openssl rand -hex 32` |
| `admin-password` | contraseña del administrador inicial |
| `tavus-api-key` | API Key de Tavus |
| `gemini-api-key` | API Key de Gemini (opcional) |
| `sync-scheduler-token` | token para Cloud Scheduler (opcional) |
| `google-credentials-json` | JSON de cuenta de servicio (opcional, si no usas ADC) |

Para `auth-jwt-secret` puedes generarlo en Cloud Shell:

```bash
openssl rand -hex 32
```

> No pongas estos valores en `env.example` ni en el repositorio.

---

## 4. Crear cuenta de servicio e IAM

Consola → **IAM y administracion → Cuentas de servicio → Crear cuenta de servicio**.

- Nombre: `tavus-run`
- ID: `tavus-run`
- Correo resultante: `tavus-run@PROJECT_ID.iam.gserviceaccount.com`

Asigna estos roles:

- **Cloud SQL Client** (`roles/cloudsql.client`)
- **Secret Manager Secret Accessor** (`roles/secretmanager.secretAccessor`)
- **Artifact Registry Reader** (`roles/artifactregistry.reader`)
- **Logs Writer** (`roles/logging.logWriter`)

Si usas Google Sheets con la cuenta de servicio:

1. Habilita la Google Sheets API.
2. Comparte la hoja como **Lector** con
   `tavus-run@PROJECT_ID.iam.gserviceaccount.com`.
3. No necesitas crear un JSON si Cloud Run usara Application Default
   Credentials.

Si prefieres el JSON, guardalo como secreto
`google-credentials-json` y luego referencia ese secreto en
`GOOGLE_APPLICATION_CREDENTIALS_JSON`.

---

## 5. Crear repositorio y construir la imagen

### 5.1 Crear repositorio en Artifact Registry

Consola → **Artifact Registry → Crear repositorio**:

- Nombre: `tavus`
- Formato: Docker
- Region: `us-central1`
- Modo: Standard

### 5.2 Construir la imagen

La forma mas fiable es Cloud Shell, desde la raiz del proyecto:

```bash
gcloud config set project PROJECT_ID

gcloud builds submit \
  --config deploy/gcp/cloudbuild.yaml \
  --substitutions=_REGION=us-central1,_REPO=tavus,_SERVICE=tavus-transcripts,_TAG=v1 \
  .
```

El archivo `deploy/gcp/cloudbuild.yaml` construye la imagen con el `Dockerfile`
de la raiz y la sube a:

```text
us-central1-docker.pkg.dev/PROJECT_ID/tavus/tavus-transcripts:v1
```

Si Cloud Build no puede subir la imagen, asigna a la cuenta de servicio de
Cloud Build el rol **Artifact Registry Writer** (`roles/artifactregistry.writer`).

> Si usas la opcion “Implementar desde el codigo fuente” de Cloud Run, Cloud
> Build puede construir directamente desde el repositorio. La ruta con imagen
> explicita es mas facil de controlar.

---

## 6. Crear el servicio en Cloud Run

Consola → **Cloud Run → Crear servicio**.

### 6.1 Contenedor

- **Implementar desde:** imagen de contenedor existente
- **Imagen:** `us-central1-docker.pkg.dev/PROJECT_ID/tavus/tavus-transcripts:v1`
- **Nombre del servicio:** `tavus-transcripts`
- **Region:** `us-central1`
- **Autenticacion:** permitir invocaciones no autenticadas (la app tiene su
  propio login). Si vas a usar IAP, elige la opcion correspondiente.
- **Puerto del contenedor:** `8080`

### 6.2 Recursos

- CPU: `1`
- Memoria: `1 GiB`
- Tiempo de espera de solicitud: `3600` segundos
- Entorno de ejecucion: segunda generacion (predeterminado)

### 6.3 Escalado y CPU

- **Cantidad minima de instancias:** `1`
- **Cantidad maxima de instancias:** `1`
- **Asignacion de CPU:** **CPU siempre asignada**

Esto es importante para que la sincronizacion automatica siga corriendo despues
de responder. Si pones minimo `0`, el temporizador interno se detiene cuando la
instancia se apaga; en ese caso usa Cloud Scheduler.

### 6.4 Conexiones → Cloud SQL

En **Conexiones** (o **Redes → Conexiones de Cloud SQL**):

- **Agregar conexion**
- Selecciona `mi-proyecto:us-central1:tavus-mysql`

Eso monta el socket en:

```text
/cloudsql/mi-proyecto:us-central1:tavus-mysql
```

### 6.5 Variables de entorno

En **Variables y secretos**, agrega las variables normales:

```env
NODE_ENV=production
PORT=8080
DB_SOCKET_PATH=/cloudsql/mi-proyecto:us-central1:tavus-mysql
DB_NAME=tavus_transcripts
DB_USER=tavus
DB_CONNECTION_LIMIT=5
DB_AUTO_MIGRATE=true
ADMIN_EMAIL=admin@tuempresa.com
ADMIN_NAME=Administrador
TAVUS_PAL_ID=tu_pal_id
GOOGLE_SHEETS_SPREADSHEET_ID=tu_spreadsheet_id
AUTO_SYNC_ENABLED=true
AUTO_SYNC_INTERVAL_MINUTES=30
AUTO_SYNC_ON_START=true
```

> **No configures `DB_HOST` con la IP publica de Cloud SQL en Cloud Run.**
> Usa `DB_SOCKET_PATH`. Ese es el punto que evita el error de
> `caching_sha2_password`.

### 6.6 Secretos

En la misma seccion, usa **Hacer referencia a un secreto**:

| Variable | Secreto | Version |
| --- | --- | --- |
| `DB_PASSWORD` | `db-password` | latest |
| `AUTH_JWT_SECRET` | `auth-jwt-secret` | latest |
| `ADMIN_PASSWORD` | `admin-password` | latest |
| `TAVUS_API_KEY` | `tavus-api-key` | latest |
| `GEMINI_API_KEY` | `gemini-api-key` | latest |
| `SYNC_SCHEDULER_TOKEN` | `sync-scheduler-token` | latest (opcional) |
| `GOOGLE_APPLICATION_CREDENTIALS_JSON` | `google-credentials-json` | latest (opcional) |

### 6.7 Cuenta de servicio

En **Seguridad**, selecciona:

```text
tavus-run@PROJECT_ID.iam.gserviceaccount.com
```

### 6.8 Implementar

Pulsa **Crear** y espera a que la revision este lista. Cloud Run te dara una URL:

```text
https://tavus-transcripts-xxxxx-uc.a.run.app
```

Abrela y prueba el login.

### 6.9 Verificar logs

Consola → **Cloud Run → tavus-transcripts → Logs**.

Busca:

- `MySQL: socket/url` o el mensaje de conexion
- `[auth] Administrador inicial creado` (solo la primera vez, si la tabla
  `users` estaba vacia)
- `[auto-sync] activo (...)`

Si ves `No se pudo conectar a MySQL`, revisa la seccion 11.

---

## 7. Asignar una IP estatica y apuntar el dominio

Cloud Run no ofrece una IP dedicada por si solo. Para tener una **IP estatica**
y usarla en un dominio, se crea un **balanceador de carga de aplicaciones
externo global** con un **Serverless NEG** apuntando al servicio de Cloud Run.

### 7.1 Reservar la IP estatica

Consola → **VPC network → IP addresses → Reservar direccion externa
estatica**:

- Nombre: `tavus-transcripts-ip`
- Tipo: IPv4
- Nivel de servicio: Premium
- Tipo de IP: Global
- Uso: direccion IP estatica

Copia la IP reservada. Ejemplo: `34.120.10.20`.

### 7.2 Crear el balanceador

Consola → **Network services → Load balancing → Crear balanceador de carga**.

1. **Tipo de balanceador:** Application Load Balancer (HTTP/S)
2. **Nivel:** Global external
3. **Publico o interno:** Publico
4. **Implementacion:** configuracion guiada

#### Backend

- **Servicio de backend → Crear servicio de backend**
- Nombre: `tavus-transcripts-backend`
- Tipo de backend: **Serverless network endpoint group**
- **Crear NEG de servidor:**
  - Nombre: `tavus-transcripts-neg`
  - Region: `us-central1`
  - Tipo: Cloud Run
  - Servicio: `tavus-transcripts`
- Agrega el backend y guarda.

No necesitas grupo de instancias ni health check manual para un serverless NEG.

#### Reglas de host y ruta

Deja la regla predeterminada `/*` hacia `tavus-transcripts-backend`.

#### Frontend

- **Protocolo:** HTTPS
- **Direccion IP:** selecciona `tavus-transcripts-ip`
- **Certificado:** certificado administrado por Google
- **Dominios:** `app.tudominio.com` y, si quieres, `www.tudominio.com`
- Opcional: crea un frontend HTTP con redireccion a HTTPS.

Revisa y crea el balanceador. Puede tardar unos minutos.

### 7.3 Configurar DNS

En tu proveedor de dominio (Cloudflare, GoDaddy, Namecheap, etc.):

| Tipo | Nombre | Valor |
| --- | --- | --- |
| A | `app` | IP estatica reservada |
| A | `@` | IP estatica reservada (si usas el dominio raiz) |
| CNAME | `www` | `app.tudominio.com` (o una A a la misma IP) |

Usa TTL bajo (300 s) mientras validas. El certificado administrado por Google
puede tardar entre 15 y 60 minutos en quedar activo.

> Si usas Cloudflare u otro proxy DNS, deja el registro en modo **DNS only**
> (nube gris) hasta que el certificado de Google este activo. Un proxy delante
> puede impedir la validacion del certificado.
>
> Si Google solicita verificar la propiedad del dominio, hazlo desde
> **Search Console** con la misma cuenta del proyecto.

### 7.4 Bloquear el acceso directo a Cloud Run

Cuando el dominio ya funcione por el balanceador:

Consola → **Cloud Run → tavus-transcripts → Redes → Ingress**:

- Cambia a **Internal and Cloud Load Balancing**.

Asi el servicio solo acepta trafico del balanceador (y de la red interna), y no
queda accesible por la URL publica `*.run.app`.

Prueba de nuevo:

```text
https://app.tudominio.com
```

### 7.5 Alternativa sin IP dedicada: dominio de Cloud Run

Si no necesitas una IP estatica, Cloud Run permite **Dominios personalizados**
con un CNAME a `ghs.googlehosted.com`. Es mas simple, pero no te da una IP propia
para apuntar un registro A. Para tu caso, usa el balanceador de la seccion 7.

### 7.6 Si necesitas IP estatica de salida

La IP estatica del balanceador es de **entrada**. Si algun proveedor externo
(por ejemplo, Tavus) necesita permitir tu IP de **salida**, eso se hace aparte
con:

- Serverless VPC Access connector
- Cloud NAT
- IP estatica de Cloud NAT

No es necesario para el dominio ni para Cloud SQL.

---

## 8. Cloud Scheduler (opcional)

Con `min-instances=1` y CPU siempre asignada, el backend se sincroniza solo. Si
prefieres usar Cloud Scheduler o tienes `min-instances=0`:

Consola → **Cloud Scheduler → Crear trabajo**:

- Nombre: `tavus-sync`
- Region: `us-central1`
- Frecuencia: `*/30 * * * *`
- Zona horaria: la tuya
- Tipo: HTTP
- URL: `https://app.tudominio.com/api/sync/run`
- Metodo: POST
- Encabezado: `x-sync-token: <valor de sync-scheduler-token>`
- Tiempo limite: 1800 s

El endpoint responde `202` y la sincronizacion continua en el servicio.

---

## 9. Actualizar la aplicacion

1. Construye una imagen nueva:

```bash
gcloud builds submit \
  --config deploy/gcp/cloudbuild.yaml \
  --substitutions=_REGION=us-central1,_REPO=tavus,_SERVICE=tavus-transcripts,_TAG=v2 \
  .
```

2. Consola → **Cloud Run → tavus-transcripts → Editar y implementar nueva
   revision**.
3. Cambia la imagen a `...:v2` y guarda.

El esquema de MySQL se migra automaticamente al arrancar (`DB_AUTO_MIGRATE=true`).
Los datos existentes no se borran.

---

## 10. Verificacion rapida

- [ ] La URL de Cloud Run abre el login.
- [ ] Puedo iniciar sesion con `ADMIN_EMAIL` / `ADMIN_PASSWORD` (o el usuario
      existente).
- [ ] En Configuracion aparece Tavus conectado automaticamente.
- [ ] En el panel aparece el progreso o el ultimo estado.
- [ ] La hoja de clientes carga (si esta configurada).
- [ ] Las exportaciones Excel/CSV/TXT descargan.
- [ ] El dominio `https://app.tudominio.com` abre con certificado valido.
- [ ] La URL `*.run.app` ya no es accesible si bloqueaste el ingress.
- [ ] Los logs no muestran errores de MySQL ni de secretos.

---

## 11. Solucion de problemas

### `caching_sha2_password` al probar desde local

No conectes el backend local a la IP publica. Usa Cloud SQL Auth Proxy.

En Cloud Shell suele estar disponible. En Windows descarga
`cloud-sql-proxy.exe` desde las releases oficiales de
`GoogleCloudPlatform/cloud-sql-proxy`.

```bash
gcloud auth application-default login
cloud-sql-proxy --port 3307 "PROYECTO:REGION:INSTANCIA"
```

Si usas el ejecutable de Windows:

```powershell
.\cloud-sql-proxy.exe --port 3307 "PROYECTO:REGION:INSTANCIA"
```

Y en `backend/.env`:

```env
DB_HOST=127.0.0.1
DB_PORT=3307
```

Para verificar solo la base, sin el backend:

```bash
gcloud sql connect INSTANCIA --user=tavus --database=tavus_transcripts
```

En Cloud Run el problema no aparece porque usa `DB_SOCKET_PATH` y el proxy
interno de Cloud SQL.

### El servicio no arranca y Cloud Run dice que no escucho en 8080

El backend inicializa MySQL **antes** de abrir el puerto. Si la base no esta
accesible, el proceso termina y Cloud Run muestra el error de puerto. No es un
problema de `0.0.0.0`; es el arranque de la base.

Revisa los logs de la revision y busca las lineas `[startup]`:

```bash
gcloud run services logs read tavus-transcripts \
  --region us-central1 \
  --limit 100
```

Casos tipicos:

- `MySQL target=127.0.0.1:3306/... socket=no` → falta `DB_SOCKET_PATH` o no
  agregaste la instancia en **Conexiones → Cloud SQL**.
- `AUTH_JWT_SECRET=FALTA` o longitud menor a 32 → revisa el secreto.
- `No se pudo conectar a MySQL` → revisa usuario, contraseña, base y permisos.
- `DATABASE_URL` definido → tiene prioridad sobre `DB_*`; si apunta a la IP
  publica, quitalo en Cloud Run y usa `DB_SOCKET_PATH`.
- `DB_SSL=true` con socket → no lo necesitas en Cloud Run; puede romper la
  conexion.

### `No se pudo conectar a MySQL` en Cloud Run

Revisa:

- Que la instancia este agregada en **Conexiones → Cloud SQL**.
- Que `DB_SOCKET_PATH` sea exactamente
  `/cloudsql/PROYECTO:REGION:INSTANCIA`.
- Que la cuenta de servicio tenga **Cloud SQL Client**.
- Que `DB_NAME`, `DB_USER` y `DB_PASSWORD` sean correctos.
- Que el usuario exista en Cloud SQL y la base este creada.

### `Secret Manager: Permission denied`

La cuenta de servicio de Cloud Run necesita **Secret Manager Secret Accessor**
sobre cada secreto.

### `ImagePullBackOff` o error al descargar la imagen

La cuenta de servicio necesita **Artifact Registry Reader** sobre el repositorio.

### Error al construir la imagen

La cuenta de servicio de Cloud Build necesita **Artifact Registry Writer**.

### Login 401

- Si la tabla `users` ya tenia datos, `ADMIN_EMAIL` no crea otro administrador.
- Usa un usuario existente o ejecuta el CLI `user:create` contra la base.
- Verifica que `AUTH_JWT_SECRET` este montado como secreto.

### Google Sheets 403

Comparte la hoja como **Lector** con la cuenta de servicio de Cloud Run y
habilita la Sheets API.

### El dominio no carga o el certificado sigue pendiente

- Verifica que el registro A apunte a la IP estatica.
- Espera la propagacion DNS.
- Revisa **Network services → Load balancing → Certificados**.
- Confirma que el backend service apunta al serverless NEG correcto.
- Si bloqueaste el ingress, el balanceador debe seguir teniendo acceso.

### La sincronizacion automatica no corre

- Confirma `AUTO_SYNC_ENABLED=true`.
- Confirma que hay `TAVUS_API_KEY` y `TAVUS_PAL_ID`.
- Usa `min-instances=1` y **CPU siempre asignada**.
- Busca `[auto-sync]` en los logs.
- Si usas `min-instances=0`, crea el trabajo de Cloud Scheduler.

---

## 12. Costos y seguridad

- Cloud SQL es el componente mas costoso; elige la instancia mas pequena que
  soporte tu volumen y activa respaldos.
- El balanceador y la IP estatica tienen costo mensual.
- `min-instances=1` mantiene una instancia de Cloud Run encendida; puedes bajar
  a 0 si aceptas usar Cloud Scheduler.
- No abras `0.0.0.0/0` en las redes autorizadas de Cloud SQL.
- No subas `.env`, `backend/credentials/` ni secretos al repositorio.
- Usa IAP o Cloud Armor si la aplicacion no debe ser publica.
- Rota `AUTH_JWT_SECRET` si sospechas que se filtro.
