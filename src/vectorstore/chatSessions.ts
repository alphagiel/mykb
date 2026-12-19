// ─────────────────────────────────────────────────────────────────────────
// CHAT SESSIONS — saved conversation turns
// One row per turn (full question + full answer) in the `chat_turns` table,
// grouped by a session id. Shares the SQLite connection opened in sqlite.ts.
// Full text is stored on purpose: anything that shortens history for the LLM
// should do it at read time (getTurns), never when writing.
// MYWJ_SAVE_CHATS=0 turns saving off: no table is created, nothing is written
// or read, and chats live in memory only (lost when the process exits).
// ─────────────────────────────────────────────────────────────────────────
import type Database from 'better-sqlite3';
import { ChatSessionStore, ChatSessionSummary, ConversationTurn } from '../types';

/** Session ids longer than this are rejected, never trimmed (trimming could merge two chats). */
export const MAX_SESSION_ID_LENGTH = 128;

export function validSessionId(id: string): boolean {
  return id.length > 0 && id.length <= MAX_SESSION_ID_LENGTH;
}

function assertSessionId(id: string): void {
  if (!validSessionId(id)) throw new Error(`Invalid chat session id (must be 1-${MAX_SESSION_ID_LENGTH} characters)`);
}

/** Saves a turn without ever throwing. Returns a short error text if saving failed, else undefined. */
export function trySaveTurn(chat: ChatSessionStore, sessionId: string, turn: ConversationTurn): string | undefined {
  try {
    chat.appendTurn(sessionId, turn);
    return undefined;
  } catch (err) {
    const msg = (err as Error).message || 'unknown error';
    console.error(`Could not save chat turn: ${msg}`);
    return msg;
  }
}

export function chatSavingEnabled(): boolean {
  return process.env.MYWJ_SAVE_CHATS !== '0';
}

export function createSQLiteChatSessions(db: Database.Database): ChatSessionStore {
  // Safe on an existing database: only adds a table/index if missing.
  db.exec(`
    CREATE TABLE IF NOT EXISTS chat_turns (
      id         INTEGER PRIMARY KEY AUTOINCREMENT,
      session_id TEXT NOT NULL,
      question   TEXT NOT NULL,
      answer     TEXT NOT NULL,
      created_at INTEGER NOT NULL DEFAULT (strftime('%s', 'now'))
    );
    CREATE INDEX IF NOT EXISTS idx_chat_turns_session ON chat_turns(session_id, id);
  `);

  return {
    persistent: true,

    appendTurn(sessionId, turn) {
      assertSessionId(sessionId);
      db.prepare('INSERT INTO chat_turns (session_id, question, answer) VALUES (?, ?, ?)')
        .run(sessionId, turn.question, turn.answer);
    },

    getTurns(sessionId, opts) {
      if (!validSessionId(sessionId)) return [];
      const limit = opts?.limit;
      const rows = (limit && limit > 0
        ? db.prepare('SELECT question, answer FROM (SELECT id, question, answer FROM chat_turns WHERE session_id = ? ORDER BY id DESC LIMIT ?) ORDER BY id ASC').all(sessionId, limit)
        : db.prepare('SELECT question, answer FROM chat_turns WHERE session_id = ? ORDER BY id ASC').all(sessionId)
      ) as ConversationTurn[];
      return rows;
    },

    listSessions(limit = 20) {
      const rows = db.prepare(
        `SELECT session_id, COUNT(*) AS turns, MAX(created_at) AS last_at, MAX(id) AS last_id,
                (SELECT question FROM chat_turns f WHERE f.session_id = t.session_id ORDER BY id ASC LIMIT 1) AS first_question
         FROM chat_turns t GROUP BY session_id ORDER BY last_id DESC LIMIT ?`
      ).all(limit) as Array<{ session_id: string; turns: number; last_at: number; first_question: string }>;
      return rows.map(r => ({
        sessionId: r.session_id,
        turns: r.turns,
        lastAt: new Date(r.last_at * 1000),
        firstQuestion: r.first_question,
      }));
    },

    latestSessionId() {
      const row = db.prepare('SELECT session_id FROM chat_turns ORDER BY id DESC LIMIT 1').get() as { session_id: string } | undefined;
      return row?.session_id ?? null;
    },

    deleteSession(sessionId) {
      if (!validSessionId(sessionId)) return;
      db.prepare('DELETE FROM chat_turns WHERE session_id = ?').run(sessionId);
    },
  };
}

// Used when saving is off: same shape, nothing touches the disk.
export function createMemoryChatSessions(): ChatSessionStore {
  const sessions = new Map<string, ConversationTurn[]>();
  return {
    persistent: false,
    appendTurn(sessionId, turn) {
      assertSessionId(sessionId);
      sessions.set(sessionId, [...(sessions.get(sessionId) ?? []), turn]);
    },
    getTurns(sessionId, opts) {
      if (!validSessionId(sessionId)) return [];
      const turns = sessions.get(sessionId) ?? [];
      return opts?.limit && opts.limit > 0 ? turns.slice(-opts.limit) : [...turns];
    },
    listSessions(): ChatSessionSummary[] { return []; },
    latestSessionId() { return null; },
    deleteSession(sessionId) { sessions.delete(sessionId); },
  };
}
