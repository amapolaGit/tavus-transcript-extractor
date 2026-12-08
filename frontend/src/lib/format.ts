import type { ConversationDetail, ExtractionStatus, TranscriptTurn } from '../types';

export function formatDate(value: string | null): string {
  if (!value) return 'Sin fecha';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat('es-ES', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

export function formatShortDate(value: string | null): string {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat('es-ES', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(date);
}

export function formatElapsed(seconds: number | null | undefined): string {
  if (seconds === null || seconds === undefined || !Number.isFinite(seconds) || seconds < 0) return '';
  const total = Math.floor(seconds);
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  const mm = String(minutes).padStart(2, '0');
  const ss = String(secs).padStart(2, '0');
  return hours > 0 ? `${hours}:${mm}:${ss}` : `${mm}:${ss}`;
}

export function formatDuration(seconds: number | null): string {
  const value = formatElapsed(seconds);
  return value || '—';
}

export function turnTimestamp(turn: TranscriptTurn): string {
  const elapsed = formatElapsed(turn.secondsFromStart);
  if (elapsed) return elapsed;
  if (turn.timestamp !== null) {
    const date = new Date(turn.timestamp * 1000);
    if (!Number.isNaN(date.getTime())) {
      return new Intl.DateTimeFormat('es-ES', {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      }).format(date);
    }
  }
  return '';
}

export function absoluteTimestamp(turn: TranscriptTurn): string | null {
  if (turn.timestamp === null) return null;
  const date = new Date(turn.timestamp * 1000);
  if (Number.isNaN(date.getTime())) return null;
  return new Intl.DateTimeFormat('es-ES', {
    dateStyle: 'medium',
    timeStyle: 'medium',
  }).format(date);
}

export interface StatusMeta {
  label: string;
  description: string;
  badge: string;
  dot: string;
  soft: string;
  text: string;
}

export const STATUS_META: Record<ExtractionStatus, StatusMeta> = {
  pending: {
    label: 'Pendiente',
    description: 'Aun no se ha consultado el detalle.',
    badge: 'bg-slate-100 text-slate-600 ring-slate-200',
    dot: 'bg-slate-400',
    soft: 'bg-slate-50',
    text: 'text-slate-600',
  },
  processing: {
    label: 'Procesando',
    description: 'Consultando la conversacion en Tavus.',
    badge: 'bg-brand-50 text-brand-700 ring-brand-200',
    dot: 'bg-brand-500 animate-soft-pulse',
    soft: 'bg-brand-50',
    text: 'text-brand-700',
  },
  completed: {
    label: 'Con transcripcion',
    description: 'Transcripcion extraida y disponible para exportar.',
    badge: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
    dot: 'bg-emerald-500',
    soft: 'bg-emerald-50',
    text: 'text-emerald-700',
  },
  no_transcript: {
    label: 'Sin transcripcion',
    description: 'Tavus no devolvio transcripcion para esta conversacion.',
    badge: 'bg-amber-50 text-amber-700 ring-amber-200',
    dot: 'bg-amber-500',
    soft: 'bg-amber-50',
    text: 'text-amber-700',
  },
  active: {
    label: 'Activa',
    description: 'La conversacion sigue activa; la transcripcion se genera al finalizar.',
    badge: 'bg-sky-50 text-sky-700 ring-sky-200',
    dot: 'bg-sky-500',
    soft: 'bg-sky-50',
    text: 'text-sky-700',
  },
  error: {
    label: 'Error',
    description: 'No se pudo extraer la transcripcion.',
    badge: 'bg-rose-50 text-rose-700 ring-rose-200',
    dot: 'bg-rose-500',
    soft: 'bg-rose-50',
    text: 'text-rose-700',
  },
};

export const ROLE_LABEL: Record<string, string> = {
  assistant: 'PAL',
  user: 'Usuario',
  system: 'Sistema',
  tool: 'Herramienta',
};

export function roleAccent(role: string): {
  bubble: string;
  avatar: string;
  text: string;
  name: string;
} {
  switch (role) {
    case 'assistant':
      return {
        bubble: 'bg-white border-slate-200/90',
        avatar: 'bg-brand-600 text-white',
        text: 'text-brand-700',
        name: 'PAL',
      };
    case 'user':
      return {
        bubble: 'bg-brand-50/70 border-brand-100',
        avatar: 'bg-slate-900 text-white',
        text: 'text-slate-700',
        name: 'Usuario',
      };
    case 'tool':
      return {
        bubble: 'bg-slate-900 border-slate-800',
        avatar: 'bg-slate-700 text-slate-100',
        text: 'text-slate-300',
        name: 'Herramienta',
      };
    default:
      return {
        bubble: 'bg-slate-50 border-slate-200',
        avatar: 'bg-slate-200 text-slate-700',
        text: 'text-slate-600',
        name: 'Sistema',
      };
  }
}

export function conversationDurationLabel(detail: ConversationDetail): string {
  return formatDuration(detail.durationSeconds);
}

export function buildPlainText(detail: ConversationDetail): string {
  const header = [
    'TAVUS · TRANSCRIPCION DE CONVERSACION',
    '='.repeat(56),
    `Conversation ID : ${detail.conversationId}`,
    `Nombre          : ${detail.name}`,
    `Fecha           : ${formatDate(detail.createdAt)}`,
    `Estado Tavus    : ${detail.status}`,
    `Turnos          : ${detail.turns.length}`,
    '='.repeat(56),
    '',
  ].join('\n');

  const client = detail.client;
  const clientBlock = client
    ? [
        '--- DATOS DEL CLIENTE ---',
        `Nombre          : ${client.name ?? '-'}`,
        `Empresa         : ${client.company ?? '-'}`,
        `Telefono        : ${client.phone ?? '-'}`,
        `Correo          : ${client.email ?? '-'}`,
        `Origen          : ${client.source}`,
        `Registro        : ${client.date ?? '-'}`,
        `Archivo PDF     : ${client.pdfFile ?? '-'}`,
        `Link PDF        : ${client.pdfLink ?? '-'}`,
        `Envio correo    : ${clientStatusText(client.emailStatus)}`,
        `Envio WhatsApp  : ${clientStatusText(client.whatsappStatus)}`,
        `Etapa           : ${client.stage ?? '-'}`,
        ...client.incidents.map(
          (incident) =>
            `Novedad         : ${[incident.channel, incident.reason, incident.date]
              .filter(Boolean)
              .join(' · ')}`,
        ),
        '',
      ].join('\n')
    : ['--- DATOS DEL CLIENTE: sin registro ---', ''].join('\n');

  const body = detail.turns
    .map((turn) => {
      const timestamp = turnTimestamp(turn);
      const prefix = timestamp ? `[${timestamp}] ` : '';
      return `${prefix}${turn.roleLabel || ROLE_LABEL[turn.role] || turn.role}: ${turn.content}`;
    })
    .join('\n\n');

  const perception = detail.perception;
  const perceptionBlock = [
    '',
    '--- ANALISIS DE PERCEPCION (ORIGINAL) ---',
    `Estado          : ${perception.status}`,
    `Timestamp       : ${perception.timestamp ?? '-'}`,
    `Motivo          : ${perception.reason ?? '-'}`,
    '',
    perception.analysis ??
      (perception.status === 'absent'
        ? 'Tavus no devolvio analisis de percepcion para esta conversacion.'
        : 'No hay contenido de analisis disponible.'),
    ...(perception.translation
      ? [
          '',
          '--- ANALISIS DE PERCEPCION (ESPANOL) ---',
          `Traduccion      : ${perception.translation.provider}${perception.translation.model ? ` · ${perception.translation.model}` : ''}`,
          `Traducido       : ${perception.translation.translatedAt}`,
          '',
          perception.translation.text,
        ]
      : []),
  ].join('\n');

  return `${header}${clientBlock}${body}${perceptionBlock}`;
}

function clientStatusText(value: string | null): string {
  if (!value) return 'Pendiente';
  const normalized = value.trim().toLowerCase();
  if (['ok', 'success', 'sent', 'enviado', 'true', '1'].includes(normalized)) return 'Enviado';
  if (['fail', 'failed', 'error', 'fallido', 'false', '0'].includes(normalized)) return 'Fallo';
  return value;
}

export function tavusStatusLabel(status: string): string {
  const normalized = status.toLowerCase();
  if (normalized === 'active') return 'Activa';
  if (normalized === 'ended') return 'Finalizada';
  if (normalized === 'error' || normalized === 'failed') return 'Error';
  if (!status) return 'Desconocido';
  return status.charAt(0).toUpperCase() + status.slice(1);
}

export function truncateMiddle(value: string, head = 10, tail = 6): string {
  if (value.length <= head + tail + 1) return value;
  return `${value.slice(0, head)}…${value.slice(-tail)}`;
}
