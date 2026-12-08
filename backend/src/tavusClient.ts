import { config } from './config';
import { TavusApiError } from './errors';

export interface TavusConversationListItem {
  conversation_id?: string;
  conversation_name?: string;
  status?: string;
  conversation_url?: string;
  callback_url?: string;
  face_id?: string;
  pal_id?: string;
  /** Alias legado que Tavus aun puede devolver en cuentas antiguas. */
  persona_id?: string;
  created_at?: string;
  updated_at?: string;
  [key: string]: unknown;
}

export interface TavusConversationListResponse {
  data?: TavusConversationListItem[];
  total_count?: number | string;
}

export interface TavusPal {
  pal_id?: string;
  pal_name?: string;
  [key: string]: unknown;
}

export interface TavusPersona {
  persona_id?: string;
  persona_name?: string;
  [key: string]: unknown;
}

interface RequestOptions {
  query?: Record<string, string | number | boolean | undefined>;
}

interface DiscoveryProgress {
  page: number;
  scanned: number;
  matched: number;
  totalAccount: number | null;
}

export interface DiscoveryResult {
  conversations: TavusConversationListItem[];
  scanned: number;
  pages: number;
  totalAccount: number | null;
  truncated: boolean;
}

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export class TavusClient {
  private readonly apiKey: string;
  private readonly baseUrl: string;
  private readonly timeoutMs: number;
  private readonly maxRetries: number;
  private readonly minIntervalMs: number;
  private lastRequestAt = 0;

  constructor(
    apiKey: string,
    options: {
      baseUrl?: string;
      timeoutMs?: number;
      maxRetries?: number;
      minIntervalMs?: number;
    } = {},
  ) {
    this.apiKey = apiKey;
    this.baseUrl = (options.baseUrl ?? config.tavusBaseUrl).replace(/\/+$/, '');
    this.timeoutMs = options.timeoutMs ?? config.requestTimeoutMs;
    this.maxRetries = options.maxRetries ?? config.maxRetries;
    this.minIntervalMs = options.minIntervalMs ?? config.rateLimitMs;
  }

  private async throttle(): Promise<void> {
    if (this.minIntervalMs <= 0) return;
    const elapsed = Date.now() - this.lastRequestAt;
    if (elapsed < this.minIntervalMs) {
      await sleep(this.minIntervalMs - elapsed);
    }
    this.lastRequestAt = Date.now();
  }

  private async request<T>(path: string, options: RequestOptions = {}, attempt = 0): Promise<T> {
    await this.throttle();

    const url = new URL(`${this.baseUrl}${path}`);
    for (const [key, value] of Object.entries(options.query ?? {})) {
      if (value !== undefined) url.searchParams.set(key, String(value));
    }

    let response: Response;
    try {
      response = await fetch(url, {
        method: 'GET',
        headers: {
          accept: 'application/json',
          'x-api-key': this.apiKey,
        },
        signal: AbortSignal.timeout(this.timeoutMs),
      });
    } catch (error) {
      if (attempt < this.maxRetries) {
        await this.backoff(attempt, null);
        return this.request<T>(path, options, attempt + 1);
      }
      throw new TavusApiError(
        'No fue posible conectar con Tavus. Revisa tu conexion a internet o el estado del servicio.',
        { code: 'network_error', retryable: true, details: error instanceof Error ? error.message : undefined },
      );
    }

    const rawBody = await response.text();
    let body: unknown = null;
    if (rawBody) {
      try {
        body = JSON.parse(rawBody);
      } catch {
        body = rawBody;
      }
    }

    if (!response.ok) {
      const retryable = response.status === 429 || response.status >= 500;
      if (retryable && attempt < this.maxRetries) {
        await this.backoff(attempt, response.headers.get('retry-after'));
        return this.request<T>(path, options, attempt + 1);
      }

      throw new TavusApiError(this.extractErrorMessage(body, response.status), {
        status: response.status,
        code: this.extractErrorCode(body, response.status),
        retryable,
        details: typeof body === 'string' ? body.slice(0, 300) : body,
      });
    }

    if (body === null) return {} as T;
    return body as T;
  }

  private backoff(attempt: number, retryAfterHeader: string | null): Promise<void> {
    if (retryAfterHeader) {
      const seconds = Number.parseFloat(retryAfterHeader);
      if (Number.isFinite(seconds) && seconds >= 0) {
        return sleep(Math.min(seconds * 1000, 15_000));
      }
      const date = Date.parse(retryAfterHeader);
      if (Number.isFinite(date)) {
        return sleep(Math.min(Math.max(date - Date.now(), 0), 15_000));
      }
    }
    const base = 600 * 2 ** attempt;
    const jitter = Math.floor(Math.random() * 350);
    return sleep(Math.min(base + jitter, 10_000));
  }

  private extractErrorMessage(body: unknown, status: number): string {
    if (body && typeof body === 'object') {
      const record = body as Record<string, unknown>;
      if (typeof record.message === 'string' && record.message.trim()) return record.message.trim();
      if (typeof record.error === 'string' && record.error.trim()) return record.error.trim();
      if (record.error && typeof record.error === 'object') {
        const nested = record.error as Record<string, unknown>;
        if (typeof nested.message === 'string' && nested.message.trim()) return nested.message.trim();
      }
    }
    if (typeof body === 'string' && body.trim() && body.length < 300) return body.trim();
    return `Tavus respondio con HTTP ${status}.`;
  }

  private extractErrorCode(body: unknown, status: number): string {
    if (body && typeof body === 'object') {
      const record = body as Record<string, unknown>;
      if (typeof record.error_type === 'string') return record.error_type;
      if (typeof record.code === 'string') return record.code;
      if (record.error && typeof record.error === 'object') {
        const nested = record.error as Record<string, unknown>;
        if (typeof nested.code === 'string') return nested.code;
      }
    }
    if (status === 401) return 'unauthorized';
    if (status === 403) return 'forbidden';
    if (status === 404) return 'not_found';
    if (status === 429) return 'rate_limited';
    return 'tavus_error';
  }

  async getPal(palId: string): Promise<TavusPal> {
    return this.request<TavusPal>(`/v2/pals/${encodeURIComponent(palId)}`);
  }

  /** Endpoint legado para cuentas que aun usan persona_id. */
  async getPersona(personaId: string): Promise<TavusPersona> {
    return this.request<TavusPersona>(`/v2/personas/${encodeURIComponent(personaId)}`);
  }

  async listConversations(page: number, limit: number): Promise<TavusConversationListResponse> {
    return this.request<TavusConversationListResponse>('/v2/conversations', {
      query: { page, limit },
    });
  }

  async getConversation(conversationId: string): Promise<Record<string, unknown>> {
    return this.request<Record<string, unknown>>(
      `/v2/conversations/${encodeURIComponent(conversationId)}`,
      { query: { verbose: true } },
    );
  }

  /**
   * Recorre TODAS las paginas de conversaciones de la cuenta y filtra por pal_id.
   * La API no ofrece filtro por PAL ni por fecha: el filtrado es local.
   */
  async discoverAllConversations(
    palIdOrAliases: string | string[],
    onProgress?: (progress: DiscoveryProgress) => void,
  ): Promise<DiscoveryResult> {
    const aliases = Array.from(
      new Set(
        (Array.isArray(palIdOrAliases) ? palIdOrAliases : [palIdOrAliases])
          .map((value) => value.trim())
          .filter(Boolean),
      ),
    );
    if (aliases.length === 0) {
      throw new TavusApiError('No se indico un PAL o persona para filtrar conversaciones.', {
        code: 'missing_pal',
      });
    }

    const pageSizes = Array.from(new Set([config.pageSize, 50, 10])).filter((size) => size > 0);
    let limit = pageSizes[0];
    let firstPage: TavusConversationListResponse | null = null;
    let lastError: unknown = null;

    for (const candidate of pageSizes) {
      try {
        firstPage = await this.listConversations(1, candidate);
        limit = candidate;
        lastError = null;
        break;
      } catch (error) {
        lastError = error;
        if (error instanceof TavusApiError && error.status === 400) continue;
        throw error;
      }
    }

    if (!firstPage) throw lastError instanceof Error ? lastError : new Error('No se pudo listar conversaciones.');

    const seen = new Map<string, TavusConversationListItem>();
    let scanned = 0;
    let pages = 0;
    let totalAccount = normalizeTotal(firstPage.total_count);
    let truncated = false;

    for (let page = 1; page <= config.maxPages; page += 1) {
      const response = page === 1 ? firstPage : await this.listConversations(page, limit);
      const data = Array.isArray(response.data) ? response.data : [];
      pages = page;
      scanned += data.length;
      const pageTotal = normalizeTotal(response.total_count);
      if (pageTotal !== null) totalAccount = pageTotal;

      for (const item of data) {
        const id = typeof item?.conversation_id === 'string' ? item.conversation_id : null;
        if (!id) continue;
        if (!seen.has(id)) seen.set(id, item);
      }

      onProgress?.({
        page,
        scanned,
        matched: countMatches(seen, aliases),
        totalAccount,
      });

      if (data.length === 0) break;
      if (totalAccount !== null && totalAccount > 0 && scanned >= totalAccount) break;
      // Algunos servidores limitan el page size por debajo del solicitado:
      // solo usamos la pagina corta como fin cuando no hay total_count.
      if (totalAccount === null && data.length < limit) break;

      if (page === config.maxPages) {
        truncated = true;
        break;
      }
    }

    const conversations = Array.from(seen.values()).filter((item) =>
      aliases.some((alias) => conversationMatchesPal(item, alias)),
    );

    return {
      conversations,
      scanned,
      pages,
      totalAccount: totalAccount ?? scanned,
      truncated,
    };
  }
}

function normalizeTotal(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string') {
    const parsed = Number.parseInt(value, 10);
    if (Number.isFinite(parsed)) return parsed;
  }
  return null;
}

function countMatches(map: Map<string, TavusConversationListItem>, aliases: string[]): number {
  let count = 0;
  for (const item of map.values()) {
    if (aliases.some((alias) => conversationMatchesPal(item, alias))) count += 1;
  }
  return count;
}

function conversationMatchesPal(item: TavusConversationListItem, alias: string): boolean {
  const palId = typeof item.pal_id === 'string' ? item.pal_id.trim() : '';
  const personaId = typeof item.persona_id === 'string' ? item.persona_id.trim() : '';
  return palId === alias || personaId === alias;
}

export function conversationPalId(item: TavusConversationListItem): string | null {
  const candidate = item.pal_id ?? item.persona_id;
  return typeof candidate === 'string' && candidate.trim() ? candidate.trim() : null;
}
