// ─────────────────────────────────────────────────────────────────────────
// QUERY PIPELINE — HISTORY WINDOW
// Long chats cost more: every past turn is re-sent to the model each time.
// windowHistory() picks the last N turns to SEND. It never changes what is
// stored — callers keep the full list. N comes from MYWJ_HISTORY_TURNS (or
// the --history-turns flag, which sets that env var). "all" turns it off.
// ─────────────────────────────────────────────────────────────────────────
import { ConversationTurn } from '../types';

export const DEFAULT_HISTORY_TURNS = 6;
const ENV = 'MYWJ_HISTORY_TURNS';
let warnedBad = false;
let source = `${ENV}`;

/** Call when the value came from the --history-turns flag, so warnings name the flag. */
export function markHistoryFlagSource(): void { source = '--history-turns'; }

export interface HistoryWindow {
  turns: ConversationTurn[];
  dropped: number;
}

/** Reads the cap. Number of turns to send; Infinity = send everything. */
export function resolveHistoryTurns(raw: string | undefined = process.env[ENV]): number {
  const v = raw?.trim().toLowerCase();
  if (!v) return DEFAULT_HISTORY_TURNS;
  if (v === 'all' || v === 'off') return Infinity;
  if (/^\d+$/.test(v)) return parseInt(v, 10);
  if (!warnedBad) console.error(`Ignoring ${source}="${raw}" (use a whole number or "all"). Using ${DEFAULT_HISTORY_TURNS}.`);
  warnedBad = true;
  return DEFAULT_HISTORY_TURNS;
}

/** Warning text when the cap is 0, else null. */
export function historyCapWarning(maxTurns: number): string | null {
  return maxTurns === 0
    ? `History cap is 0: no past turns are sent, so follow-up questions will not work. Set ${ENV}=all to send everything.`
    : null;
}

// Rule for a bad raw number: NaN or negative = use the default (6), never guess.
// Infinity = send all. Fractions round down. 0 = send nothing.
export function windowHistory(history: ConversationTurn[], maxTurns = resolveHistoryTurns()): HistoryWindow {
  const n = Number.isNaN(maxTurns) || maxTurns < 0 ? DEFAULT_HISTORY_TURNS : Math.floor(maxTurns);
  if (history.length <= n) return { turns: history, dropped: 0 };
  return { turns: n === 0 ? [] : history.slice(-n), dropped: history.length - n };
}

export function trimNotice(win: HistoryWindow, total: number): string {
  return `Sending last ${win.turns.length} of ${total} turns. Use --history-turns all (or ${ENV}=all) to send everything.`;
}
