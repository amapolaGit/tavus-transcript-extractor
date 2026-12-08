import { timingSafeEqual } from 'node:crypto';
import { Router, type NextFunction, type Request, type Response } from 'express';
import { config } from './config';
import { ApiError, TavusApiError, publicTavusError } from './errors';
import { TavusClient } from './tavusClient';
import { sessionStore, type InternalSession } from './sessionStore';
import { jobService } from './jobService';
import { serverPalId, serverTavusConfigured, startServerSync } from './syncService';
import { googleSheetsService } from './googleSheets';
import { translationService } from './translation';
import {
  getAuthUser,
  hashPassword,
  requireAdmin,
  requireAuth,
  signAuthToken,
  validateEmail,
  validatePassword,
  verifyPassword,
} from './auth';
import {
  countActiveAdmins,
  createUser,
  findUserByEmail,
  findUserById,
  listUsers,
  touchLastLogin,
  updateUserPassword,
  updateUserProfile,
  type UserRole,
} from './repositories/usersRepository';
import { ensurePal } from './repositories/conversationsRepository';
import {
  buildCsv,
  buildExcel,
  buildSheetCsv,
  buildTxt,
  exportFilename,
  sheetFilename,
  txtFilename,
} from './exporter';
import { parseConcurrency, requireApiKey, requireConversationId, requirePalId } from './validation';
import type { ClientRecord, ConversationSummary } from './types';

type AsyncHandler = (req: Request, res: Response, next: NextFunction) => Promise<unknown>;

const asyncHandler =
  (handler: AsyncHandler) =>
  (req: Request, res: Response, next: NextFunction): void => {
    handler(req, res, next).catch(next);
  };

const sessionAttempts = new Map<string, number[]>();
const loginAttempts = new Map<string, number[]>();

function rateLimit(
  store: Map<string, number[]>,
  limit: number,
  message: string,
): (req: Request, _res: Response, next: NextFunction) => void {
  return (req, _res, next) => {
    const ip = req.ip ?? 'unknown';
    const now = Date.now();
    const windowMs = 10 * 60_000;
    const attempts = (store.get(ip) ?? []).filter((time) => now - time < windowMs);
    if (attempts.length >= limit) {
      next(new ApiError(429, 'TOO_MANY_ATTEMPTS', message));
      return;
    }
    attempts.push(now);
    store.set(ip, attempts);
    if (store.size > 5_000) {
      for (const [key, times] of store) {
        if (times.every((time) => now - time >= windowMs)) store.delete(key);
      }
    }
    next();
  };
}

const sessionRateLimit = rateLimit(
  sessionAttempts,
  20,
  'Demasiados intentos de conexion. Espera unos minutos.',
);
const loginRateLimit = rateLimit(
  loginAttempts,
  15,
  'Demasiados intentos de inicio de sesion. Espera unos minutos.',
);

function requireSession(req: Request, res: Response, next: NextFunction): void {
  const session = sessionStore.get(req.header('x-session-id'));
  if (!session) {
    next(new ApiError(401, 'SESSION_EXPIRED', 'La sesion no existe o expiro. Vuelve a validar la conexion.'));
    return;
  }
  res.locals.session = session;
  next();
}

function getSession(res: Response): InternalSession {
  return res.locals.session as InternalSession;
}

function withClient(
  conversation: ConversationSummary,
  clients: Map<string, ClientRecord>,
): ConversationSummary {
  return { ...conversation, client: clients.get(conversation.conversationId) ?? null };
}

function isRefreshRequested(value: unknown): boolean {
  return value === '1' || value === 'true';
}

function parseRole(value: unknown, fallback?: UserRole): UserRole {
  if (value === undefined || value === null || value === '') {
    if (fallback) return fallback;
    throw new ApiError(400, 'INVALID_ROLE', 'El rol es obligatorio.');
  }
  if (value === 'admin' || value === 'user') return value;
  throw new ApiError(400, 'INVALID_ROLE', 'El rol debe ser "admin" o "user".');
}

