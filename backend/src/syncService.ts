import { config } from './config';
import { ApiError } from './errors';
import { jobService } from './jobService';
import type { InternalSession } from './sessionStore';
import type { JobStatus } from './types';

export type ServerSyncTrigger = 'scheduler' | 'auto';

export function serverPalId(): string {
  return config.tavusPalId || config.tavusPersonaId;
}

export function serverTavusConfigured(): boolean {
  return Boolean(config.tavusApiKey && serverPalId());
}

/**
 * Sesion interna (sin usuario) para sincronizaciones lanzadas por el servidor:
 * Cloud Scheduler o el temporizador automatico del propio backend.
 */
export function buildServerSession(): InternalSession {
  const palId = serverPalId();
  const aliases = Array.from(
    new Set([config.tavusPalId, config.tavusPersonaId].map((value) => value.trim()).filter(Boolean)),
  );
  const now = Date.now();
  return {
    id: `scheduler-${palId}`,
    apiKey: config.tavusApiKey,
    palId,
    palIdAliases: aliases,
    palName: `PAL ${palId}`,
    totalConversations: null,
    createdAt: now,
    lastAccessAt: now,
    jobId: null,
  };
}

export async function startServerSync(trigger: ServerSyncTrigger): Promise<JobStatus> {
  if (!serverTavusConfigured()) {
    throw new ApiError(
      503,
      'TAVUS_DEFAULTS_NOT_CONFIGURED',
      'La sincronizacion automatica requiere TAVUS_API_KEY y TAVUS_PAL_ID en el servidor.',
    );
  }

  const session = buildServerSession();
  return jobService.start(session, config.defaultConcurrency, trigger);
}
