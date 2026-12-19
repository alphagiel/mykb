// Search-quality check. Runs hybridSearch only: no AI model, no API key, no cost.
// Usage: MYWJ_DB_PATH=/path/to/index.db npm run eval [-- questions.json]
import * as fs from 'fs';
import * as path from 'path';
import { createLocalEmbeddingProvider } from '../src/embeddings/local';
import { createSQLiteVectorStore } from '../src/vectorstore/sqlite';
import { hybridSearch } from '../src/query/engine';

interface Question {
  question: string;
  expected: string[];
  mustContain?: string;
}

const TOP_K = 5;

async function main(): Promise<void> {
  const dbPath = process.env.MYWJ_DB_PATH;
  if (!dbPath) {
    console.error('Set MYWJ_DB_PATH to the database to test (no default, on purpose).');
    process.exit(1);
  }
  if (!fs.existsSync(dbPath)) {
    console.error(`No database at ${dbPath}`);
    process.exit(1);
  }
  const qFile = process.argv[2] ?? path.join(__dirname, 'questions.json');
  if (!fs.existsSync(qFile)) {
    console.error(`No question file at ${qFile}. Copy eval/questions.example.json to eval/questions.json.`);
    process.exit(1);
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(fs.readFileSync(qFile, 'utf8'));
  } catch {
    console.error(`Could not read ${qFile} as JSON.`);
    process.exit(1);
  }
  if (!Array.isArray(parsed) || parsed.length === 0) {
    console.error(`${qFile} must be a non-empty JSON array of questions.`);
    process.exit(1);
  }
  for (let i = 0; i < parsed.length; i++) {
    const q = parsed[i];
    const ok = typeof q === 'object' && q !== null &&
      typeof (q as Question).question === 'string' &&
      Array.isArray((q as Question).expected) &&
      (q as Question).expected.length > 0 &&
      (q as Question).expected.every(e => typeof e === 'string');
    if (!ok) {
      console.error(`Item ${i + 1} in ${qFile} is wrong: needs a "question" string and a non-empty "expected" list of strings.`);
      process.exit(1);
    }
  }
  const questions = parsed as Question[];

  const embedder = createLocalEmbeddingProvider();
  const store = createSQLiteVectorStore(dbPath);

  let hits = 0;
  let rrSum = 0;
  const misses: string[] = [];

  for (const q of questions) {
    // Same cutoff for hit@5 and MRR: only the first TOP_K results count.
    const results = (await hybridSearch(q.question, embedder, store, TOP_K)).slice(0, TOP_K);
    const isMatch = (r: { filePath: string; content: string }) =>
      q.expected.some(e => r.filePath.includes(e)) &&
      (!q.mustContain || r.content.toLowerCase().includes(q.mustContain.toLowerCase()));

    const idx = results.findIndex(isMatch);
    const rank = idx === -1 ? 0 : idx + 1;
    if (rank >= 1) { hits++; rrSum += 1 / rank; }
    if (rank === 0) {
      const top = results.slice(0, 3).map(r => path.basename(r.filePath)).join(', ') || '(nothing)';
      misses.push(`  - ${q.question}\n      expected: ${q.expected.join(', ')}${q.mustContain ? ` (with "${q.mustContain}")` : ''}\n      got top 3: ${top}`);
    }
  }

  const n = questions.length;
  console.log(`Questions : ${n}`);
  console.log(`hit@${TOP_K}    : ${(hits / n).toFixed(2)} (${hits}/${n})`);
  console.log(`MRR       : ${(rrSum / n).toFixed(3)}`);
  if (misses.length) console.log(`\nMisses:\n${misses.join('\n')}`);
}

main().catch(err => { console.error(err); process.exit(1); });
