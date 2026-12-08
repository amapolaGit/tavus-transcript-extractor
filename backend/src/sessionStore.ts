import { randomUUID } from 'node:crypto';
import { config } from './config';
import type { SessionInfo } from './types';

export interface InternalSession {
  id: string;
  apiKey: string;
  palId: string;
  palIdAliases: string[];
  palName: string;
  totalConversations: number | null;
  createdAt: number;
  lastAccessAt: number;
  jobId: string | null;
}

class SessionStore {
  private readonly sessions = new Map<string, InternalSession>();

  create(input: {
    apiKey: string;
    palId: string;
    palIdAliases?: string[];
    palName: string;
    totalConversations: number | null;
  }): InternalSession {
    const now = Date.now();
    const aliases = Array.from(
      new Set(
        [input.palId, ...(input.palIdAliases ?? [])]
          .map((value) => value.trim())
          .filter(Boolean),
      ),
    );
    const session: InternalSession = {
      id: randomUUID(),
      apiKey: input.apiKey,
      palId: input.palId,
      palIdAliases: aliases,
      palName: input.palName,
      totalConversations: input.totalConversations,
      createdAt: now,
      lastAccessAt: now,
      jobId: null,
    };
    this.sessions.set(session.id, session);
    return session;
  }

  get(sessionId: string | null | undefined): InternalSession | null {
    if (!sessionId) return null;
    const session = this.sessions.get(sessionId);
    if (!session) return null;
    if (Date.now() - session.lastAccessAt > config.sessionTtlMs) {
      this.sessions.delete(sessionId);
      return null;
    }
    session.lastAccessAt = Date.now();
    return session;
  }

  toPublic(session: InternalSession): SessionInfo {
    return {
      pal: { palId: session.palId, palName: session.palName },
      account: { totalConversations: session.totalConversations },
      createdAt: new Date(session.createdAt).toISOString(),
      expiresAt: new Date(session.lastAccessAt + config.sessionTtlMs).toISOString(),
      jobId: session.jobId,
    };
  }

  attachJob(sessionId: string, jobId: string): void {
    const session = this.sessions.get(sessionId);
    if (session) session.jobId = jobId;
  }

  delete(sessionId: string): boolean {
    return this.sessions.delete(sessionId);
  }

  cleanup(): number {
    const now = Date.now();
    let removed = 0;
    for (const [id, session] of this.sessions) {
      if (now - session.lastAccessAt > config.sessionTtlMs) {
        this.sessions.delete(id);
        removed += 1;
      }
    }
    return removed;
  }

  clear(): void {
    this.sessions.clear();
  }

  get size(): number {
    return this.sessions.size;
  }
}

export const sessionStore = new SessionStore();
