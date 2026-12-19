// ─────────────────────────────────────────────────────────────────────────
// SHARED CONTRACTS
// The interfaces here (Parser, EmbeddingProvider, VectorStore, LLMProvider)
// are what make every pipeline stage swappable: ingestion/engines/*.ts and
// query/engine.ts only ever depend on these shapes, never on a concrete
// implementation (SQLite, MiniLM, Claude, etc). New parser/embedding/LLM/
// vector-store backends plug in without touching pipeline logic.
// ─────────────────────────────────────────────────────────────────────────
export interface FileDescriptor {
  path: string;
  extension: string;
  sizeBytes: number;
}

export interface ParsedDocument {
  content: string;
  metadata: {
    filePath: string;
    extension: string;
    contentHash: string;
  };
}

export interface Chunk {
  documentId: number;
  content: string;
  chunkIndex: number;
}

export interface FileMetadata {
  createdAt: Date;
  modifiedAt: Date;
  sizeBytes: number;
}

export interface SearchResult {
  content: string;
  filePath: string;
  chunkIndex: number;
  similarity: number;
  fileCreatedAt?: Date;
  fileModifiedAt?: Date;
}

export interface Parser {
  supports(extension: string): boolean;
  parse(filePath: string): Promise<string>;
}

export interface EmbeddingProvider {
  embed(text: string): Promise<number[]>;
}

export interface UsageStats {
  inputTokens: number;
  outputTokens: number;
  answerText?: string;
}

export interface ConversationTurn {
  question: string;
  answer: string;
}

export interface LLMProvider {
  answer(question: string, context: string, history?: ConversationTurn[], signal?: AbortSignal): Promise<UsageStats | null>;
  /** Transcribes an image to text. Only implemented by vision-capable providers (Claude, OpenAI). */
  transcribeImage?(imageBase64: string, mediaType: string): Promise<string>;
}

export interface ChatSessionSummary {
  sessionId: string;
  turns: number;
  lastAt: Date;
  firstQuestion: string;
}

/** Saved chat turns, filed by session id. Always stores/returns FULL turns; trim at read time. */
export interface ChatSessionStore {
  /** false when MYWJ_SAVE_CHATS=0 (memory only, nothing on disk). */
  persistent: boolean;
  appendTurn(sessionId: string, turn: ConversationTurn): void;
  /** Oldest first. No limit = all turns; limit = only the last N. */
  getTurns(sessionId: string, opts?: { limit?: number }): ConversationTurn[];
  listSessions(limit?: number): ChatSessionSummary[];
  latestSessionId(): string | null;
  deleteSession(sessionId: string): void;
}

/** A few facts about the user, shown to the AI every chat. Written only on purpose. */
export interface UserFactsStore {
  add(fact: string): { ok: true; fact: string; count: number } | { ok: false; reason: string };
  /** Oldest first. */
  list(): string[];
  /** 1-based position, as shown by `mywj memory`. Returns false if there is no such fact. */
  remove(position: number): boolean;
  /** Returns how many facts were deleted. */
  clear(): number;
  /** The text block put in front of the context. Empty string when no facts are saved. */
  renderForPrompt(): string;
}

export interface DocumentRef {
  id: number;
  filePath: string;
}

export interface VectorStore {
  chat: ChatSessionStore;
  profile: UserFactsStore;
  addDocument(filePath: string, contentHash: string, meta?: FileMetadata): Promise<number>;
  documentExists(filePath: string, contentHash: string): Promise<boolean>;
  addChunk(documentId: number, content: string, embedding: number[], chunkIndex: number): Promise<void>;
  deleteDocument(filePath: string): Promise<void>;
  similaritySearch(queryEmbedding: number[], k: number): Promise<SearchResult[]>;
  ftsSearch(query: string): Promise<SearchResult[]>;
  getStats(): Promise<{ documentCount: number; chunkCount: number }>;
  /** Finds documents whose file_path matches a SQL LIKE pattern (e.g. `%NN-2988%`). */
  findDocumentsByPathPattern(pattern: string): Promise<DocumentRef[]>;
  /** Number of chunks currently stored for a document — used to continue chunkIndex when appending. */
  getChunkCount(documentId: number): Promise<number>;
}
