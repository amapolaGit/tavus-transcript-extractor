export type View = 'config' | 'dashboard' | 'conversations' | 'clients' | 'users';

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  role: 'admin' | 'user';
}

export interface AdminUser extends AuthUser {
  isActive: boolean;
  lastLoginAt: string | null;
  createdAt: string;
}

export type ExtractionStatus =
  | 'pending'
  | 'processing'
  | 'completed'
  | 'no_transcript'
  | 'active'
  | 'error';

export type JobPhase = 'discovering' | 'extracting' | 'completed' | 'failed';

export interface PalInfo {
  palId: string;
  palName: string;
}

export interface SessionInfo {
  pal: PalInfo;
  account: {
    totalConversations: number | null;
  };
  createdAt: string;
  expiresAt: string;
  jobId: string | null;
}

export interface PublicConfig {
  defaultTavusCredentials: {
    configured: boolean;
    palId: string | null;
    source: string | null;
    hasReplica: boolean;
    hasPersona: boolean;
  };
  autoSync?: {
    enabled: boolean;
    intervalMinutes: number;
    onStart: boolean;
    requiresServerCredentials: boolean;
  };
}

export interface JobStats {
  total: number;
  processed: number;
  pending: number;
  available: number;
  withoutTranscript: number;
  active: number;
  errors: number;
  percent: number;
  pagesScanned: number;
  conversationsScanned: number;
  truncated: boolean;
  queued: number;
  skipped: number;
  newConversations: number;
  updatedConversations: number;
  processedThisRun: number;
}

export interface JobStatus {
  id: string;
  phase: JobPhase;
  running: boolean;
  concurrency: number;
  startedAt: string;
  finishedAt: string | null;
  lastActivityAt: string;
  error: string | null;
  stats: JobStats;
}

export interface TranscriptTurn {
  role: string;
  roleLabel: string;
  content: string;
  timestamp: number | null;
  secondsFromStart: number | null;
  duration: number | null;
}

export type PerceptionStatus = 'available' | 'unavailable' | 'absent';

export interface PerceptionTranslation {
  text: string;
  targetLanguage: string;
  provider: string;
  model: string | null;
  translatedAt: string;
}

export interface PerceptionData {
  status: PerceptionStatus;
  analysis: string | null;
  reason: string | null;
  timestamp: string | null;
  translation: PerceptionTranslation | null;
}

export interface ConversationSummary {
  conversationId: string;
  name: string;
  createdAt: string | null;
  updatedAt: string | null;
  status: string;
  palId: string | null;
  extractionStatus: ExtractionStatus;
  error: string | null;
  turnsCount: number;
  participants: string[];
  durationSeconds: number | null;
  hasTranscript: boolean;
  attempts: number;
  perception: PerceptionData;
  client: ClientRecord | null;
}

export interface ClientIncident {
  date: string | null;
  channel: string | null;
  reason: string | null;
  file: string | null;
}

export interface ClientRecord {
  conversationId: string;
  source: 'Enviados' | 'Leads';
  date: string | null;
  name: string | null;
  company: string | null;
  phone: string | null;
  email: string | null;
  pdfFile: string | null;
  pdfLink: string | null;
  emailStatus: string | null;
  whatsappStatus: string | null;
  stage: string | null;
  incidents: ClientIncident[];
}

export interface ConversationDetail extends ConversationSummary {
  turns: TranscriptTurn[];
}

export interface SheetTabInfo {
  name: string;
  gid: number | null;
  rowCount: number | null;
  columnCount: number | null;
}

export interface SheetTable {
  tab: string;
  headers: string[];
  rows: string[][];
  fetchedAt: string;
  spreadsheetUrl: string;
}

export interface SheetTabsInfo {
  tabs: SheetTabInfo[];
  fetchedAt: string;
  spreadsheetUrl: string;
}

export interface ToastMessage {
  id: number;
  type: 'success' | 'error' | 'info';
  title: string;
  message?: string;
}
