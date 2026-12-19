// ─────────────────────────────────────────────────────────────────────────
// CLI CHAT SESSIONS — helpers for `mywj chat` and `mywj sessions`
// Picks which saved session to use (new / last / by id), and prints them.
// Storage itself lives in vectorstore/chatSessions.ts.
// ─────────────────────────────────────────────────────────────────────────
import { randomUUID } from 'crypto';
import { ChatSessionStore, ConversationTurn } from '../types';
import { MAX_SESSION_ID_LENGTH, validSessionId } from '../vectorstore/chatSessions';

export interface ChatSessionChoice {
  sessionId: string;
  turns: ConversationTurn[];
  /** Plain-words line to show the user, if any. */
  notice?: string;
  /** True when the user asked to resume but nothing could be resumed. */
  failed?: boolean;
}

export function newCliSessionId(): string {
  return 'cli-' + randomUUID().slice(0, 8);
}

export function pickChatSession(
  chat: ChatSessionStore,
  opts: { continue?: boolean; session?: string },
): ChatSessionChoice {
  if (opts.session !== undefined) {
    if (!validSessionId(opts.session)) {
      return { sessionId: opts.session, turns: [], failed: true, notice: `Invalid chat id: must be 1-${MAX_SESSION_ID_LENGTH} characters.` };
    }
    if (!chat.persistent) {
      return { sessionId: opts.session, turns: [], failed: true, notice: 'Chat saving is off (MYWJ_SAVE_CHATS=0), so saved chats are not loaded. Older chats may still be in the file. Unset MYWJ_SAVE_CHATS to resume one.' };
    }
    const turns = chat.getTurns(opts.session);
    if (turns.length === 0) {
      return { sessionId: opts.session, turns, failed: true, notice: `No saved chat with id "${opts.session}". Run \`mywj sessions\` to see saved chats.` };
    }
    return { sessionId: opts.session, turns, notice: `Resumed chat ${opts.session} (${turns.length} earlier ${turns.length === 1 ? 'turn' : 'turns'}).` };
  }
  if (opts.continue) {
    if (!chat.persistent) {
      return { sessionId: newCliSessionId(), turns: [], notice: 'Chat saving is off (MYWJ_SAVE_CHATS=0), so there is nothing to resume. Starting a new chat.' };
    }
    const last = chat.latestSessionId();
    if (!last) return { sessionId: newCliSessionId(), turns: [], notice: 'No saved chats yet. Starting a new chat.' };
    const turns = chat.getTurns(last);
    return { sessionId: last, turns, notice: `Resumed chat ${last} (${turns.length} earlier ${turns.length === 1 ? 'turn' : 'turns'}).` };
  }
  return { sessionId: newCliSessionId(), turns: [] };
}

export function printRecentTurns(turns: ConversationTurn[], count = 3): void {
  const recent = turns.slice(-count);
  if (recent.length === 0) return;
  console.log('\nWhere you left off:');
  for (const t of recent) {
    console.log(`  you> ${oneLine(t.question, 100)}`);
    console.log(`  mywj> ${oneLine(t.answer, 160)}`);
  }
  console.log();
}

export function printSessions(chat: ChatSessionStore): void {
  if (!chat.persistent) {
    console.log('Chat saving is off (MYWJ_SAVE_CHATS=0). No chats are saved.');
    return;
  }
  const sessions = chat.listSessions(20);
  if (sessions.length === 0) {
    console.log('No saved chats yet.');
    return;
  }
  console.log('\nSaved chats (newest first):');
  for (const s of sessions) {
    const when = s.lastAt.toLocaleString();
    console.log(`  ${s.sessionId}  ${when}  ${s.turns} ${s.turns === 1 ? 'turn' : 'turns'}  "${oneLine(s.firstQuestion, 50)}"`);
  }
  console.log('\nResume one with: mywj chat --session <id>   (or --continue for the newest)\n');
}

function oneLine(text: string, max: number): string {
  const flat = text.replace(/\s+/g, ' ').trim();
  return flat.length > max ? flat.slice(0, max - 1) + '…' : flat;
}
