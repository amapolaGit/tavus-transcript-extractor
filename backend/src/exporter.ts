import ExcelJS from 'exceljs';
import type { ClientRecord, ConversationRecord, SheetTable } from './types';
import {
  collectParticipants,
  exportConversationDate,
  exportTimestamp,
  formatElapsed,
  transcriptDuration,
} from './transcript';

const STATUS_LABELS: Record<string, string> = {
  pending: 'Pendiente',
  processing: 'Procesando',
  completed: 'Con transcripcion',
  no_transcript: 'Sin transcripcion',
  active: 'Activa',
  error: 'Error',
};

const ROLE_LABELS: Record<string, string> = {
  assistant: 'PAL',
  user: 'Usuario',
  system: 'Sistema',
  tool: 'Herramienta',
};

export function exportFilename(palId: string, extension: string): string {
  const stamp = new Date().toISOString().replace(/[-:]/g, '').slice(0, 15);
  return `tavus-transcripciones-${sanitize(palId)}-${stamp}.${extension}`;
}

export function txtFilename(record: ConversationRecord): string {
  return `tavus-${sanitize(record.conversationId)}.txt`;
}

export function sheetFilename(tab: string): string {
  const stamp = new Date().toISOString().replace(/[-:]/g, '').slice(0, 15);
  return `google-sheets-${sanitize(tab)}-${stamp}.csv`;
}

