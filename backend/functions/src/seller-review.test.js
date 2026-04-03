const assert = require('node:assert/strict');

const { evaluateSellerApplicationReview } = require('./seller-review');

const approveBuyer = evaluateSellerApplicationReview({ action: 'approve', userExists: true, userRole: 'buyer' });
assert.equal(approveBuyer.applicationStatus, 'approved');
assert.equal(approveBuyer.orphanedUser, false);
assert.equal(approveBuyer.nextRole, 'seller');
assert.equal(approveBuyer.nextSellerStatus, 'verified');
assert.deepEqual(approveBuyer.userPatch, { sellerStatus: 'verified', role: 'seller' });

const rejectSeller = evaluateSellerApplicationReview({ action: 'reject', userExists: true, userRole: 'seller' });
assert.equal(rejectSeller.applicationStatus, 'rejected');
assert.equal(rejectSeller.rejectionReasonRequired, true);
assert.equal(rejectSeller.nextRole, 'buyer');
assert.equal(rejectSeller.nextSellerStatus, 'rejected');
assert.deepEqual(rejectSeller.userPatch, { sellerStatus: 'rejected', role: 'buyer' });

const approveAdmin = evaluateSellerApplicationReview({ action: 'approve', userExists: true, userRole: 'admin' });
assert.equal(approveAdmin.nextRole, 'admin');
assert.equal(approveAdmin.nextSellerStatus, 'verified');
assert.deepEqual(approveAdmin.userPatch, { sellerStatus: 'verified', role: undefined });

const rejectOrphan = evaluateSellerApplicationReview({ action: 'reject', userExists: false, userRole: 'buyer' });
assert.equal(rejectOrphan.applicationStatus, 'rejected');
assert.equal(rejectOrphan.orphanedUser, true);
assert.equal(rejectOrphan.userPatch, null);

assert.throws(() => evaluateSellerApplicationReview({ action: 'approve', userExists: false, userRole: 'buyer' }), /linked user record no longer exists/);
assert.throws(() => evaluateSellerApplicationReview({ action: 'other', userExists: true, userRole: 'buyer' }), /Unsupported seller review action/);

console.log('seller-review tests passed');