function requireUserId(value: unknown): string {
  if (
    typeof value !== 'string' ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)
  ) {
    throw new ApiError(400, 'INVALID_USER_ID', 'El identificador de usuario no es valido.');
  }
  return value;
}

function mapTavusError(error: unknown, action: string): ApiError {
  if (error instanceof TavusApiError) {
    if (error.status === 401) {
      return new ApiError(401, 'TAVUS_UNAUTHORIZED', 'Tavus rechazo la API Key (401). Revisa que sea valida y este activa.');
    }
    if (error.status === 403) {
      return new ApiError(403, 'TAVUS_FORBIDDEN', 'La API Key no tiene permisos para consultar este recurso.');
    }
    if (error.status === 404) {
      return new ApiError(404, 'TAVUS_NOT_FOUND', `Tavus no encontro el recurso al ${action} (404).`);
    }
    if (error.status === 429) {
      return new ApiError(429, 'TAVUS_RATE_LIMITED', 'Tavus limito las solicitudes (429). Intenta de nuevo en unos minutos.');
    }
    return new ApiError(502, 'TAVUS_ERROR', `No fue posible ${action}: ${error.message}`);
  }
  return new ApiError(502, 'TAVUS_ERROR', `No fue posible ${action}: ${publicTavusError(error)}`);
}

function safeCompare(a: string, b: string): boolean {
  const bufferA = Buffer.from(a);
  const bufferB = Buffer.from(b);
  if (bufferA.length !== bufferB.length) return false;
  return timingSafeEqual(bufferA, bufferB);
}

export const apiRouter = Router();

apiRouter.get('/health', (_req, res) => {
  res.json({ status: 'ok', uptimeSeconds: Math.round(process.uptime()), sessions: sessionStore.size });
});

/* ------------------------------------------------------------------ */
/* Autenticacion (publica: login)                                      */
/* ------------------------------------------------------------------ */

apiRouter.post(
  '/auth/login',
  loginRateLimit,
  asyncHandler(async (req, res) => {
    const email = validateEmail(req.body?.email);
    const password = typeof req.body?.password === 'string' ? req.body.password : '';

    if (!password) {
      throw new ApiError(400, 'INVALID_PASSWORD', 'La contraseña es obligatoria.');
    }

    const user = await findUserByEmail(email);
    const valid = user ? await verifyPassword(password, user.passwordHash) : false;

    if (!user || !valid || !user.isActive) {
      throw new ApiError(
        401,
        'AUTH_INVALID_CREDENTIALS',
        'Correo o contraseña incorrectos. Verifica tus datos e intenta de nuevo.',
      );
    }

    await touchLastLogin(user.id);
    const { token, expiresAt } = signAuthToken(user);

    res.json({
      token,
      expiresAt,
      user: { id: user.id, email: user.email, name: user.name, role: user.role },
    });
  }),
);

apiRouter.get('/auth/me', requireAuth, (req, res) => {
  res.json({ user: getAuthUser(res) });
});

apiRouter.post('/auth/logout', requireAuth, (_req, res) => {
  // El token JWT es stateless: el cliente lo descarta. Se responde 204.
  res.status(204).end();
});

apiRouter.post(
  '/auth/change-password',
  requireAuth,
  asyncHandler(async (req, res) => {
    const authUser = getAuthUser(res);
    const currentPassword = typeof req.body?.currentPassword === 'string' ? req.body.currentPassword : '';
    const newPassword = validatePassword(req.body?.newPassword);

    const user = await findUserByEmail(authUser.email);
    if (!user || !(await verifyPassword(currentPassword, user.passwordHash))) {
      throw new ApiError(400, 'INVALID_CURRENT_PASSWORD', 'La contraseña actual no es correcta.');
    }

    await updateUserPassword(user.id, await hashPassword(newPassword));
    res.status(204).end();
  }),
);

