const timestamp = (value) => (Number.isFinite(value) && value > 0 ? value : null);

/**
 * Lifetime to assume when the real one can't be read.
 * OpenAI: https://developers.openai.com/api/docs/guides/prompt-caching (minimum or typical values).
 * Claude: https://code.claude.com/docs/en/prompt-caching#which-ttl-each-request-gets
 */
export function defaultLifetime(provider, model, subagent) {
  if (provider === 'claude-agent') {
    return subagent
      ? { minutes: 5, note: 'Claude’s default for subagents' }
      : { minutes: 60, note: 'Claude subscription default' };
  }
  if (provider === 'anthropic') return { minutes: 5, note: 'Anthropic API default' };
  if (provider === 'openai' || provider === 'openai-codex') {
    const [, major = 0, minor = 0] = /^gpt-(\d+)(?:\.(\d+))?/.exec(model ?? '') ?? [];
    return Number(major) > 5 || (Number(major) === 5 && Number(minor) >= 5)
      ? { minutes: 30, note: 'OpenAI’s default for GPT-5.5 and later' }
      : { minutes: 5, note: 'OpenAI’s typical time for older models' };
  }
  return null;
}

export function summarizeActivity(recent, prompts) {
  const messages = recent.filter((message) => timestamp(message?.time?.created) !== null)
    .sort((left, right) => right.time.created - left.time.created);
  const index = messages.findIndex((message) => message.type === 'assistant' && !message.error);
  const reply = messages[index];
  // A model change or compaction after the last reply leaves nothing warm for the next request.
  const reset = messages.slice(0, Math.max(0, index)).find((message) =>
    message.type === 'model-switched' || (message.type === 'compaction' && message.status !== 'failed'));
  const { read = 0, write = 0 } = reply?.tokens?.cache ?? {};

  return {
    promptAt: timestamp(prompts[0]?.time?.created),
    promptText: typeof prompts[0]?.text === 'string' ? prompts[0].text : '',
    requestAt: timestamp(reply?.time?.created),
    completedAt: timestamp(reply?.time?.completed),
    provider: reply?.model?.providerID ?? null,
    model: reply?.model?.id ?? null,
    cachedTokens: read + write,
    reset: reset?.type ?? null,
  };
}
