import type { ParsedTranscript, PerceptionData, TranscriptTurn } from './types';

const ROLE_SYNONYMS: Record<string, string> = {
  assistant: 'assistant',
  pal: 'assistant',
  bot: 'assistant',
  ai: 'assistant',
  replica: 'assistant',
  agent: 'assistant',
  model: 'assistant',
  user: 'user',
  human: 'user',
  participant: 'user',
  customer: 'user',
  caller: 'user',
  prospect: 'user',
  patient: 'user',
  student: 'user',
  system: 'system',
  developer: 'system',
  instruction: 'system',
  tool: 'tool',
  function: 'tool',
  tool_call: 'tool',
};

const ROLE_LABELS: Record<string, string> = {
  assistant: 'PAL',
  user: 'Usuario',
  system: 'Sistema',
  tool: 'Herramienta',
};

// Solo se conserva el dialogo real PAL <-> usuario. Se descartan prompts,
// instrucciones, eventos de sistema y llamadas a herramientas.
const DIALOGUE_ROLES = new Set(['assistant', 'user']);

function keepDialogueOnly(turns: TranscriptTurn[]): TranscriptTurn[] {
  return turns.filter((turn) => DIALOGUE_ROLES.has(turn.role));
}

export function normalizeRole(raw: unknown): { role: string; roleLabel: string } {
  const value = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
  if (!value) return { role: 'unknown', roleLabel: 'Participante' };
  const canonical = ROLE_SYNONYMS[value] ?? value;
  return {
    role: canonical,
    roleLabel: ROLE_LABELS[canonical] ?? capitalize(value),
  };
}

export function extractTranscriptTurns(conversation: Record<string, unknown>): ParsedTranscript {
  const events = Array.isArray(conversation.events) ? conversation.events : [];

  // Se recorren de mas reciente a mas antiguo por si existe mas de un evento.
  for (let index = events.length - 1; index >= 0; index -= 1) {
    const event = events[index];
    if (!event || typeof event !== 'object') continue;
    const record = event as Record<string, unknown>;
    const eventType = typeof record.event_type === 'string' ? record.event_type : record.type;
    if (typeof eventType !== 'string' || !eventType.toLowerCase().includes('transcription_ready')) continue;

    const properties =
      record.properties && typeof record.properties === 'object'
        ? (record.properties as Record<string, unknown>)
        : {};
    const turns = keepDialogueOnly(normalizeTranscript(properties.transcript ?? record.transcript));
    if (turns.length > 0) {
      return { turns, source: 'events.application.transcription_ready' };
    }
  }

  // Tolerancia ante variantes no documentadas del payload.
  const rootTurns = keepDialogueOnly(normalizeTranscript(conversation.transcript ?? conversation.transcription));
  if (rootTurns.length > 0) {
    return { turns: rootTurns, source: 'conversation.transcript' };
  }

  return { turns: [], source: null };
}

/**
 * Extrae el analisis post-llamada de Raven desde los eventos verbose.
 * No genera llamadas adicionales a Tavus.
 */
