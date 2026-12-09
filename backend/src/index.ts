import path from 'node:path';
import { existsSync } from 'node:fs';
import type { Server } from 'node:http';
import express, { type NextFunction, type Request, type Response } from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { config } from './config';
import { ApiError } from './errors';
import { apiRouter, notFoundHandler } from './routes';
import { sessionStore } from './sessionStore';
import { jobService } from './jobService';
import { closeDatabase, describeDatabaseTarget, initDatabase } from './db';
import { ensureAdminUser } from './auth';
import { serverTavusConfigured, startServerSync } from './syncService';

const app = express();
const listenHost = (process.env.HOST || '0.0.0.0').trim() || '0.0.0.0';

app.disable('x-powered-by');
app.set('trust proxy', 1);

app.use(
  helmet({
    contentSecurityPolicy: config.isProduction
      ? {
          directives: {
            defaultSrc: ["'self'"],
            scriptSrc: ["'self'"],
            styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
            fontSrc: ["'self'", 'https://fonts.gstatic.com', 'data:'],
            imgSrc: ["'self'", 'data:'],
            connectSrc: ["'self'"],
            objectSrc: ["'none'"],
            baseUri: ["'self'"],
            frameAncestors: ["'none'"],
          },
        }
      : false,
    crossOriginEmbedderPolicy: false,
  }),
);

app.use(
  cors((req, callback) => {
    const origin = req.headers.origin;
    const host = req.headers.host;
    let allowed = !origin || config.corsOrigins.includes(origin);

    // Permitir siempre el mismo origen (frontend servido por este backend).
    if (!allowed && origin && host) {
      try {
        allowed = new URL(origin).host === host;
      } catch {
        allowed = false;
      }
    }

    callback(null, {
      origin: allowed,
      methods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization', 'x-auth-token', 'x-session-id', 'x-sync-token'],
      maxAge: 600,
    });
  }),
);

app.use(express.json({ limit: '16kb' }));

app.use((req: Request, res: Response, next: NextFunction) => {
  const startedAt = Date.now();
  res.on('finish', () => {
    // Solo metodo, ruta y estado. Nunca headers, body ni credenciales.
    console.log(`${req.method} ${req.originalUrl.split('?')[0]} ${res.statusCode} ${Date.now() - startedAt}ms`);
  });
  next();
});

app.use('/api', (_req: Request, res: Response, next: NextFunction) => {
  res.setHeader('Cache-Control', 'no-store');
  next();
});
app.use('/api', apiRouter);
app.use('/api', notFoundHandler);

const frontendDist = path.resolve(__dirname, '../../frontend/dist');
if (existsSync(path.join(frontendDist, 'index.html'))) {
  app.use(
    express.static(frontendDist, {
      index: false,
      maxAge: '1h',
      setHeaders(res, filePath) {
        if (filePath.endsWith('index.html')) res.setHeader('Cache-Control', 'no-store');
      },
    }),
  );
  app.get(/^\/(?!api(?:\/|$)).*/, (_req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    res.sendFile(path.join(frontendDist, 'index.html'));
  });
} else {
  app.get('/', (_req: Request, res: Response) => {
    res.json({
      name: 'Tavus Transcript Extractor API',
      status: 'ok',
      hint: 'El frontend no esta compilado. Ejecuta npm run build o usa el servidor de Vite en desarrollo.',
    });
  });
}

app.use((_req: Request, _res: Response, next: NextFunction) => {
  next(new ApiError(404, 'NOT_FOUND', 'Ruta no encontrada.'));
});

app.use((error: unknown, req: Request, res: Response, next: NextFunction) => {
  if (res.headersSent) {
    next(error);
    return;
  }

  if (error instanceof ApiError) {
    res.status(error.status).json({
      error: { code: error.code, message: error.message },
    });
    return;
  }

  if (error instanceof SyntaxError && 'body' in error) {
    res.status(400).json({
      error: { code: 'INVALID_JSON', message: 'El cuerpo de la solicitud no es JSON valido.' },
    });
    return;
  }

  const message = error instanceof Error ? error.message.slice(0, 200) : 'Error desconocido';
  console.error(`[error] ${req.method} ${req.path}: ${message}`);
  res.status(500).json({
    error: { code: 'INTERNAL_ERROR', message: 'Ocurrio un error inesperado en el servidor.' },
  });
});

let server: Server | null = null;
let cleanupTimer: NodeJS.Timeout | null = null;
let autoSyncTimer: NodeJS.Timeout | null = null;
let autoSyncStartTimer: NodeJS.Timeout | null = null;

