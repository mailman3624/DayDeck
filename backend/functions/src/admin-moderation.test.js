const assert = require('node:assert/strict');

const {
  MIN_REASON_LENGTH,
  normalizeModerationReason,
  sanitizeDeckSaleStatus,
  sanitizeDeckVisibility,
  sanitizeSellerStatus,
  sanitizeUserRole,
} = require('./admin-moderation');

assert.equal(normalizeModerationReason('  clear policy violation  '), 'clear policy violation');
assert.throws(() => normalizeModerationReason('too short'), new RegExp(`${MIN_REASON_LENGTH}`));
assert.equal(sanitizeUserRole('admin'), 'admin');
assert.equal(sanitizeUserRole('superadmin'), 'buyer');
assert.equal(sanitizeSellerStatus('verified'), 'verified');
assert.equal(sanitizeSellerStatus('weird'), 'none');
assert.equal(sanitizeDeckVisibility('public'), 'public');
assert.equal(sanitizeDeckVisibility('hidden'), 'private');
assert.equal(sanitizeDeckSaleStatus('listed'), 'listed');
assert.equal(sanitizeDeckSaleStatus('removed'), 'draft');

console.log('admin-moderation tests passed');
