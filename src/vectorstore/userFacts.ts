// ─────────────────────────────────────────────────────────────────────────
// USER FACTS — a few saved facts about the user, shown to the AI every chat
// One row per fact in the `user_facts` table. Shares the SQLite connection
// opened in sqlite.ts. Facts are written only on purpose (`mywj remember`),
// never filled in from chats. Hard caps keep the prompt from growing:
// at most MAX_FACTS facts of at most MAX_FACT_CHARS characters each.
// Single user, single machine: there is one list, no user id.
// ─────────────────────────────────────────────────────────────────────────
import type Database from 'better-sqlite3';
import { UserFactsStore } from '../types';

export const MAX_FACTS = 8;
export const MAX_FACT_CHARS = 160;

// Heading for the AI. Plain dashes (not [1]) so facts never look like sources.
const PROMPT_HEAD = 'About the user (saved by the user; not a source, do not cite):';
const PROMPT_TAIL =
  'Use these to tailor your answer and to answer questions about the user. ' +
  'Do not guess facts about the user that are not listed. ' +
  'For questions about the notes, the notes below come first.\n\nKnowledge base notes:';

export function createSQLiteUserFacts(db: Database.Database): UserFactsStore {
  // Safe on an existing database: only adds the table if missing.
  db.exec(`
    CREATE TABLE IF NOT EXISTS user_facts (
      id         INTEGER PRIMARY KEY AUTOINCREMENT,
      fact       TEXT NOT NULL,
      created_at INTEGER NOT NULL DEFAULT (strftime('%s', 'now'))
    );
  `);

  const all = () => db.prepare('SELECT id, fact FROM user_facts ORDER BY id ASC').all() as { id: number; fact: string }[];

  return {
    add(raw) {
      // One line only, so a fact can't fake extra lines or sections in the prompt.
      const fact = raw.replace(/\s+/g, ' ').trim();
      if (!fact) return { ok: false, reason: 'Nothing to save: the fact is empty.' };
      if (fact.length > MAX_FACT_CHARS) {
        return { ok: false, reason: `Too long: ${fact.length} characters (max ${MAX_FACT_CHARS}). Shorten it.` };
      }
      const rows = all();
      if (rows.some(r => r.fact.toLowerCase() === fact.toLowerCase())) {
        return { ok: false, reason: 'Already saved.' };
      }
      if (rows.length >= MAX_FACTS) {
        return { ok: false, reason: `${rows.length} of ${MAX_FACTS} facts used. Forget one first (\`mywj forget <number>\`).` };
      }
      db.prepare('INSERT INTO user_facts (fact) VALUES (?)').run(fact);
      return { ok: true, fact, count: rows.length + 1 };
    },

    list() {
      return all().map(r => r.fact);
    },

    // `position` is the 1-based number shown by `mywj memory`.
    remove(position) {
      const row = all()[position - 1];
      if (!row) return false;
      db.prepare('DELETE FROM user_facts WHERE id = ?').run(row.id);
      return true;
    },

    clear() {
      return db.prepare('DELETE FROM user_facts').run().changes;
    },

    renderForPrompt() {
      const facts = this.list();
      if (facts.length === 0) return '';
      return `${PROMPT_HEAD}\n${facts.map(f => `- ${f}`).join('\n')}\n${PROMPT_TAIL}`;
    },
  };
}
