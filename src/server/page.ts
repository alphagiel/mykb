// Single-file frontend (HTML/CSS/JS as one template string, no build step)
// for the web UI: Chat / Notes / Ingest tabs calling the JSON API in index.ts.
export const PAGE_HTML = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>myworkjournal</title>
<style>
  :root {
    color-scheme: light dark;
    --bg: #0f1115;
    --panel: #171a21;
    --border: #2a2e37;
    --field: #687083;
    --text: #e6e8eb;
    --muted: #9aa2af;
    --accent: #6ea8fe;
    --accent-text: #06121f;
    --danger: #ff6b6b;
    --gutter: 16px;
  }
  @media (prefers-color-scheme: light) {
    :root {
      --bg: #f5f6f8;
      --panel: #ffffff;
      --border: #e1e4e9;
      --field: #7d8694;
      --text: #1b1f27;
      --muted: #5b6472;
      --accent: #2563eb;
      --accent-text: #ffffff;
      --danger: #b42a32;
    }
  }
  @media (min-width: 700px) { :root { --gutter: 20px; } }
  * { box-sizing: border-box; }
  body {
    margin: 0;
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    font-size: 16px;
    background: var(--bg);
    color: var(--text);
    height: 100vh;
    height: 100dvh;
    display: flex;
    flex-direction: column;
    -webkit-text-size-adjust: 100%;
  }
  /* One centered column (max 760px) shared by header, tabs, chat and panels. */
  header, nav, #chat-log, #chat-form, .panel-body {
    padding-left: max(var(--gutter), calc((100% - 760px) / 2));
    padding-right: max(var(--gutter), calc((100% - 760px) / 2));
  }
  button:focus-visible, input:focus-visible, textarea:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }
  header {
    padding-top: 12px;
    padding-bottom: 12px;
    border-bottom: 1px solid var(--border);
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    flex-shrink: 0;
  }
  header h1 { font-size: 17px; margin: 0; font-weight: 600; }
  header .stats { font-size: 14px; color: var(--muted); }
  nav {
    display: flex;
    gap: 4px;
    padding-top: 6px;
    border-bottom: 1px solid var(--border);
    flex-shrink: 0;
  }
  nav button {
    background: none;
    border: none;
    color: var(--muted);
    padding: 8px 16px;
    min-height: 44px;
    font-size: 16px;
    font-family: inherit;
    cursor: pointer;
    border-bottom: 3px solid transparent;
  }
  nav button.active { color: var(--text); border-bottom-color: var(--accent); }
  @media (max-width: 520px) { nav button { flex: 1; padding: 8px 4px; } }
  main { flex: 1; min-height: 0; overflow: hidden; display: flex; }
  .view { flex: 1; min-width: 0; display: none; flex-direction: column; overflow: hidden; }
  .view.active { display: flex; }

  /* Chat */
  #chat-log { flex: 1; overflow-y: auto; padding-top: 20px; padding-bottom: 20px; display: flex; flex-direction: column; gap: 16px; }
  .msg { max-width: min(720px, 100%); }
  .msg .role { font-size: 13px; text-transform: uppercase; letter-spacing: 0.05em; color: var(--muted); margin-bottom: 4px; }
  .msg.user { align-self: flex-end; }
  .msg.user .bubble { background: var(--accent); color: var(--accent-text); }
  .bubble { background: var(--panel); border: 1px solid var(--border); border-radius: 10px; padding: 10px 14px; white-space: pre-wrap; overflow-wrap: anywhere; line-height: 1.55; font-size: 16px; }
  .bubble.rich { white-space: normal; }
  .bubble.rich p { margin: 0 0 0.7em; }
  .bubble.rich ul { margin: 0.2em 0 0.7em; padding-left: 1.4em; }
  .bubble.rich > :last-child { margin-bottom: 0; }
  .bubble code { background: var(--bg); border: 1px solid var(--border); border-radius: 4px; padding: 1px 5px; font-size: 0.9em; }
  .thinking { color: var(--muted); font-style: italic; }
  .dots i { display: inline-block; width: 5px; height: 5px; margin-left: 3px; border-radius: 50%; background: currentColor; opacity: 0.35; animation: pulse 1.2s infinite; }
  .dots i:nth-child(2) { animation-delay: 0.2s; }
  .dots i:nth-child(3) { animation-delay: 0.4s; }
  @keyframes pulse { 50% { opacity: 1; } }
  @media (prefers-reduced-motion: reduce) { .dots i { animation: none; opacity: 0.7; } }
  /* Empty-chat hint: pure CSS, comes back by itself when the log is cleared. */
  #chat-log:empty::before { content: "Ask a question about your notes."; color: var(--text); font-size: 18px; font-weight: 600; }
  #chat-log:empty::after { content: "For example: What did I decide about the launch date? Or: Summarize my notes from last week."; color: var(--muted); }
  .sources { margin-top: 8px; font-size: 14px; color: var(--muted); }
  .sources code { background: var(--panel); border: 1px solid var(--border); border-radius: 4px; padding: 2px 6px; display: inline-block; margin: 2px 0; }
  #chat-form { display: flex; gap: 8px; padding-top: 12px; padding-bottom: 12px; border-top: 1px solid var(--border); flex-shrink: 0; }
  #chat-input {
    flex: 1; min-width: 0; resize: none; border: 1px solid var(--field); border-radius: 8px;
    background: var(--panel); color: var(--text); padding: 10px 12px; font-size: 16px; line-height: 1.4; font-family: inherit;
  }
  @media (max-width: 520px) {
    #chat-form { flex-wrap: wrap; }
    #chat-input { flex-basis: 100%; }
    #chat-send, #chat-reset { flex: 1; }
  }
  button.primary { background: var(--accent); color: var(--accent-text); border: none; border-radius: 8px; padding: 10px 20px; min-height: 44px; font-size: 16px; font-family: inherit; cursor: pointer; font-weight: 600; }
  button.primary:disabled { opacity: 0.5; cursor: default; }
  button.ghost { background: none; border: 1px solid var(--field); color: var(--text); border-radius: 8px; padding: 10px 16px; min-height: 44px; font-size: 15px; font-family: inherit; cursor: pointer; }

  /* Notes / ingest panels */
  .panel-body { flex: 1; overflow-y: auto; padding-top: 20px; padding-bottom: 20px; }
  .card { background: var(--panel); border: 1px solid var(--border); border-radius: 10px; padding: 14px 16px; margin-bottom: 10px; }
  .card-row { display: flex; justify-content: space-between; align-items: center; gap: 12px; }
  .card .title { font-size: 16px; font-weight: 500; overflow-wrap: anywhere; }
  .card .meta { font-size: 14px; color: var(--muted); margin-top: 2px; }
  .section-title { font-size: 15px; font-weight: 600; color: var(--muted); margin: 4px 0 10px; }
  input[type=text], textarea {
    width: 100%; border: 1px solid var(--field); border-radius: 8px; background: var(--panel);
    color: var(--text); padding: 10px 12px; font-size: 16px; font-family: inherit; margin-bottom: 10px;
  }
  input[type=text] { min-height: 44px; }
  textarea { resize: vertical; min-height: 120px; }
  #chat-input { margin-bottom: 0; min-height: 44px; }
  label { font-size: 14px; color: var(--muted); display: block; margin-bottom: 4px; }
  .empty { color: var(--muted); font-size: 15px; padding: 20px 0; }
  .danger-btn { background: none; border: 1px solid var(--field); color: var(--danger); border-radius: 8px; padding: 6px 14px; min-height: 40px; font-size: 14px; font-family: inherit; cursor: pointer; flex-shrink: 0; }
  @media (pointer: coarse) { .danger-btn, button.ghost { min-height: 44px; } }
  .row { display: flex; gap: 10px; }
  .row > * { flex: 1; }
  #ingest-result, #note-status { font-size: 15px; color: var(--muted); margin-top: 8px; white-space: pre-wrap; }
