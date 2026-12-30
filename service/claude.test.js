import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { readClaudeCache } from './claude.js';

const at = (ms) => new Date(ms).toISOString();
const base = Date.now() - 600_000;
const line = (value) => JSON.stringify(value);
const user = (ms, text) => line({ type: 'user', timestamp: at(ms), message: { content: [{ type: 'text', text }] } });
const answer = (ms, written, extra = {}) => line({
  type: 'assistant', timestamp: at(ms), ...extra,
  message: { model: 'claude-sonnet-5-6', usage: { cache_read_input_tokens: 1000, cache_creation_input_tokens: 10, cache_creation: written } },
});
const hour = { ephemeral_1h_input_tokens: 10, ephemeral_5m_input_tokens: 0 };
const short = { ephemeral_1h_input_tokens: 0, ephemeral_5m_input_tokens: 10 };
const query = { directory: '/home/me/my project', promptText: 'fix the bug', promptAt: base, completedAt: base + 5_000 };

async function home(files, folder = '.claude') {
  const root = await mkdtemp(path.join(tmpdir(), 'cache-temp-'));
  const project = path.join(root, folder, 'projects', '-home-me-my-project');
  await mkdir(project, { recursive: true });
  for (const [name, lines] of Object.entries(files)) await writeFile(path.join(project, `${name}.jsonl`), lines.join('\n'));
  return root;
}

test('reads the lifetime Claude actually wrote the cache with', async () => {
  for (const [written, minutes] of [[hour, 60], [short, 5]]) {
    const root = await home({ a: [user(base, 'fix the bug'), answer(base + 4_000, written)] });
    assert.deepEqual(await readClaudeCache({ ...query, home: root, env: {} }), { minutes, at: base + 4_000, cachedTokens: 1010 });
  }
});

test('finds a second Claude account folder', async () => {
  const root = await home({ a: [user(base, 'fix the bug'), answer(base + 4_000, hour)] }, '.claude-b');
  assert.equal((await readClaudeCache({ ...query, home: root, env: {} })).minutes, 60);
});

test('ignores keep-warm copies, subagent lines and other chats', async () => {
  const root = await home({
    main: [user(base, 'fix the bug'), answer(base + 4_000, hour), answer(base + 300_000, short, { isSidechain: true })],
    warmFork: [user(base, 'fix the bug'), answer(base + 500_000, short)],
    other: [user(base, 'something else'), answer(base + 5_000, short)],
  });
  assert.equal((await readClaudeCache({ ...query, home: root, env: {} })).at, base + 4_000);
});

test('answers nothing rather than guessing', async () => {
  const root = await home({ a: [user(base, 'something else'), answer(base + 4_000, hour)] });
  assert.equal(await readClaudeCache({ ...query, home: root, env: {} }), null);
  assert.equal(await readClaudeCache({ ...query, directory: '/nowhere', home: root, env: {} }), null);
});
