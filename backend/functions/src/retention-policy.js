const DAY_MS = 24 * 60 * 60 * 1000;

function createCutoffDate(days, now = new Date()) {
  const nowMs = now instanceof Date ? now.getTime() : new Date(now).getTime();
  return new Date(nowMs - Math.max(1, Number(days || 1)) * DAY_MS);
}

function createRetentionPolicies(now = new Date()) {
  return {
    rateLimits: {
      collection: '_system_rate_limits',
      field: 'expiresAt',
      cutoffDate: now instanceof Date ? now : new Date(now),
      batchSize: 100,
    },
    analyticsEvents: {
      collection: 'analytics_events',
      field: 'createdAt',
      cutoffDate: createCutoffDate(120, now),
      batchSize: 150,
    },
    adminAuditLogs: {
      collection: 'admin_audit_logs',
      field: 'createdAt',
      cutoffDate: createCutoffDate(365, now),
      batchSize: 100,
    },
  };
}

module.exports = {
  DAY_MS,
  createCutoffDate,
  createRetentionPolicies,
};