</style>
</head>
<body>

<header>
  <h1>myworkjournal</h1>
  <span class="stats" id="stats-line">loading…</span>
</header>

<nav>
  <button data-view="chat" class="active">Chat</button>
  <button data-view="notes">Notes</button>
  <button data-view="ingest">Ingest</button>
</nav>

<main>
  <section class="view active" id="view-chat">
    <div id="chat-log" role="log" aria-live="polite" aria-label="Conversation"></div>
    <form id="chat-form">
      <textarea id="chat-input" rows="1" aria-label="Your question" enterkeyhint="send" placeholder="Ask your knowledge base…"></textarea>
      <button class="primary" type="submit" id="chat-send">Ask</button>
      <button class="ghost" type="button" id="chat-reset">New chat</button>
    </form>
  </section>

  <section class="view" id="view-notes">
    <div class="panel-body">
      <div class="card">
        <label for="note-title">Title</label>
        <input type="text" id="note-title" placeholder="Note title" />
        <label for="note-content">Content</label>
        <textarea id="note-content" placeholder="Write your note…"></textarea>
        <button class="primary" id="note-save">Save note</button>
        <div id="note-status"></div>
      </div>
      <h3 class="section-title">Quick notes you saved</h3>
      <div id="notes-list"></div>
    </div>
  </section>

  <section class="view" id="view-ingest">
    <div class="panel-body">
      <div class="card">
        <label for="ingest-path">Directory path (on this machine)</label>
        <input type="text" id="ingest-path" autocapitalize="off" autocorrect="off" spellcheck="false" placeholder="/absolute/path/to/folder" />
        <label for="ingest-ext">Extensions</label>
        <input type="text" id="ingest-ext" autocapitalize="off" autocorrect="off" spellcheck="false" value=".txt,.md,.rtf" />
        <button class="primary" id="ingest-run">Ingest</button>
        <div id="ingest-result"></div>
      </div>
    </div>
  </section>