async function runAutoSync(reason: string): Promise<void> {
  try {
    const job = await startServerSync('auto');
    console.log(`[auto-sync] (${reason}) sincronizacion iniciada: ${job.id}`);
  } catch (error) {
    if (error instanceof Error && error.message === 'JOB_RUNNING') {
      console.log('[auto-sync] ya hay una sincronizacion en curso; se omite esta corrida.');
      return;
    }
    console.warn(
      `[auto-sync] no se pudo iniciar: ${error instanceof Error ? error.message : 'error desconocido'}`,
    );
  }
}

function startAutoSync(): void {
  if (!config.autoSyncEnabled) {
    console.log('[auto-sync] deshabilitado (AUTO_SYNC_ENABLED=false).');
    return;
  }
  if (!serverTavusConfigured()) {
    console.log('[auto-sync] sin TAVUS_API_KEY/TAVUS_PAL_ID; no se programara.');
    return;
  }

  const intervalMs = config.autoSyncIntervalMinutes * 60_000;

  if (config.autoSyncOnStart) {
    autoSyncStartTimer = setTimeout(() => void runAutoSync('inicio'), 5_000);
    autoSyncStartTimer.unref();
  }

  if (intervalMs > 0) {
    autoSyncTimer = setInterval(() => void runAutoSync('intervalo'), intervalMs);
    autoSyncTimer.unref();
  }

  const intervalLabel =
    intervalMs > 0 ? `cada ${config.autoSyncIntervalMinutes} min` : 'solo al iniciar';
  console.log(`[auto-sync] activo (${intervalLabel}).`);
}

function logStartupDiagnostics(): void {
  const frontendIndex = path.join(frontendDist, 'index.html');
  const jwtLength = config.auth.jwtSecret.length;

  console.log('[startup] Iniciando Tavus Transcript Extractor');
  console.log(
    `[startup] NODE_ENV=${config.isProduction ? 'production' : 'development'} PORT=${config.port} HOST=${listenHost}`,
  );
  console.log(
    `[startup] MySQL target=${describeDatabaseTarget()} socket=${config.db.socketPath ? 'si' : 'no'} ` +
      `ssl=${config.db.ssl ? 'si' : 'no'} user=${config.db.user || '(vacio)'} db=${config.db.name || '(vacio)'}`,
  );
  console.log(
    `[startup] AUTH_JWT_SECRET=${jwtLength > 0 ? `definido (${jwtLength} chars)` : 'FALTA'}`,
  );
  console.log(
    `[startup] Frontend dist=${frontendIndex} (${existsSync(frontendIndex) ? 'ok' : 'NO ENCONTRADO'})`,
  );
  console.log(
    `[startup] Tavus defaults=${serverTavusConfigured() ? 'configurados' : 'no configurados'}`,
  );
}

async function bootstrap(): Promise<void> {
  logStartupDiagnostics();
  await initDatabase();
  console.log('[startup] MySQL conectado y esquema verificado.');
  await ensureAdminUser();

  server = app.listen(config.port, listenHost, () => {
    console.log(`Tavus Transcript Extractor API escuchando en ${listenHost}:${config.port}`);
    console.log(`Frontend compilado: ${existsSync(path.join(frontendDist, 'index.html')) ? 'si' : 'no'}`);
    console.log(
      `MySQL: ${config.db.socketPath || config.db.url ? 'socket/url' : `${config.db.host}:${config.db.port}/${config.db.name}`}`,
    );
    startAutoSync();
  });
  server.on('error', (error) => {
    console.error(`[startup] Error del servidor HTTP: ${error.message}`);
    process.exit(1);
  });

  cleanupTimer = setInterval(() => {
    const sessions = sessionStore.cleanup();
    const jobs = jobService.cleanup(config.sessionTtlMs * 2);
    if (sessions > 0 || jobs > 0) {
      console.log(`[cleanup] sesiones=${sessions} jobs=${jobs}`);
    }
  }, 5 * 60_000);
  cleanupTimer.unref();
}

function shutdown(signal: string): void {
  console.log(`Cerrando servidor (${signal})...`);
  if (cleanupTimer) clearInterval(cleanupTimer);
  if (autoSyncTimer) clearInterval(autoSyncTimer);
  if (autoSyncStartTimer) clearTimeout(autoSyncStartTimer);
  sessionStore.clear();
  const finish = () => {
    void closeDatabase().finally(() => process.exit(0));
  };
  if (server) {
    server.close(() => finish());
    setTimeout(finish, 3_000).unref();
  } else {
    finish();
  }
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('unhandledRejection', (reason) => {
  console.error('[unhandledRejection]', reason instanceof Error ? reason.message : 'unknown');
});

void bootstrap().catch((error) => {
  console.error(`[startup] ${error instanceof Error ? error.message : 'Error desconocido'}`);
  process.exit(1);
});
