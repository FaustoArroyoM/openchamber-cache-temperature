import { connectHost, HostRequestError } from '@openchamber/sdk';
import { applyHostReady } from '@openchamber/sdk/ui';

type Activity = { promptAt: number | null; requestAt: number | null; cacheAt: number | null; provider: string | null; automaticMinutes: number | null };

const host = connectHost();
const chatName = document.getElementById('chat-name')!;
const estimate = document.getElementById('estimate')!;
const lastPrompt = document.getElementById('last-prompt')!;
const lastRequest = document.getElementById('last-request')!;
const lastCache = document.getElementById('last-cache')!;
const note = document.getElementById('note')!;
const lifetime = document.querySelector<HTMLSelectElement>('#lifetime')!;
const refresh = document.querySelector<HTMLButtonElement>('#refresh')!;

let sessionId: string | null = null;
let activity: Activity | null = null;
let revision = 0;
let problem = '';
let loading = false;
let supportsSummary = false;
let lastSummary = '';

function lifetimeKey(provider: string) {
  return `cache-lifetime:${provider.slice(0, 100)}`;
}

function duration(milliseconds: number): string {
  const seconds = Math.max(0, Math.floor(milliseconds / 1000));
  const minutes = Math.floor(seconds / 60);
  if (minutes >= 60) return `${Math.floor(minutes / 60)}h ${minutes % 60}m`;
  return minutes ? `${minutes}m ${seconds % 60}s` : `${seconds}s`;
}

function render() {
  const now = Date.now();
  const auto = lifetime.value === 'auto';
  const minutes = auto ? activity?.automaticMinutes ?? null : Number(lifetime.value);
  const remaining = activity?.promptAt != null && minutes !== null ? activity.promptAt + minutes * 60_000 - now : null;
  const reading = remaining === null ? 'Unknown' : remaining > 0 ? duration(remaining) : 'Estimate elapsed';
  estimate.textContent = reading;
  lastPrompt.textContent = activity?.promptAt == null ? 'Unknown' : `${duration(now - activity.promptAt)} ago`;
  lastRequest.textContent = activity?.requestAt == null ? 'Unknown' : `${duration(now - activity.requestAt)} ago`;
  lastCache.textContent = activity?.cacheAt == null ? 'Unknown' : `${duration(now - activity.cacheAt)} ago`;
  note.textContent = !sessionId ? 'Select a chat to see its prompt cache activity.'
    : loading ? 'Reading the selected chat…'
    : problem || (auto && minutes === null
      ? 'No fixed lifetime is available for this provider. You can set a lifetime below if you know it.'
      : auto && minutes === 60
        ? 'Auto assumes included Claude subscription usage. The timer starts at your last prompt.'
        : 'Estimated from your last prompt. Background keep-alives don’t reset the timer.');
  refresh.disabled = !sessionId || loading;
  lifetime.disabled = loading || !activity?.provider;

  if (supportsSummary) {
    const summary = remaining === null ? 'Expiry unknown' : remaining > 0
      ? `~${Math.ceil(remaining / 60_000)}m left` : 'Estimate elapsed';
    if (summary !== lastSummary) {
      lastSummary = summary;
      void host.setStatusSummary(summary).catch((error: unknown) => {
        if (!(error instanceof HostRequestError && error.code === 'HOST_REJECTED')) {
          supportsSummary = false;
        }
      });
    }
  }
}

async function readActivity() {
  const current = ++revision;
  if (!sessionId) { render(); return; }
  loading = true;
  problem = '';
  render();
  try {
    const response = await host.serviceRequest({ method: 'GET', path: '/activity', query: { sessionId } });
    if (current !== revision) return;
    if (response.status !== 200) throw new Error('Could not read the selected chat');
    const next: Activity = JSON.parse(response.body);
    lifetime.value = 'auto';
    if (next.provider) {
      try {
        const saved = await host.storage.get(lifetimeKey(next.provider));
        if (current !== revision) return;
        if (typeof saved === 'string' && Array.from(lifetime.options).some((option) => option.value === saved)) {
          lifetime.value = saved;
        }
      } catch {
        if (current !== revision) return;
      }
    }
    activity = next;
  } catch (error) {
    if (current !== revision) return;
    activity = null;
    problem = error instanceof HostRequestError && (error.code === 'NO_SERVICE' || error.code === 'NOT_GRANTED')
      ? 'Allow read-only OpenCode access for Prompt Cache in Settings → Extensions.'
      : 'Could not read cache activity. Try Refresh.';
  } finally {
    if (current === revision) {
      loading = false;
      render();
    }
  }
}

host.onReady((context) => {
  applyHostReady(context, document.documentElement);
  supportsSummary = context.surface === 'status' && context.features?.statusSummary === true;
  render();
});
host.onSession((session) => {
  chatName.textContent = session?.title || 'Prompt Cache';
  if (sessionId === (session?.id ?? null)) return;
  sessionId = session?.id ?? null;
  activity = null;
  lifetime.value = 'auto';
  loading = false;
  lastSummary = '';
  void readActivity();
});
host.onSessionLifecycle((event) => {
  if (event.sessionId === sessionId && event.phase !== 'started') void readActivity();
});
refresh.addEventListener('click', () => void readActivity());
lifetime.addEventListener('change', () => {
  if (!activity?.provider) return;
  const current = revision;
  void host.storage.set(lifetimeKey(activity.provider), lifetime.value).catch(() => {
    if (current !== revision) return;
    problem = 'Could not save this provider’s preference. It still applies while this panel is open.';
    render();
  });
  render();
});
const timer = window.setInterval(render, 1000);
window.addEventListener('pagehide', () => {
  window.clearInterval(timer);
  host.dispose();
});
