export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details?: unknown;

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export class TavusApiError extends Error {
  readonly status: number | null;
  readonly code: string;
  readonly retryable: boolean;
  readonly details?: unknown;

  constructor(
    message: string,
    options: {
      status?: number | null;
      code?: string;
      retryable?: boolean;
      details?: unknown;
    } = {},
  ) {
    super(message);
    this.name = 'TavusApiError';
    this.status = options.status ?? null;
    this.code = options.code ?? 'tavus_error';
    this.retryable = options.retryable ?? false;
    this.details = options.details;
  }
}

export function isAuthError(error: unknown): boolean {
  return error instanceof TavusApiError && (error.status === 401 || error.status === 403);
}

export function publicTavusError(error: unknown): string {
  if (error instanceof TavusApiError) {
    if (error.status === 401) return 'Tavus rechazo la API Key (401). Verifica la clave y sus permisos.';
    if (error.status === 403) return 'La API Key no tiene permisos para este recurso (403).';
    if (error.status === 404) return 'La conversacion ya no existe en Tavus (404).';
    if (error.status === 429) return 'Tavus alcanzo el limite de solicitudes (429) despues de los reintentos.';
    if (error.status && error.status >= 500) return `Tavus no esta disponible temporalmente (${error.status}).`;
    return error.message;
  }
  if (error instanceof Error) return error.message;
  return 'Error desconocido al consultar Tavus.';
}