/* ------------------------------------------------------------------ */
/* Sincronizacion programada (Cloud Scheduler)                         */
/* ------------------------------------------------------------------ */

apiRouter.post(
  '/sync/run',
  asyncHandler(async (req, res) => {
    if (!config.syncToken) {
      throw new ApiError(
        503,
        'SYNC_NOT_CONFIGURED',
        'La sincronizacion programada no esta configurada. Define SYNC_SCHEDULER_TOKEN.',
      );
    }
    const provided = req.header('x-sync-token') ?? '';
    if (!safeCompare(provided, config.syncToken)) {
      throw new ApiError(401, 'SYNC_UNAUTHORIZED', 'Token de sincronizacion invalido.');
    }
    if (!serverTavusConfigured()) {
      throw new ApiError(
        503,
        'TAVUS_DEFAULTS_NOT_CONFIGURED',
        'La sincronizacion programada requiere TAVUS_API_KEY y TAVUS_PAL_ID en el servidor.',
      );
    }

    try {
      const job = await startServerSync('scheduler');
      res.status(202).json({ job });
    } catch (error) {
      if (error instanceof Error && error.message === 'JOB_RUNNING') {
        throw new ApiError(409, 'JOB_RUNNING', 'Ya hay una sincronizacion en curso para este PAL.');
      }
      throw error;
    }
  }),
);

apiRouter.get('/sync/status', (req, res, next) => {
  if (!config.syncToken || !safeCompare(req.header('x-sync-token') ?? '', config.syncToken)) {
    next(new ApiError(401, 'SYNC_UNAUTHORIZED', 'Token de sincronizacion invalido.'));
    return;
  }
  void jobService
    .getStatus(`scheduler-${serverPalId()}`)
    .then((job) => res.json({ job }))
    .catch(next);
});

/* ------------------------------------------------------------------ */
/* A partir de aqui todo requiere sesion de aplicacion                 */
/* ------------------------------------------------------------------ */

apiRouter.use(requireAuth);

/* ------------------------------------------------------------------ */
/* Administracion de usuarios                                          */
/* ------------------------------------------------------------------ */

apiRouter.use('/admin', requireAdmin);

apiRouter.get(
  '/admin/users',
  asyncHandler(async (_req, res) => {
    res.json({ users: await listUsers() });
  }),
);

apiRouter.post(
  '/admin/users',
  asyncHandler(async (req, res) => {
    const email = validateEmail(req.body?.email);
    const password = validatePassword(req.body?.password);
    const role = parseRole(req.body?.role, 'user');
    const name =
      typeof req.body?.name === 'string' ? req.body.name.trim().slice(0, 120) : '';

    const existing = await findUserByEmail(email);
    if (existing) {
      throw new ApiError(409, 'USER_ALREADY_EXISTS', 'Ya existe un usuario con ese correo.');
    }

    const created = await createUser({
      email,
      passwordHash: await hashPassword(password),
      name,
      role,
    });
    const user = await findUserById(created.id);
    res.status(201).json({ user });
  }),
);

