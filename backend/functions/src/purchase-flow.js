function computePurchaseAmounts({ deckData = {}, buyerId = '', buyerAvailableBalance = 0, purchaseExists = false, platformFeePercent = 10 }) {
  const sellerId = String(deckData.ownerId || '').trim();
  const priceCoins = Math.max(0, Math.round(Number(deckData.priceCoins || 0)));
  const isPaid = Boolean(deckData.isPaid);
  const saleStatus = String(deckData.saleStatus || 'draft');
  const visibility = String(deckData.visibility || 'private');
  const deckTitle = String(deckData.title || 'Untitled Deck');
  const amount = isPaid ? priceCoins : 0;
  const safeBuyerBalance = Number(buyerAvailableBalance || 0);

  if (!sellerId) {
    throw new Error('Deck seller is missing.');
  }

  if (sellerId === String(buyerId || '').trim()) {
    throw new Error('You cannot buy your own deck.');
  }

  if (purchaseExists) {
    throw new Error('You already own this deck.');
  }

  if (saleStatus !== 'listed' || visibility !== 'public') {
    throw new Error('This deck is no longer available for purchase.');
  }

  if (safeBuyerBalance < amount) {
    throw new Error('Insufficient coin balance.');
  }

  const platformFeeCoins = amount > 0 ? Number(((amount * Number(platformFeePercent || 0)) / 100).toFixed(2)) : 0;
  const sellerAmountCoins = Math.max(0, Number((amount - platformFeeCoins).toFixed(2)));

  return {
    sellerId,
    deckTitle,
    isPaid,
    amount,
    platformFeeCoins,
    sellerAmountCoins,
  };
}

module.exports = {
  computePurchaseAmounts,
};
