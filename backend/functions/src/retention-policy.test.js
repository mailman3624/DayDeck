const assert = require('node:assert/strict');

const { DAY_MS, createCutoffDate, createRetentionPolicies } = require('./retention-policy');

const now = new Date('2026-04-02T12:00:00.000Z');

assert.equal(DAY_MS, 24 * 60 * 60 * 1000);
assert.equal(createCutoffDate(30, now).toISOString(), '2026-03-03T12:00:00.000Z');
assert.equal(createCutoffDate(1, now).toISOString(), '2026-04-01T12:00:00.000Z');

const policies = createRetentionPolicies(now);
assert.equal(policies.rateLimits.collection, '_system_rate_limits');
assert.equal(policies.rateLimits.field, 'expiresAt');
assert.equal(policies.rateLimits.cutoffDate.toISOString(), now.toISOString());
assert.equal(policies.analyticsEvents.collection, 'analytics_events');
assert.equal(policies.analyticsEvents.cutoffDate.toISOString(), '2025-12-03T12:00:00.000Z');
assert.equal(policies.adminAuditLogs.collection, 'admin_audit_logs');
assert.equal(policies.adminAuditLogs.cutoffDate.toISOString(), '2025-04-02T12:00:00.000Z');

console.log('retention-policy tests passed');