apiRouter.patch(
  '/admin/users/:userId',
  asyncHandler(async (req, res) => {
    const userId = requireUserId(req.params.userId);
    const target = await findUserById(userId);
    if (!target) {
      throw new ApiError(404, 'USER_NOT_FOUND', 'El usuario no existe.');
    }

    const authUser = getAuthUser(res);
    const body = req.body ?? {};
    const input: { name?: string; role?: UserRole; isActive?: boolean } = {};

    if (body.name !== undefined) {
      if (typeof body.name !== 'string' || body.name.trim().length > 120) {
        throw new ApiError(400, 'INVALID_NAME', 'El nombre debe ser texto de hasta 120 caracteres.');
      }
      input.name = body.name.trim();
    }

    let nextRole: UserRole | undefined;
    if (body.role !== undefined) {
      nextRole = parseRole(body.role);
      input.role = nextRole;
    }

    let nextActive: boolean | undefined;
    if (body.isActive !== undefined) {
      if (typeof body.isActive !== 'boolean') {
        throw new ApiError(400, 'INVALID_ACTIVE', 'isActive debe ser true o false.');
      }
      nextActive = body.isActive;
      input.isActive = nextActive;
    }

    if (target.id === authUser.id) {
      if (nextRole && nextRole !== 'admin') {
        throw new ApiError(400, 'CANNOT_DEMOTE_SELF', 'No puedes quitarte tu propio rol de administrador.');
      }
      if (nextActive === false) {
        throw new ApiError(400, 'CANNOT_DEACTIVATE_SELF', 'No puedes desactivar tu propia cuenta.');
      }
    }

    const removesActiveAdmin =
      target.role === 'admin' &&
      target.isActive &&
      ((nextRole !== undefined && nextRole !== 'admin') || nextActive === false);

    if (removesActiveAdmin) {
      const activeAdmins = await countActiveAdmins();
      if (activeAdmins <= 1) {
        throw new ApiError(
          409,
          'LAST_ADMIN',
          'Debe existir al menos un administrador activo.',
        );
      }
    }

    await updateUserProfile(userId, input);
    const user = await findUserById(userId);
    res.json({ user });
  }),
);

apiRouter.post(
  '/admin/users/:userId/reset-password',
  asyncHandler(async (req, res) => {
    const userId = requireUserId(req.params.userId);
    const target = await findUserById(userId);
    if (!target) {
      throw new ApiError(404, 'USER_NOT_FOUND', 'El usuario no existe.');
    }

    const newPassword = validatePassword(req.body?.newPassword);
    await updateUserPassword(userId, await hashPassword(newPassword));
    res.status(204).end();
  }),
);

/**
 * Configuracion publica: indica si el servidor tiene credenciales Tavus
 * por defecto, sin revelar la API Key.
 */
apiRouter.get('/config', (_req, res) => {
  const configured = Boolean(
    config.tavusApiKey && (config.tavusPalId || config.tavusPersonaId),
  );
  const source = config.tavusPalId
    ? 'TAVUS_PAL_ID'
    : config.tavusPersonaId
      ? 'TAVUS_PERSONA_ID'
      : null;

  res.json({
    defaultTavusCredentials: {
      configured,
      palId: configured ? config.tavusPalId || config.tavusPersonaId : null,
      source: configured ? source : null,
      hasReplica: Boolean(config.tavusReplicaId),
      hasPersona: Boolean(config.tavusPersonaId),
    },
    autoSync: {
      enabled: Boolean(configured && config.autoSyncEnabled),
      intervalMinutes: config.autoSyncIntervalMinutes,
      onStart: config.autoSyncOnStart,
      requiresServerCredentials: true,
    },
  });
});

/**
 * Google Sheets: solo lectura, sin requerir una sesion de Tavus.
 * Los datos de clientes viven en la hoja y se sirven desde cache corta.
 */
apiRouter.get(
  '/sheets/tabs',
  asyncHandler(async (_req, res) => {
    const info = await googleSheetsService.getTabs();
    res.json({ tabs: info.tabs, fetchedAt: info.fetchedAt, spreadsheetUrl: info.spreadsheetUrl });
  }),
);

apiRouter.get(
  '/sheets',
  asyncHandler(async (req, res) => {
    const refresh = isRefreshRequested(req.query.refresh);
    const tabs = await googleSheetsService.getTabs(refresh);
    const requested = typeof req.query.tab === 'string' ? req.query.tab.trim() : '';
    const tabName = requested || tabs.tabs[0]?.name;
    if (!tabName) {
      throw new ApiError(404, 'SHEET_TAB_NOT_FOUND', 'La hoja de Google no tiene pestañas disponibles.');
    }
    const table = await googleSheetsService.getTable(tabName, refresh);
    res.json({
      table,
      tabs: tabs.tabs,
      spreadsheetUrl: tabs.spreadsheetUrl,
    });
  }),
);

