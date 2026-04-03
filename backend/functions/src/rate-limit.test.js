const assert = require('node:assert/strict');

const { buildRateLimitDocId, evaluateRateLimit } = require('./rate-limit');

assert.equal(buildRateLimitDocId('admin destructive', 'user:abc@example.com'), 'admin_destructive__user_abc_example_com');

const first = evaluateRateLimit(null, { limit: 2, windowMs: 60_000, nowMs: 120_000 });
assert.equal(first.allowed, true);
assert.equal(first.nextState.count, 1);
assert.equal(first.nextState.bucketStartMs, 120_000);

const second = evaluateRateLimit(first.nextState, { limit: 2, windowMs: 60_000, nowMs: 125_000 });
assert.equal(second.allowed, true);
assert.equal(second.nextState.count, 2);

const blocked = evaluateRateLimit(second.nextState, { limit: 2, windowMs: 60_000, nowMs: 130_000 });
assert.equal(blocked.allowed, false);
assert.equal(blocked.nextState.count, 2);
assert.ok(blocked.retryAfterMs > 0);

const reset = evaluateRateLimit(second.nextState, { limit: 2, windowMs: 60_000, nowMs: 180_000 });
assert.equal(reset.allowed, true);
assert.equal(reset.nextState.count, 1);
assert.equal(reset.nextState.bucketStartMs, 180_000);

console.log('rate-limit tests passed');
