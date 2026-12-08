import dotenv from 'dotenv';
import path from 'node:path';

// backend/.env primero; luego .env del directorio de ejecucion sin sobrescribir.
dotenv.config({ path: path.resolve(__dirname, '..', '.env') });
dotenv.config();

const backendRoot = path.resolve(__dirname, '..');
const isProduction = process.env.NODE_ENV === 'production';

function intEnv(name: string, fallback: number, min: number, max: number): number {
  const raw = process.env[name];
  if (!raw) return fallback;
  const value = Number.parseInt(raw, 10);
  if (!Number.isFinite(value)) return fallback;
  return Math.min(Math.max(value, min), max);
}

function boolEnv(name: string, fallback: boolean): boolean {
  const raw = process.env[name];
  if (!raw) return fallback;
  return ['1', 'true', 'yes', 'on', 'si'].includes(raw.trim().toLowerCase());
}

function resolveBackendPath(value: string): string {
  return path.isAbsolute(value) ? value : path.resolve(backendRoot, value);
}

const maxConcurrency = intEnv('MAX_CONCURRENCY', 5, 1, 10);
const authJwtSecret = (process.env.AUTH_JWT_SECRET || '').trim();

export const config = {
  port: intEnv('PORT', 8787, 1, 65_535),
  tavusBaseUrl: (process.env.TAVUS_BASE_URL || 'https://tavusapi.com').replace(/\/+$/, ''),
  tavusApiKey: (process.env.TAVUS_API_KEY || '').trim(),
  tavusPalId: (process.env.TAVUS_PAL_ID || '').trim(),
  tavusPersonaId: (process.env.TAVUS_PERSONA_ID || '').trim(),
  tavusReplicaId: (process.env.TAVUS_REPLICA_ID || '').trim(),
  corsOrigins: (process.env.CORS_ORIGIN || 'http://localhost:5173,http://127.0.0.1:5173,http://localhost:4173')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean),
  sessionTtlMs: intEnv('SESSION_TTL_MINUTES', 60, 5, 360) * 60_000,
  requestTimeoutMs: intEnv('TAVUS_REQUEST_TIMEOUT_MS', 30_000, 5_000, 120_000),
  maxRetries: intEnv('TAVUS_MAX_RETRIES', 3, 0, 6),
  rateLimitMs: intEnv('TAVUS_RATE_LIMIT_MS', 150, 0, 5_000),
  maxConcurrency,
  defaultConcurrency: Math.min(intEnv('DEFAULT_CONCURRENCY', 3, 1, 10), maxConcurrency),
  pageSize: intEnv('TAVUS_PAGE_SIZE', 100, 1, 100),
  maxPages: intEnv('MAX_PAGES', 500, 1, 10_000),
  /** Sincronizacion automatica con las credenciales del servidor. */
  autoSyncEnabled: boolEnv('AUTO_SYNC_ENABLED', true),
  autoSyncIntervalMinutes: intEnv('AUTO_SYNC_INTERVAL_MINUTES', 30, 0, 1_440),
  autoSyncOnStart: boolEnv('AUTO_SYNC_ON_START', true),
  isProduction,
  googleCredentialsPath: resolveBackendPath(
    process.env.GOOGLE_APPLICATION_CREDENTIALS || './credentials/service_account.json',
  ),
  googleCredentialsJson: (process.env.GOOGLE_APPLICATION_CREDENTIALS_JSON || '').trim(),
  googleSheetsSpreadsheetId: (process.env.GOOGLE_SHEETS_SPREADSHEET_ID || '').trim(),
  googleSheetsCacheTtlMs: intEnv('GOOGLE_SHEETS_CACHE_TTL_SECONDS', 60, 0, 3_600) * 1_000,
  googleSheetsTimeoutMs: intEnv('GOOGLE_SHEETS_TIMEOUT_MS', 20_000, 5_000, 60_000),
  googleSheetsMaxRows: intEnv('GOOGLE_SHEETS_MAX_ROWS', 5_000, 1, 50_000),
  translationProvider: (process.env.PERCEPTION_TRANSLATION_PROVIDER || 'gemini').trim().toLowerCase(),
  geminiApiKey: (process.env.GEMINI_API_KEY || '').trim(),
  geminiModel: (process.env.GEMINI_MODEL || 'gemini-2.5-flash-lite').trim(),
  geminiBaseUrl: (
    process.env.GEMINI_BASE_URL || 'https://generativelanguage.googleapis.com/v1beta'
  ).replace(/\/+$/, ''),
  geminiTimeoutMs: intEnv('GEMINI_TIMEOUT_MS', 60_000, 5_000, 120_000),
  db: {
    /** Si se define, tiene prioridad sobre DB_HOST/DB_PORT/DB_USER/DB_PASSWORD/DB_NAME. */
    url: (process.env.DATABASE_URL || '').trim(),
    host: (process.env.DB_HOST || '127.0.0.1').trim(),
    port: intEnv('DB_PORT', 3306, 1, 65_535),
    user: (process.env.DB_USER || 'root').trim(),
    password: process.env.DB_PASSWORD || '',
    name: (process.env.DB_NAME || 'tavus_transcripts').trim(),
    /** Cloud SQL por socket Unix: /cloudsql/PROYECTO:REGION:INSTANCIA */
    socketPath: (process.env.DB_SOCKET_PATH || '').trim(),
    ssl: boolEnv('DB_SSL', false),
    connectionLimit: intEnv('DB_CONNECTION_LIMIT', 10, 1, 50),
    autoMigrate: boolEnv('DB_AUTO_MIGRATE', true),
  },
  auth: {
    jwtSecret:
      authJwtSecret ||
      (isProduction ? '' : 'dev-only-insecure-secret-change-me-in-production'),
    tokenTtlMs: intEnv('AUTH_TOKEN_TTL_HOURS', 168, 1, 24 * 30) * 3_600_000,
    adminEmail: (process.env.ADMIN_EMAIL || '').trim().toLowerCase(),
    adminPassword: process.env.ADMIN_PASSWORD || '',
    adminName: (process.env.ADMIN_NAME || 'Administrador').trim(),
  },
  /** Token para sincronizaciones programadas (Cloud Scheduler). Vacio = deshabilitado. */
  syncToken: (process.env.SYNC_SCHEDULER_TOKEN || '').trim(),
};

export type AppConfig = typeof config;
