import type { ResultSetHeader, RowDataPacket } from 'mysql2/promise';
import { getPool } from '../db';
import { collectParticipants, transcriptDuration } from '../transcript';
import type {
  ConversationDetail,
  ConversationRecord,
  ConversationSummary,
  ExtractionStatus,
  PerceptionData,
  PerceptionStatus,
  PerceptionTranslation,
  TranscriptTurn,
} from '../types';
import type { TavusConversationListItem } from '../tavusClient';

export interface ExistingConversationState {
  conversationId: string;
  extractionStatus: ExtractionStatus;
  tavusUpdatedAt: string | null;
  hasTranscript: boolean;
  attempts: number;
}

export interface StoredConversation {
  conversationId: string;
  name: string;
  createdAt: string | null;
  updatedAt: string | null;
  status: string;
  palId: string | null;
  extractionStatus: ExtractionStatus;
  error: string | null;
  attempts: number;
  turnsCount: number;
  participants: string[];
  durationSeconds: number | null;
  hasTranscript: boolean;
  transcriptSource: string | null;
  processedAt: string | null;
  perception: PerceptionData;
}

export interface AggregateStats {
  total: number;
  processed: number;
  pending: number;
  available: number;
  withoutTranscript: number;
  active: number;
  errors: number;
}

interface ConversationRow extends RowDataPacket {
  conversation_id: string;
  pal_id: string | null;
  name: string;
  status: string;
  tavus_created_at: Date | string | null;
  tavus_updated_at: Date | string | null;
  extraction_status: string;
  error: string | null;
  attempts: number;
  turns_count: number;
  participants_json: string | null;
  duration_seconds: number | null;
  has_transcript: number;
  transcript_source: string | null;
  processed_at: Date | string | null;
  perception_status: string | null;
  perception_analysis: string | null;
  perception_reason: string | null;
  perception_timestamp: string | null;
  translation_text: string | null;
  translation_language: string | null;
  translation_provider: string | null;
  translation_model: string | null;
  translated_at: Date | string | null;
}

interface TurnRow extends RowDataPacket {
  conversation_id: string;
  turn_index: number;
  role: string;
  role_label: string;
  content: string;
  turn_timestamp: number | null;
  seconds_from_start: number | null;
  duration: number | null;
}

const CONVERSATION_BASE_FIELDS = `
  c.conversation_id, c.pal_id, c.name, c.status, c.tavus_created_at, c.tavus_updated_at,
  c.extraction_status, c.error, c.attempts, c.turns_count, c.participants_json,
  c.duration_seconds, c.has_transcript, c.transcript_source, c.processed_at,
  p.status AS perception_status, p.reason AS perception_reason, p.perception_timestamp
`;

function conversationFields(includePerceptionText: boolean): string {
  if (!includePerceptionText) {
    return `${CONVERSATION_BASE_FIELDS},
      NULL AS perception_analysis, NULL AS translation_text, NULL AS translation_language,
      NULL AS translation_provider, NULL AS translation_model, NULL AS translated_at`;
  }
  return `${CONVERSATION_BASE_FIELDS},
    p.analysis AS perception_analysis, p.translation_text, p.translation_language,
    p.translation_provider, p.translation_model, p.translated_at`;
}

const CONVERSATION_FROM = `
  FROM conversations c
  LEFT JOIN perceptions p ON p.conversation_id = c.conversation_id
`;

