import { randomUUID } from 'node:crypto';
import type { InternalSession } from './sessionStore';
import { config } from './config';
import { isAuthError, publicTavusError } from './errors';
import {
  TavusClient,
  conversationPalId,
  type TavusConversationListItem,
} from './tavusClient';
import {
  emptyPerception,
  extractPerception,
  extractTranscriptTurns,
} from './transcript';
import {
  aggregateStats,
  finishSyncRun,
  getDetail as getConversationDetail,
  getExistingStates,
  getLastSyncRun,
  getRecords,
  getRetryableRecords,
  getSummaries as getConversationSummaries,
  markPalSynced,
  saveConversation,
  setPerceptionTranslation as savePerceptionTranslation,
  startSyncRun,
  touchDiscovered,
} from './repositories/conversationsRepository';
import type {
  ConversationRecord,
  ExtractionStatus,
  JobPhase,
  JobStats,
  JobStatus,
  PerceptionData,
  PerceptionTranslation,
} from './types';

type SyncTrigger = 'manual' | 'retry' | 'scheduler' | 'auto';

interface InternalJob {
  id: string;
  sessionId: string;
  palId: string;
  palIdAliases: string[];
  concurrency: number;
  trigger: SyncTrigger;
  phase: JobPhase;
  running: boolean;
  startedAt: number;
  finishedAt: number | null;
  lastActivityAt: number;
  error: string | null;
  fatal: boolean;
  stopRequested: boolean;
  pagesScanned: number;
  conversationsScanned: number;
  truncated: boolean;
  queued: number;
  processedThisRun: number;
  skipped: number;
  newCount: number;
  updatedCount: number;
  discovered: number;
}

class JobService {
  private readonly jobs = new Map<string, InternalJob>();
  private readonly palLocks = new Set<string>();

  async start(
    session: InternalSession,
    concurrency: number,
    trigger: SyncTrigger = 'manual',
  ): Promise<JobStatus> {
    this.assertCanStart(session);

    const job = this.createJob(session, concurrency, trigger);
    this.jobs.set(session.id, job);
    this.palLocks.add(session.palId);

    try {
      await startSyncRun({ id: job.id, palId: session.palId, triggeredBy: trigger });
    } catch (error) {
      console.warn('[sync] No se pudo registrar el inicio de la sincronizacion:', errorMessage(error));
    }

    void this.runSync(job, session);
    return this.toStatus(job);
  }

  async retry(session: InternalSession): Promise<JobStatus> {
    const existing = this.jobs.get(session.id);
    if (existing?.running || this.palLocks.has(session.palId)) {
      throw new Error('JOB_RUNNING');
    }

    const records = await getRetryableRecords(this.aliasesOf(session));
    const job = this.createJob(session, config.defaultConcurrency, 'retry');
    job.queued = records.length;
    job.newCount = 0;
    job.updatedCount = records.length;
    job.discovered = records.length;
    this.jobs.set(session.id, job);

    if (records.length === 0) {
      job.phase = 'completed';
      job.running = false;
      job.finishedAt = Date.now();
      job.lastActivityAt = Date.now();
      return this.toStatus(job);
    }

    this.palLocks.add(session.palId);
    try {
      await startSyncRun({ id: job.id, palId: session.palId, triggeredBy: 'retry' });
    } catch (error) {
      console.warn('[sync] No se pudo registrar el reintento:', errorMessage(error));
    }

    job.phase = 'extracting';
    void this.runPoolJob(job, session, records);
    return this.toStatus(job);
  }

  async getStatus(sessionId: string): Promise<JobStatus | null> {
    const job = this.jobs.get(sessionId);
    return job ? this.toStatus(job) : null;
  }

  /**
   * Estado de cualquier job en memoria para el mismo PAL. Permite que la UI
   * muestre el progreso de una sincronizacion automatica o de otro usuario.
   */
  async getStatusForPal(session: InternalSession): Promise<JobStatus | null> {
    const aliases = new Set(this.aliasesOf(session));
    let best: InternalJob | null = null;

    for (const job of this.jobs.values()) {
      if (!job.palIdAliases.some((alias) => aliases.has(alias))) continue;
      if (job.running) return this.toStatus(job);
      if (!best || job.startedAt > best.startedAt) best = job;
    }

    return best ? this.toStatus(best) : null;
  }

