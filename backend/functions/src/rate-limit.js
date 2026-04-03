function buildRateLimitDocId(scope, actorId) {
  return `${String(scope || '').trim().replace(/[^a-zA-Z0-9_-]+/g, '_')}__${String(actorId || '').trim().replace(/[^a-zA-Z0-9_-]+/g, '_')}`;
}

function evaluateRateLimit(previousState, config) {
  const limit = Math.max(1, Number(config?.limit || 1));
  const windowMs = Math.max(1000, Number(config?.windowMs || 60_000));
  const nowMs = Number(config?.nowMs || Date.now());
  const bucketStartMs = Math.floor(nowMs / windowMs) * windowMs;
  const currentCount = Number(previousState?.bucketStartMs) === bucketStartMs ? Number(previousState?.count || 0) : 0;

  if (currentCount >= limit) {
    return {
      allowed: false,
      retryAfterMs: Math.max(1, bucketStartMs + windowMs - nowMs),
      nextState: {
        bucketStartMs,
        count: currentCount,
      },
    };
  }

  return {
    allowed: true,
    retryAfterMs: 0,
    nextState: {
      bucketStartMs,
      count: currentCount + 1,
    },
  };
}

module.exports = {
  buildRateLimitDocId,
  evaluateRateLimit,
};
