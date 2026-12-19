// LLMProvider: Ollama (local model, default provider). Hand-rolled HTTP
// streaming client (no SDK dependency) against Ollama's /api/generate —
// this is what makes the whole pipeline work with zero API key and zero cost.
import * as http from 'http';
import * as https from 'https';
import { URL } from 'url';
import { ConversationTurn, LLMProvider, UsageStats } from '../types';

const SYSTEM = `You are a helpful assistant answering questions from a private knowledge base.
Use only the provided context. If the answer is not there, say so clearly. Be concise.
Each context chunk is prefixed with a number like [1], [2], etc. Cite the relevant source numbers inline in your answer using that notation.`;

// Ollama's own default window is often 4096 tokens and it cuts the prompt
// silently when it's too long. We ask for a bigger one. Override with OLLAMA_NUM_CTX.
const DEFAULT_NUM_CTX = 8192;
const MIN_NUM_CTX = 512; // anything lower (or not plain digits) falls back to the default

function resolveNumCtx(): number {
  const raw = (process.env.OLLAMA_NUM_CTX ?? '').trim();
  if (!/^\d+$/.test(raw)) return DEFAULT_NUM_CTX; // plain digits only: no hex, no 1e4, no 8192abc
  const n = Number(raw);
  return Number.isSafeInteger(n) && n >= MIN_NUM_CTX ? n : DEFAULT_NUM_CTX;
}

export function createOllamaProvider(model: string): LLMProvider {
  const baseUrl = process.env.OLLAMA_URL ?? 'http://localhost:11434';
  const numCtx = resolveNumCtx();

  return {
    async answer(question: string, context: string, history: ConversationTurn[] = [], signal?: AbortSignal): Promise<UsageStats | null> {
      const historyBlock = history.length
        ? '\n\nPrevious conversation:\n' + history.map(t => `Q: ${t.question}\nA: ${t.answer}`).join('\n\n')
        : '';
      const prompt = `${SYSTEM}${historyBlock}\n\nContext:\n${context}\n\nQuestion: ${question}`;
      const body = JSON.stringify({ model, prompt, stream: true, options: { num_ctx: numCtx } });

      return new Promise((resolve, reject) => {
        const parsed = new URL(`${baseUrl}/api/generate`);
        const mod = parsed.protocol === 'https:' ? https : http;

        const req = mod.request(
          {
            hostname: parsed.hostname,
            port: parsed.port || (parsed.protocol === 'https:' ? 443 : 11434),
            path: parsed.pathname,
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'Content-Length': Buffer.byteLength(body),
            },
          },
          (res) => {
            if (res.statusCode !== 200) {
              reject(new Error(`Ollama returned HTTP ${res.statusCode}. Is Ollama running?`));
              return;
            }

            let buffer = '';
            let inputTokens = 0;
            let outputTokens = 0;
            let answerText = '';

            res.on('data', (chunk: Buffer) => {
              buffer += chunk.toString();
              const lines = buffer.split('\n');
              buffer = lines.pop() ?? '';
              for (const line of lines) {
                if (!line.trim()) continue;
                try {
                  const data = JSON.parse(line) as {
                    response?: string;
                    done?: boolean;
                    prompt_eval_count?: number;
                    eval_count?: number;
                  };
                  if (data.response) { process.stdout.write(data.response); answerText += data.response; }
                  if (data.done) {
                    inputTokens = data.prompt_eval_count ?? 0;
                    outputTokens = data.eval_count ?? 0;
                    // Prompt filled the window: Ollama likely cut the start of it.
                    if (inputTokens >= numCtx - 16) {
                      process.stderr.write(`\n[warning] Prompt may have been cut (${inputTokens} tokens, window ${numCtx}). Raise OLLAMA_NUM_CTX.\n`);
                    }
                  }
                } catch {
                  // ignore malformed lines
                }
              }
            });

            res.on('end', () => {
              process.stdout.write('\n');
              resolve({ inputTokens, outputTokens, answerText });
            });

            res.on('error', () => {
              if (signal?.aborted) { process.stdout.write('\n[cancelled]\n'); resolve(null); }
              else reject(new Error(`Could not connect to Ollama at ${baseUrl}. Is it running?`));
            });
          }
        );

        if (signal) {
          signal.addEventListener('abort', () => req.destroy(), { once: true });
        }

        req.on('error', (err) => {
          if (signal?.aborted) { process.stdout.write('\n[cancelled]\n'); resolve(null); }
          else reject(new Error(`Could not connect to Ollama at ${baseUrl}. Is it running?\n${err.message}`));
        });

        req.write(body);
        req.end();
      });
    },
  };
}
