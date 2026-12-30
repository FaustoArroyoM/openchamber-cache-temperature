import assert from 'node:assert/strict';
import { test } from 'node:test';
import { defaultLifetime, summarizeActivity } from './activity.js';

const reply = {
  type: 'assistant',
  time: { created: 1_000, completed: 8_000 },
  model: { providerID: 'claude-agent', id: 'sonnet' },
  tokens: { cache: { read: 100, write: 20 } },
};
const prompt = { type: 'user', time: { created: 900 }, text: 'hello' };

test('reads the times, the model and the cached tokens at stake', () => {
  assert.deepEqual(summarizeActivity([reply], [prompt]), {
    promptAt: 900, promptText: 'hello', requestAt: 1000, completedAt: 8000,
    provider: 'claude-agent', model: 'sonnet', cachedTokens: 120, reset: null,
  });
});

test('a later model change or compaction means the cache no longer applies', () => {
  for (const change of [
    { type: 'compaction', status: 'completed', time: { created: 9_000 } },
    { type: 'model-switched', time: { created: 9_000 } },
  ]) {
    assert.equal(summarizeActivity([reply, change], []).reset, change.type);
  }
});

test('defaults follow each provider’s published lifetime', () => {
  assert.equal(defaultLifetime('claude-agent', 'sonnet', false).minutes, 60);
  assert.equal(defaultLifetime('claude-agent', 'sonnet', true).minutes, 5);
  assert.equal(defaultLifetime('anthropic', 'claude-sonnet-5-5', false).minutes, 5);
  for (const model of ['gpt-5.6-sol', 'gpt-6-sol', 'gpt-6.3-astra-fast', 'gpt-5.5']) {
    assert.equal(defaultLifetime('openai', model, false).minutes, 30, model);
  }
  assert.equal(defaultLifetime('openai', 'gpt-5.2', false).minutes, 5);
  assert.equal(defaultLifetime('ollama', 'x', false), null);
});