</main>

<script>
function newSessionId() {
  return 'web-' + (crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).slice(2));
}
// Keep the same chat across page reloads (per browser).
let sessionId = null;
try { sessionId = localStorage.getItem('mywj-session-id'); } catch {}
if (!sessionId) {
  sessionId = newSessionId();
  try { localStorage.setItem('mywj-session-id', sessionId); } catch {}
}

async function api(path, opts) {
  const res = await fetch(path, {
    headers: { 'Content-Type': 'application/json' },
    ...opts,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || res.statusText);
  return data;
}

function esc(s) {
  return String(s).replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
}

// Light answer formatting. Escape first, then bold, inline code and "- " bullets.
function fmt(s) {
  const inline = t => t.replace(/\\*\\*([^*]+)\\*\\*/g, '<strong>$1</strong>').replace(/\\x60([^\\x60]+)\\x60/g, '<code>$1</code>');
  let html = '', mode = '';
  const close = () => { html += mode === 'ul' ? '</ul>' : mode === 'p' ? '</p>' : ''; mode = ''; };
  for (const line of esc(s).split('\\n')) {
    const b = line.match(/^\\s*[-*] +(.+)$/);
    if (b) { if (mode !== 'ul') { close(); html += '<ul>'; mode = 'ul'; } html += '<li>' + inline(b[1]) + '</li>'; }
    else if (!line.trim()) close();
    else { if (mode !== 'p') { close(); html += '<p>'; mode = 'p'; } else html += '<br>'; html += inline(line); }
  }
  close();
  return html;
}

// Friendly error text. Adds a hint when the AI model looks unreachable.
function friendly(msg) {
  return 'Something went wrong: ' + msg + (/fetch|ECONNREFUSED|ollama|connect/i.test(msg) ? ' (The AI model may not be running.)' : '');
}

// ── Nav ──────────────────────────────────────────────────────────────────
document.querySelectorAll('nav button').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('nav button').forEach(b => b.classList.remove('active'));
    document.querySelectorAll('.view').forEach(v => v.classList.remove('active'));
    btn.classList.add('active');
    document.getElementById('view-' + btn.dataset.view).classList.add('active');
    if (btn.dataset.view === 'notes') loadNotes();
  });
});

// ── Stats ────────────────────────────────────────────────────────────────
async function loadStats() {
  try {
    const s = await api('/api/stats');
    document.getElementById('stats-line').textContent =
      s.documentCount + ' docs · ' + s.chunkCount + ' chunks';
  } catch {
    document.getElementById('stats-line').textContent = 'stats unavailable';
  }
}

// ── Chat ─────────────────────────────────────────────────────────────────
const chatLog = document.getElementById('chat-log');
const chatForm = document.getElementById('chat-form');
const chatInput = document.getElementById('chat-input');
const chatSend = document.getElementById('chat-send');

function addMessage(role, html) {
  const div = document.createElement('div');
  div.className = 'msg ' + role;
  const label = role === 'user' ? 'You' : role === 'assistant' ? 'Answer' : role;
  div.innerHTML = '<div class="role">' + label + '</div><div class="bubble' + (role === 'assistant' ? ' rich' : '') + '">' + html + '</div>';
  chatLog.appendChild(div);
  chatLog.scrollTop = chatLog.scrollHeight;
  return div;
}

chatForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const question = chatInput.value.trim();
  if (!question) return;
  chatInput.value = '';
  addMessage('user', esc(question));
  chatSend.disabled = true;
  chatSend.textContent = 'Asking…';
  const thinking = addMessage('assistant', '<span class="thinking">Thinking<span class="dots" aria-hidden="true"><i></i><i></i><i></i></span></span>');

  try {
    const data = await api('/api/chat', { method: 'POST', body: JSON.stringify({ question, sessionId }) });
    let html = fmt(data.answer);
    if (data.sources && data.sources.length) {
      html += '<div class="sources">From your notes: ' + data.sources.map(s =>
        '<code>' + esc(s.filePath.split('/').pop()) + '</code>'
      ).join(' ') + '</div>';
    }
    thinking.querySelector('.bubble').innerHTML = html;
    thinking.scrollIntoView({ block: 'start' });
  } catch (err) {
    thinking.querySelector('.bubble').textContent = friendly(err.message);
  } finally {
    chatSend.disabled = false;
    chatSend.textContent = 'Ask';
  }
});

chatInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault();
    chatForm.requestSubmit();
  }
});

document.getElementById('chat-reset').addEventListener('click', async () => {
  let resetError = null;
  try {
    await api('/api/reset', { method: 'POST', body: JSON.stringify({ sessionId }) });
  } catch (err) {
    resetError = err.message;
  }
  // Always start clean on screen, even if the server could not delete the old chat.
  sessionId = newSessionId();
  try { localStorage.setItem('mywj-session-id', sessionId); } catch {}
  chatLog.innerHTML = '';
  if (resetError) addMessage('assistant', 'Could not delete the old chat on the server (' + esc(resetError) + '). Started a new chat.');
});

// Show the saved turns of this session (after a reload or server restart).
async function loadSession() {
  try {
    const data = await api('/api/session?sessionId=' + encodeURIComponent(sessionId));
    for (const t of data.turns) {
      addMessage('user', esc(t.question));
      addMessage('assistant', fmt(t.answer));
    }
  } catch {}
}
loadSession();

// ── Notes ────────────────────────────────────────────────────────────────
async function loadNotes() {
  const list = document.getElementById('notes-list');
  list.innerHTML = '<div class="empty">Loading…</div>';
  try {
    const notes = await api('/api/notes');
    if (!notes.length) { list.innerHTML = '<div class="empty">No notes yet. Save one above.</div>'; return; }
    list.innerHTML = notes.map(n => \`
      <div class="card card-row">
        <div>
          <div class="title">\${esc(n.title)}</div>
          <div class="meta">\${new Date(n.modifiedAt).toLocaleString()}</div>
        </div>
        <button class="danger-btn" data-file="\${esc(n.fileName)}">Delete</button>
      </div>
    \`).join('');
    list.querySelectorAll('.danger-btn').forEach(btn => {
      btn.addEventListener('click', async () => {
        if (!confirm('Delete this note?')) return;
        try {
          await api('/api/notes/' + encodeURIComponent(btn.dataset.file), { method: 'DELETE' });
          loadNotes();
        } catch (err) {
          btn.textContent = 'Could not delete';
          btn.title = err.message;
        }
      });
    });
  } catch (err) {
    list.innerHTML = '<div class="empty">Could not load notes: ' + esc(err.message) + '</div>';
  }
}

document.getElementById('note-save').addEventListener('click', async () => {
  const title = document.getElementById('note-title').value.trim();
  const content = document.getElementById('note-content').value.trim();
  const status = document.getElementById('note-status');
  if (!title || !content) { status.textContent = 'Title and content are required.'; return; }
  status.textContent = 'Saving…';
  try {
    await api('/api/notes', { method: 'POST', body: JSON.stringify({ title, content }) });
    document.getElementById('note-title').value = '';
    document.getElementById('note-content').value = '';
    status.textContent = 'Saved.';
    loadNotes();
    loadStats();
  } catch (err) {
    status.textContent = 'Could not save the note: ' + err.message;
  }
});

// ── Ingest ───────────────────────────────────────────────────────────────
document.getElementById('ingest-run').addEventListener('click', async () => {
  const inputPath = document.getElementById('ingest-path').value.trim();
  const extensions = document.getElementById('ingest-ext').value.trim();
  const result = document.getElementById('ingest-result');
  if (!inputPath) { result.textContent = 'Path is required.'; return; }
  result.textContent = 'Ingesting… this can take a while for large folders.';
  try {
    const r = await api('/api/ingest', { method: 'POST', body: JSON.stringify({ path: inputPath, extensions }) });
    result.textContent = \`Done. total=\${r.total} ingested=\${r.ingested} skipped=\${r.skipped} failed=\${r.failed}\`;
    loadStats();
  } catch (err) {
    result.textContent = 'Could not ingest: ' + err.message;
  }
});

loadStats();
</script>
</body>
</html>
`;
