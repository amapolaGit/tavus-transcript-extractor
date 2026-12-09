# Despliegue en Google Cloud

La opcion recomendada es **Cloud Run**: el backend ya sirve el frontend
compilado, la API y las exportaciones, y permite trabajos en segundo plano
mientras la sincronizacion con Tavus avanza.

> **Guia desde la consola:** si prefieres hacerlo todo desde
> <https://console.cloud.google.com>, con capturas de pasos, IP estatica y
> dominio, usa [`deploy/gcp/DEPLOY-CONSOLE.md`](../deploy/gcp/DEPLOY-CONSOLE.md).
> Esta guia es la version con `gcloud`.

> **Importante:** la sincronizacion corre en segundo plano despues de responder
> `202`. En Cloud Run hay que desplegar con CPU siempre asignada
> (`--no-cpu-throttling`) y, para este caso de un solo PAL, con
> `--max-instances 1`. Si no, Cloud Run puede pausar la CPU al terminar la
> peticion.

## 1. Requisitos

- Cuenta de Google Cloud con facturacion.
- `gcloud` CLI (Cloud Shell es la forma mas rapida).
- Docker no es necesario en tu maquina: Cloud Build construye la imagen.
- Un PAL ID y una API Key de Tavus.
- Opcional: API Key de Gemini para traducir la percepcion.
- Opcional: hoja de Google Sheets y su ID.

Define variables (ejemplo para Cloud Shell, bash):

```bash
export PROJECT_ID="mi-proyecto"
export REGION="us-central1"
export INSTANCE="tavus-mysql"
export DB_NAME="tavus_transcripts"
export DB_USER="tavus"
export SERVICE="tavus-transcripts"
export REPO="tavus"
export CONNECTION="$PROJECT_ID:$REGION:$INSTANCE"

gcloud config set project "$PROJECT_ID"
```

## 2. Habilitar APIs

```bash
gcloud services enable \
  run.googleapis.com \
  sqladmin.googleapis.com \
  secretmanager.googleapis.com \
  artifactregistry.googleapis.com \
  cloudbuild.googleapis.com \
  sheets.googleapis.com
```

## 3. Crear Cloud SQL (MySQL 8)

```bash
gcloud sql instances create "$INSTANCE" \
  --database-version=MYSQL_8_0 \
  --region="$REGION" \
  --tier=db-custom-1-3840 \
  --storage-size=10GB \
  --storage-auto-increase \
  --backup-start-time=03:00 \
  --enable-point-in-time-recovery

gcloud sql databases create "$DB_NAME" --instance="$INSTANCE"

export DB_PASSWORD="$(openssl rand -base64 24)"
gcloud sql users create "$DB_USER" --instance="$INSTANCE" --password="$DB_PASSWORD"
```

> `db-custom-1-3840` es un punto de partida seguro. Para volumenes pequenos
> puedes probar una instancia compartida, pero revisa que soporte MySQL 8.

## 4. Guardar secretos en Secret Manager

```bash
export AUTH_JWT_SECRET="$(openssl rand -hex 32)"

printf '%s' "$AUTH_JWT_SECRET"   | gcloud secrets create auth-jwt-secret --data-file=-
printf '%s' "$DB_PASSWORD"       | gcloud secrets create db-password --data-file=-
printf '%s' "TU_TAVUS_API_KEY"   | gcloud secrets create tavus-api-key --data-file=-
printf '%s' "TU_ADMIN_PASSWORD"  | gcloud secrets create admin-password --data-file=-
printf '%s' "TU_GEMINI_API_KEY"  | gcloud secrets create gemini-api-key --data-file=-
```

Si un secreto ya existe, agrega una version nueva:

```bash
printf '%s' "NUEVO_VALOR" | gcloud secrets versions add NOMBRE_SECRETO --data-file=-
```

### Cuenta de servicio de Cloud Run

Puedes usar la cuenta de servicio por defecto o crear una dedicada:

```bash
gcloud iam service-accounts create tavus-run --display-name="Tavus Cloud Run"

export PROJECT_NUMBER="$(gcloud projects describe "$PROJECT_ID" --format='value(projectNumber)')"
export SA="tavus-run@$PROJECT_ID.iam.gserviceaccount.com"

gcloud projects add-iam-policy-binding "$PROJECT_ID" \
  --member="serviceAccount:$SA" --role="roles/cloudsql.client"

for secret in auth-jwt-secret db-password tavus-api-key admin-password gemini-api-key; do
  gcloud secrets add-iam-policy-binding "$secret" \
    --member="serviceAccount:$SA" \
    --role="roles/secretmanager.secretAccessor"
done
```

