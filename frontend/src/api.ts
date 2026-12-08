import type {
  AdminUser,
  AuthUser,
  ConversationDetail,
  ConversationSummary,
  JobStatus,
  PerceptionData,
  PublicConfig,
  SessionInfo,
  SheetTable,
  SheetTabInfo,
} from './types';

const API_BASE = (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/+$/, '') || '/api';
const AUTH_STORAGE_KEY = 'tavus-transcript.auth';

let currentSessionId: string | null = null;
let authToken: string | null =
  typeof window !== 'undefined' ? window.localStorage.getItem(AUTH_STORAGE_KEY) : null;

export function setAuthToken(token: string | null): void {
  authToken = token;
  if (typeof window === 'undefined') return;
  if (token) window.localStorage.setItem(AUTH_STORAGE_KEY, token);
  else window.localStorage.removeItem(AUTH_STORAGE_KEY);
}

export function getAuthToken(): string | null {
  return authToken;
}

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

export function setApiSession(sessionId: string | null): void {
  currentSessionId = sessionId;
}

export interface LoginResponse {
  token: string;
  expiresAt: string;
  user: AuthUser;
}

export async function login(email: string, password: string): Promise<LoginResponse> {
  return request('/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email, password }),
  });
}

export async function fetchMe(): Promise<{ user: AuthUser }> {
  return request('/auth/me');
}

export async function logout(): Promise<void> {
  try {
    await request('/auth/logout', { method: 'POST' });
  } finally {
    setAuthToken(null);
  }
}

export async function changePassword(currentPassword: string, newPassword: string): Promise<void> {
  await request('/auth/change-password', {
    method: 'POST',
    body: JSON.stringify({ currentPassword, newPassword }),
  });
}

export async function fetchAdminUsers(): Promise<{ users: AdminUser[] }> {
  return request('/admin/users');
}