export async function buildExcel(
  records: ConversationRecord[],
  palId: string,
  clients: Map<string, ClientRecord> = new Map(),
): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'Tavus Transcript Extractor';
  workbook.created = new Date();
  workbook.title = `Transcripciones del PAL ${palId}`;

  const completed = records.filter((record) => record.turns.length > 0);
  const summary = workbook.addWorksheet('Resumen', {
    views: [{ state: 'frozen', ySplit: 1 }],
  });

  summary.columns = [
    { header: 'Conversation ID', key: 'id', width: 28 },
    { header: 'Nombre conversacion', key: 'name', width: 34 },
    { header: 'Fecha', key: 'date', width: 24 },
    { header: 'Estado Tavus', key: 'status', width: 14 },
    { header: 'Estado extraccion', key: 'extraction', width: 20 },
    { header: 'Turnos', key: 'turns', width: 10 },
    { header: 'Participantes', key: 'participants', width: 22 },
    { header: 'Duracion', key: 'duration', width: 12 },
    { header: 'Nombre cliente', key: 'clientName', width: 24 },
    { header: 'Empresa', key: 'company', width: 24 },
    { header: 'Telefono', key: 'phone', width: 18 },
    { header: 'Correo', key: 'email', width: 30 },
    { header: 'Archivo PDF', key: 'pdfFile', width: 24 },
    { header: 'Envio correo', key: 'emailStatus', width: 14 },
    { header: 'Envio WhatsApp', key: 'whatsappStatus', width: 16 },
    { header: 'Etapa', key: 'stage', width: 18 },
    { header: 'Error', key: 'error', width: 42 },
  ];

  styleHeaderRow(summary.getRow(1));

  for (const record of records) {
    const client = clients.get(record.conversationId) ?? null;
    const row = summary.addRow({
      id: record.conversationId,
      name: record.name,
      date: exportConversationDate(record.createdAt),
      status: record.status,
      extraction: STATUS_LABELS[record.extractionStatus] ?? record.extractionStatus,
      turns: record.turns.length,
      participants: collectParticipants(record.turns)
        .map((role) => ROLE_LABELS[role] ?? role)
        .join(', '),
      duration: formatElapsed(transcriptDuration(record.turns)),
      clientName: client?.name ?? '',
      company: client?.company ?? '',
      phone: client?.phone ?? '',
      email: client?.email ?? '',
      pdfFile: client?.pdfFile ?? '',
      emailStatus: clientStatusLabel(client?.emailStatus),
      whatsappStatus: clientStatusLabel(client?.whatsappStatus),
      stage: client?.stage ?? '',
      error: record.error ?? '',
    });
    row.alignment = { vertical: 'top', wrapText: false };
    if (record.extractionStatus === 'error') {
      row.getCell('extraction').font = { color: { argb: 'FFB91C1C' }, bold: true };
    }
  }

  const clientSheet = workbook.addWorksheet('Clientes', {
    views: [{ state: 'frozen', ySplit: 1 }],
  });
  clientSheet.columns = [
    { header: 'Conversation ID', key: 'id', width: 28 },
    { header: 'Conversacion', key: 'conversation', width: 32 },
    { header: 'Fecha conversacion', key: 'conversationDate', width: 22 },
    { header: 'Origen', key: 'source', width: 12 },
    { header: 'Fecha registro', key: 'registryDate', width: 20 },
    { header: 'Nombre', key: 'name', width: 24 },
    { header: 'Empresa', key: 'company', width: 24 },
    { header: 'Telefono', key: 'phone', width: 18 },
    { header: 'Correo', key: 'email', width: 30 },
    { header: 'Archivo PDF', key: 'pdfFile', width: 24 },
    { header: 'Link PDF', key: 'pdfLink', width: 36 },
    { header: 'Envio correo', key: 'emailStatus', width: 14 },
    { header: 'Envio WhatsApp', key: 'whatsappStatus', width: 16 },
    { header: 'Etapa', key: 'stage', width: 18 },
    { header: 'Novedades', key: 'incidents', width: 48 },
  ];
  styleHeaderRow(clientSheet.getRow(1));

  for (const record of records) {
    const client = clients.get(record.conversationId) ?? null;
    const row = clientSheet.addRow({
      id: record.conversationId,
      conversation: record.name,
      conversationDate: exportConversationDate(record.createdAt),
      source: client?.source ?? '',
      registryDate: client?.date ?? '',
      name: client?.name ?? '',
      company: client?.company ?? '',
      phone: client?.phone ?? '',
      email: client?.email ?? '',
      pdfFile: client?.pdfFile ?? '',
      pdfLink: client?.pdfLink ?? '',
      emailStatus: clientStatusLabel(client?.emailStatus),
      whatsappStatus: clientStatusLabel(client?.whatsappStatus),
      stage: client?.stage ?? '',
      incidents:
        client?.incidents
          .map((incident) =>
            [incident.date, incident.channel, incident.reason].filter(Boolean).join(' · '),
          )
          .join('\n') ?? '',
    });
    row.alignment = { vertical: 'top', wrapText: true };
    if (client?.pdfLink && /^https?:\/\//i.test(client.pdfLink)) {
      const linkCell = row.getCell('pdfLink');
      linkCell.value = { text: client.pdfLink, hyperlink: client.pdfLink };
      linkCell.font = { color: { argb: 'FF1D4ED8' }, underline: true };
    }
  }

  const incidents = records.flatMap((record) => {
    const client = clients.get(record.conversationId);
    return (client?.incidents ?? []).map((incident) => ({
      id: record.conversationId,
      conversation: record.name,
      ...incident,
    }));
  });

  const perceptionSheet = workbook.addWorksheet('Percepción', {
    views: [{ state: 'frozen', ySplit: 1 }],
  });
  perceptionSheet.columns = [
    { header: 'Conversation ID', key: 'id', width: 28 },
    { header: 'Conversacion', key: 'conversation', width: 32 },
    { header: 'Fecha', key: 'date', width: 22 },
    { header: 'Estado', key: 'status', width: 16 },
    { header: 'Motivo', key: 'reason', width: 24 },
    { header: 'Timestamp', key: 'timestamp', width: 24 },
    { header: 'Analisis original', key: 'analysis', width: 85 },
    { header: 'Analisis en espanol', key: 'translation', width: 85 },
    { header: 'Traduccion', key: 'translationMeta', width: 30 },
  ];
  styleHeaderRow(perceptionSheet.getRow(1));

  for (const record of records) {
    const perception = record.perception;
    const translation = perception.translation;
    const row = perceptionSheet.addRow({
      id: record.conversationId,
      conversation: record.name,
      date: exportConversationDate(record.createdAt),
      status: perceptionStatusLabel(perception.status),
      reason: perception.reason ?? '',
      timestamp: perception.timestamp ?? '',
      analysis: perception.analysis ?? '',
      translation: translation?.text ?? '',
      translationMeta: translation
        ? `${translation.provider}${translation.model ? ` · ${translation.model}` : ''} · ${translation.translatedAt}`
        : '',
    });
    row.alignment = { vertical: 'top', wrapText: true };
    const longest = Math.max(perception.analysis?.length ?? 0, translation?.text.length ?? 0);
    row.height = longest > 0 ? Math.min(15 * Math.max(1, Math.ceil(longest / 90)), 240) : 18;
    if (perception.status === 'available') {
      row.getCell('status').font = { color: { argb: 'FF047857' }, bold: true };
    } else if (perception.status === 'unavailable') {
      row.getCell('status').font = { color: { argb: 'FFB45309' }, bold: true };
    }
  }

  if (incidents.length > 0) {
    const incidentSheet = workbook.addWorksheet('Novedades', {
      views: [{ state: 'frozen', ySplit: 1 }],
    });
    incidentSheet.columns = [
      { header: 'Conversation ID', key: 'id', width: 28 },
      { header: 'Conversacion', key: 'conversation', width: 32 },
      { header: 'Fecha', key: 'date', width: 20 },
      { header: 'Canal', key: 'channel', width: 16 },
      { header: 'Motivo', key: 'reason', width: 60 },
      { header: 'Archivo', key: 'file', width: 28 },
    ];
    styleHeaderRow(incidentSheet.getRow(1));
    for (const incident of incidents) {
      const row = incidentSheet.addRow({
        id: incident.id,
        conversation: incident.conversation,
        date: incident.date ?? '',
        channel: incident.channel ?? '',
        reason: incident.reason ?? '',
        file: incident.file ?? '',
      });
      row.alignment = { vertical: 'top', wrapText: true };
    }
  }

  const sheet = workbook.addWorksheet('Transcripciones', {
    views: [{ state: 'frozen', ySplit: 1 }],
  });

  sheet.columns = [
    { header: 'Conversation ID', key: 'id', width: 28 },
    { header: 'Conversacion', key: 'name', width: 38 },
    { header: 'Fecha', key: 'date', width: 24 },
    { header: 'Participante / Rol', key: 'role', width: 20 },
    { header: 'Timestamp', key: 'timestamp', width: 14 },
    { header: 'Segundos', key: 'seconds', width: 11 },
    { header: 'Texto', key: 'text', width: 90 },
  ];

  styleHeaderRow(sheet.getRow(1));

  let groupIndex = 0;
  for (const record of completed) {
    const groupRow = sheet.addRow([
      `${record.conversationId}  ·  ${record.name}  ·  ${exportConversationDate(record.createdAt)}`,
    ]);
    sheet.mergeCells(groupRow.number, 1, groupRow.number, 7);
    groupRow.height = 24;
    const groupCell = sheet.getCell(groupRow.number, 1);
    groupCell.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 11 };
    groupCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF312E81' } };
    groupCell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };

    const fillColor = groupIndex % 2 === 0 ? 'FFF8FAFC' : 'FFFFFFFF';
    groupIndex += 1;

    for (const turn of record.turns) {
      const row = sheet.addRow({
        id: record.conversationId,
        name: record.name,
        date: exportConversationDate(record.createdAt),
        role: turn.roleLabel || ROLE_LABELS[turn.role] || turn.role,
        timestamp: exportTimestamp(turn),
        seconds:
          turn.secondsFromStart !== null ? Math.round(turn.secondsFromStart * 1000) / 1000 : '',
        text: turn.content,
      });
      row.alignment = { vertical: 'top', wrapText: true };
      row.height = Math.min(15 * Math.max(1, Math.ceil(turn.content.length / 85)), 160);
      for (let column = 1; column <= 7; column += 1) {
        row.getCell(column).fill = {
          type: 'pattern',
          pattern: 'solid',
          fgColor: { argb: fillColor },
        };
      }
    }

    sheet.addRow([]);
  }

  if (completed.length === 0) {
    const emptyRow = sheet.addRow(['No hay transcripciones disponibles para exportar.']);
    sheet.mergeCells(emptyRow.number, 1, emptyRow.number, 7);
    emptyRow.font = { italic: true, color: { argb: 'FF64748B' } };
  }

  const buffer = await workbook.xlsx.writeBuffer();
  return Buffer.from(buffer);
}