apiRouter.get(
  '/sheets/export',
  asyncHandler(async (req, res) => {
    const requested = typeof req.query.tab === 'string' ? req.query.tab.trim() : '';
    if (!requested) {
      throw new ApiError(400, 'INVALID_SHEET_TAB', 'Indica la pestaña que quieres exportar.');
    }
    const table = await googleSheetsService.getTable(requested, isRefreshRequested(req.query.refresh));
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${sheetFilename(table.tab)}"`);
    res.send(buildSheetCsv(table));
  }),
);

apiRouter.get(
  '/sheets/lookup/:conversationId',
  asyncHandler(async (req, res) => {
    const conversationId = requireConversationId(req.params.conversationId);
    const client = await googleSheetsService.getClient(conversationId);
    res.json({ client });
  }),
);

/**
 * Valida API Key + PAL contra Tavus y crea una sesion en memoria.
 * La API Key nunca se devuelve ni se persiste en disco.
 */
apiRouter.post(
  '/session',
  sessionRateLimit,
  asyncHandler(async (req, res) => {
    const body = req.body ?? {};
    const manualApiKey = typeof body.apiKey === 'string' && body.apiKey.trim().length > 0;
    const manualPalId = typeof body.palId === 'string' && body.palId.trim().length > 0;
    const useDefaults = body.useDefaults === true || (!manualApiKey && !manualPalId);

    if (!useDefaults && getAuthUser(res).role !== 'admin') {
      throw new ApiError(
        403,
        'ADMIN_REQUIRED',
        'Solo un administrador puede conectar Tavus con credenciales manuales.',
      );
    }

    let apiKey: string;
    let requestedPalId: string;
    let usedServerCredentials = false;

    if (useDefaults) {
      if (!config.tavusApiKey || (!config.tavusPalId && !config.tavusPersonaId)) {
        throw new ApiError(
          503,
          'TAVUS_DEFAULTS_NOT_CONFIGURED',
          'No hay credenciales Tavus configuradas en el servidor. Define TAVUS_API_KEY y TAVUS_PAL_ID en backend/.env.',
        );
      }
      apiKey = config.tavusApiKey;
      requestedPalId = config.tavusPalId || config.tavusPersonaId;
      usedServerCredentials = true;
    } else {
      if (!manualApiKey || !manualPalId) {
        throw new ApiError(
          400,
          'INVALID_CREDENTIALS',
          'Ingresa la API Key y el PAL ID, o usa las credenciales configuradas en el servidor.',
        );
      }
      apiKey = requireApiKey(body.apiKey);
      requestedPalId = requirePalId(body.palId);
    }

    const client = new TavusClient(apiKey);
    const aliases = new Set<string>([requestedPalId]);
    if (usedServerCredentials) {
      if (config.tavusPalId) aliases.add(config.tavusPalId);
      if (config.tavusPersonaId) aliases.add(config.tavusPersonaId);
    }

    let resolvedPalId = requestedPalId;
    let palName = 'PAL sin nombre';

    try {
      const pal = await client.getPal(requestedPalId);
      if (typeof pal.pal_id === 'string' && pal.pal_id.trim()) {
        resolvedPalId = pal.pal_id.trim();
      }
      if (typeof pal.pal_name === 'string' && pal.pal_name.trim()) {
        palName = pal.pal_name.trim();
      }
      if (typeof pal.persona_id === 'string' && pal.persona_id.trim()) {
        aliases.add(pal.persona_id.trim());
      }
    } catch (error) {
      if (error instanceof TavusApiError && error.status === 404) {
        // Compatibilidad legada: si el identificador es un persona_id,
        // intentar el endpoint anterior antes de descartarlo.
        try {
          const persona = await client.getPersona(requestedPalId);
          if (typeof persona.persona_id === 'string' && persona.persona_id.trim()) {
            resolvedPalId = persona.persona_id.trim();
          }
          if (typeof persona.persona_name === 'string' && persona.persona_name.trim()) {
            palName = persona.persona_name.trim();
          }
          aliases.add(resolvedPalId);
        } catch {
          if (usedServerCredentials && !config.tavusPalId && config.tavusPersonaId) {
            throw new ApiError(
              503,
              'TAVUS_PAL_ID_REQUIRED',
              'No se pudo resolver TAVUS_PERSONA_ID. Configura TAVUS_PAL_ID con el PAL ID actual.',
            );
          }
          throw mapTavusError(error, `validar el PAL ${requestedPalId}`);
        }
      } else {
        throw mapTavusError(error, `validar el PAL ${requestedPalId}`);
      }
    }

    aliases.add(resolvedPalId);

    let totalConversations: number | null = null;
    try {
      const listing = await client.listConversations(1, 1);
      const total = listing.total_count;
      totalConversations =
        typeof total === 'number'
          ? total
          : typeof total === 'string' && Number.isFinite(Number(total))
            ? Number(total)
            : null;
    } catch (error) {
      throw mapTavusError(error, 'verificar el acceso a las conversaciones');
    }

    await ensurePal(resolvedPalId, palName);

    const session = sessionStore.create({
      apiKey,
      palId: resolvedPalId,
      palIdAliases: Array.from(aliases),
      palName,
      totalConversations,
    });

    res.status(201).json({
      sessionId: session.id,
      session: sessionStore.toPublic(session),
      usedServerCredentials,
    });
  }),
);