  /** Estado del ultimo proceso guardado en MySQL, para sobrevivir reinicios. */
  async getLastStatus(session: InternalSession): Promise<JobStatus | null> {
    const aliases = this.aliasesOf(session);
    const [lastRun, stats] = await Promise.all([
      getLastSyncRun(aliases),
      aggregateStats(aliases),
    ]);

    if (!lastRun) return null;

    const wasInterrupted = lastRun.status === 'running';
    const failed = lastRun.status === 'failed' || wasInterrupted;

    return {
      id: lastRun.id,
      phase: failed ? 'failed' : 'completed',
      running: false,
      concurrency: config.defaultConcurrency,
      startedAt: lastRun.startedAt,
      finishedAt: lastRun.finishedAt,
      lastActivityAt: lastRun.finishedAt ?? lastRun.startedAt,
      error: wasInterrupted
        ? 'La ultima sincronizacion no termino (posible reinicio del backend). Puedes volver a sincronizar.'
        : lastRun.error,
      stats: this.buildStats(stats, {
        pagesScanned: 0,
        conversationsScanned: lastRun.discovered,
        truncated: false,
        queued: lastRun.queued,
        skipped: lastRun.skipped,
        newCount: lastRun.newConversations,
        updatedCount: lastRun.updatedConversations,
        processedThisRun: lastRun.processed,
      }),
    };
  }

  async getSummaries(session: InternalSession) {
    return getConversationSummaries(this.aliasesOf(session));
  }

  async getDetail(session: InternalSession, conversationId: string) {
    return getConversationDetail(this.aliasesOf(session), conversationId);
  }

  async getRecords(session: InternalSession): Promise<ConversationRecord[]> {
    return getRecords(this.aliasesOf(session));
  }

  async setPerceptionTranslation(
    session: InternalSession,
    conversationId: string,
    translation: PerceptionTranslation,
  ): Promise<PerceptionData | null> {
    const detail = await this.getDetail(session, conversationId);
    if (!detail || detail.perception.status !== 'available') return null;
    return savePerceptionTranslation(conversationId, translation);
  }

  removeBySession(sessionId: string): void {
    const job = this.jobs.get(sessionId);
    if (job) {
      job.stopRequested = true;
      this.jobs.delete(sessionId);
    }
  }

  cleanup(maxIdleMs: number): number {
    const now = Date.now();
    let removed = 0;
    for (const [sessionId, job] of this.jobs) {
      if (!job.running && now - job.lastActivityAt > maxIdleMs) {
        this.jobs.delete(sessionId);
        removed += 1;
      }
    }
    return removed;
  }

  private assertCanStart(session: InternalSession): void {
    const existing = this.jobs.get(session.id);
    if (existing?.running || this.palLocks.has(session.palId)) {
      throw new Error('JOB_RUNNING');
    }
  }

  private createJob(session: InternalSession, concurrency: number, trigger: SyncTrigger): InternalJob {
    const now = Date.now();
    return {
      id: randomUUID(),
      sessionId: session.id,
      palId: session.palId,
      palIdAliases: this.aliasesOf(session),
      concurrency,
      trigger,
      phase: 'discovering',
      running: true,
      startedAt: now,
      finishedAt: null,
      lastActivityAt: now,
      error: null,
      fatal: false,
      stopRequested: false,
      pagesScanned: 0,
      conversationsScanned: 0,
      truncated: false,
      queued: 0,
      processedThisRun: 0,
      skipped: 0,
      newCount: 0,
      updatedCount: 0,
      discovered: 0,
    };
  }

  private aliasesOf(session: InternalSession): string[] {
    return Array.from(
      new Set([session.palId, ...(session.palIdAliases ?? [])].map((value) => value.trim()).filter(Boolean)),
    );
  }