export function buildCsv(records: ConversationRecord[]): string {
  const headers = [
    'Conversation ID',
    'Conversacion',
    'Fecha',
    'Participante / Rol',
    'Timestamp',
    'Segundos',
    'Texto',
  ];

  const lines = [headers.map(csvCell).join(',')];

  for (const record of records) {
    if (record.turns.length === 0) continue;
    for (const turn of record.turns) {
      lines.push(
        [
          record.conversationId,
          record.name,
          exportConversationDate(record.createdAt),
          turn.roleLabel || ROLE_LABELS[turn.role] || turn.role,
          exportTimestamp(turn),
          turn.secondsFromStart !== null ? String(Math.round(turn.secondsFromStart * 1000) / 1000) : '',
          turn.content,
        ]
          .map(csvCell)
          .join(','),
      );
    }
  }

  // BOM para que Excel abra UTF-8 correctamente.
  return `\uFEFF${lines.join('\r\n')}`;
}

export function buildTxt(
  record: ConversationRecord,
  palId: string,
  client: ClientRecord | null = null,
): string {
  const participants = collectParticipants(record.turns)
    .map((role) => ROLE_LABELS[role] ?? role)
    .join(', ');

  const header = [
    'TAVUS · TRANSCRIPCION DE CONVERSACION',
    '='.repeat(60),
    `Conversation ID : ${record.conversationId}`,
    `Nombre          : ${record.name}`,
    `Fecha           : ${exportConversationDate(record.createdAt)}`,
    `PAL ID          : ${palId}`,
    `Estado Tavus    : ${record.status}`,
    `Turnos          : ${record.turns.length}`,
    `Participantes   : ${participants || '-'}`,
    `Duracion        : ${formatElapsed(transcriptDuration(record.turns)) || '-'}`,
    '='.repeat(60),
    '',
  ].join('\r\n');

  const clientBlock = client
    ? [
        '='.repeat(60),
        'DATOS DEL CLIENTE',
        '='.repeat(60),
        `Nombre          : ${client.name ?? '-'}`,
        `Empresa         : ${client.company ?? '-'}`,
        `Telefono        : ${client.phone ?? '-'}`,
        `Correo          : ${client.email ?? '-'}`,
        `Origen          : ${client.source}`,
        `Fecha registro  : ${client.date ?? '-'}`,
        `Archivo PDF     : ${client.pdfFile ?? '-'}`,
        `Link PDF        : ${client.pdfLink ?? '-'}`,
        `Envio correo    : ${clientStatusLabel(client.emailStatus) || '-'}`,
        `Envio WhatsApp  : ${clientStatusLabel(client.whatsappStatus) || '-'}`,
        `Etapa           : ${client.stage ?? '-'}`,
        ...(client.incidents.length > 0
          ? [
              'Novedades       :',
              ...client.incidents.map(
                (incident) =>
                  `  - ${[incident.date, incident.channel, incident.reason]
                    .filter(Boolean)
                    .join(' · ')}`,
              ),
            ]
          : []),
        '='.repeat(60),
        '',
      ].join('\r\n')
    : ['='.repeat(60), 'DATOS DEL CLIENTE: sin registro en la hoja.', '='.repeat(60), ''].join('\r\n');

  const body = record.turns
    .map((turn) => {
      const timestamp = exportTimestamp(turn);
      const prefix = timestamp ? `[${timestamp}] ` : '';
      return `${prefix}${turn.roleLabel || ROLE_LABELS[turn.role] || turn.role}: ${turn.content}`;
    })
    .join('\r\n\r\n');

  const perception = record.perception;
  const perceptionBlock = [
    '='.repeat(60),
    'ANALISIS DE PERCEPCION (ORIGINAL)',
    '='.repeat(60),
    `Estado          : ${perceptionStatusLabel(perception.status)}`,
    `Timestamp       : ${perception.timestamp ?? '-'}`,
    `Motivo          : ${perception.reason ?? '-'}`,
    '',
    perception.analysis ??
      (perception.status === 'absent'
        ? 'Tavus no devolvio analisis de percepcion para esta conversacion.'
        : 'No hay contenido de analisis disponible.'),
    '',
    ...(perception.translation
      ? [
          '='.repeat(60),
          'ANALISIS DE PERCEPCION (ESPANOL)',
          '='.repeat(60),
          `Traduccion      : ${perception.translation.provider}${perception.translation.model ? ` · ${perception.translation.model}` : ''}`,
          `Traducido       : ${perception.translation.translatedAt}`,
          '',
          perception.translation.text,
          '',
        ]
      : []),
  ].join('\r\n');

  const footer = `\r\n\r\n${'='.repeat(60)}\r\nGenerado: ${new Date().toISOString()}\r\n`;
  return `${header}${clientBlock}${body}${perceptionBlock}${footer}`;
}

