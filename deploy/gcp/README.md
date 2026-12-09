# Despliegue en Google Cloud

Archivos de esta carpeta:

| Archivo | Uso |
| --- | --- |
| `DEPLOY-CONSOLE.md` | Guia paso a paso desde la consola de GCP, con Cloud SQL, secretos, Cloud Run, IP estatica y dominio |
| `cloudbuild.yaml` | Construye y sube la imagen a Artifact Registry |
| `env.example` | Plantilla de variables de entorno para Cloud Run |

## Construir la imagen

Desde la raiz del repositorio y con `gcloud` autenticado:

```bash
gcloud config set project PROJECT_ID

gcloud builds submit \
  --config deploy/gcp/cloudbuild.yaml \
  --substitutions=_REGION=us-central1,_REPO=tavus,_SERVICE=tavus-transcripts,_TAG=v1 \
  .
```

La imagen queda en:

```text
us-central1-docker.pkg.dev/PROJECT_ID/tavus/tavus-transcripts:v1
```

## Desplegar

Sigue [`DEPLOY-CONSOLE.md`](DEPLOY-CONSOLE.md). Resumen:

1. Crear Cloud SQL MySQL 8, base `tavus_transcripts` y usuario `tavus`.
2. Crear secretos en Secret Manager.
3. Crear la cuenta de servicio `tavus-run` con Cloud SQL Client, Secret Manager
   Secret Accessor y Artifact Registry Reader.
4. Construir la imagen con `cloudbuild.yaml`.
5. Crear el servicio en Cloud Run usando `DB_SOCKET_PATH` (no la IP publica).
6. Reservar una IP estatica y crear un Application Load Balancer global con un
   serverless NEG.
7. Apuntar el dominio (registro A) a la IP estatica.
8. Cambiar el ingress de Cloud Run a **Internal and Cloud Load Balancing**.

## Error `caching_sha2_password`

En Cloud Run se resuelve usando `DB_SOCKET_PATH` y la conexion de Cloud SQL.
En local, usa Cloud SQL Auth Proxy en `127.0.0.1:3307`; no conectes el backend a
la IP publica.