  private async runSync(job: InternalJob, session: InternalSession): Promise<void> {
    const client = new TavusClient(session.apiKey);

    try {
      const discovery = await client.discoverAllConversations(this.aliasesOf(session), (progress) => {
        job.pagesScanned = progress.page;
        job.conversationsScanned = progress.scanned;
        job.lastActivityAt = Date.now();
      });

      job.pagesScanned = discovery.pages;
      job.conversationsScanned = discovery.scanned;
      job.truncated = discovery.truncated;
      job.discovered = discovery.conversations.length;

      if (job.stopRequested) {
        job.phase = 'failed';
        job.error = 'Proceso cancelado porque la sesion fue cerrada.';
        return;
      }

      const ids = discovery.conversations
        .map((item) => (typeof item.conversation_id === 'string' ? item.conversation_id.trim() : ''))
        .filter(Boolean);
      const existing = await getExistingStates(ids);

      const queue: ConversationRecord[] = [];
      const skippedItems: TavusConversationListItem[] = [];
      let skipped = 0;
      let newCount = 0;
      let updatedCount = 0;

      for (const item of discovery.conversations) {
        const conversationId =
          typeof item.conversation_id === 'string' ? item.conversation_id.trim() : '';
        if (!conversationId) {
          skipped += 1;
          continue;
        }

        const state = existing.get(conversationId);
        const decision = this.needsSync(item, state);

        if (!decision.sync) {
          skipped += 1;
          skippedItems.push(item);
          continue;
        }

        if (!state) newCount += 1;
        else updatedCount += 1;

        const record = toRecord(item, session.palId, state?.attempts ?? 0);
        queue.push(record);
      }

      job.queued = queue.length;
      job.newCount = newCount;
      job.updatedCount = updatedCount;
      job.skipped = skipped;
      job.lastActivityAt = Date.now();

      // Solo se actualizan los metadatos de las conversaciones que NO se van a
      // resincronizar. Las de la cola se guardan al terminar su detalle: si el
      // proceso se interrumpe, se vuelven a detectar como nuevas/actualizadas.
      if (skippedItems.length > 0) {
        await touchDiscovered(session.palId, skippedItems);
      }

      if (queue.length === 0) {
        job.phase = 'completed';
        return;
      }

      job.phase = 'extracting';
      await this.pool(job, client, queue);

      if (job.stopRequested) {
        job.phase = 'failed';
        job.error = 'Proceso cancelado porque la sesion fue cerrada.';
      } else if (job.fatal) {
        job.phase = 'failed';
      } else {
        job.phase = 'completed';
      }
    } catch (error) {
      job.phase = 'failed';
      job.error = publicTavusError(error);
      job.fatal = true;
    } finally {
      await this.finalize(job);
    }
  }

  private async runPoolJob(
    job: InternalJob,
    session: InternalSession,
    queue: ConversationRecord[],
  ): Promise<void> {
    const client = new TavusClient(session.apiKey);
    try {
      await this.pool(job, client, queue);
      if (job.stopRequested) {
        job.phase = 'failed';
        job.error = 'Proceso cancelado porque la sesion fue cerrada.';
      } else if (job.fatal) {
        job.phase = 'failed';
      } else {
        job.phase = 'completed';
      }
    } catch (error) {
      job.phase = 'failed';
      job.error = publicTavusError(error);
      job.fatal = true;
    } finally {
      await this.finalize(job);
    }
  }

  private async pool(
    job: InternalJob,
    client: TavusClient,
    queue: ConversationRecord[],
  ): Promise<void> {
    let cursor = 0;
    const workerCount = Math.max(1, Math.min(job.concurrency, queue.length));

    const worker = async (): Promise<void> => {
      while (!job.stopRequested && !job.fatal) {
        const index = cursor;
        cursor += 1;
        if (index >= queue.length) return;
        await this.processConversation(job, client, queue[index]);
      }
    };

    await Promise.all(Array.from({ length: workerCount }, () => worker()));
  }

