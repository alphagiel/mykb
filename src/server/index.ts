// ─────────────────────────────────────────────────────────────────────────
// ENTRY POINT — WEB UI
// Dependency-free http.createServer (no Express) serving a single HTML page
// (page.ts) plus a small JSON API that's a thin wrapper around the same
// runIngestion/apiChat functions the CLI uses — one pipeline, two front-ends.
// Chat history is saved per session in SQLite (store.chat); with
// MYWJ_SAVE_CHATS=0 it stays in memory only and is lost on restart.
// ─────────────────────────────────────────────────────────────────────────
import * as http from 'http';
import * as path from 'path';
import * as fs from 'fs';
import { createLocalEmbeddingProvider } from '../embeddings/local';
import { createSQLiteVectorStore } from '../vectorstore/sqlite';
import { resolveProvider } from '../llm';
import { withProfile } from '../llm/withProfile';
import { apiChat } from '../query/engine';
import { runIngestion } from '../ingestion/engines/ingestionEngine';
import { ParserRegistry } from '../ingestion/parsers';
import { listNotes, createNote, deleteNote } from '../notes';
import { PAGE_HTML } from './page';
import { createGuard, isLoopbackHost } from './guard';
import { MAX_SESSION_ID_LENGTH, trySaveTurn, validSessionId } from '../vectorstore/chatSessions';

export interface ServeOptions {
  port: number;
  /** Address to listen on. Default 127.0.0.1 (this Mac only). */
  host?: string;
  dbPath: string;
  capturesDir: string;
  topK: number;
}

export async function startServer(opts: ServeOptions): Promise<void> {
  const embedder = createLocalEmbeddingProvider();
  const store = createSQLiteVectorStore(opts.dbPath);
  const host = opts.host ?? '127.0.0.1';
  const guard = createGuard(host, opts.port);

  const server = http.createServer(async (req, res) => {
    try {
      const denied = guard.check(req);
      if (denied) { sendJson(res, 403, { error: denied }); return; }
      const url = new URL(req.url ?? '/', `http://${req.headers.host}`);

      if (req.method === 'GET' && url.pathname === '/') {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(PAGE_HTML);
        return;
      }

      if (req.method === 'GET' && url.pathname === '/api/stats') {
        const stats = await store.getStats();
        sendJson(res, 200, { ...stats, dbPath: opts.dbPath });
        return;
      }

      if (req.method === 'GET' && url.pathname === '/api/notes') {
        sendJson(res, 200, listNotes(opts.capturesDir));
        return;
      }

      if (req.method === 'POST' && url.pathname === '/api/notes') {
        const body = await readJsonBody(req);
        const title = String(body.title ?? '').trim();
        const content = String(body.content ?? '').trim();
        if (!title || !content) { sendJson(res, 400, { error: 'title and content are required' }); return; }
        const fileName = await createNote(opts.dbPath, opts.capturesDir, title, content);
        sendJson(res, 200, { fileName });
        return;
      }

      if (req.method === 'DELETE' && url.pathname.startsWith('/api/notes/')) {
        const fileName = decodeURIComponent(url.pathname.slice('/api/notes/'.length));
        await deleteNote(opts.dbPath, opts.capturesDir, fileName);
        sendJson(res, 200, { ok: true });
        return;
      }

      if (req.method === 'POST' && url.pathname === '/api/ingest') {
        const body = await readJsonBody(req);
        const inputPath = String(body.path ?? '').trim();
        if (!inputPath) { sendJson(res, 400, { error: 'path is required' }); return; }
        const absPath = path.resolve(inputPath);
        if (!fs.existsSync(absPath)) { sendJson(res, 400, { error: `path does not exist: ${absPath}` }); return; }
        const exts = String(body.extensions ?? '.txt,.md,.rtf').split(',').map((e: string) => e.trim());
        const registry = new ParserRegistry();
        const result = await runIngestion(absPath, registry, embedder, store, { extensions: exts });
        sendJson(res, 200, result);
        return;
      }

      if (req.method === 'POST' && url.pathname === '/api/chat') {
        const body = await readJsonBody(req);
        const question = String(body.question ?? '').trim();
        const sessionId = String(body.sessionId ?? 'default').trim();
        if (!question) { sendJson(res, 400, { error: 'question is required' }); return; }
        if (!sessionId) { sendJson(res, 400, { error: 'sessionId must not be empty' }); return; }
        if (!validSessionId(sessionId)) { sendJson(res, 400, { error: `sessionId is too long (max ${MAX_SESSION_ID_LENGTH} characters)` }); return; }

        let provider;
        try {
          provider = await resolveProvider({ interactive: false });
        } catch (err) {
          sendJson(res, 500, { error: (err as Error).message });
          return;
        }

        const answerer = withProfile(provider.provider, store.profile);
        const history = store.chat.getTurns(sessionId);
        const result = await apiChat(question, embedder, store, answerer, history, opts.topK);
        // Save the new turn from the question + answer (not from updatedHistory).
        // A failed save must not lose the answer the user already waited for.
        const saveError = result.answer ? trySaveTurn(store.chat, sessionId, { question, answer: result.answer }) : undefined;
        sendJson(res, 200, {
          ...(saveError ? { saveError } : {}),
          answer: result.answer ?? 'No relevant information found in the knowledge base.',
          sources: result.sources,
          usage: result.usage,
          provider: provider.name,
          historyTrimmed: result.historyTrimmed,
        });
        return;
      }

      if (req.method === 'POST' && url.pathname === '/api/reset') {
        const body = await readJsonBody(req);
        const sessionId = String(body.sessionId ?? 'default').trim();
        store.chat.deleteSession(sessionId);
        sendJson(res, 200, { ok: true });
        return;
      }

      if (req.method === 'GET' && url.pathname === '/api/session') {
        const sessionId = (url.searchParams.get('sessionId') ?? '').trim();
        sendJson(res, 200, { turns: sessionId ? store.chat.getTurns(sessionId) : [] });
        return;
      }

      sendJson(res, 404, { error: 'not found' });
    } catch (err) {
      sendJson(res, 500, { error: (err as Error).message });
    }
  });

  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(opts.port, host, resolve);
  });
  // Only after listen worked, so a bad --host doesn't print this and then fail.
  if (!isLoopbackHost(host)) {
    console.warn(`WARNING: listening on ${host} with no password. Anyone on your network can read and change your notes.`);
  }
}

function sendJson(res: http.ServerResponse, status: number, data: unknown): void {
  res.writeHead(status, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(data));
}

function readJsonBody(req: http.IncomingMessage): Promise<any> {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', chunk => {
      raw += chunk;
      if (raw.length > 5_000_000) {
        reject(new Error('Payload too large'));
        req.destroy();
      }
    });
    req.on('end', () => {
      if (!raw) { resolve({}); return; }
      try {
        resolve(JSON.parse(raw));
      } catch {
        reject(new Error('Invalid JSON body'));
      }
    });
    req.on('error', reject);
  });
}
