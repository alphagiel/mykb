// ─────────────────────────────────────────────────────────────────────────
// CLI USER FACTS — `mywj remember`, `mywj memory`, `mywj forget`
// Facts the AI always sees, saved only when the user runs `remember`.
// Storage lives in vectorstore/userFacts.ts.
// ─────────────────────────────────────────────────────────────────────────
import { Command } from 'commander';
import { UserFactsStore } from '../types';
import { MAX_FACTS, MAX_FACT_CHARS } from '../vectorstore/userFacts';

/** `open` returns the facts store, or null (and says why) when there is no database. */
export function registerProfileCommands(program: Command, open: () => UserFactsStore | null): void {
  program
    .command('remember <fact...>')
    .description(`Save a fact about you that the AI sees in every chat (max ${MAX_FACTS} facts, ${MAX_FACT_CHARS} characters each)`)
    .action((words: string[]) => {
      const facts = open();
      if (!facts) return;
      const r = facts.add(words.join(' '));
      if (!r.ok) { console.error(r.reason); return; }
      console.log(`Saved (${r.count} of ${MAX_FACTS}): ${r.fact}`);
      console.log('Stored as plain text in the database and sent to the AI model. Do not save passwords or secrets.');
    });

  program
    .command('memory')
    .description('List the facts saved about you')
    .action(() => {
      const facts = open();
      if (!facts) return;
      const list = facts.list();
      if (list.length === 0) {
        console.log('No facts saved. Add one with `mywj remember "<fact>"`.');
        return;
      }
      console.log(`Saved facts (${list.length} of ${MAX_FACTS}):`);
      list.forEach((f, i) => console.log(`  ${i + 1}. ${f}`));
    });

  program
    .command('forget [number]')
    .description('Delete one saved fact by its number (see `mywj memory`), or all with --all')
    .option('--all', 'Delete every saved fact')
    .action((number: string | undefined, options: { all?: boolean }) => {
      const facts = open();
      if (!facts) return;
      if (options.all) {
        const n = facts.clear();
        console.log(n === 0 ? 'No facts saved.' : `Deleted ${n} ${n === 1 ? 'fact' : 'facts'}.`);
        return;
      }
      const position = number !== undefined && /^\d+$/.test(number) ? parseInt(number, 10) : NaN;
      if (Number.isNaN(position)) {
        console.error('Give the fact number from `mywj memory`, or use --all.');
        return;
      }
      console.log(facts.remove(position)
        ? `Deleted fact ${position}.`
        : `No fact number ${position}. Run \`mywj memory\` to see the list.`);
    });
}
