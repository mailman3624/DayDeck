const assert = require('node:assert/strict');

const { evaluateWithdrawalReview } = require('./withdrawal-review');

const approve = evaluateWithdrawalReview({ action: 'approve', currentStatus: 'pending', amount: 120, pendingWithdrawalBalance: 300 });
assert.equal(approve.nextWithdrawalStatus, 'approved');
assert.equal(approve.nextPendingWithdrawalBalance, 300);
assert.equal(approve.walletAvailableIncrement, 0);
assert.equal(approve.nextTransactionStatus, null);

const rejectPending = evaluateWithdrawalReview({ action: 'reject', currentStatus: 'pending', amount: 120, pendingWithdrawalBalance: 300 });
assert.equal(rejectPending.nextWithdrawalStatus, 'rejected');
assert.equal(rejectPending.nextPendingWithdrawalBalance, 180);
assert.equal(rejectPending.walletAvailableIncrement, 120);
assert.equal(rejectPending.nextTransactionStatus, 'failed');

const rejectApproved = evaluateWithdrawalReview({ action: 'reject', currentStatus: 'approved', amount: 120, pendingWithdrawalBalance: 100 });
assert.equal(rejectApproved.nextPendingWithdrawalBalance, 0);

const markPaid = evaluateWithdrawalReview({ action: 'mark_paid', currentStatus: 'approved', amount: 120, pendingWithdrawalBalance: 300, existingReceiptUrl: 'https://example.com/receipt.jpg' });
assert.equal(markPaid.nextWithdrawalStatus, 'paid');
assert.equal(markPaid.nextPendingWithdrawalBalance, 180);
assert.equal(markPaid.totalWithdrawnIncrement, 120);
assert.equal(markPaid.nextTransactionStatus, 'paid');
assert.equal(markPaid.nextReceiptUrl, 'https://example.com/receipt.jpg');

assert.throws(() => evaluateWithdrawalReview({ action: 'approve', currentStatus: 'approved' }), /Only pending withdrawals can be approved/);
assert.throws(() => evaluateWithdrawalReview({ action: 'reject', currentStatus: 'paid' }), /can no longer be rejected/);
assert.throws(() => evaluateWithdrawalReview({ action: 'mark_paid', currentStatus: 'pending', existingReceiptUrl: 'x' }), /Only approved withdrawals can be marked paid/);
assert.throws(() => evaluateWithdrawalReview({ action: 'mark_paid', currentStatus: 'approved' }), /transfer receipt/);
assert.throws(() => evaluateWithdrawalReview({ action: 'other', currentStatus: 'pending' }), /Unsupported withdrawal review action/);

console.log('withdrawal-review tests passed');
