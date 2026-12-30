import assert from 'node:assert/strict';
import { test } from 'node:test';
import { estimateLifetimeMinutes, summarizeActivity } from './activity.js';

const reply = {
  type: 'assistant',
  time: { created: 1_000, completed: 8_000 },
  model: { providerID: 'claude-agent' },
  tokens: { cache: { read: 100, write: 0 } },
};

test('return only request times and cache evidence, using start time', () => {
  assert.deepEqual(summarizeActivity(
    [{ ...reply, content: [{ text: 'not sent to the panel' }] }],
    [{ type: 'user', time: { created: 900 }, text: 'not sent to the panel' }],
  ), { promptAt: 900, requestAt: 1000, cacheAt: 1000, provider: 'claude-agent' });
});

test('a later compaction or model change clears the cache estimate', () => {
  for (const change of [
    { type: 'compaction', status: 'completed', time: { created: 9_000 } },
    { type: 'model-switched', time: { created: 9_000 } },
  ]) {
    assert.equal(summarizeActivity([reply, change], []).cacheAt, null);
  }
});

test('a newer uncached request does not reuse an old cache observation', () => {
  const uncached = { ...reply, time: { created: 12_000, completed: 13_000 }, tokens: { cache: { read: 0, write: 0 } } };
  assert.equal(summarizeActivity([uncached, reply], []).cacheAt, null);
});

test('the sidebar only estimates published Claude defaults in Auto', () => {
  assert.equal(estimateLifetimeMinutes('claude-agent', false), 60);
  assert.equal(estimateLifetimeMinutes('claude-agent', true), 5);
  assert.equal(estimateLifetimeMinutes('anthropic', false), 5);
  assert.equal(estimateLifetimeMinutes('openai', false), null);
});
