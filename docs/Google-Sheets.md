# Integracion con Google Sheets

Esta aplicacion lee una hoja de Google en modo **solo lectura** para mostrar la base de clientes y cruzarla con las conversaciones de Tavus por `ID conversación`.

La hoja **no pertenece a un proyecto de GCP**. Vive en Google Drive. El proyecto de GCP solo aporta la cuenta de servicio y la habilitacion de la API.

---

## 1. Configuracion

### Credenciales

Se usa una cuenta de servicio (no OAuth de usuario):

```text
backend/credentials/service_account.json
```

Ese directorio esta ignorado por Git. El JSON nunca se envia al frontend.

```env
GOOGLE_APPLICATION_CREDENTIALS=./credentials/service_account.json
GOOGLE_SHEETS_SPREADSHEET_ID=1TjCyQylx4Rtnua1WSOcnu4W43Cv-4fW1LyEQWNdlAEE
GOOGLE_SHEETS_CACHE_TTL_SECONDS=60
GOOGLE_SHEETS_TIMEOUT_MS=20000
GOOGLE_SHEETS_MAX_ROWS=5000
```

Si la ruta es relativa, se resuelve desde `backend/`.

### Google Sheets en Cloud Run

Sin archivo local, el backend usa **Application Default Credentials (ADC)**:

1. Comparte la hoja como **Lector** con el correo de la cuenta de servicio de
   Cloud Run (por ejemplo `tavus-run@PROYECTO.iam.gserviceaccount.com`).
2. Asegurate de que la **Google Sheets API** este habilitada en el proyecto.
3. No definas `GOOGLE_APPLICATION_CREDENTIALS`; el runtime toma sus credenciales
   del metadata server.

Alternativa: guardar el JSON completo en Secret Manager y pasarlo como
`GOOGLE_APPLICATION_CREDENTIALS_JSON` (el backend lo acepta sin escribir el
archivo en disco).

### Requisitos en Google

1. **Google Sheets API** habilitada en el proyecto de GCP al que pertenece la cuenta de servicio.
2. La hoja compartida con el `client_email` del JSON como **Lector**.
3. Scope usado por el backend:
   `https://www.googleapis.com/auth/spreadsheets.readonly`

No se usan permisos de escritura. No se crean, editan ni eliminan filas.

---

## 2. Pestañas leidas

| Pestaña | gid | Columnas principales |
| --- | --- | --- |
| **Enviados** | `95680135` | Fecha y hora, ID conversación, Nombre, Empresa, Teléfono, Correo, Archivo PDF, Link archivo PDF, Envío correo, Envío whatsapp |
| **Leads** | `772664793` | Fecha y hora, ID conversación, Nombre, Empresa, Teléfono, Correo, Etapa alcanzada |
| **Novedades** | `404789686` | Fecha y hora, ID conversación, Empresa, Teléfono, Archivo PDF, Canal, Motivo del fallo |

Los `gid` se resuelven a nombres de pestaña mediante la API. La aplicacion no depende de ellos para leer: usa los nombres.

Los encabezados se normalizan para el cruce (minusculas, sin acentos ni signos), pero la UI muestra el texto original de la hoja.

### Orden por fecha

Las filas se devuelven **de la fecha mas reciente a la mas antigua** antes de
paginar, buscar o exportar. El backend detecta la primera columna cuyo encabezado
sea `Fecha y hora`, `Fecha`, `Fecha de envio`, `Fecha registro`, `Created at` o
`Date` (tambien variantes que contengan `fecha`, `date` o `created`).

Formatos reconocidos:

- `aaaa-mm-dd hh:mm[:ss]` y `aaaa/mm/dd ...`
- `dd/mm/aaaa hh:mm[:ss]` y `dd-mm-aaaa ...` (formato español)
- Cualquier valor que `Date.parse` pueda interpretar

Las filas sin fecha valida quedan al final, conservando el orden original de la
hoja. El CSV exportado tambien sale ordenado.

---

## 3. Cruce con Tavus

```text
ID conversación (Sheets)  ==  conversation_id (Tavus)
```

Reglas:

- **Enviados** tiene prioridad sobre **Leads**.
- Si hay varias filas del mismo origen para una conversacion, se usa la de mayor `Fecha y hora`.
- **Novedades** se asocia como lista de incidencias, sin reemplazar los datos de contacto.
- Si no hay coincidencia: `client: null` → “Sin registro de cliente”.

Modelo de cliente devuelto:

```json
{
  "conversationId": "c...",
  "source": "Enviados",
  "date": "2026-09-10 02:43:01",
  "name": "...",
  "company": "...",
  "phone": "...",
  "email": "...",
  "pdfFile": "...pdf",
  "pdfLink": "https://...",
  "emailStatus": "fail",
  "whatsappStatus": "ok",
  "stage": null,
  "incidents": [
    {
      "date": "2026-09-10 02:44:00",
      "channel": "correo",
      "reason": "...",
      "file": "..."
    }
  ]
}
```

