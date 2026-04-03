function evaluateWithdrawalReview({ action = '', currentStatus = 'pending', amount = 0, pendingWithdrawalBalance = 0, receiptUrl = '', existingReceiptUrl = '' }) {
  const safeAmount = Number(amount || 0);
  const nextPendingWithdrawalBalance = Math.max(0, Number(pendingWithdrawalBalance || 0) - safeAmount);

  if (action === 'approve') {
    if (currentStatus !== 'pending') {
      throw new Error('Only pending withdrawals can be approved.');
    }

    return {
      nextWithdrawalStatus: 'approved',
      nextPendingWithdrawalBalance: Number(pendingWithdrawalBalance || 0),
      walletAvailableIncrement: 0,
      totalWithdrawnIncrement: 0,
      nextTransactionStatus: null,
      nextReceiptUrl: '',
    };
  }

  if (action === 'reject') {
    if (!['pending', 'approved'].includes(String(currentStatus || ''))) {
      throw new Error('This withdrawal can no longer be rejected.');
    }

    return {
      nextWithdrawalStatus: 'rejected',
      nextPendingWithdrawalBalance,
      walletAvailableIncrement: safeAmount,
      totalWithdrawnIncrement: 0,
      nextTransactionStatus: 'failed',
      nextReceiptUrl: '',
    };
  }

  if (action === 'mark_paid') {
    if (currentStatus !== 'approved') {
      throw new Error('Only approved withdrawals can be marked paid.');
    }

    const finalReceiptUrl = String(receiptUrl || existingReceiptUrl || '').trim();
    if (!finalReceiptUrl) {
      throw new Error('Upload a transfer receipt before marking this withdrawal paid.');
    }

    return {
      nextWithdrawalStatus: 'paid',
      nextPendingWithdrawalBalance,
      walletAvailableIncrement: 0,
      totalWithdrawnIncrement: safeAmount,
      nextTransactionStatus: 'paid',
      nextReceiptUrl: finalReceiptUrl,
    };
  }

  throw new Error('Unsupported withdrawal review action.');
}

module.exports = {
  evaluateWithdrawalReview,
};
