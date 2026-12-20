# myworkjournal

A searchable work journal powered by local RAG (Retrieval Augmented Generation).

Point it at your tickets, notes, or exports and ask natural language questions over your own work history — instantly surface what you built, why you built it, and what broke along the way.

## What's new

**0.7.0** — 🔑 Use your Claude subscription
- **No API key needed.** Set `MYWJ_USE_CLAUDE_SUBSCRIPTION=1` and pick "Claude (your subscription)" in the menu. It counts against your Claude plan, not API credits. See [Use your Claude subscription](#use-your-claude-subscription-opt-in).
- **Fix: `ask` in the `mywj>` prompt.** It no longer drops the first word of your question.
- **Clearer picker.** The prompt now says `Pick (default 1):`.

**0.6.0** — 💬 Memory for your chats
- **Saved chats.** Chats survive a restart. `mywj chat --continue` resumes the last one and `mywj sessions` lists them. The web page keeps your chat when you reload, and "New chat" starts fresh. Turn saving off with `MYWJ_SAVE_CHATS=0`.
- **Facts about you.** `mywj remember "..."` saves a short fact the model sees on every question. See [Facts about you](#facts-about-you).
- **Cheaper long chats.** Only the last 6 turns go to the model (`--history-turns`). See [Long chats](#long-chats).
- **Bigger Ollama window.** `OLLAMA_NUM_CTX` defaults to 8192, so long notes don't get cut off.
- **Search quality check.** `npm run eval` scores search on your own test questions, with no AI model. See [Measuring answer quality](#measuring-answer-quality).
- **Easier web page.** Bigger buttons, 16px text, clearer borders, keyboard focus rings.

Chats and facts are stored as plain text in your database, next to your notes.

<table>
<tr>
<td width="33%"><img src="docs/screenshots/chat.png" alt="Chat tab: ask questions about your notes" /></td>
<td width="33%"><img src="docs/screenshots/notes.png" alt="Notes tab: save quick notes" /></td>
<td width="33%"><img src="docs/screenshots/ingest.png" alt="Ingest tab: index a folder" /></td>
</tr>
</table>

**0.5.4** — 🖥️ Web UI: `mywj serve` starts a local web interface (default `http://localhost:3131`) with Chat, Notes, and Ingest tabs — the same knowledge base and pipeline as the CLI, now usable without a terminal.

**0.5.3** — 🔗 Related-document detection: every ingest command (`ingest`, `ingest-url`, `ingest-image`) now spots when new content shares a ticket ID with something already in the KB and asks whether to merge it in, instead of always creating a separate fragmented document.

**0.5.2** — 📸 Screenshot ingestion: `mywj ingest-image <path>` transcribes a screenshot (Claude or OpenAI vision) and indexes the text — handy for auth-gated pages (Jira, Confluence) you can't scrape directly. Requires `ANTHROPIC_API_KEY` or `OPENAI_API_KEY`.

**0.5.1** — 🌐 URL ingestion: `mywj ingest-url <url>` pulls in web pages and Google Docs (not just local files), with automatic readable-content extraction and Google Docs export support.

```bash
# Capture a quick note — prompts for title + content, indexed immediately
mywj note

# Ask anything across all your notes and ingested files
mywj ask "What auth issues did we have in Q1?"
mywj ask "When did we first run into the memory leak problem?"
mywj ask "What was the fix for NN-2725?"

# Edit or delete a note
mywj edit-note
mywj delete-note

# Ingest a folder of existing notes/exports
mywj ingest ./path/to/notes

# Ingest a web page or Google Doc
mywj ingest-url https://example.com/some-article

# Ingest a screenshot (needs ANTHROPIC_API_KEY or OPENAI_API_KEY)
mywj ingest-image ./screenshots/jira-ticket.png
# Title (leave blank to use the filename): NN-2725 - login redirect bug
#
# Image    : ./screenshots/jira-ticket.png
# Provider : anthropic
# Database : ~/.myworkjournal/journal.db
#
# Ingested: NN-2725 - login redirect bug (2 chunks)

# Interactive chat with conversation history (saved, so you can pick it up later)
mywj chat
mywj chat --continue      # resume your most recent chat
mywj sessions             # list saved chats
```

> **Tip:** Press `Esc` at any time during answer generation to cancel the stream immediately.

As you keep adding tickets over time, the value compounds. A year from now you'll have a fully queryable record of everything you've worked on.

Technically: ingests `.txt`, `.md`, and `.rtf` files into a local SQLite vector store, retrieves the most relevant chunks via cosine similarity, and streams the answer from your LLM of choice (Claude, OpenAI, or Ollama).

## Requirements

- Node.js 18+
- [Ollama](https://ollama.com) — default LLM, runs fully on your machine, zero cost, no API key

Embeddings also run locally via `@xenova/transformers` — so out of the box, **nothing leaves your machine and nothing costs money.**

---

## How it works

RAG = **R**etrieval **A**ugmented **G**eneration: instead of asking an LLM to answer from memory (and possibly hallucinate), you first *retrieve* the most relevant pieces of your own data, then *generate* an answer grounded in exactly that data — with citations back to source files.

There are two independent pipelines. Ingestion happens once per file (and is skipped on unchanged files); query happens on every question.

### 1. Ingestion pipeline — turning files into searchable knowledge

```
 ┌──────────┐   ┌───────┐   ┌───────────┐   ┌─────────┐   ┌─────────┐   ┌─────────┐
 │  SCAN    │──▶│ PARSE │──▶│ NORMALIZE │──▶│  DEDUP  │──▶│  CHUNK  │──▶│  EMBED   │──▶ STORE
 │ scanner  │   │parsers│   │normalizer │   │(content │   │ chunker │   │embeddings│    (SQLite)
 │   .ts    │   │  /*   │   │   .ts     │   │  hash)  │   │   .ts   │   │/local.ts │
 └──────────┘   └───────┘   └───────────┘   └─────────┘   └─────────┘   └─────────┘
```

| Step | File | What happens |
| --- | --- | --- |
| **Scan** | [`ingestion/scanner.ts`](src/ingestion/scanner.ts) | Recursively walk a folder, filter to `.txt` / `.md` / `.rtf`, skip anything over 10MB.<br>e.g. 200 files in `notes/` → 187 `FileDescriptor{path,extension,sizeBytes}`, .pdf and one 14MB file dropped.<br>Think of it like going through a filing cabinet and only pulling out the folders you can actually read — anything too big or in a weird format gets left in the drawer. |
| **Parse** | [`ingestion/parsers/`](src/ingestion/parsers) | Extension-based strategy pattern — RTF gets stripped of control codes, txt/md are read as-is.<br>e.g. `meeting.rtf` (`{\rtf1\ansi ... \par Q3 budget \par}`) → raw string `"Q3 budget"`.<br>Think of it like this: you have a saved note in a `.rtf` file, and parsing it turns it from looking like `{\rtf1\ansi ... \par Q3 budget \par}` into plain text: `"Q3 budget"`. |
| **Normalize** | [`ingestion/normalizer.ts`](src/ingestion/normalizer.ts) | Clean up line endings/whitespace, compute a `sha256` hash of the content.<br>e.g. `"Q3  budget\r\n\r\n\r\ntargets"` → `{content:"Q3 budget\n\ntargets", contentHash:"a3f9e1..."}`.<br>Think of it like tidying a messy handwritten page — extra spaces and blank lines get smoothed out, then it gets a fingerprint so we can tell later if it ever changes. |
| **Dedup** | [`ingestion/engines/ingestionEngine.ts`](src/ingestion/engines/ingestionEngine.ts) | Compare hash against what's already stored — unchanged files are skipped, so re-ingestion is cheap and incremental.<br>e.g. `notes.md` hash matches the stored row → `documentExists()` returns true → file skipped.<br>Think of it like checking if you already photocopied this exact page before deciding to copy it again — same fingerprint, skip it. |
| **Chunk** | [`ingestion/chunker.ts`](src/ingestion/chunker.ts) | Slide a ~900-token window (100-token overlap) across the text so no chunk gets too big for the embedding model and no fact gets cut in half at a boundary.<br>e.g. a 2,400-token doc → 3 `Chunk` objects, each overlapping the previous one's last 100 tokens.<br>Think of it like tearing a long letter into overlapping pages so no sentence gets sliced in half between pages. |
| **Embed** | [`embeddings/local.ts`](src/embeddings/local.ts) | Each chunk → a 384-dim vector via `all-MiniLM-L6-v2`, running fully on-device.<br>e.g. `"Source: notes\nQ3 budget targets"` → `Float32Array` of 384 numbers.<br>Think of it like turning a sentence into a fingerprint made of numbers that captures its meaning, so similar sentences end up with similar-looking fingerprints. |
| **Store** | [`vectorstore/sqlite.ts`](src/vectorstore/sqlite.ts) | Persist to SQLite: `documents` (one row per file) + `chunks` (one row per chunk, embedding stored as JSON) + an FTS5 full-text index built alongside it.<br>e.g. chunk + embedding → row in `chunks` (embedding as JSON text) + mirrored row in `chunks_fts`.<br>Think of it like filing that fingerprint and the original text into two cabinets — one for quick meaning-based lookup, one for exact keyword search. |

### 2. URL ingestion pipeline — turning web pages into searchable knowledge

```
mywj ingest-url <url>
        │
        ▼
web/fetcher.fetchUrl(url)         → { html, finalUrl, contentType }
        │  (fetch w/ timeout, 5-redirect cap, 10MB size cap, content-type check)
        ▼
web/extractor.extract(html, url)  → { title, textContent }
        │  (jsdom → Readability().parse())
        ▼
normalize(textContent, url)       → { content, metadata: { filePath: url, contentHash } }
        │  (reused as-is — filePath field just holds the URL string)
        ▼
store.documentExists(url, hash)?  → skip if unchanged (dedup reused as-is)
        │
        ▼
chunkDocument + embed (Source: <title>) + store.addChunk   → same as file ingestion
```

| Step | File | What happens |
| --- | --- | --- |
| **Fetch** | [`ingestion/web/fetcher.ts`](src/ingestion/web/fetcher.ts) | Fetches the URL with a timeout, a 5-redirect cap, and a 10MB size cap; rejects non-HTML responses.<br>e.g. a `301` to a new location gets followed once automatically; a PDF link is rejected with a clear error instead of being mis-parsed as text. |
| **Extract** | [`ingestion/web/extractor.ts`](src/ingestion/web/extractor.ts) | Parses the HTML with `jsdom` and runs Mozilla's `Readability` over it — the same algorithm behind Firefox Reader Mode — to pull out the article title and body, stripping nav bars, ads, and boilerplate.<br>e.g. a blog post page with a sidebar and comments section → just the article title + body text. |
| **Normalize → Store** | [`ingestion/engines/urlIngestionEngine.ts`](src/ingestion/engines/urlIngestionEngine.ts) | Reuses `normalizer.ts`, `chunker.ts`, and `VectorStore` unchanged — the URL itself plays the role a file path plays in the file pipeline, so re-running `ingest-url` on an unchanged page is skipped for free via the same content-hash dedup. |

No changes were needed to `VectorStore`, `chunker.ts`, or `normalize()` to support this — `ParserRegistry`/`scan()` are bypassed entirely since there's no local file to walk; `runUrlIngestion` lives in `engines/` alongside the file-ingestion orchestrator, not as a new `Parser` implementation.

### 3. Query pipeline — hybrid search + grounded generation

```
                       ┌──────────────────────┐
   question ──────────▶│  rewriteQuery()      │  (chat only — rewrites vague
                       │  query/rewriter.ts   │   follow-ups into standalone Qs)
                       └──────────┬───────────┘
                                  ▼
                       ┌──────────────────────┐
                       │   hybridSearch()      │
                       │   query/engine.ts     │
                       └──────────┬───────────┘
                     ┌────────────┴────────────┐
                     ▼                         ▼
          ┌─────────────────────┐   ┌─────────────────────┐
          │  Semantic search    │   │  Keyword search      │
          │  cosine similarity  │   │  SQLite FTS5          │
          │  over embeddings    │   │  (exact terms, IDs)   │
          └──────────┬──────────┘   └──────────┬───────────┘
                     └────────────┬────────────┘
                                  ▼
                       dedupe + merge → top-K chunks
                                  ▼
                       ┌──────────────────────┐
                       │  Build numbered       │   [1] File: ... \n content
                       │  context block        │   [2] File: ... \n content
                       └──────────┬───────────┘
                                  ▼
                       ┌──────────────────────┐
                       │  LLMProvider.answer() │  Claude / OpenAI / Ollama
                       │  llm/*.ts             │  streams tokens, cites [1][2]
                       └──────────┬───────────┘
                                  ▼
                         answer + source list
```

**Why hybrid search?** Semantic (embedding) search is great at "what's conceptually related" but can miss exact strings — a ticket ID like `NN-2725` or an error code. Keyword search (SQLite FTS5) nails exact terms but misses paraphrasing. Running both and merging the results (deduped by file + chunk) gets the best of each — see [`hybridSearch()` in `query/engine.ts`](src/query/engine.ts).

**Why it's grounded, not hallucinated:** the LLM is only ever shown the retrieved chunks (never the whole knowledge base) and is instructed to answer *only* from that context, citing chunk numbers inline. If nothing relevant is retrieved, it says so instead of making something up.

**Pluggability:** `Parser`, `EmbeddingProvider`, `VectorStore`, and `LLMProvider` are all interfaces ([`types/index.ts`](src/types/index.ts)). The pipeline orchestrators (`ingestionEngine.ts`, `query/engine.ts`) only depend on those interfaces — swapping SQLite for LanceDB, or Ollama for Claude, never touches pipeline logic.

---

## One-time setup

```bash
npm install -g myworkjournal
```

Pull the default model:

```bash
ollama pull llama3.1:8b
```

That's it. No API keys, no accounts, no billing.

---

## Why Ollama by default?

Most tools like this require an API key and charge per query. We default to [Ollama](https://ollama.com) so you can run everything locally for free. `llama3.1:8b` is the default model — it strikes the best balance between quality and speed for RAG workloads on a typical developer machine (good at reading context, following instructions, and citing sources).

You can override the model by setting `OLLAMA_MODEL` in your `.env`:

```
OLLAMA_MODEL=qwen2.5:7b    # stronger at Q&A
OLLAMA_MODEL=llama3.1:70b  # best quality, needs a powerful machine
OLLAMA_MODEL=llama3.2:3b   # fastest, lowest memory usage
```

mywj asks Ollama for an 8192-token window (Ollama's own default can be as low as 4096, and it cuts long prompts silently). If answers seem to miss your notes, or you see a "Prompt may have been cut" warning, raise it. More window uses more memory:

```
OLLAMA_NUM_CTX=16384
```

Use plain whole digits, 512 or more. Anything else (like `0x1000`, `1e4`, `8192abc`) falls back to 8192.

## Measuring answer quality

`npm run eval` checks whether search finds the right notes. It runs search only: no AI model, no API key, no cost.

1. Copy `eval/questions.example.json` to `eval/questions.json` (git ignores that name, so your real questions stay private).
2. Fill it with 20-30 real questions. Each has `expected` (file names that should show up) and optionally `mustContain` (text the matching chunk must have).
3. Run: `MYWJ_DB_PATH=/path/to/index.db npm run eval` (or pass another file: `npm run eval -- path/to/questions.json`).

**Careful with your real database.** The eval opens the database through the normal store. That can run migrations or backfills and creates `-wal` and `-shm` files next to it. For the first run, use a copy. Close `mywj chat` / `mywj serve` first: a copy made while the app runs can miss recent data still in the `-wal` file.

```
cp ~/.myworkjournal/index.db /tmp/mywj-eval-copy.db
MYWJ_DB_PATH=/tmp/mywj-eval-copy.db npm run eval
```

It prints hit@5 (was an expected file in the top 5?), MRR (how high it ranked) and the misses. Both numbers use the same cutoff: only the first 5 search results count. An expected file at rank 6 or lower counts as a miss (hit@5 no, MRR 0). Run it before and after a change to see if search got better. The `eval/` folder is not published to npm.

### Long chats

Every past turn is re-sent to the model on each new question, so long chats cost more. By default only the last 6 turns are sent (your full chat is still kept). Change it with `--history-turns <n>` on `mywj chat` / `mywj serve`, or `MYWJ_HISTORY_TURNS=<n>`. Use `all` (or `off`) to send everything. A bad value falls back to 6. `0` sends no history, so follow-up questions won't work.

---

## Using Claude or OpenAI instead

If you want higher quality answers and don't mind API costs, set a key in `.env` and it's picked up automatically:

```
# Claude (Anthropic) — best overall quality
ANTHROPIC_API_KEY=sk-ant-...

# OpenAI
OPENAI_API_KEY=sk-...
```

Priority order: **Anthropic → OpenAI → Ollama (default)**. Ollama is always the fallback if no API key is set.

### Use your Claude subscription (opt-in)

Have a Claude Pro or Team seat but no API key? Add this to `.env`:

```
MYWJ_USE_CLAUDE_SUBSCRIPTION=1
```

Answers then go through the `claude` command and your login. They count against your subscription limits, not API credits. Needs [Claude Code](https://claude.com/claude-code) installed and logged in. Your API key is never passed along, and this mode is preferred over any key when on. It's slower than a direct API call and doesn't report token counts.

---

## Usage

### Ingest files

```bash
mywj ingest ./path/to/your/notes
```

- Recursively scans for `.txt`, `.md`, and `.rtf` files
- Downloads the embedding model on first run (~25 MB, cached after that)
- Re-running is safe — unchanged files are skipped automatically
- If a file's title contains a ticket ID (e.g. `NN-2988`) that matches an existing document, you're asked whether to merge it in rather than create a new fragmented document (see [Related-document detection](#related-document-detection) below)
- The knowledge base is stored at `.myworkjournal/index.db` in the current directory

Restrict to specific extensions:

```bash
mywj ingest ./notes --extensions .txt,.md
```

---

### Ingest a web page

```bash
mywj ingest-url https://example.com/some-article
# or just: mywj ingest-url  (prompts for title, then the url)
```

Prompts for a title first (leave blank to auto-detect from the page) — if you didn't pass a URL as an argument, it then prompts for that too.

- Extracts the readable article body (via `jsdom` + `@mozilla/readability`), stripping nav/ads/boilerplate
- Follows redirects (up to 5), rejects non-HTML responses and responses over 10MB
- Re-running on the same URL is safe — unchanged pages are skipped automatically, same as file ingestion

---

### Ingest a screenshot

```bash
mywj ingest-image ./screenshots/jira-ticket.png
# or just: mywj ingest-image  (prompts for title, then the image path)
```

Prompts for a title first (leave blank to use the filename) — if you didn't pass a path as an argument, it then prompts for that too.

- Transcribes the image via Claude or OpenAI vision (`.png`, `.jpg`/`.jpeg`, `.webp`, `.gif`) — requires `ANTHROPIC_API_KEY` or `OPENAI_API_KEY`
- Useful for auth-gated pages (Jira, Confluence, internal tools) that can't be scraped directly with `ingest-url`
- Dedup hashes the raw image bytes, so re-running on an unchanged screenshot is free — no repeat vision-API call

---

### Related-document detection

Every ingest command (`ingest`, `ingest-url`, `ingest-image`) checks whether the new content's title contains a ticket-ID-like token (e.g. `NN-2988`) that already appears in an existing document's path. If it finds one:

```
This looks related to an existing file: NN-2988.md
Add this as an update to that document? [y/N]:
```

- **Yes** — the new content is appended as additional chunks on the *existing* document, so it shows up as one grouped source in citations instead of two disconnected ones (e.g. a ticket export + a later screenshot of that same ticket)
- **No** — ingested as its own separate document, same as before

This exists because a single topic/ticket can easily fragment across formats over time (an `.rtf` export, then later a `.md` note, then a screenshot) — each landing as an unrelated document makes retrieval less coherent, since a broad query can only surface a limited number of top-ranked chunks and a single-chunk screenshot competes poorly against a chunkier full ticket file. Merging keeps them as one source.

---

### Ask a question

```bash
mywj ask "What was the root cause of NN-2725?"
```

Finds the most relevant chunks via cosine similarity and streams the answer in real time.

---

### Chat (saved)

```bash
mywj chat                    # starts a new chat
mywj chat --continue         # picks up your most recent chat (-c)
mywj chat --session <id>     # picks up a specific chat (-s)
mywj sessions                # lists saved chats
```

Chat ids are 1-128 characters (longer ones are rejected). Type `/new` inside a chat to start a fresh one. In the web UI, your chat comes back after a page reload or restart; **New chat** deletes the current one and starts clean.

**Your chats are saved on disk.** Every question and answer is stored in plain text in the same `index.db` as your notes (table `chat_turns`). Anyone who can read or copy that file can read your chats. To turn this off, set `MYWJ_SAVE_CHATS=0`: nothing is saved or loaded, the CLI keeps the chat only while it runs, and the web UI keeps it only in memory until the server stops. Nothing is deleted when you turn it off, so chats you already saved stay in the file.

---

### Facts about you

Save a few facts the AI always sees, so you never repeat them (your projects, ticket prefix, role, how you like answers written).

```bash
mywj remember "My ticket prefix is NN and I work on the buyer app"
mywj memory                  # lists saved facts, numbered
mywj forget 2                # deletes fact number 2
mywj forget --all            # deletes every fact
```

- Saved only when you run `remember`. Never filled in from your chats.
- Capped at **8 facts, 160 characters each**. Over the cap, `remember` refuses; nothing is cut silently. At the cap the facts add about 400 tokens to each question.
- Works in `chat`, `ask` and the web chat. The web UI has no screen for editing them: use the commands.
- **Stored on disk** as plain text in the same `index.db` (table `user_facts`), and **sent to whichever model answers**, including Claude or OpenAI if you set a key. Don't save passwords or secrets. Anyone who can read or copy that file can read your facts.
- One list for the whole database (no user id). `MYWJ_DB_PATH` gives you a separate list per database.

---

### Check what's indexed

```bash
mywj stats
```

---

### Web UI security

```bash
mywj serve                      # this Mac only (127.0.0.1), the safe default
mywj serve --host 0.0.0.0       # whole network, e.g. to open it from your phone by IP
```

- By default only this Mac can reach the server. You can also set `MYWJ_HOST`; the `--host` flag wins.
- With `--host` set to anything but this Mac, `serve` prints one warning line: `WARNING: listening on <host> with no password. Anyone on your network can read and change your notes.` It prints only after the server has started.
- **There is still no password** when you opt in to the network. The Host and Origin checks below do **not** protect you from other devices on the same network: anyone there who can reach the port can read and change your notes. They only stop other websites in your browser from doing it. Use it only on a network you trust.
- Every request must use a host name the server expects (`localhost`, `127.0.0.1`, `[::1]`, plus an IP number, this Mac's name or any `.local` name when you opt in to the network). Anything else gets `403 forbidden host`. This stops a website you visit from reaching the server through a DNS trick.
- A request that carries an `Origin` header (browsers add it on writes) must come from the same address it was sent to. Otherwise: `403 forbidden origin`. This stops other websites from changing your notes. `curl` sends no `Origin` and keeps working.

---

### Development mode (no build step needed)

```bash
npm run dev -- ingest ./path/to/notes
npm run dev -- ask "Your question here"
npm run dev -- stats
```

---

## Typical workflow

```bash
# 1. Point it at your notes / exports / docs
mywj ingest "C:\path\to\jira-exports"

# 2. Ask anything
mywj ask "Which tickets are related to the auth service?"
mywj ask "What fix was deployed in version 2.4.1?"
mywj ask "Summarise all memory leak issues"

# 3. Add more files any time — re-ingest is incremental
mywj ingest "C:\path\to\more-notes"
```

---

## Project structure

```
src/
├── cli/index.ts               commander entry point
├── types/index.ts             shared interfaces
├── ingestion/
│   ├── scanner.ts             recursive dir walk with extension filtering
│   ├── normalizer.ts          whitespace normalisation + sha256 content hash
│   ├── chunker.ts             sliding window chunker (~900 tokens, 100 overlap)
│   ├── relatedDocument.ts     ticket-ID extraction + existing-document lookup
│   ├── documentWriter.ts      shared chunk → embed → store tail (handles the merge decision)
│   ├── engines/
│   │   ├── ingestionEngine.ts      orchestrates scan → parse → normalise → chunk → embed → store
│   │   ├── urlIngestionEngine.ts   orchestrates fetch → extract → normalise → chunk → embed → store
│   │   └── imageIngestionEngine.ts orchestrates transcribe → normalise → chunk → embed → store
│   ├── parsers/
│   │   ├── index.ts           ParserRegistry (strategy pattern)
│   │   ├── txt.ts
│   │   ├── markdown.ts
│   │   └── rtf.ts             inline RTF stripper (no extra dependency)
│   └── web/
│       ├── fetcher.ts         fetch w/ timeout, redirect + size caps, content-type check
│       └── extractor.ts       jsdom + @mozilla/readability article extraction
├── llm/
│   ├── index.ts                resolveProvider() / resolveVisionProvider() — Claude → OpenAI → Ollama
│   ├── anthropic.ts            Claude — chat + image transcription
│   ├── openai.ts                OpenAI — chat + image transcription
│   ├── ollama.ts                Ollama — chat only (no local vision model by default)
│   └── withProfile.ts           wraps any provider; adds your saved facts to each question
├── embeddings/
│   └── local.ts               local embeddings via @xenova/transformers (all-MiniLM-L6-v2)
├── vectorstore/
│   ├── sqlite.ts              better-sqlite3 + cosine similarity in JS
│   ├── chatSessions.ts        saved chat turns (`chat_turns` table)
│   └── userFacts.ts           saved facts about you (`user_facts` table)
└── query/
    └── engine.ts              top-k retrieval + LLM synthesis (streaming)
```

---

## Database

The knowledge base is stored locally at:

```
~/.myworkjournal/index.db
```

regardless of which directory you run `mywj` from, so everything you ingest ends up in one searchable knowledge base. Override the location with the `MYWJ_DB_PATH` environment variable if you want a per-project database instead.

> **Upgrading from an older version?** Prior versions stored the database at `<current-working-directory>/.myworkjournal/index.db`. That old data won't automatically show up under the new global path. Either move it:
>
> ```bash
> mkdir -p ~/.myworkjournal
> mv ./.myworkjournal/index.db ~/.myworkjournal/index.db
> mv ./.myworkjournal/captures ~/.myworkjournal/captures  # if you have any notes
> ```
>
> or set `MYWJ_DB_PATH=./.myworkjournal/index.db` to keep the old per-project behavior.

Schema:

| Table       | Columns                                                        |
|-------------|----------------------------------------------------------------|
| `documents` | `id`, `file_path`, `content_hash`, `ingested_at`              |
| `chunks`    | `id`, `document_id`, `content`, `embedding`, `chunk_index`    |
| `chat_turns`| `id`, `session_id`, `question`, `answer`, `created_at`        |
| `user_facts`| `id`, `fact`, `created_at`                                     |

`chat_turns` is added automatically the first time you run any `mywj` command after upgrading (it never touches your existing notes). Not created if `MYWJ_SAVE_CHATS=0`. `user_facts` is added the same way (`CREATE TABLE IF NOT EXISTS`, safe to run twice).

Chunks are deleted automatically when their parent document is removed (`ON DELETE CASCADE`).

---

## Design decisions

- **Hash-based dedup** — files are re-processed only when their content changes.
- **Pluggable abstractions** — `Parser`, `EmbeddingProvider`, and `VectorStore` are interfaces. Phase 2 additions (PDF/DOCX parsers, LanceDB) are drop-in implementations with no changes to ingestion or query logic.
- **No external vector DB** — cosine similarity runs in JS over SQLite rows. Suitable for thousands of chunks; swap to LanceDB when scale demands it.
- **Global database by default** — `~/.myworkjournal/` holds everything you ingest, regardless of the directory you run `mywj` from. Set `MYWJ_DB_PATH` for a per-project database instead.
- **Fully local embeddings** — no API key or internet connection needed for ingestion after the model is cached.

---

## Roadmap

| Phase | Features |
|-------|----------|
| 1 ✅ | `.txt`, `.md`, `.rtf` — local embeddings — SQLite — hybrid FTS + semantic search — Claude streaming synthesis |
| 2 ✅ | Quick capture (`mywj note`) — edit + delete notes — Esc to cancel — interactive chat |
| 3 ✅ | URL ingestion (`mywj ingest-url <url>`) |
| 4 ✅ | Screenshot/image ingestion (`mywj ingest-image`) — vision-LLM transcription for auth-gated pages (Jira, Confluence) that can't be scraped directly |
| 5 | PDF parser |
| 6 | git log ingestion (`mywj ingest-git`) |