### Estados

| Valor en la hoja | Etiqueta UI |
| --- | --- |
| `ok`, `success`, `sent`, `enviado`, `true`, `1` | Enviado |
| `fail`, `failed`, `error`, `fallido`, `false`, `0` | Fallo |
| vacio | Pendiente |
| otro | Se muestra tal cual |

Los estados se muestran en la tarjeta del visor, en la tabla de Base de clientes y en las exportaciones.

---

## 4. Cache

- Pestañas, filas y cruce se guardan en memoria.
- TTL: `GOOGLE_SHEETS_CACHE_TTL_SECONDS` (default 60 s).
- `refresh=1` fuerza una lectura nueva.
- No se persiste nada en disco.
- El backend mantiene el JSON en memoria solo para firmar el token de Google.

---

## 5. API interna

Las rutas de Sheets **no requieren `x-session-id`** de Tavus. Estan pensadas para una app local. Si se despliega en un entorno compartido, deben protegerse con autenticacion.

### Listar pestañas

```http
GET /api/sheets/tabs
```

```json
{
  "tabs": [
    { "name": "Enviados", "gid": 95680135, "rowCount": 1000, "columnCount": 12 },
    { "name": "Leads", "gid": 772664793, "rowCount": 1000, "columnCount": 9 },
    { "name": "Novedades", "gid": 404789686, "rowCount": 1000, "columnCount": 9 }
  ],
  "fetchedAt": "2026-12-02T15:20:00.000Z",
  "spreadsheetUrl": "https://docs.google.com/spreadsheets/d/.../edit"
}
```

### Leer una pestaña

```http
GET /api/sheets?tab=Enviados&refresh=1
```

```json
{
  "table": {
    "tab": "Enviados",
    "headers": ["Fecha y hora", "ID conversación", "..."],
    "rows": [["...", "c...", "..."]],
    "fetchedAt": "2026-12-02T15:20:00.000Z",
    "spreadsheetUrl": "https://docs.google.com/spreadsheets/d/...#gid=95680135"
  },
  "tabs": []
}
```

### Exportar una pestaña a CSV

```http
GET /api/sheets/export?tab=Enviados
```

CSV UTF-8 con BOM, cabeceras originales y proteccion contra inyeccion de formulas.

### Consultar un cliente

```http
GET /api/sheets/lookup/c123456
```

```json
{ "client": { "...": "..." } }
```

Si no existe: `{ "client": null }`.

---

## 6. Integracion en conversaciones

`GET /api/session/conversations` y `GET /api/session/conversations/:id` agregan `client` a cada conversacion. La consulta a Tavus no falla si Sheets no esta disponible: el cruce se omite y se registra un warning sin datos personales.

La tarjeta del visor muestra:

- Nombre, empresa, telefono y correo.
- Archivo y enlace del PDF.
- Estado de envio por correo y WhatsApp.
- Etapa (Leads).
- Novedades/incidencias.

Los exports incluyen hojas **Clientes** y **Novedades**, y el TXT individual agrega un bloque de datos del cliente.

---

## 7. Errores

| Codigo | HTTP | Causa |
| --- | --- | --- |
| `SHEETS_NOT_CONFIGURED` | 503 | Falta `GOOGLE_SHEETS_SPREADSHEET_ID` |
| `SHEETS_CREDENTIALS_MISSING` | 503 | No existe el JSON configurado |
| `SHEETS_AUTH_ERROR` | 503 | JSON invalido o firma fallida |
| `SHEETS_ACCESS_DENIED` | 403 | La hoja no esta compartida con `client_email` |
| `SHEETS_NOT_FOUND` | 404 | ID de hoja incorrecto |
| `SHEET_TAB_NOT_FOUND` | 404 | Pestaña inexistente |
| `SHEETS_RATE_LIMITED` | 429 | Cuota de Google agotada |
| `SHEETS_UNAVAILABLE` | 502 | Fallo de red/timeout |

---

## 8. Seguridad

- Scope de solo lectura.
- El JSON no se sirve por HTTP ni se incluye en el frontend.
- `backend/credentials/` esta en `.gitignore`.
- No se registran filas, telefonos, correos ni URLs de PDF en logs.
- No se escribe en la hoja.
- La cache es en memoria y desaparece al reiniciar.

---

## 9. Verificacion realizada

Se verifico con la cuenta de servicio real:

- Acceso de lectura a la hoja configurada.
- Pestañas **Enviados**, **Leads** y **Novedades** con sus encabezados.
- Cruce de una fila real por `ID conversación`.
- Presencia de nombre, empresa, telefono, correo, enlace PDF y estados de envio.
- Exportacion Excel con hoja **Clientes** y TXT con bloque de cliente.

No se imprimieron ni documentaron datos personales.