export async function createAdminUser(input: {
  email: string;
  password: string;
  name?: string;
  role: 'admin' | 'user';
}): Promise<{ user: AdminUser }> {
  return request('/admin/users', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export async function updateAdminUser(
  userId: string,
  input: { name?: string; role?: 'admin' | 'user'; isActive?: boolean },
): Promise<{ user: AdminUser }> {
  return request(`/admin/users/${encodeURIComponent(userId)}`, {
    method: 'PATCH',
    body: JSON.stringify(input),
  });
}

export async function resetAdminUserPassword(
  userId: string,
  newPassword: string,
): Promise<void> {
  await request(`/admin/users/${encodeURIComponent(userId)}/reset-password`, {
    method: 'POST',
    body: JSON.stringify({ newPassword }),
  });
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  if (init.body !== undefined) headers.set('Content-Type', 'application/json');
  headers.set('Accept', 'application/json');
  if (authToken) headers.set('Authorization', `Bearer ${authToken}`);
  if (currentSessionId) headers.set('x-session-id', currentSessionId);

  let response: Response;
  try {
    response = await fetch(`${API_BASE}${path}`, { ...init, headers });
  } catch {
    throw new ApiError(0, 'NETWORK_ERROR', 'No se pudo conectar con el backend. Verifica que este en ejecucion.');
  }

  if (response.status === 204) return undefined as T;

  const text = await response.text();
  let payload: unknown = null;
  if (text) {
    try {
      payload = JSON.parse(text);
    } catch {
      payload = null;
    }
  }

  if (!response.ok) {
    const body = payload as { error?: { code?: string; message?: string } } | null;
    const code = body?.error?.code ?? 'REQUEST_FAILED';
    if (response.status === 401 && code.startsWith('AUTH_')) {
      setAuthToken(null);
    }
    throw new ApiError(
      response.status,
      code,
      body?.error?.message ?? `La solicitud fallo (HTTP ${response.status}).`,
    );
  }

  return payload as T;
}

export async function createSession(
  apiKey: string,
  palId: string,
): Promise<{ sessionId: string; session: SessionInfo }> {
  return request('/session', {
    method: 'POST',
    body: JSON.stringify({ apiKey, palId }),
  });
}

export async function fetchPublicConfig(): Promise<PublicConfig> {
  return request('/config');
}

export async function createSessionWithDefaults(): Promise<{
  sessionId: string;
  session: SessionInfo;
}> {
  return request('/session', {
    method: 'POST',
    body: JSON.stringify({ useDefaults: true }),
  });
}

export async function fetchSession(): Promise<{ session: SessionInfo }> {
  return request('/session');
}

export async function deleteSession(): Promise<void> {
  await request('/session', { method: 'DELETE' });
}

export async function startExtraction(concurrency: number): Promise<{ job: JobStatus }> {
  return request('/session/extract', {
    method: 'POST',
    body: JSON.stringify({ concurrency }),
  });
}

export async function fetchJob(): Promise<{ job: JobStatus | null }> {
  return request('/session/job');
}

export async function retryFailed(): Promise<{ job: JobStatus }> {
  return request('/session/job/retry', { method: 'POST' });
}

export async function fetchConversations(): Promise<{ conversations: ConversationSummary[] }> {
  return request('/session/conversations');
}

export async function fetchConversation(conversationId: string): Promise<ConversationDetail> {
  const result = await request<{ conversation: ConversationDetail }>(
    `/session/conversations/${encodeURIComponent(conversationId)}`,
  );
  return result.conversation;
}

export async function translatePerception(
  conversationId: string,
  force = false,
): Promise<{ perception: PerceptionData; translation: PerceptionData['translation'] }> {
  return request(`/session/conversations/${encodeURIComponent(conversationId)}/perception/translate`, {
    method: 'POST',
    body: JSON.stringify({ force }),
  });
}

export type ExportKind = 'excel' | 'csv';

export async function downloadExport(kind: ExportKind): Promise<void> {
  await downloadFile(`/session/export/${kind}`, `tavus-transcripciones.${kind === 'excel' ? 'xlsx' : 'csv'}`);
}

export interface SheetResponse {
  table: SheetTable;
  tabs: SheetTabInfo[];
  spreadsheetUrl: string;
}

export async function fetchSheetTabs(): Promise<{
  tabs: SheetTabInfo[];
  fetchedAt: string;
  spreadsheetUrl: string;
}> {
  return request('/sheets/tabs');
}

export async function fetchSheet(tab: string, refresh = false): Promise<SheetResponse> {
  const query = new URLSearchParams({ tab });
  if (refresh) query.set('refresh', '1');
  return request(`/sheets?${query.toString()}`);
}

export async function downloadSheetCsv(tab: string): Promise<void> {
  await downloadFile(
    `/sheets/export?tab=${encodeURIComponent(tab)}`,
    `google-sheets-${tab.toLowerCase()}.csv`,
  );
}

export async function downloadTxt(conversationId: string): Promise<void> {
  await downloadFile(
    `/session/conversations/${encodeURIComponent(conversationId)}/txt`,
    `tavus-${conversationId}.txt`,
  );
}

async function downloadFile(path: string, fallbackName: string): Promise<void> {
  const headers = new Headers();
  if (authToken) headers.set('Authorization', `Bearer ${authToken}`);
  if (currentSessionId) headers.set('x-session-id', currentSessionId);

  let response: Response;
  try {
    response = await fetch(`${API_BASE}${path}`, { headers });
  } catch {
    throw new ApiError(0, 'NETWORK_ERROR', 'No se pudo conectar con el backend.');
  }

  if (!response.ok) {
    const text = await response.text();
    let message = `No se pudo descargar el archivo (HTTP ${response.status}).`;
    try {
      const body = JSON.parse(text) as { error?: { code?: string; message?: string } };
      if (body.error?.message) message = body.error.message;
      if (response.status === 401 && body.error?.code?.startsWith('AUTH_')) {
        setAuthToken(null);
      }
    } catch {
      // Sin JSON, se conserva el mensaje generico.
    }
    throw new ApiError(response.status, 'DOWNLOAD_FAILED', message);
  }

  const blob = await response.blob();
  const disposition = response.headers.get('content-disposition') ?? '';
  const match = /filename="?([^";]+)"?/i.exec(disposition);
  const filename = match?.[1]?.trim() || fallbackName;

  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 2000);
}
