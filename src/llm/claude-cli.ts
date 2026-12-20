// LLMProvider: Claude through the user's own Claude subscription (Pro/Team seat).
// Opt-in only (MYWJ_USE_CLAUDE_SUBSCRIPTION=1). Runs the `claude` command in print
// mode, so usage counts against the subscription, not paid API credits.
// The API key is always stripped from the child's environment so it can never bill.
import { spawn } from 'child_process';
import * as os from 'os';
import { ConversationTurn, LLMProvider, UsageStats } from '../types';

const SYSTEM = `You are a helpful assistant answering questions from a private knowledge base.
Use only the provided context. If the answer is not there, say so clearly. Be concise.
Each context chunk is prefixed with a number like [1], [2], etc. Cite the relevant source numbers inline in your answer using that notation.`;

export function isSubscriptionEnabled(): boolean {
  return /^(1|true|yes|on)$/i.test((process.env.MYWJ_USE_CLAUDE_SUBSCRIPTION ?? '').trim());
}

function cleanEnv(): NodeJS.ProcessEnv {
  const env = { ...process.env };
  delete env.ANTHROPIC_API_KEY;
  delete env.ANTHROPIC_AUTH_TOKEN;
  return env;
}

export function createClaudeSubscriptionProvider(): LLMProvider {
  return {
    async answer(question: string, context: string, history: ConversationTurn[] = [], signal?: AbortSignal): Promise<UsageStats | null> {
      const historyBlock = history.length
        ? '\n\nPrevious conversation:\n' + history.map(t => `Q: ${t.question}\nA: ${t.answer}`).join('\n\n')
        : '';
      const prompt = `${historyBlock}\n\nContext:\n${context}\n\nQuestion: ${question}`.trim();

      return new Promise((resolve, reject) => {
        const child = spawn(
          'claude',
          ['-p', '--tools', '', '--no-session-persistence', '--system-prompt', SYSTEM],
          { env: cleanEnv(), cwd: os.tmpdir(), stdio: ['pipe', 'pipe', 'pipe'] }
        );

        let answerText = '';
        let stderr = '';
        child.stdout.on('data', (c: Buffer) => { const s = c.toString(); process.stdout.write(s); answerText += s; });
        child.stderr.on('data', (c: Buffer) => { stderr += c.toString(); });

        if (signal) signal.addEventListener('abort', () => child.kill(), { once: true });

        child.on('error', (err: NodeJS.ErrnoException) => {
          if (err.code === 'ENOENT') reject(new Error('The "claude" command was not found. Install Claude Code and log in, or unset MYWJ_USE_CLAUDE_SUBSCRIPTION.'));
          else reject(err);
        });

        child.on('close', (code) => {
          if (signal?.aborted) { process.stdout.write('\n[cancelled]\n'); resolve(null); return; }
          if (code !== 0) {
            reject(new Error(`Claude subscription call failed (exit ${code}). ${stderr.trim() || 'Are you logged in? Run "claude" once to log in.'}`));
            return;
          }
          process.stdout.write('\n');
          // The CLI doesn't report token counts in text mode.
          resolve({ inputTokens: 0, outputTokens: 0, answerText });
        });

        child.stdin.write(prompt);
        child.stdin.end();
      });
    },
  };
}