function toDateOrNull(value: string | null | undefined): Date | null {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function toIso(value: Date | string | null | undefined): string | null {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function parseParticipants(raw: string | null): string[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (Array.isArray(parsed)) {
      return parsed.filter((item): item is string => typeof item === 'string');
    }
  } catch {
    // Se ignora JSON corrupto y se recalcula desde los turnos si hace falta.
  }
  return [];
}

function toPerceptionStatus(value: string | null): PerceptionStatus {
  if (value === 'available' || value === 'unavailable' || value === 'absent') return value;
  return 'absent';
}

function rowToStored(row: ConversationRow): StoredConversation {
  const translation: PerceptionTranslation | null = row.translation_text
    ? {
        text: row.translation_text,
        targetLanguage: row.translation_language ?? 'es',
        provider: row.translation_provider ?? 'desconocido',
        model: row.translation_model,
        translatedAt: toIso(row.translated_at) ?? new Date(0).toISOString(),
      }
    : null;

  return {
    conversationId: row.conversation_id,
    name: row.name,
    createdAt: toIso(row.tavus_created_at),
    updatedAt: toIso(row.tavus_updated_at),
    status: row.status,
    palId: row.pal_id,
    extractionStatus: row.extraction_status as ExtractionStatus,
    error: row.error,
    attempts: Number(row.attempts ?? 0),
    turnsCount: Number(row.turns_count ?? 0),
    participants: parseParticipants(row.participants_json),
    durationSeconds: row.duration_seconds,
    hasTranscript: row.has_transcript === 1,
    transcriptSource: row.transcript_source,
    processedAt: toIso(row.processed_at),
    perception: {
      status: toPerceptionStatus(row.perception_status),
      analysis: row.perception_analysis,
      reason: row.perception_reason,
      timestamp: row.perception_timestamp,
      translation,
    },
  };
}

function rowToTurn(row: TurnRow): TranscriptTurn {
  return {
    role: row.role,
    roleLabel: row.role_label,
    content: row.content,
    timestamp: row.turn_timestamp,
    secondsFromStart: row.seconds_from_start,
    duration: row.duration,
  };
}

function toSummary(stored: StoredConversation): ConversationSummary {
  return {
    conversationId: stored.conversationId,
    name: stored.name,
    createdAt: stored.createdAt,
    updatedAt: stored.updatedAt,
    status: stored.status,
    palId: stored.palId,
    extractionStatus: stored.extractionStatus,
    error: stored.error,
    turnsCount: stored.turnsCount,
    participants: stored.participants,
    durationSeconds: stored.durationSeconds,
    hasTranscript: stored.hasTranscript,
    attempts: stored.attempts,
    perception: stored.perception,
    client: null,
  };
}

function toRecord(stored: StoredConversation, turns: TranscriptTurn[]): ConversationRecord {
  return {
    conversationId: stored.conversationId,
    name: stored.name,
    createdAt: stored.createdAt,
    updatedAt: stored.updatedAt,
    status: stored.status,
    palId: stored.palId,
    extractionStatus: stored.extractionStatus,
    error: stored.error,
    attempts: stored.attempts,
    turns,
    perception: stored.perception,
    processedAt: stored.processedAt,
    transcriptSource: stored.transcriptSource,
  };
}

function placeholders(values: readonly unknown[]): string {
  return values.map(() => '?').join(', ');
}

function chunk<T>(items: T[], size: number): T[][] {
  const chunks: T[][] = [];
  for (let index = 0; index < items.length; index += size) {
    chunks.push(items.slice(index, index + size));
  }
  return chunks;
}

export async function ensurePal(palId: string, palName: string): Promise<void> {
  await getPool().query<ResultSetHeader>(
    `INSERT INTO pals (pal_id, pal_name)
     VALUES (?, ?)
     ON DUPLICATE KEY UPDATE pal_name = VALUES(pal_name)`,
    [palId, palName.slice(0, 255)],
  );
}

export async function markPalSynced(palId: string): Promise<void> {
  await getPool().query<ResultSetHeader>(
    'UPDATE pals SET last_synced_at = UTC_TIMESTAMP(3) WHERE pal_id = ?',
    [palId],
  );
}

/**
 * Registra en MySQL las conversaciones descubiertas en Tavus. No toca el estado de
 * extraccion: solo actualiza metadatos de la lista y la ultima vez vista.
 */
export async function touchDiscovered(
  palId: string,
  items: TavusConversationListItem[],
): Promise<void> {
  const now = new Date();
  type DiscoveredRow = [string, string, string, string, Date | null, Date | null, Date];
  const rows: DiscoveredRow[] = [];

  for (const item of items) {
    const conversationId =
      typeof item.conversation_id === 'string' ? item.conversation_id.trim() : '';
    if (!conversationId) continue;

    const remotePalId =
      typeof item.pal_id === 'string' && item.pal_id.trim()
        ? item.pal_id.trim()
        : typeof item.persona_id === 'string' && item.persona_id.trim()
          ? item.persona_id.trim()
          : palId;

    rows.push([
      conversationId,
      remotePalId,
      typeof item.conversation_name === 'string' && item.conversation_name.trim()
        ? item.conversation_name.trim().slice(0, 512)
        : 'Conversacion sin nombre',
      typeof item.status === 'string' && item.status.trim() ? item.status.trim().slice(0, 64) : 'unknown',
      toDateOrNull(typeof item.created_at === 'string' ? item.created_at : null),
      toDateOrNull(typeof item.updated_at === 'string' ? item.updated_at : null),
      now,
    ]);
  }

  for (const batch of chunk(rows, 400)) {
    await getPool().query(
      `INSERT INTO conversations
         (conversation_id, pal_id, name, status, tavus_created_at, tavus_updated_at, last_seen_at)
       VALUES ?
       ON DUPLICATE KEY UPDATE
         pal_id = VALUES(pal_id),
         name = VALUES(name),
         status = VALUES(status),
         tavus_created_at = VALUES(tavus_created_at),
         tavus_updated_at = VALUES(tavus_updated_at),
         last_seen_at = VALUES(last_seen_at)`,
      [batch],
    );
  }
}

export async function getExistingStates(
  conversationIds: string[],
): Promise<Map<string, ExistingConversationState>> {
  const result = new Map<string, ExistingConversationState>();
  if (conversationIds.length === 0) return result;

  for (const batch of chunk(conversationIds, 1_000)) {
    const [rows] = await getPool().query<
      Array<
        RowDataPacket & {
          conversation_id: string;
          extraction_status: string;
          tavus_updated_at: Date | string | null;
          has_transcript: number;
          attempts: number;
        }
      >
    >(
      `SELECT conversation_id, extraction_status, tavus_updated_at, has_transcript, attempts
         FROM conversations
        WHERE conversation_id IN (${placeholders(batch)})`,
      batch,
    );

    for (const row of rows) {
      result.set(row.conversation_id, {
        conversationId: row.conversation_id,
        extractionStatus: row.extraction_status as ExtractionStatus,
        tavusUpdatedAt: toIso(row.tavus_updated_at),
        hasTranscript: row.has_transcript === 1,
        attempts: Number(row.attempts ?? 0),
      });
    }
  }

  return result;
}

/**
 * Persiste una conversacion completa: metadatos, turnos y percepcion.
 * Se ejecuta en transaccion para que turnos y percepcion queden consistentes.
 */
export async function saveConversation(record: ConversationRecord): Promise<void> {
  const pool = getPool();
  const connection = await pool.getConnection();

  try {
    await connection.beginTransaction();

    const participants = collectParticipants(record.turns);
    const duration = transcriptDuration(record.turns);
    const hasTranscript = record.turns.length > 0;
    const now = new Date();

    await connection.query<ResultSetHeader>(
      `INSERT INTO conversations (
         conversation_id, pal_id, name, status, tavus_created_at, tavus_updated_at,
         extraction_status, error, attempts, turns_count, participants_json, duration_seconds,
         has_transcript, transcript_source, processed_at, last_seen_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE
         pal_id = VALUES(pal_id),
         name = VALUES(name),
         status = VALUES(status),
         tavus_created_at = VALUES(tavus_created_at),
         tavus_updated_at = VALUES(tavus_updated_at),
         extraction_status = VALUES(extraction_status),
         error = VALUES(error),
         attempts = VALUES(attempts),
         turns_count = VALUES(turns_count),
         participants_json = VALUES(participants_json),
         duration_seconds = VALUES(duration_seconds),
         has_transcript = VALUES(has_transcript),
         transcript_source = VALUES(transcript_source),
         processed_at = VALUES(processed_at),
         last_seen_at = VALUES(last_seen_at)`,
      [
        record.conversationId,
        record.palId,
        record.name.slice(0, 512),
        record.status.slice(0, 64),
        toDateOrNull(record.createdAt),
        toDateOrNull(record.updatedAt),
        record.extractionStatus,
        record.error,
        record.attempts,
        record.turns.length,
        JSON.stringify(participants),
        duration,
        hasTranscript ? 1 : 0,
        record.transcriptSource,
        toDateOrNull(record.processedAt),
        now,
      ],
    );

    await connection.query<ResultSetHeader>('DELETE FROM transcript_turns WHERE conversation_id = ?', [
      record.conversationId,
    ]);

    if (record.turns.length > 0) {
      const turnRows = record.turns.map((turn, index) => [
        record.conversationId,
        index,
        turn.role.slice(0, 32),
        turn.roleLabel.slice(0, 64),
        turn.content,
        turn.timestamp,
        turn.secondsFromStart,
        turn.duration,
      ]);
      for (const batch of chunk(turnRows, 500)) {
        await connection.query(
          `INSERT INTO transcript_turns
             (conversation_id, turn_index, role, role_label, content,
              turn_timestamp, seconds_from_start, duration)
           VALUES ?`,
          [batch],
        );
      }
    }

    const perception = record.perception;
    const translation = perception.translation;
    await connection.query<ResultSetHeader>(
      `INSERT INTO perceptions (
         conversation_id, status, analysis, reason, perception_timestamp,
         translation_text, translation_language, translation_provider, translation_model, translated_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE
         status = VALUES(status),
         reason = VALUES(reason),
         perception_timestamp = VALUES(perception_timestamp),
         analysis = VALUES(analysis),
         translation_text = IF(VALUES(analysis) <=> analysis, COALESCE(VALUES(translation_text), translation_text), VALUES(translation_text)),
         translation_language = IF(VALUES(analysis) <=> analysis, COALESCE(VALUES(translation_language), translation_language), VALUES(translation_language)),
         translation_provider = IF(VALUES(analysis) <=> analysis, COALESCE(VALUES(translation_provider), translation_provider), VALUES(translation_provider)),
         translation_model = IF(VALUES(analysis) <=> analysis, COALESCE(VALUES(translation_model), translation_model), VALUES(translation_model)),
         translated_at = IF(VALUES(analysis) <=> analysis, COALESCE(VALUES(translated_at), translated_at), VALUES(translated_at))`,
      [
        record.conversationId,
        perception.status,
        perception.analysis,
        perception.reason ? perception.reason.slice(0, 191) : null,
        perception.timestamp,
        translation?.text ?? null,
        translation?.targetLanguage ?? null,
        translation?.provider ?? null,
        translation?.model ?? null,
        translation ? toDateOrNull(translation.translatedAt) : null,
      ],
    );

    await connection.commit();
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

export async function getStoredByAliases(
  aliases: string[],
  statuses?: ExtractionStatus[],
  includePerceptionText = false,
): Promise<StoredConversation[]> {
  const palAliases = Array.from(new Set(aliases.map((value) => value.trim()).filter(Boolean)));
  if (palAliases.length === 0) return [];

  let sql = `SELECT ${conversationFields(includePerceptionText)} ${CONVERSATION_FROM}
             WHERE c.pal_id IN (${placeholders(palAliases)})`;
  const params: unknown[] = [...palAliases];

  if (statuses && statuses.length > 0) {
    sql += ` AND c.extraction_status IN (${placeholders(statuses)})`;
    params.push(...statuses);
  }

  sql += ' ORDER BY (c.tavus_created_at IS NULL) ASC, c.tavus_created_at DESC, c.name ASC';

  const [rows] = await getPool().query<ConversationRow[]>(sql, params);
  return rows.map(rowToStored);
}

export async function getStoredByConversationId(
  aliases: string[],
  conversationId: string,
): Promise<StoredConversation | null> {
  const palAliases = Array.from(new Set(aliases.map((value) => value.trim()).filter(Boolean)));
  if (palAliases.length === 0) return null;

  const [rows] = await getPool().query<ConversationRow[]>(
    `SELECT ${conversationFields(true)} ${CONVERSATION_FROM}
      WHERE c.conversation_id = ? AND c.pal_id IN (${placeholders(palAliases)})
      LIMIT 1`,
    [conversationId, ...palAliases],
  );
  return rows[0] ? rowToStored(rows[0]) : null;
}

async function getTurnsForConversation(conversationId: string): Promise<TranscriptTurn[]> {
  const [rows] = await getPool().query<TurnRow[]>(
    `SELECT conversation_id, turn_index, role, role_label, content,
            turn_timestamp, seconds_from_start, duration
       FROM transcript_turns
      WHERE conversation_id = ?
      ORDER BY turn_index ASC`,
    [conversationId],
  );
  return rows.map(rowToTurn);
}

async function getTurnsByAliases(aliases: string[]): Promise<Map<string, TranscriptTurn[]>> {
  const palAliases = Array.from(new Set(aliases.map((value) => value.trim()).filter(Boolean)));
  const result = new Map<string, TranscriptTurn[]>();
  if (palAliases.length === 0) return result;

  const [rows] = await getPool().query<TurnRow[]>(
    `SELECT t.conversation_id, t.turn_index, t.role, t.role_label, t.content,
            t.turn_timestamp, t.seconds_from_start, t.duration
       FROM transcript_turns t
       JOIN conversations c ON c.conversation_id = t.conversation_id
      WHERE c.pal_id IN (${placeholders(palAliases)})
      ORDER BY t.conversation_id ASC, t.turn_index ASC`,
    palAliases,
  );

  for (const row of rows) {
    const list = result.get(row.conversation_id) ?? [];
    list.push(rowToTurn(row));
    result.set(row.conversation_id, list);
  }
  return result;
}

export async function getSummaries(aliases: string[]): Promise<ConversationSummary[]> {
  const stored = await getStoredByAliases(aliases);
  return stored.map(toSummary);
}

export async function getDetail(
  aliases: string[],
  conversationId: string,
): Promise<ConversationDetail | null> {
  const stored = await getStoredByConversationId(aliases, conversationId);
  if (!stored) return null;
  return {
    ...toSummary(stored),
    turns: await getTurnsForConversation(conversationId),
  };
}

export async function getRecords(aliases: string[]): Promise<ConversationRecord[]> {
  const [stored, turnsMap] = await Promise.all([
    getStoredByAliases(aliases, undefined, true),
    getTurnsByAliases(aliases),
  ]);

  return stored
    .map((item) => toRecord(item, turnsMap.get(item.conversationId) ?? []))
    .sort(compareRecordsAsc);
}

export async function getRetryableRecords(aliases: string[]): Promise<ConversationRecord[]> {
  const [stored, turnsMap] = await Promise.all([
    getStoredByAliases(aliases, ['error']),
    getTurnsByAliases(aliases),
  ]);

  return stored.map((item) => toRecord(item, turnsMap.get(item.conversationId) ?? []));
}

export async function aggregateStats(aliases: string[]): Promise<AggregateStats> {
  const palAliases = Array.from(new Set(aliases.map((value) => value.trim()).filter(Boolean)));
  if (palAliases.length === 0) {
    return {
      total: 0,
      processed: 0,
      pending: 0,
      available: 0,
      withoutTranscript: 0,
      active: 0,
      errors: 0,
    };
  }

  const [rows] = await getPool().query<
    Array<
      RowDataPacket & {
        total: number | string;
        processed: number | string | null;
        pending: number | string | null;
        available: number | string | null;
        without_transcript: number | string | null;
        active: number | string | null;
        errors: number | string | null;
      }
    >
  >(
    `SELECT
       COUNT(*) AS total,
       SUM(extraction_status IN ('completed', 'no_transcript', 'active', 'error')) AS processed,
       SUM(extraction_status IN ('pending', 'processing')) AS pending,
       SUM(extraction_status = 'completed') AS available,
       SUM(extraction_status = 'no_transcript') AS without_transcript,
       SUM(extraction_status = 'active') AS active,
       SUM(extraction_status = 'error') AS errors
     FROM conversations
     WHERE pal_id IN (${placeholders(palAliases)})`,
    palAliases,
  );

  const row = rows[0];
  return {
    total: Number(row?.total ?? 0),
    processed: Number(row?.processed ?? 0),
    pending: Number(row?.pending ?? 0),
    available: Number(row?.available ?? 0),
    withoutTranscript: Number(row?.without_transcript ?? 0),
    active: Number(row?.active ?? 0),
    errors: Number(row?.errors ?? 0),
  };
}

export async function setPerceptionTranslation(
  conversationId: string,
  translation: PerceptionTranslation,
): Promise<PerceptionData | null> {
  const [result] = await getPool().query<ResultSetHeader>(
    `UPDATE perceptions
        SET translation_text = ?, translation_language = ?, translation_provider = ?,
            translation_model = ?, translated_at = ?
      WHERE conversation_id = ? AND status = 'available'`,
    [
      translation.text,
      translation.targetLanguage,
      translation.provider,
      translation.model,
      toDateOrNull(translation.translatedAt),
      conversationId,
    ],
  );

  if (result.affectedRows === 0) return null;
  return getPerception(conversationId);
}

export async function getPerception(conversationId: string): Promise<PerceptionData | null> {
  const [rows] = await getPool().query<
    Array<
      RowDataPacket & {
        status: string;
        analysis: string | null;
        reason: string | null;
        perception_timestamp: string | null;
        translation_text: string | null;
        translation_language: string | null;
        translation_provider: string | null;
        translation_model: string | null;
        translated_at: Date | string | null;
      }
    >
  >(
    `SELECT status, analysis, reason, perception_timestamp, translation_text,
            translation_language, translation_provider, translation_model, translated_at
       FROM perceptions
      WHERE conversation_id = ?
      LIMIT 1`,
    [conversationId],
  );

  const row = rows[0];
  if (!row) return null;

  return {
    status: toPerceptionStatus(row.status),
    analysis: row.analysis,
    reason: row.reason,
    timestamp: row.perception_timestamp,
    translation: row.translation_text
      ? {
          text: row.translation_text,
          targetLanguage: row.translation_language ?? 'es',
          provider: row.translation_provider ?? 'desconocido',
          model: row.translation_model,
          translatedAt: toIso(row.translated_at) ?? new Date(0).toISOString(),
        }
      : null,
  };
}

export async function startSyncRun(input: {
  id: string;
  palId: string;
  triggeredBy: string;
}): Promise<void> {
  await getPool().query<ResultSetHeader>(
    `INSERT INTO sync_runs (id, pal_id, triggered_by, status, started_at)
     VALUES (?, ?, ?, 'running', UTC_TIMESTAMP(3))`,
    [input.id, input.palId, input.triggeredBy.slice(0, 32)],
  );
}

export interface LastSyncRun {
  id: string;
  status: string;
  startedAt: string;
  finishedAt: string | null;
  discovered: number;
  queued: number;
  processed: number;
  skipped: number;
  newConversations: number;
  updatedConversations: number;
  available: number;
  errors: number;
  error: string | null;
}

export async function getLastSyncRun(aliases: string[]): Promise<LastSyncRun | null> {
  const palAliases = Array.from(new Set(aliases.map((value) => value.trim()).filter(Boolean)));
  if (palAliases.length === 0) return null;

  const [rows] = await getPool().query<
    Array<
      RowDataPacket & {
        id: string;
        status: string;
        started_at: Date | string;
        finished_at: Date | string | null;
        discovered: number;
        queued: number;
        processed: number;
        skipped: number;
        new_conversations: number;
        updated_conversations: number;
        available: number;
        errors: number;
        error: string | null;
      }
    >
  >(
    `SELECT id, status, started_at, finished_at, discovered, queued, processed, skipped,
            new_conversations, updated_conversations, available, errors, error
       FROM sync_runs
      WHERE pal_id IN (${placeholders(palAliases)})
      ORDER BY started_at DESC
      LIMIT 1`,
    palAliases,
  );

  const row = rows[0];
  if (!row) return null;

  return {
    id: row.id,
    status: row.status,
    startedAt: toIso(row.started_at) ?? new Date(0).toISOString(),
    finishedAt: toIso(row.finished_at),
    discovered: Number(row.discovered ?? 0),
    queued: Number(row.queued ?? 0),
    processed: Number(row.processed ?? 0),
    skipped: Number(row.skipped ?? 0),
    newConversations: Number(row.new_conversations ?? 0),
    updatedConversations: Number(row.updated_conversations ?? 0),
    available: Number(row.available ?? 0),
    errors: Number(row.errors ?? 0),
    error: row.error,
  };
}

export async function finishSyncRun(input: {
  id: string;
  status: 'completed' | 'failed';
  discovered: number;
  queued: number;
  processed: number;
  skipped: number;
  newConversations: number;
  updatedConversations: number;
  available: number;
  errors: number;
  error: string | null;
}): Promise<void> {
  await getPool().query<ResultSetHeader>(
    `UPDATE sync_runs
        SET status = ?, finished_at = UTC_TIMESTAMP(3), discovered = ?, queued = ?,
            processed = ?, skipped = ?, new_conversations = ?, updated_conversations = ?,
            available = ?, errors = ?, error = ?
      WHERE id = ?`,
    [
      input.status,
      input.discovered,
      input.queued,
      input.processed,
      input.skipped,
      input.newConversations,
      input.updatedConversations,
      input.available,
      input.errors,
      input.error,
      input.id,
    ],
  );
}

function compareRecordsAsc(a: ConversationRecord, b: ConversationRecord): number {
  return compareDates(a.createdAt, b.createdAt) || a.name.localeCompare(b.name);
}

function compareDates(a: string | null, b: string | null): number {
  const timeA = a ? Date.parse(a) : Number.NaN;
  const timeB = b ? Date.parse(b) : Number.NaN;
  if (Number.isFinite(timeA) && Number.isFinite(timeB)) return timeA - timeB;
  if (Number.isFinite(timeA)) return -1;
  if (Number.isFinite(timeB)) return 1;
  return 0;
}