export function extractPerception(conversation: Record<string, unknown>): PerceptionData {
  const events = Array.isArray(conversation.events) ? conversation.events : [];

  for (let index = events.length - 1; index >= 0; index -= 1) {
    const event = events[index];
    if (!event || typeof event !== 'object') continue;
    const record = event as Record<string, unknown>;
    const eventType = typeof record.event_type === 'string' ? record.event_type : record.type;
    if (typeof eventType !== 'string') continue;
    const normalizedType = eventType.toLowerCase();

    if (normalizedType.includes('perception_unavailable')) {
      const properties =
        record.properties && typeof record.properties === 'object'
          ? (record.properties as Record<string, unknown>)
          : {};
      return {
        status: 'unavailable',
        analysis: null,
        reason: typeof properties.reason === 'string' ? properties.reason : 'unavailable',
        timestamp: normalizeEventTimestamp(record.timestamp),
        translation: null,
      };
    }

    if (normalizedType.includes('perception_analysis')) {
      const properties =
        record.properties && typeof record.properties === 'object'
          ? (record.properties as Record<string, unknown>)
          : {};
      const analysis = normalizePerceptionText(
        properties.analysis ??
          properties.perception_analysis ??
          properties.report ??
          properties.summary ??
          record.analysis,
      );
      if (analysis) {
        return {
          status: 'available',
          analysis,
          reason: null,
          timestamp: normalizeEventTimestamp(record.timestamp),
          translation: null,
        };
      }
      return {
        status: 'unavailable',
        analysis: null,
        reason: 'empty_summary',
        timestamp: normalizeEventTimestamp(record.timestamp),
        translation: null,
      };
    }
  }

  return { status: 'absent', analysis: null, reason: null, timestamp: null, translation: null };
}

export function emptyPerception(): PerceptionData {
  return { status: 'absent', analysis: null, reason: null, timestamp: null, translation: null };
}

function normalizePerceptionText(value: unknown): string | null {
  if (typeof value === 'string') {
    const text = value.trim();
    return text || null;
  }

  if (Array.isArray(value)) {
    const parts = value
      .map((item) => normalizePerceptionText(item))
      .filter((item): item is string => Boolean(item));
    return parts.length > 0 ? parts.join('\n') : null;
  }

  if (value && typeof value === 'object') {
    const record = value as Record<string, unknown>;
    for (const key of ['analysis', 'summary', 'text', 'content', 'report']) {
      if (key in record) {
        const nested = normalizePerceptionText(record[key]);
        if (nested) return nested;
      }
    }
    try {
      return JSON.stringify(record, null, 2);
    } catch {
      return null;
    }
  }

  return null;
}

function normalizeEventTimestamp(value: unknown): string | null {
  if (typeof value === 'string' && value.trim()) return value.trim();
  if (typeof value === 'number' && Number.isFinite(value)) {
    const date = new Date(value > 1e12 ? value : value * 1000);
    if (!Number.isNaN(date.getTime())) return date.toISOString();
  }
  return null;
}

export function normalizeTranscript(raw: unknown): TranscriptTurn[] {
  const parsed = parseJsonIfString(raw);
  if (parsed === null || parsed === undefined) return [];

  if (typeof parsed === 'string') {
    // Texto sin roles no puede clasificarse como PAL o usuario; se descarta
    // para no mezclar prompts o contenido de sistema con el dialogo.
    return [];
  }

  if (Array.isArray(parsed)) {
    const turns: TranscriptTurn[] = [];
    for (const entry of parsed) {
      const turn = normalizeTurn(entry);
      if (turn) turns.push(turn);
    }
    return sortChronologically(turns);
  }

  if (typeof parsed === 'object') {
    const record = parsed as Record<string, unknown>;
    for (const key of ['transcript', 'turns', 'messages', 'entries']) {
      if (key in record) {
        const nested = normalizeTranscript(record[key]);
        if (nested.length > 0) return nested;
      }
    }
  }

  return [];
}

function normalizeTurn(entry: unknown): TranscriptTurn | null {
  if (!entry || typeof entry !== 'object') return null;
  const record = entry as Record<string, unknown>;

  let roleRaw: unknown = record.role ?? record.speaker ?? record.participant ?? record.author;
  if (roleRaw && typeof roleRaw === 'object') {
    const speaker = roleRaw as Record<string, unknown>;
    roleRaw = speaker.role ?? speaker.type ?? speaker.name;
  }

  const contentCandidate =
    record.content ?? record.text ?? record.message ?? record.transcript ?? record.utterance;
  if (typeof contentCandidate !== 'string') return null;
  const content = contentCandidate.trim();
  if (!content) return null;

  const { role, roleLabel } = normalizeRole(roleRaw);

  return {
    role,
    roleLabel,
    content,
    timestamp: normalizeEpochSeconds(record.timestamp ?? record.start_time ?? record.started_at),
    secondsFromStart: normalizeFiniteNumber(
      record.seconds_from_start ?? record.secondsFromStart ?? record.start ?? record.offset,
    ),
    duration: normalizeFiniteNumber(record.duration ?? record.duration_seconds),
  };
}