Si usas Google Sheets con Application Default Credentials, comparte la hoja como
**Lector** con `$SA`. Si prefieres un JSON, guardalo como secreto
`google-credentials-json` y pasalo en `GOOGLE_APPLICATION_CREDENTIALS_JSON`.

## 5. Construir y subir la imagen

```bash
gcloud artifacts repositories create "$REPO" \
  --repository-format=docker \
  --location="$REGION"

gcloud auth configure-docker "$REGION-docker.pkg.dev"

export IMAGE="$REGION-docker.pkg.dev/$PROJECT_ID/$REPO/$SERVICE:v1"
gcloud builds submit --tag "$IMAGE"
```

El `Dockerfile` de la raiz compila backend y frontend en etapas separadas y deja
solo dependencias de produccion en la imagen final.

## 6. Desplegar en Cloud Run

```bash
gcloud run deploy "$SERVICE" \
  --image "$IMAGE" \
  --region "$REGION" \
  --platform managed \
  --allow-unauthenticated \
  --port 8080 \
  --memory 1Gi \
  --cpu 1 \
  --min-instances 1 \
  --max-instances 1 \
  --no-cpu-throttling \
  --add-cloudsql-instances "$CONNECTION" \
  --service-account "$SA" \
  --set-env-vars "NODE_ENV=production,DB_NAME=$DB_NAME,DB_USER=$DB_USER,DB_SOCKET_PATH=/cloudsql/$CONNECTION,DB_AUTO_MIGRATE=true,ADMIN_EMAIL=admin@tuempresa.com,TAVUS_PAL_ID=TU_PAL_ID,GOOGLE_SHEETS_SPREADSHEET_ID=TU_SPREADSHEET_ID,AUTO_SYNC_ENABLED=true,AUTO_SYNC_INTERVAL_MINUTES=30,AUTO_SYNC_ON_START=true" \
  --set-secrets "AUTH_JWT_SECRET=auth-jwt-secret:latest,DB_PASSWORD=db-password:latest,TAVUS_API_KEY=tavus-api-key:latest,ADMIN_PASSWORD=admin-password:latest,GEMINI_API_KEY=gemini-api-key:latest"
```

Notas:

- `--allow-unauthenticated` es necesario porque la aplicacion tiene su propio
  login. Si prefieres protegerla ademas con IAP, quita esta bandera y configura
  Identity-Aware Proxy.
- `--max-instances 1` evita que dos instancias sincronicen el mismo PAL a la vez
  (los bloqueos de sincronizacion viven en memoria).
- `--no-cpu-throttling` mantiene la CPU durante la sincronizacion en segundo
  plano.
- `--min-instances 1` evita que la instancia se apague entre pasos; si aceptas
  el trade-off de costo, puedes bajarlo a 0 y lanzar la sincronizacion con
  Cloud Scheduler (la instancia se levanta al recibir la peticion).

Al terminar, obtén la URL:

```bash
export SERVICE_URL="$(gcloud run services describe "$SERVICE" --region "$REGION" --format='value(status.url)')"
echo "$SERVICE_URL"
```

Abre esa URL, inicia sesion con `ADMIN_EMAIL` / `ADMIN_PASSWORD` y la app
conectara con Tavus automaticamente si las credenciales del servidor estan
definidas.

### Sincronizacion automatica: interna vs Cloud Scheduler

La app puede sincronizarse sola:

- `AUTO_SYNC_ENABLED=true` (por defecto),
- `AUTO_SYNC_ON_START=true` (unos segundos despues de arrancar),
- `AUTO_SYNC_INTERVAL_MINUTES=30` (0 = solo al iniciar).

Ese temporizador vive dentro del proceso. En Cloud Run solo funciona de forma
fiable con la instancia activa (`--min-instances 1`). Si usas
`--min-instances 0`, desactiva el temporizador interno
(`AUTO_SYNC_ENABLED=false`) y usa **Cloud Scheduler** (siguiente seccion) para
despertar el servicio y lanzar la sincronizacion.