apiRouter.get('/session', requireSession, (_req, res) => {
  res.json({ session: sessionStore.toPublic(getSession(res)) });
});

apiRouter.delete('/session', requireSession, (_req, res) => {
  const session = getSession(res);
  jobService.removeBySession(session.id);
  sessionStore.delete(session.id);
  res.status(204).end();
});

apiRouter.post(
  '/session/extract',
  requireSession,
  requireAdmin,
  asyncHandler(async (req, res) => {
    const session = getSession(res);
    const concurrency = parseConcurrency(req.body?.concurrency);

    try {
      const job = await jobService.start(session, concurrency, 'manual');
      res.status(202).json({ job });
    } catch (error) {
      if (error instanceof Error && error.message === 'JOB_RUNNING') {
        throw new ApiError(409, 'JOB_RUNNING', 'Ya hay una extraccion en curso para esta sesion.');
      }
      throw error;
    }
  }),
);

apiRouter.get(
  '/session/job',
  requireSession,
  asyncHandler(async (_req, res) => {
    const session = getSession(res);
    let job = await jobService.getStatus(session.id);
    if (!job) job = await jobService.getStatusForPal(session);
    if (!job) job = await jobService.getLastStatus(session);
    res.json({ job });
  }),
);

apiRouter.post(
  '/session/job/retry',
  requireSession,
  requireAdmin,
  asyncHandler(async (_req, res) => {
    const session = getSession(res);
    try {
      const job = await jobService.retry(session);
      res.json({ job });
    } catch (error) {
      if (error instanceof Error && error.message === 'JOB_RUNNING') {
        throw new ApiError(409, 'JOB_RUNNING', 'La extraccion sigue en curso.');
      }
      if (error instanceof Error && error.message === 'JOB_NOT_FOUND') {
        throw new ApiError(404, 'JOB_NOT_FOUND', 'Todavia no existe una extraccion en esta sesion.');
      }
      throw error;
    }
  }),
);

apiRouter.get(
  '/session/conversations',
  requireSession,
  asyncHandler(async (_req, res) => {
    const session = getSession(res);
    const summaries = await jobService.getSummaries(session);
    const clients = await googleSheetsService.getClientIndexSafe();
    res.json({ conversations: summaries.map((conversation) => withClient(conversation, clients)) });
  }),
);

