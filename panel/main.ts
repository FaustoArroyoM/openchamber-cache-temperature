import { connectHost, HostRequestError } from '@openchamber/sdk';
import { applyHostReady } from '@openchamber/sdk/ui';
import { temperature } from './temperature.js';

type Activity = {
  promptAt: number | null; callAt: number | null; provider: string | null; reset: string | null;
  cachedTokens: number; realMinutes: number | null; assumed: { minutes: number; note: string } | null;
};
type Choice = { lifetime: string; custom: string };

const host = connectHost();
const byId = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const lifetime = byId<HTMLSelectElement>('lifetime');
const custom = byId<HTMLInputElement>('custom');
const from = byId<HTMLSelectElement>('from');
const refresh = byId<HTMLButtonElement>('refresh');
const LEVELS = { hot: 'Hot', warm: 'Warm', cooling: 'Cooling', cold: 'Cold', unknown: 'Unknown' };

let sessionId: string | null = null;
let activity: Activity | null = null;
let revision = 0;
let problem = '';
let loading = false;
let supportsSummary = false;
let lastSummary = '';

const lifetimeKey = (provider: string) => `cache-lifetime:${provider.slice(0, 100)}`;

function duration(milliseconds: number): string {
  const seconds = Math.max(0, Math.floor(milliseconds / 1000));
  const minutes = Math.floor(seconds / 60);
  if (minutes >= 60) return `${Math.floor(minutes / 60)}h ${minutes % 60}m`;
  return minutes ? `${minutes}m ${seconds % 60}s` : `${seconds}s`;
}

const ago = (now: number, at: number | null | undefined) => (at == null ? 'Unknown' : `${duration(now - at)} ago`);

function chosenLifetime(): { minutes: number; label: string } | null {
  if (lifetime.value !== 'auto') {
    const minutes = Number(lifetime.value === 'custom' ? custom.value : lifetime.value);
    return minutes >= 1 ? { minutes, label: 'Your setting' } : null;
  }
  if (activity?.realMinutes) {
    return { minutes: activity.realMinutes, label: `${activity.realMinutes === 60 ? '1 hour' : '5 minutes'}, reported by Claude` };
  }
  return activity?.assumed
    ? { minutes: activity.assumed.minutes, label: `${activity.assumed.note} (${activity.assumed.minutes === 60 ? '1h' : `${activity.assumed.minutes}m`})` }
    : null;
}

function render() {
  const now = Date.now();
  const chosen = chosenLifetime();
  const start = from.value === 'prompt' ? activity?.promptAt : activity?.callAt;
  const total = chosen ? chosen.minutes * 60_000 : 0;
  const remaining = activity?.reset ? 0 : start != null && chosen ? start + total - now : null;
  const level = remaining === null ? 'unknown' : temperature(remaining, total || 1);
  byId('reading').dataset.level = byId('bar').dataset.level = level;
  byId('level').textContent = LEVELS[level];
  byId('left').textContent = remaining !== null && remaining > 0 ? `${duration(remaining)} left` : '';
  byId('fill').style.width = `${remaining === null || !total ? 0 : Math.max(0, Math.min(1, remaining / total)) * 100}%`;
  byId('source').textContent = chosen?.label ?? 'Unknown';
  byId('tokens').textContent = activity?.cachedTokens ? activity.cachedTokens.toLocaleString() : 'None reported';
  byId('last-call').textContent = ago(now, activity?.callAt);
  byId('last-prompt').textContent = ago(now, activity?.promptAt);
  byId('custom-label').hidden = lifetime.value !== 'custom';
  byId('note').textContent = !sessionId ? 'Select a chat to see its cache temperature.'
    : loading ? 'Reading the selected chat…'
    : problem || (activity?.reset
      ? `Cold: the ${activity.reset === 'compaction' ? 'chat was compacted' : 'model changed'} after the last reply.`
      : !chosen && lifetime.value === 'custom'
        ? 'Type how many minutes the cache lives.'
      : !chosen
        ? 'No published lifetime for this provider. Choose one if you know it.'
        : level === 'cold'
          ? 'The next message will likely be processed again without the cache.'
          : 'Keep-alive requests aren’t counted, so the cache may stay warm longer.');
  refresh.disabled = !sessionId || loading;
  lifetime.disabled = custom.disabled = loading || !activity?.provider;

  if (supportsSummary) {
    const summary = remaining === null ? 'Unknown' : remaining > 0 ? `${LEVELS[level]} · ${Math.ceil(remaining / 60_000)}m` : 'Cold';
    if (summary !== lastSummary) {
      lastSummary = summary;
      void host.setStatusSummary(summary).catch((error: unknown) => {
        if (!(error instanceof HostRequestError && error.code === 'HOST_REJECTED')) supportsSummary = false;
      });
    }
  }
}

async function readActivity() {
  const current = ++revision;
  if (!sessionId) { render(); return; }
  loading = !activity;
  problem = '';
  render();
  try {
    const response = await host.serviceRequest({ method: 'GET', path: '/activity', query: { sessionId } });
    if (current !== revision) return;
    if (response.status !== 200) throw new Error('Could not read the selected chat');
    const next: Activity = JSON.parse(response.body);
    let choice: Choice | undefined;
    let countFrom: unknown;
    try {
      if (next.provider) choice = (await host.storage.get(lifetimeKey(next.provider))) as Choice | undefined;
      countFrom = await host.storage.get('count-from');
    } catch {
      // Saved choices are a convenience; the defaults still apply.
    }
    if (current !== revision) return;
    lifetime.value = choice?.lifetime ?? 'auto';
    custom.value = choice?.custom ?? '';
    from.value = countFrom === 'prompt' ? 'prompt' : 'call';
    activity = next;
  } catch (error) {
    if (current !== revision) return;
    activity = null;
    problem = error instanceof HostRequestError && (error.code === 'NO_SERVICE' || error.code === 'NOT_GRANTED')
      ? 'Allow the Cache Temperature service in Settings → Extensions.'
      : 'Could not read this chat. Try Refresh.';
  } finally {
    if (current === revision) {
      loading = false;
      render();
    }
  }
}

function save(key: string, value: string | Choice) {
  render();
  void host.storage.set(key, value).catch(() => {
    problem = 'Could not save the choice. It applies while this panel is open.';
    render();
  });
}

const saveLifetime = () => {
  if (activity?.provider) save(lifetimeKey(activity.provider), { lifetime: lifetime.value, custom: custom.value });
};

host.onReady((context) => {
  applyHostReady(context, document.documentElement);
  supportsSummary = context.surface === 'status' && context.features?.statusSummary === true;
  render();
});
host.onSession((session) => {
  byId('chat-name').textContent = session?.title || 'Cache Temperature';
  if (sessionId === (session?.id ?? null)) return;
  sessionId = session?.id ?? null;
  activity = null;
  loading = false;
  lastSummary = '';
  void readActivity();
});
host.onSessionLifecycle((event) => {
  if (event.sessionId === sessionId) void readActivity();
});
refresh.addEventListener('click', () => void readActivity());
lifetime.addEventListener('change', saveLifetime);
custom.addEventListener('change', saveLifetime);
from.addEventListener('change', () => save('count-from', from.value));
const timer = window.setInterval(render, 1000);
// A long turn refreshes the cache with every model call, long after it started.
const poll = window.setInterval(() => void readActivity(), 30_000);
window.addEventListener('pagehide', () => {
  window.clearInterval(timer);
  window.clearInterval(poll);
  host.dispose();
});
