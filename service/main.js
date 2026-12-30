import { createServer } from 'node:http';
import { defaultLifetime, summarizeActivity } from './activity.js';
import { readClaudeCache } from './claude.js';

const port = Number(process.env.OPENCHAMBER_SERVICE_PORT);
const token = process.env.OPENCHAMBER_SERVICE_TOKEN;
const upstream = process.env.OPENCHAMBER_OPENCODE_URL;
if (!Number.isInteger(port) || port < 1 || !token || !upstream) {
  throw new Error('OpenChamber service environment is missing.');
}

async function readOpenCode(path, search) {
  const url = new URL(path, upstream);
  if (search) url.search = new URLSearchParams(search).toString();
  const response = await fetch(url, {
    headers: { Accept: 'application/json', Authorization: `Bearer ${token}` },
    redirect: 'error',
    signal: AbortSignal.timeout(8_000),
  });
  if (!response.ok) throw new Error(`OpenCode returned ${response.status}`);
  return response.json();
}

function send(response, status, body) {
  response.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
  response.end(JSON.stringify(body));
}

createServer(async (request, response) => {
  if (request.headers.authorization !== `Bearer ${token}`) {
    return send(response, 401, { error: 'Authorization required' });
  }
  const url = new URL(request.url ?? '/', 'http://127.0.0.1');
  if (request.method === 'GET' && url.pathname === '/health') return send(response, 200, { ok: true });
  if (request.method !== 'GET' || url.pathname !== '/activity') return send(response, 404, { error: 'Not found' });
  const sessionId = url.searchParams.get('sessionId');
  if (!sessionId || !/^[a-zA-Z0-9_-]{1,128}$/.test(sessionId)) {
    return send(response, 400, { error: 'Invalid session' });
  }

  try {
    const path = `/api/session/${encodeURIComponent(sessionId)}`;
    const [recent, prompts, session] = await Promise.all([
      readOpenCode(`${path}/message`, { order: 'desc', limit: '8' }),
      readOpenCode(`${path}/message`, { order: 'desc', limit: '1', type: 'user' }),
      readOpenCode(path),
    ]);
    if (!Array.isArray(recent?.data) || !Array.isArray(prompts?.data)) throw new Error('Unexpected OpenCode response');
    const { promptText, completedAt, ...activity } = summarizeActivity(recent.data, prompts.data);
    const record = session?.data ?? session;
    const provider = record?.model?.providerID ?? activity.provider;
    const model = record?.model?.id ?? activity.model;
    const real = provider === 'claude-agent' && !activity.reset
      ? await readClaudeCache({ directory: record?.location?.directory, promptText, promptAt: activity.promptAt, completedAt })
        .catch(() => null)
      : null;
    send(response, 200, {
      ...activity,
      provider,
      callAt: real?.at ?? activity.requestAt,
      cachedTokens: real?.cachedTokens ?? activity.cachedTokens,
      realMinutes: real?.minutes ?? null,
      assumed: defaultLifetime(provider, model, Boolean(record?.parentID)),
    });
  } catch {
    send(response, 502, { error: 'Could not read the selected chat’s activity' });
  }
}).listen(port, '127.0.0.1');
