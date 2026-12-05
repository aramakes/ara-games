import { afterEach, describe, expect, it, vi } from 'vitest';
import { chat } from './llm.ts';

// A thinking model that spent the whole budget on reasoning_content: empty content, finish_reason length.
const lengthOnly = {
  ok: true,
  json: async () => ({
    choices: [{ finish_reason: 'length', message: { content: '', reasoning_content: 'thinking…' } }],
    usage: { completion_tokens: 24000, completion_tokens_details: { reasoning_tokens: 24000 } },
  }),
};

describe('chat: reasoning that eats max_tokens', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it('fails fast on finish_reason length instead of six 30s retries', async () => {
    const fetchMock = vi.fn(async () => lengthOnly);
    vi.stubGlobal('fetch', fetchMock);
    await expect(chat([{ role: 'user', content: 'hi' }], { maxTokens: 8000 })).rejects.toThrow(
      'model: max_tokens 8000 used up by reasoning with no answer yet (raise LLM_MAX_TOKENS or maxTokens)',
    );
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('names the LLM_MAX_TOKENS cap when maxTokens is not passed', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => lengthOnly));
    vi.stubEnv('LLM_MAX_TOKENS', '12345');
    await expect(chat([{ role: 'user', content: 'hi' }])).rejects.toThrow(/max_tokens 12345 used up by reasoning/);
  });
});