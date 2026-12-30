function timestamp(value) {
  return Number.isFinite(value) && value > 0 ? value : null;
}

export function estimateLifetimeMinutes(provider, subagent) {
  if (provider === 'claude-agent') return subagent ? 5 : 60;
  if (provider === 'anthropic') return 5;
  return null;
}

export function summarizeActivity(recent, prompts) {
  const promptAt = timestamp(prompts[0]?.time?.created);
  const messages = recent.filter((message) => timestamp(message?.time?.created) !== null)
    .sort((left, right) => right.time.created - left.time.created);
  const assistantIndex = messages.findIndex((message) => message.type === 'assistant');
  const reply = messages[assistantIndex];
  const requestAt = timestamp(reply?.time?.created);
  const provider = typeof reply?.model?.providerID === 'string' ? reply.model.providerID : null;
  const invalidated = messages.slice(0, Math.max(0, assistantIndex)).some((message) =>
    message.type === 'model-switched' || (message.type === 'compaction' && message.status !== 'failed'));
  const { read = 0, write = 0 } = reply?.tokens?.cache ?? {};
  const observed = !invalidated && timestamp(reply?.time?.completed) !== null &&
    !reply.error && reply.finish !== 'error' && (read > 0 || write > 0);

  return { promptAt, requestAt, cacheAt: observed ? requestAt : null, provider };
}