  private async processConversation(
    job: InternalJob,
    client: TavusClient,
    record: ConversationRecord,
  ): Promise<void> {
    record.extractionStatus = 'processing';
    record.attempts += 1;
    job.lastActivityAt = Date.now();

    try {
      const conversation = await client.getConversation(record.conversationId);
      this.applyDetail(record, conversation);
      record.perception = extractPerception(conversation);

      const parsed = extractTranscriptTurns(conversation);
      record.turns = parsed.turns;
      record.transcriptSource = parsed.source;

      if (parsed.turns.length > 0) {
        record.extractionStatus = 'completed';
        record.error = null;
      } else {
        const status = record.status.toLowerCase();
        if (status === 'active') {
          record.extractionStatus = 'active';
          record.error = 'La conversacion sigue activa; la transcripcion se genera al finalizar.';
        } else if (status === 'error' || status === 'failed') {
          record.extractionStatus = 'error';
          record.error = 'Tavus reporta la conversacion en estado de error.';
        } else {
          record.extractionStatus = 'no_transcript';
          record.error = null;
        }
      }
    } catch (error) {
      record.extractionStatus = 'error';
      record.error = publicTavusError(error);
      record.turns = [];
      record.transcriptSource = null;

      if (isAuthError(error)) {
        job.fatal = true;
        job.error = 'Tavus rechazo la API Key durante la extraccion. Valida la conexion e intenta de nuevo.';
      }
    } finally {
      record.processedAt = new Date().toISOString();

      try {
        await saveConversation(record);
        job.processedThisRun += 1;
      } catch (error) {
        job.fatal = true;
        job.error = `No se pudo guardar la conversacion en MySQL: ${errorMessage(error)}`;
        throw error;
      } finally {
        job.lastActivityAt = Date.now();
      }
    }
  }

  private needsSync(
    item: TavusConversationListItem,
    state:
      | {
          extractionStatus: ExtractionStatus;
          tavusUpdatedAt: string | null;
          hasTranscript: boolean;
          attempts: number;
        }
      | undefined,
  ): { sync: boolean; reason: string } {
    if (!state) return { sync: true, reason: 'new' };

    if (state.extractionStatus === 'pending' || state.extractionStatus === 'processing') {
      return { sync: true, reason: 'incomplete' };
    }

    // Reintento automatico acotado para fallos transitorios (red, 5xx, 429).
    if (state.extractionStatus === 'error' && (state.attempts ?? 0) < 3) {
      return { sync: true, reason: 'retry' };
    }

    const remoteUpdated = parseDate(item.updated_at);
    const storedUpdated = parseDate(state.tavusUpdatedAt);

    if (remoteUpdated && (!storedUpdated || remoteUpdated.getTime() > storedUpdated.getTime())) {
      return { sync: true, reason: 'updated' };
    }

    const remoteStatus = typeof item.status === 'string' ? item.status.trim().toLowerCase() : '';
    if (state.extractionStatus === 'active' && remoteStatus && remoteStatus !== 'active') {
      return { sync: true, reason: 'finished' };
    }

    if (!state.hasTranscript && remoteUpdated && !storedUpdated) {
      return { sync: true, reason: 'missing_timestamp' };
    }

    return { sync: false, reason: 'up_to_date' };
  }

  private applyDetail(record: ConversationRecord, conversation: Record<string, unknown>): void {
    const name = conversation.conversation_name;
    if (typeof name === 'string' && name.trim()) record.name = name.trim();

    const status = conversation.status;
    if (typeof status === 'string' && status.trim()) record.status = status.trim();

    if (typeof conversation.created_at === 'string') record.createdAt = conversation.created_at;
    if (typeof conversation.updated_at === 'string') record.updatedAt = conversation.updated_at;

    const palId = conversation.pal_id ?? conversation.persona_id;
    if (typeof palId === 'string' && palId.trim()) record.palId = palId.trim();
  }

