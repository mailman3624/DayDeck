const VALID_USER_ROLES = ['buyer', 'seller', 'admin'];
const VALID_SELLER_STATUSES = ['none', 'pending', 'verified', 'rejected', 'suspended'];
const VALID_DECK_VISIBILITIES = ['private', 'public'];
const VALID_DECK_SALE_STATUSES = ['draft', 'listed', 'paused'];
const MIN_REASON_LENGTH = 12;

function normalizeModerationReason(reason, fieldName = 'reason') {
  const normalized = String(reason || '').trim();

  if (normalized.length < MIN_REASON_LENGTH) {
    throw new Error(`${fieldName} must be at least ${MIN_REASON_LENGTH} characters.`);
  }

  return normalized;
}

function sanitizeUserRole(role, fallback = 'buyer') {
  const normalized = String(role || '').trim();
  return VALID_USER_ROLES.includes(normalized) ? normalized : fallback;
}

function sanitizeSellerStatus(status, fallback = 'none') {
  const normalized = String(status || '').trim();
  return VALID_SELLER_STATUSES.includes(normalized) ? normalized : fallback;
}

function sanitizeDeckVisibility(visibility, fallback = 'private') {
  const normalized = String(visibility || '').trim();
  return VALID_DECK_VISIBILITIES.includes(normalized) ? normalized : fallback;
}

function sanitizeDeckSaleStatus(status, fallback = 'draft') {
  const normalized = String(status || '').trim();
  return VALID_DECK_SALE_STATUSES.includes(normalized) ? normalized : fallback;
}

module.exports = {
  MIN_REASON_LENGTH,
  VALID_USER_ROLES,
  VALID_SELLER_STATUSES,
  VALID_DECK_VISIBILITIES,
  VALID_DECK_SALE_STATUSES,
  normalizeModerationReason,
  sanitizeUserRole,
  sanitizeSellerStatus,
  sanitizeDeckVisibility,
  sanitizeDeckSaleStatus,
};