apiRouter.get(
  '/session/conversations/:conversationId',
  requireSession,
  asyncHandler(async (req, res) => {
    const session = getSession(res);
    const conversationId = requireConversationId(req.params.conversationId);
    const detail = await jobService.getDetail(session, conversationId);
    if (!detail) {
      throw new ApiError(404, 'CONVERSATION_NOT_FOUND', 'La conversacion no esta en la base de datos.');
    }
    const clients = await googleSheetsService.getClientIndexSafe();
    res.json({
      conversation: { ...detail, client: clients.get(detail.conversationId) ?? null },
    });
  }),
);

apiRouter.post(
  '/session/conversations/:conversationId/perception/translate',
  requireSession,
  asyncHandler(async (req, res) => {
    const session = getSession(res);
    const conversationId = requireConversationId(req.params.conversationId);
    const detail = await jobService.getDetail(session, conversationId);
    if (!detail) {
      throw new ApiError(404, 'CONVERSATION_NOT_FOUND', 'La conversacion no esta en la base de datos.');
    }
    if (detail.perception.status !== 'available' || !detail.perception.analysis) {
      throw new ApiError(
        409,
        'PERCEPTION_UNAVAILABLE',
        'Esta conversacion no tiene un analisis de percepcion disponible para traducir.',
      );
    }

    const force = req.body?.force === true;
    if (detail.perception.translation && !force) {
      res.json({
        translation: detail.perception.translation,
        perception: detail.perception,
      });
      return;
    }

    const translation = await translationService.translateToSpanish(detail.perception.analysis);
    const perception = await jobService.setPerceptionTranslation(session, conversationId, translation);
    res.json({
      translation,
      perception: perception ?? { ...detail.perception, translation },
    });
  }),
);

apiRouter.get(
  '/session/export/excel',
  requireSession,
  asyncHandler(async (req, res) => {
    const session = getSession(res);
    const records = await jobService.getRecords(session);
    if (records.length === 0) {
      throw new ApiError(404, 'JOB_NOT_FOUND', 'No hay conversaciones extraidas para exportar.');
    }
    const clients = await googleSheetsService.getClientIndexSafe();
    const buffer = await buildExcel(records, session.palId, clients);
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    );
    res.setHeader('Content-Disposition', `attachment; filename="${exportFilename(session.palId, 'xlsx')}"`);
    res.send(buffer);
  }),
);

apiRouter.get(
  '/session/export/csv',
  requireSession,
  asyncHandler(async (_req, res) => {
    const session = getSession(res);
    const records = await jobService.getRecords(session);
    if (records.length === 0) {
      throw new ApiError(404, 'JOB_NOT_FOUND', 'No hay conversaciones extraidas para exportar.');
    }
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${exportFilename(session.palId, 'csv')}"`);
    res.send(buildCsv(records));
  }),
);

apiRouter.get(
  '/session/conversations/:conversationId/txt',
  requireSession,
  asyncHandler(async (req, res) => {
    const session = getSession(res);
    const conversationId = requireConversationId(req.params.conversationId);
    const records = await jobService.getRecords(session);
    const record = records.find((item) => item.conversationId === conversationId);
    if (!record) {
      throw new ApiError(404, 'CONVERSATION_NOT_FOUND', 'La conversacion no existe en la base de datos.');
    }
    if (record.turns.length === 0) {
      throw new ApiError(409, 'NO_TRANSCRIPT', 'Esta conversacion no tiene transcripcion disponible.');
    }
    const clients = await googleSheetsService.getClientIndexSafe();
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${txtFilename(record)}"`);
    res.send(buildTxt(record, session.palId, clients.get(record.conversationId) ?? null));
  }),
);

export function notFoundHandler(_req: Request, _res: Response, next: NextFunction): void {
  next(new ApiError(404, 'NOT_FOUND', 'Endpoint no encontrado.'));
}