## 7. Sincronizacion automatica con Cloud Scheduler

> Usa esta seccion si despliegas con `min-instances=0` o si prefieres un
> programador externo. Si usas `min-instances=1`, el temporizador interno
> (`AUTO_SYNC_*`) ya hace el trabajo; puedes dejar Cloud Scheduler como respaldo.
> Para evitar duplicados, desactiva `AUTO_SYNC_ENABLED` cuando el programador
> externo sea la unica fuente.

1. Crea un token para el endpoint programado:

```bash
export SYNC_TOKEN="$(openssl rand -hex 24)"
printf '%s' "$SYNC_TOKEN" | gcloud secrets create sync-scheduler-token --data-file=-

gcloud secrets add-iam-policy-binding sync-scheduler-token \
  --member="serviceAccount:$SA" \
  --role="roles/secretmanager.secretAccessor"

gcloud run services update "$SERVICE" \
  --region "$REGION" \
  --update-secrets "SYNC_SCHEDULER_TOKEN=sync-scheduler-token:latest"
```

2. Crea el job de Cloud Scheduler (cada 30 minutos, por ejemplo):

```bash
gcloud scheduler jobs create http tavus-sync \
  --location "$REGION" \
  --schedule "*/30 * * * *" \
  --uri "$SERVICE_URL/api/sync/run" \
  --http-method POST \
  --headers "x-sync-token=$SYNC_TOKEN" \
  --attempt-deadline 1800s
```

El endpoint responde `202` de inmediato y la sincronizacion continua en el
servicio. Requiere `TAVUS_API_KEY` y `TAVUS_PAL_ID` configurados en Cloud Run
(por eso se pasan como secretos/variables del servidor).

Para revisar el estado:

```bash
curl -s -H "x-sync-token: $SYNC_TOKEN" "$SERVICE_URL/api/sync/status"
```

## 7.1 IP estatica y dominio

Cloud Run no asigna una IP dedicada al servicio. Para apuntar un dominio con una
IP estatica se usa un **Application Load Balancer externo global** con un
**serverless NEG**:

1. Reservar una IP externa global estatica en **VPC network → IP addresses**.
2. Crear un **Application Load Balancer (HTTP/S)** global externo.
3. Backend: **Serverless network endpoint group** apuntando al servicio de Cloud
   Run.
4. Frontend: HTTPS con la IP reservada y un certificado administrado por Google.
5. En el DNS del dominio, crear un registro **A** hacia la IP estatica.
6. Esperar la emision del certificado y cambiar el ingress de Cloud Run a
   **Internal and Cloud Load Balancing**.

El paso a paso con nombres de menu esta en
[`deploy/gcp/DEPLOY-CONSOLE.md`](../deploy/gcp/DEPLOY-CONSOLE.md), seccion 7.

> Si solo necesitas un dominio y no una IP dedicada, Cloud Run permite
> **Dominios personalizados** con un CNAME a `ghs.googlehosted.com`. Para una IP
> propia, usa el load balancer.

## 8. Crear o cambiar usuarios en produccion

Con la aplicacion desplegada, el administrador puede crear usuarios, cambiar
roles, activar/desactivar cuentas y restablecer contraseñas desde la vista
**Usuarios**. No necesitas CLI para el dia a dia.

El primer administrador se crea solo si `ADMIN_EMAIL` y `ADMIN_PASSWORD` estan
definidos y la tabla `users` esta vacia. Para agregar usuarios por CLI (por
ejemplo, si olvidaste la contraseña del unico administrador), ejecuta el script
contra la misma base usando Cloud SQL Auth Proxy:

```bash
# En una maquina con acceso al proyecto
cloud-sql-proxy "$CONNECTION" --port 3307 &

DATABASE_URL="mysql://$DB_USER:$DB_PASSWORD@127.0.0.1:3307/$DB_NAME" \
  npm --workspace backend run user:create -- nuevo@empresa.com "ClaveSegura123" "Nombre" user
```

Alternativa con Cloud Run Jobs: crea un job con la misma imagen, el mismo
`--add-cloudsql-instances` y sobrescribe el comando:

