// OpenCode records how many tokens Claude cached, but not for how long. Claude Code's own
// transcript does, so this finds the transcript behind a chat without touching OpenCode's database.
import { open, readdir, stat } from 'node:fs/promises';
import { homedir } from 'node:os';
import path from 'node:path';

const TAIL_BYTES = 4 * 1024 * 1024;
const SLACK_MS = 60_000;

/** One folder per signed-in account: `~/.claude`, `~/.claude-work`, and so on. */
async function configFolders(home, env) {
  const entries = await readdir(home, { withFileTypes: true }).catch(() => []);
  const found = entries.filter((entry) => entry.isDirectory() && /^\.claude(-|$)/.test(entry.name))
    .map((entry) => path.join(home, entry.name));
  return [...new Set([...(env.CLAUDE_CONFIG_DIR ? [env.CLAUDE_CONFIG_DIR] : []), ...found])];
}

async function tail(file, size) {
  const handle = await open(file, 'r');
  try {
    const length = Math.min(size, TAIL_BYTES);
    const buffer = Buffer.alloc(length);
    await handle.read(buffer, 0, length, size - length);
    return buffer.toString('utf8').split('\n');
  } finally {
    await handle.close();
  }
}

const textOf = (content) => (typeof content === 'string'
  ? content
  : (content ?? []).map((block) => (block.type === 'text' ? block.text : '')).join('\n'));

function read(lines, { promptText, promptAt, completedAt }) {
  const needle = promptText.trim().slice(0, 200);
  let samePrompt = false;
  let lifetime = null;
  let call = null;
  for (const raw of lines) {
    let entry;
    try { entry = JSON.parse(raw); } catch { continue; }
    if (entry.isSidechain || !entry.message) continue;
    if (entry.type === 'user' && needle && textOf(entry.message.content).includes(needle)) samePrompt = true;
    const usage = entry.message.usage;
    if (entry.type !== 'assistant' || !usage) continue;
    // A request that only read the cache keeps the lifetime of the write before it.
    if (usage.cache_creation?.ephemeral_1h_input_tokens) lifetime = 60;
    else if (usage.cache_creation?.ephemeral_5m_input_tokens) lifetime = 5;
    const at = Date.parse(entry.timestamp);
    // Later entries belong to a newer turn or to a keep-warm copy of this chat.
    if (at >= promptAt - SLACK_MS && at <= completedAt + SLACK_MS) {
      call = { minutes: lifetime, at, cachedTokens: (usage.cache_read_input_tokens ?? 0) + (usage.cache_creation_input_tokens ?? 0) };
    }
  }
  return samePrompt && call?.minutes ? call : null;
}

export async function readClaudeCache({ directory, promptText, promptAt, completedAt, home = homedir(), env = process.env }) {
  if (!directory || !promptAt || !completedAt || !promptText?.trim()) return null;
  // Claude Code names a project folder after its path and cuts very long names short.
  const project = directory.replace(/[^a-zA-Z0-9]/g, '-');
  let best = null;
  for (const config of await configFolders(home, env)) {
    const root = path.join(config, 'projects');
    const names = await readdir(root).catch(() => []);
    for (const name of names.filter((n) => n === project || (project.length > 200 && n.startsWith(project.slice(0, 200))))) {
      for (const file of await readdir(path.join(root, name)).catch(() => [])) {
        if (!file.endsWith('.jsonl')) continue;
        const full = path.join(root, name, file);
        const info = await stat(full).catch(() => null);
        if (!info || info.mtimeMs < promptAt - SLACK_MS) continue;
        const found = read(await tail(full, info.size), { promptText, promptAt, completedAt });
        if (found && (!best || Math.abs(found.at - completedAt) < Math.abs(best.at - completedAt))) best = found;
      }
    }
  }
  return best;
}
