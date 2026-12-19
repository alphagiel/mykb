// ─────────────────────────────────────────────────────────────────────────
// LLM WRAPPER — adds the user's saved facts to every question
// Wraps any LLMProvider. Before each answer() it puts the saved facts block
// in front of the context text, then calls the real provider. Facts go in
// the current question only, never into chat history, so they never pile up.
// Read fresh each question, so `mywj remember` works while the web server runs.
// No facts saved = context is passed through untouched.
// ─────────────────────────────────────────────────────────────────────────
import { LLMProvider, UserFactsStore } from '../types';

export function withProfile(inner: LLMProvider, facts: UserFactsStore): LLMProvider {
  return {
    ...inner, // keeps transcribeImage (and anything else) as is
    answer(question, context, history, signal) {
      let block = '';
      try {
        block = facts.renderForPrompt();
      } catch {
        // Facts are a nice-to-have: never block an answer because they can't be read.
      }
      return inner.answer(question, block ? `${block}\n\n${context}` : context, history, signal);
    },
  };
}