export function buildSheetCsv(table: SheetTable): string {
  const lines = [table.headers.map(csvCell).join(',')];
  for (const row of table.rows) {
    lines.push(row.map(csvCell).join(','));
  }
  return `\uFEFF${lines.join('\r\n')}`;
}

export function statusLabel(status: string): string {
  return STATUS_LABELS[status] ?? status;
}

function clientStatusLabel(value: string | null | undefined): string {
  if (!value) return '';
  const normalized = value.trim().toLowerCase();
  if (['ok', 'success', 'sent', 'enviado', 'true'].includes(normalized)) return 'Enviado';
  if (['fail', 'failed', 'error', 'fallido', 'false'].includes(normalized)) return 'Fallo';
  return value.trim();
}

function perceptionStatusLabel(status: string): string {
  if (status === 'available') return 'Disponible';
  if (status === 'unavailable') return 'No disponible';
  return 'Sin datos';
}

function styleHeaderRow(row: ExcelJS.Row): void {
  row.height = 22;
  row.eachCell((cell) => {
    cell.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 11 };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F172A' } };
    cell.alignment = { vertical: 'middle', horizontal: 'left' };
    cell.border = { bottom: { style: 'thin', color: { argb: 'FF334155' } } };
  });
}

function csvCell(value: string): string {
  let text = String(value ?? '');
  // Mitiga inyeccion de formulas al abrir el CSV en Excel/Sheets.
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
}

function sanitize(value: string): string {
  return value.replace(/[^A-Za-z0-9_-]/g, '').slice(0, 48) || 'tavus';
}