function sortChronologically(turns: TranscriptTurn[]): TranscriptTurn[] {
  const keyed = turns.map((turn, index) => ({
    turn,
    index,
    key: turn.secondsFromStart ?? turn.timestamp,
  }));

  if (keyed.some((item) => item.key === null)) return turns;

  keyed.sort((a, b) => (a.key as number) - (b.key as number) || a.index - b.index);
  return keyed.map((item) => item.turn);
}

function parseJsonIfString(raw: unknown): unknown {
  if (typeof raw !== 'string') return raw;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (!(trimmed.startsWith('[') || trimmed.startsWith('{'))) return raw;
  try {
    return JSON.parse(trimmed);
  } catch {
    return raw;
  }
}

function normalizeEpochSeconds(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value > 1e12 ? value / 1000 : value;
  }
  if (typeof value === 'string') {
    const numeric = Number.parseFloat(value);
    if (Number.isFinite(numeric)) return numeric > 1e12 ? numeric / 1000 : numeric;
    const parsedDate = Date.parse(value);
    if (Number.isFinite(parsedDate)) return parsedDate / 1000;
  }
  return null;
}

function normalizeFiniteNumber(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string') {
    const parsed = Number.parseFloat(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return null;
}

function capitalize(value: string): string {
  return value.charAt(0).toUpperCase() + value.slice(1);
}

export function collectParticipants(turns: TranscriptTurn[]): string[] {
  const ordered = ['assistant', 'user', 'system', 'tool'];
  const present = new Set(turns.map((turn) => turn.role));
  const result = ordered.filter((role) => present.has(role));
  for (const role of present) {
    if (!result.includes(role) && role !== 'unknown') result.push(role);
  }
  return result;
}

export function transcriptDuration(turns: TranscriptTurn[]): number | null {
  let max = 0;
  let found = false;
  for (const turn of turns) {
    if (turn.secondsFromStart !== null) {
      found = true;
      max = Math.max(max, turn.secondsFromStart + (turn.duration ?? 0));
    }
  }
  if (found) return Math.round(max * 1000) / 1000;

  const timestamps = turns
    .map((turn) => turn.timestamp)
    .filter((value): value is number => value !== null);
  if (timestamps.length >= 2) {
    return Math.round((Math.max(...timestamps) - Math.min(...timestamps)) * 1000) / 1000;
  }
  return null;
}

/** Formatea segundos como mm:ss o h:mm:ss. */
export function formatElapsed(seconds: number | null): string {
  if (seconds === null || !Number.isFinite(seconds) || seconds < 0) return '';
  const total = Math.floor(seconds);
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  const mm = String(minutes).padStart(2, '0');
  const ss = String(secs).padStart(2, '0');
  return hours > 0 ? `${hours}:${mm}:${ss}` : `${mm}:${ss}`;
}

/** Timestamp legible para exportaciones: tiempo transcurrido o fecha absoluta. */
export function exportTimestamp(turn: TranscriptTurn): string {
  const elapsed = formatElapsed(turn.secondsFromStart);
  if (elapsed) return elapsed;
  if (turn.timestamp !== null) {
    const date = new Date(turn.timestamp * 1000);
    if (!Number.isNaN(date.getTime())) return date.toISOString();
  }
  return '';
}

export function exportConversationDate(createdAt: string | null): string {
  if (!createdAt) return '';
  const date = new Date(createdAt);
  if (Number.isNaN(date.getTime())) return createdAt;
  return date.toISOString().replace('T', ' ').slice(0, 19) + ' UTC';
}
