import { existsSync } from 'node:fs';
import { GoogleAuth } from 'google-auth-library';
import { config } from './config';
import { ApiError } from './errors';
import type {
  ClientIncident,
  ClientRecord,
  SheetTable,
  SheetTabInfo,
  SheetTabsInfo,
} from './types';

const SHEETS_API = 'https://sheets.googleapis.com/v4/spreadsheets';
const SHEETS_SCOPE = 'https://www.googleapis.com/auth/spreadsheets.readonly';
const PREFERRED_TAB_ORDER = ['Enviados', 'Leads', 'Novedades'];

interface CachedValue<T> {
  value: T;
  storedAt: number;
}

interface SheetMetadataResponse {
  properties?: { title?: string };
  spreadsheetUrl?: string;
  sheets?: Array<{
    properties?: {
      sheetId?: number;
      title?: string;
      gridProperties?: { rowCount?: number; columnCount?: number };
    };
  }>;
}

interface SheetValuesResponse {
  range?: string;
  values?: string[][];
}

interface HeaderMap {
  headers: string[];
  index: Map<string, number>;
}

class GoogleSheetsService {
  private auth: GoogleAuth | null = null;
  private tabsCache: CachedValue<SheetTabsInfo> | null = null;
  private tablesCache = new Map<string, CachedValue<SheetTable>>();
  private clientsCache: CachedValue<Map<string, ClientRecord>> | null = null;

  isConfigured(): boolean {
    return Boolean(config.googleSheetsSpreadsheetId);
  }

  async getTabs(force = false): Promise<SheetTabsInfo> {
    if (!force && this.tabsCache && this.isFresh(this.tabsCache)) return this.tabsCache.value;

    const metadata = await this.apiGet<SheetMetadataResponse>(
      '?fields=properties.title,spreadsheetUrl,sheets.properties(sheetId,title,gridProperties)',
    );

    const tabs: SheetTabInfo[] = (metadata.sheets ?? [])
      .map((sheet) => {
        const properties = sheet.properties ?? {};
        return {
          name: (properties.title ?? '').trim(),
          gid: typeof properties.sheetId === 'number' ? properties.sheetId : null,
          rowCount: properties.gridProperties?.rowCount ?? null,
          columnCount: properties.gridProperties?.columnCount ?? null,
        };
      })
      .filter((tab) => tab.name.length > 0)
      .sort((a, b) => tabOrder(a.name) - tabOrder(b.name) || a.name.localeCompare(b.name));

    const value: SheetTabsInfo = {
      tabs,
      fetchedAt: new Date().toISOString(),
      spreadsheetUrl:
        metadata.spreadsheetUrl ??
        `https://docs.google.com/spreadsheets/d/${config.googleSheetsSpreadsheetId}/edit`,
    };

    this.tabsCache = { value, storedAt: Date.now() };
    return value;
  }