  private async finalize(job: InternalJob): Promise<void> {
    job.running = false;
    job.finishedAt = Date.now();
    job.lastActivityAt = Date.now();
    this.palLocks.delete(job.palId);

    try {
      const stats = await aggregateStats(job.palIdAliases);
      await finishSyncRun({
        id: job.id,
        status: job.phase === 'failed' ? 'failed' : 'completed',
        discovered: job.discovered,
        queued: job.queued,
        processed: job.processedThisRun,
        skipped: job.skipped,
        newConversations: job.newCount,
        updatedConversations: job.updatedCount,
        available: stats.available,
        errors: stats.errors,
        error: job.error,
      });
    } catch (error) {
      console.warn('[sync] No se pudo cerrar el registro de sincronizacion:', errorMessage(error));
    }

    if (job.phase === 'completed') {
      try {
        await markPalSynced(job.palId);
      } catch (error) {
        console.warn('[sync] No se pudo actualizar last_synced_at:', errorMessage(error));
      }
    }
  }

  private buildStats(
    aggregate: {
      total: number;
      processed: number;
      pending: number;
      available: number;
      withoutTranscript: number;
      active: number;
      errors: number;
    },
    job: {
      pagesScanned: number;
      conversationsScanned: number;
      truncated: boolean;
      queued: number;
      skipped: number;
      newCount: number;
      updatedCount: number;
      processedThisRun: number;
    },
  ): JobStats {
    const percent =
      aggregate.total > 0
        ? Math.round((aggregate.processed / aggregate.total) * 100)
        : 0;

    return {
      total: aggregate.total,
      processed: aggregate.processed,
      pending: aggregate.pending,
      available: aggregate.available,
      withoutTranscript: aggregate.withoutTranscript,
      active: aggregate.active,
      errors: aggregate.errors,
      percent,
      pagesScanned: job.pagesScanned,
      conversationsScanned: job.conversationsScanned,
      truncated: job.truncated,
      queued: job.queued,
      skipped: job.skipped,
      newConversations: job.newCount,
      updatedConversations: job.updatedCount,
      processedThisRun: job.processedThisRun,
    };
  }

  private async toStatus(job: InternalJob): Promise<JobStatus> {
    let aggregate = {
      total: 0,
      processed: 0,
      pending: 0,
      available: 0,
      withoutTranscript: 0,
      active: 0,
      errors: 0,
    };

    try {
      aggregate = await aggregateStats(job.palIdAliases);
    } catch (error) {
      console.warn('[sync] No se pudieron calcular metricas:', errorMessage(error));
    }

    return {
      id: job.id,
      phase: job.phase,
      running: job.running,
      concurrency: job.concurrency,
      startedAt: new Date(job.startedAt).toISOString(),
      finishedAt: job.finishedAt ? new Date(job.finishedAt).toISOString() : null,
      lastActivityAt: new Date(job.lastActivityAt).toISOString(),
      error: job.error,
      stats: this.buildStats(aggregate, job),
    };
  }
}

function toRecord(
  item: TavusConversationListItem,
  fallbackPalId: string,
  attempts: number,
): ConversationRecord {
  const conversationId =
    typeof item.conversation_id === 'string' && item.conversation_id
      ? item.conversation_id
      : `unknown-${randomUUID()}`;

  return {
    conversationId,
    name:
      typeof item.conversation_name === 'string' && item.conversation_name.trim()
        ? item.conversation_name.trim()
        : 'Conversacion sin nombre',
    createdAt: typeof item.created_at === 'string' ? item.created_at : null,
    updatedAt: typeof item.updated_at === 'string' ? item.updated_at : null,
    status: typeof item.status === 'string' && item.status.trim() ? item.status.trim() : 'unknown',
    palId: conversationPalId(item) ?? fallbackPalId,
    extractionStatus: 'pending' as ExtractionStatus,
    error: null,
    attempts,
    turns: [],
    perception: emptyPerception(),
    processedAt: null,
    transcriptSource: null,
  };
}

function parseDate(value: unknown): Date | null {
  if (typeof value !== 'string' || !value.trim()) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message.slice(0, 300) : 'Error desconocido';
}

export const jobService = new JobService();
