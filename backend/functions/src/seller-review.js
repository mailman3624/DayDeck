function evaluateSellerApplicationReview({ action = '', userExists = true, userRole = 'buyer' }) {
  if (!['approve', 'reject'].includes(String(action || ''))) {
    throw new Error('Unsupported seller review action.');
  }

  if (!userExists) {
    if (action === 'approve') {
      throw new Error('Cannot approve this seller application because the linked user record no longer exists.');
    }

    return {
      applicationStatus: 'rejected',
      rejectionReasonRequired: true,
      orphanedUser: true,
      userPatch: null,
      nextRole: null,
      nextSellerStatus: null,
    };
  }

  const normalizedRole = String(userRole || 'buyer').trim();
  const isAdmin = normalizedRole === 'admin';
  const nextRole = isAdmin ? normalizedRole : action === 'approve' ? 'seller' : 'buyer';
  const nextSellerStatus = action === 'approve' ? 'verified' : 'rejected';

  return {
    applicationStatus: action === 'approve' ? 'approved' : 'rejected',
    rejectionReasonRequired: action === 'reject',
    orphanedUser: false,
    userPatch: {
      sellerStatus: nextSellerStatus,
      role: isAdmin ? undefined : nextRole,
    },
    nextRole,
    nextSellerStatus,
  };
}

module.exports = {
  evaluateSellerApplicationReview,
};