  async getTable(tabName: string, force = false): Promise<SheetTable> {
    const tabs = await this.getTabs(force);
    const tab = tabs.tabs.find((item) => normalizeKey(item.name) === normalizeKey(tabName));
    if (!tab) {
      throw new ApiError(
        404,
        'SHEET_TAB_NOT_FOUND',
        `La pestaña "${tabName}" no existe en la hoja configurada.`,
      );
    }

    const cacheKey = tab.name;
    const cached = this.tablesCache.get(cacheKey);
    if (!force && cached && this.isFresh(cached)) return cached.value;

    const escapedTab = tab.name.replace(/'/g, "''");
    const range = `'${escapedTab}'!A1:ZZ${config.googleSheetsMaxRows}`;
    const values = await this.apiGet<SheetValuesResponse>(
      `/values/${encodeURIComponent(range)}?majorDimension=ROWS&valueRenderOption=FORMATTED_VALUE&dateTimeRenderOption=FORMATTED_STRING`,
    );

    const rawRows = values.values ?? [];
    const rawHeaders = rawRows[0] ?? [];
    const width = rawRows.reduce((max, row) => Math.max(max, row.length), rawHeaders.length);
    const headers = Array.from({ length: width }, (_, index) => {
      const clean = String(rawHeaders[index] ?? '').replace(/^\uFEFF/, '').trim();
      return clean || `Columna ${index + 1}`;
    });

    const rows = rawRows
      .slice(1)
      .map((row) => Array.from({ length: width }, (_, index) => String(row[index] ?? '').trim()))
      .filter((row) => row.some((cell) => cell.length > 0));

    // La base de clientes se muestra con los registros mas recientes primero.
    const sortedRows = sortRowsByDateDesc(rows, headers);

    const spreadsheetUrl =
      tab.gid !== null ? `${tabs.spreadsheetUrl.split('#')[0]}#gid=${tab.gid}` : tabs.spreadsheetUrl;
    const value: SheetTable = {
      tab: tab.name,
      headers,
      rows: sortedRows,
      fetchedAt: new Date().toISOString(),
      spreadsheetUrl,
    };

    this.tablesCache.set(cacheKey, { value, storedAt: Date.now() });
    return value;
  }

  async getClient(conversationId: string): Promise<ClientRecord | null> {
    const clients = await this.getClientIndex();
    return clients.get(conversationId) ?? null;
  }

  async getClientIndex(force = false): Promise<Map<string, ClientRecord>> {
    if (!force && this.clientsCache && this.isFresh(this.clientsCache)) {
      return this.clientsCache.value;
    }

    const [sent, leads, incidents] = await Promise.all([
      this.getTableSafe('Enviados', force),
      this.getTableSafe('Leads', force),
      this.getTableSafe('Novedades', force),
    ]);

    const incidentMap = new Map<string, ClientIncident[]>();
    if (incidents) {
      const map = buildHeaderMap(incidents.headers);
      for (const row of incidents.rows) {
        const conversationId = cell(row, map, ['idconversacion', 'conversationid', 'idconversation']);
        if (!conversationId) continue;
        const list = incidentMap.get(conversationId) ?? [];
        list.push({
          date: cell(row, map, ['fechayhora', 'fecha']) || null,
          channel: cell(row, map, ['canal']) || null,
          reason: cell(row, map, ['motivodelfallo', 'motivo']) || null,
          file: cell(row, map, ['archivopdf', 'archivo']) || null,
        });
        incidentMap.set(conversationId, list);
      }
    }

    const clients = new Map<string, ClientRecord>();

    if (sent) {
      const map = buildHeaderMap(sent.headers);
      for (const row of sent.rows) {
        const conversationId = cell(row, map, ['idconversacion', 'conversationid', 'idconversation']);
        if (!conversationId) continue;
        const record = toClientRecord(row, map, conversationId, 'Enviados');
        const current = clients.get(conversationId);
        if (!current || isNewerOrEqual(record.date, current.date)) {
          clients.set(conversationId, record);
        }
      }
    }

    if (leads) {
      const map = buildHeaderMap(leads.headers);
      for (const row of leads.rows) {
        const conversationId = cell(row, map, ['idconversacion', 'conversationid', 'idconversation']);
        if (!conversationId) continue;
        if (clients.has(conversationId)) continue; // Enviados tiene prioridad.
        const record = toClientRecord(row, map, conversationId, 'Leads');
        const current = clients.get(conversationId);
        if (!current || isNewerOrEqual(record.date, current.date)) {
          clients.set(conversationId, record);
        }
      }
    }

    for (const record of clients.values()) {
      record.incidents = incidentMap.get(record.conversationId) ?? [];
    }

    this.clientsCache = { value: clients, storedAt: Date.now() };
    return clients;
  }

  /**
   * Variante tolerante para el cruce con Tavus: si la hoja falla o no esta
   * configurada, las conversaciones siguen funcionando sin datos de cliente.
   */
  async getClientIndexSafe(): Promise<Map<string, ClientRecord>> {
    if (!this.isConfigured()) return new Map();
    try {
      return await this.getClientIndex();
    } catch (error) {
      const message = error instanceof Error ? error.message.slice(0, 200) : 'Error desconocido';
      console.warn(`[sheets] No se pudo cargar la base de clientes: ${message}`);
      return new Map();
    }
  }

  private async getTableSafe(tab: string, force: boolean): Promise<SheetTable | null> {
    try {
      return await this.getTable(tab, force);
    } catch (error) {
      if (error instanceof ApiError && error.status === 404) return null;
      throw error;
    }
  }

  private isFresh(cached: CachedValue<unknown>): boolean {
    return Date.now() - cached.storedAt <= config.googleSheetsCacheTtlMs;
  }

  private getAuth(): GoogleAuth {
    if (!config.googleSheetsSpreadsheetId) {
      throw new ApiError(
        503,
        'SHEETS_NOT_CONFIGURED',
        'Google Sheets no esta configurado. Define GOOGLE_SHEETS_SPREADSHEET_ID en backend/.env.',
      );
    }
    if (!this.auth) {
      try {
        if (config.googleCredentialsJson) {
          // Cloud Run / Functions: el JSON llega como secreto en una variable.
          const credentials = JSON.parse(config.googleCredentialsJson) as Record<string, unknown>;
          this.auth = new GoogleAuth({ credentials, scopes: [SHEETS_SCOPE] });
        } else if (config.googleCredentialsPath && existsSync(config.googleCredentialsPath)) {
          this.auth = new GoogleAuth({
            keyFile: config.googleCredentialsPath,
            scopes: [SHEETS_SCOPE],
          });
        } else {
          // Application Default Credentials: usa la cuenta de servicio del runtime
          // (Cloud Run) o `gcloud auth application-default login` en local.
          this.auth = new GoogleAuth({ scopes: [SHEETS_SCOPE] });
        }
      } catch {
        throw new ApiError(
          503,
          'SHEETS_CREDENTIALS_INVALID',
          'El JSON de credenciales de Google no es valido. Revisa GOOGLE_APPLICATION_CREDENTIALS_JSON.',
        );
      }
    }
    return this.auth;
  }

  private async apiGet<T>(pathAndQuery: string): Promise<T> {
    const auth = this.getAuth();

    let token: string | null | undefined;
    try {
      const client = await auth.getClient();
      const access = await client.getAccessToken();
      token = access?.token ?? client.credentials?.access_token;
    } catch {
      throw new ApiError(
        503,
        'SHEETS_AUTH_ERROR',
        'No se pudo autenticar con Google. Verifica que el JSON sea una cuenta de servicio valida.',
      );
    }

    if (!token) {
      throw new ApiError(503, 'SHEETS_AUTH_ERROR', 'Google no devolvio un token de acceso.');
    }

    let response: Response;
    try {
      response = await fetch(
        `${SHEETS_API}/${encodeURIComponent(config.googleSheetsSpreadsheetId)}${pathAndQuery}`,
        {
          headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
          signal: AbortSignal.timeout(config.googleSheetsTimeoutMs),
        },
      );
    } catch {
      throw new ApiError(502, 'SHEETS_UNAVAILABLE', 'No fue posible conectar con Google Sheets.');
    }

    if (!response.ok) {
      throw await this.mapError(response);
    }

    return (await response.json()) as T;
  }

  private async mapError(response: Response): Promise<ApiError> {
    let googleMessage = '';
    try {
      const body = (await response.json()) as { error?: { message?: string } };
      googleMessage = body.error?.message?.slice(0, 240) ?? '';
    } catch {
      // Sin cuerpo JSON.
    }

    if (response.status === 401 || response.status === 403) {
      return new ApiError(
        403,
        'SHEETS_ACCESS_DENIED',
        'La cuenta de servicio no tiene acceso a la hoja. Compartela como Lector con el client_email del JSON.',
      );
    }
    if (response.status === 404) {
      return new ApiError(404, 'SHEETS_NOT_FOUND', 'No se encontro la hoja de calculo configurada.');
    }
    if (response.status === 429) {
      return new ApiError(429, 'SHEETS_RATE_LIMITED', 'Google Sheets limito las solicitudes. Intenta de nuevo en unos minutos.');
    }
    return new ApiError(
      502,
      'SHEETS_ERROR',
      googleMessage
        ? `Google Sheets respondio con un error: ${googleMessage}`
        : `Google Sheets respondio con HTTP ${response.status}.`,
    );
  }
}

export const googleSheetsService = new GoogleSheetsService();

function normalizeKey(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

function tabOrder(name: string): number {
  const index = PREFERRED_TAB_ORDER.findIndex((tab) => normalizeKey(tab) === normalizeKey(name));
  return index === -1 ? PREFERRED_TAB_ORDER.length : index;
}

function buildHeaderMap(headers: string[]): HeaderMap {
  const index = new Map<string, number>();
  headers.forEach((header, position) => {
    const key = normalizeKey(header);
    if (key && !index.has(key)) index.set(key, position);
  });
  return { headers, index };
}

function findDateColumnIndex(headers: string[]): number {
  const map = buildHeaderMap(headers);
  const preferred = ['fechayhora', 'fecha', 'fechadeenvio', 'fecharegistro', 'createdat', 'date'];
  for (const key of preferred) {
    const index = map.index.get(key);
    if (index !== undefined) return index;
  }
  for (const [key, index] of map.index) {
    if (key.includes('fecha') || key.includes('date') || key.includes('created')) return index;
  }
  return -1;
}

/** Ordena las filas por la columna de fecha, de mas reciente a mas antigua. */
export function sortRowsByDateDesc(rows: string[][], headers: string[]): string[][] {
  const dateIndex = findDateColumnIndex(headers);
  if (dateIndex < 0) return rows;

  return rows
    .map((row, index) => ({ row, index, time: dateSortValue(row[dateIndex] ?? '') }))
    .sort((a, b) => {
      if (a.time !== null && b.time !== null) return b.time - a.time || a.index - b.index;
      if (a.time !== null) return -1;
      if (b.time !== null) return 1;
      return a.index - b.index;
    })
    .map((item) => item.row);
}

function cell(row: string[], map: HeaderMap, keys: string[]): string {
  for (const key of keys) {
    const index = map.index.get(key);
    if (index !== undefined) {
      const value = row[index];
      if (value !== undefined && value !== null) return String(value).trim();
    }
  }
  return '';
}

function toClientRecord(
  row: string[],
  map: HeaderMap,
  conversationId: string,
  source: 'Enviados' | 'Leads',
): ClientRecord {
  return {
    conversationId,
    source,
    date: cell(row, map, ['fechayhora', 'fecha']) || null,
    name: cell(row, map, ['nombre']) || null,
    company: cell(row, map, ['empresa']) || null,
    phone: cell(row, map, ['telefono']) || null,
    email: cell(row, map, ['correo', 'email']) || null,
    pdfFile: cell(row, map, ['archivopdf']) || null,
    pdfLink: cell(row, map, ['linkarchivopdf', 'linkpdf']) || null,
    emailStatus: cell(row, map, ['enviocorreo', 'estadocorreo']) || null,
    whatsappStatus: cell(row, map, ['enviowhatsapp', 'estadowhatsapp']) || null,
    stage: cell(row, map, ['etapaalcanzada', 'etapa']) || null,
    incidents: [],
  };
}

function isNewerOrEqual(candidate: string | null, current: string | null): boolean {
  const candidateTime = dateSortValue(candidate);
  const currentTime = dateSortValue(current);

  if (candidateTime !== null && currentTime !== null) return candidateTime >= currentTime;
  if (candidateTime !== null) return true;
  if (currentTime !== null) return false;
  // Si ninguna fecha se puede interpretar, la ultima fila leida gana.
  return true;
}

export function dateSortValue(value: string | null): number | null {
  if (!value) return null;
  const trimmed = value.trim();
  if (!trimmed) return null;

  const iso = /^(\d{4})[\/.-](\d{1,2})[\/.-](\d{1,2})(?:[ T](\d{1,2}):(\d{2})(?::(\d{2}))?)?/.exec(
    trimmed,
  );
  if (iso) {
    const [, year, month, day, hour, minute, second] = iso;
    return Date.UTC(
      Number(year),
      Number(month) - 1,
      Number(day),
      Number(hour ?? 0),
      Number(minute ?? 0),
      Number(second ?? 0),
    );
  }

  // Formato espanol habitual: dd/mm/aaaa [hh:mm[:ss]].
  const dmy = /^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{2,4})(?:[ T](\d{1,2}):(\d{2})(?::(\d{2}))?)?/.exec(
    trimmed,
  );
  if (dmy) {
    let first = Number(dmy[1]);
    let second = Number(dmy[2]);
    let year = Number(dmy[3]);
    if (year < 100) year += 2000;

    // Si el primer numero no puede ser mes, o el segundo no puede ser dia,
    // se interpreta como mes/dia; en caso ambiguo se asume dia/mes (español).
    if (first <= 12 && second > 12) {
      [first, second] = [second, first];
    }
    const day = first;
    const month = second;

    if (day >= 1 && day <= 31 && month >= 1 && month <= 12) {
      return Date.UTC(
        year,
        month - 1,
        day,
        Number(dmy[4] ?? 0),
        Number(dmy[5] ?? 0),
        Number(dmy[6] ?? 0),
      );
    }
  }

  const parsed = Date.parse(trimmed);
  return Number.isFinite(parsed) ? parsed : null;
}