```bash
gcloud run jobs create tavus-user \
  --image "$IMAGE" \
  --region "$REGION" \
  --add-cloudsql-instances "$CONNECTION" \
  --set-env-vars "DB_NAME=$DB_NAME,DB_USER=$DB_USER,DB_SOCKET_PATH=/cloudsql/$CONNECTION" \
  --set-secrets "DB_PASSWORD=db-password:latest" \
  --command node \
  --args "backend/dist/scripts/seedUser.js,nuevo@empresa.com,ClaveSegura123,Nombre,user"

gcloud run jobs execute tavus-user --region "$REGION" --wait
```

## 9. Actualizar la aplicacion

```bash
export IMAGE="$REGION-docker.pkg.dev/$PROJECT_ID/$REPO/$SERVICE:v2"
gcloud builds submit --tag "$IMAGE"
gcloud run deploy "$SERVICE" --image "$IMAGE" --region "$REGION"
```

El esquema se migra automaticamente al arrancar (`CREATE TABLE IF NOT EXISTS`).
Los datos existentes no se borran.

## 10. Alternativa: Cloud Functions

Cloud Run es la opcion recomendada para este proyecto porque:

- Sirve el frontend estatico y la API en el mismo origen.
- Permite trabajos en segundo plano con CPU asignada.
- Maneja respuestas grandes (Excel/CSV) con mas comodidad.

Cloud Functions (2a generacion) puede envolver Express con
`@google-cloud/functions-framework`, pero:

- La CPU se limita despues de responder, por lo que una sincronizacion lanzada
  en segundo plano puede pausarse.
- El frontend debe alojarse aparte (Firebase Hosting, Cloud Storage o similar).
- Las conexiones a Cloud SQL requieren el mismo socket y permisos.

Si necesitas Functions, una arquitectura segura es:

1. Cloud Function para la API y el login.
2. Cloud Run Job o Cloud Run para la sincronizacion en segundo plano.
3. Firebase Hosting para el frontend compilado.

## 11. Solucion de problemas

| Sintoma | Causa / solucion |
| --- | --- |
| `No se pudo conectar a MySQL` | Revisa `DB_SOCKET_PATH=/cloudsql/PROYECTO:REGION:INSTANCIA`, que `--add-cloudsql-instances` este en el servicio y que la cuenta tenga `roles/cloudsql.client`. |
| Cloud Run dice que el contenedor no escucho en `8080` | El backend espera MySQL antes de `app.listen`. Busca `[startup]` en los logs: si `socket=no` o `target=127.0.0.1`, falta la conexion a Cloud SQL. Si `DATABASE_URL` esta definido, tiene prioridad sobre `DB_SOCKET_PATH`; quitalo. |
| `caching_sha2_password` al probar en local | No uses la IP publica. Ejecuta Cloud SQL Auth Proxy en `127.0.0.1:3307` y ajusta `DB_HOST`/`DB_PORT`. En Cloud Run usa `DB_SOCKET_PATH`. |
| `AUTH_JWT_SECRET es obligatorio` | Falta el secreto en Cloud Run o no se monto en la revision. |
| Login responde 401 | El usuario no existe o la contraseña no coincide. Revisa `ADMIN_EMAIL`/`ADMIN_PASSWORD` y crea el usuario con el script. |
| La sincronizacion se queda a medias | Verifica `--no-cpu-throttling`, `--min-instances 1` y que solo haya una instancia (`--max-instances 1`). |
| `429` de Tavus | Baja la concurrencia o aumenta `TAVUS_RATE_LIMIT_MS`. |
| Google Sheets 403 | Comparte la hoja con la cuenta de servicio y habilita la Sheets API. |
| El frontend muestra error de CORS | Usa la misma URL de Cloud Run. Si el frontend esta en otro dominio, agrega el origen a `CORS_ORIGIN`. |
| Cambios de esquema no aplican | Confirma `DB_AUTO_MIGRATE=true` y revisa los logs de arranque. |

## 12. Costos y buenas practicas

- Cloud Run con `min-instances=1` y CPU siempre asignada tiene costo continuo;
  para uso esporadico baja `min-instances=0` y acepta el arranque en frio.
- Cloud SQL es el componente mas costoso; usa la instancia mas pequena que
  soporte tu volumen y activa respaldos.
- Configura alertas de presupuesto.
- No subas `backend/.env` ni `backend/credentials/` a Git ni a la imagen.
- Rota `AUTH_JWT_SECRET` si sospechas que se filtro (invalida todas las sesiones).
- Usa IAP o una VPN si la aplicacion no debe ser publica.
