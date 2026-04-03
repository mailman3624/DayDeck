const assert = require('node:assert/strict');

const { computePurchaseAmounts } = require('./purchase-flow');

const paidResult = computePurchaseAmounts({
  deckData: {
    ownerId: 'seller-1',
    title: 'Thai Vocabulary',
    priceCoins: 55,
    isPaid: true,
    saleStatus: 'listed',
    visibility: 'public',
  },
  buyerId: 'buyer-1',
  buyerAvailableBalance: 80,
  purchaseExists: false,
  platformFeePercent: 10,
});

assert.equal(paidResult.sellerId, 'seller-1');
assert.equal(paidResult.deckTitle, 'Thai Vocabulary');
assert.equal(paidResult.amount, 55);
assert.equal(paidResult.platformFeeCoins, 5.5);
assert.equal(paidResult.sellerAmountCoins, 49.5);

const freeResult = computePurchaseAmounts({
  deckData: {
    ownerId: 'seller-1',
    title: 'Free Deck',
    priceCoins: 999,
    isPaid: false,
    saleStatus: 'listed',
    visibility: 'public',
  },
  buyerId: 'buyer-1',
  buyerAvailableBalance: 0,
  purchaseExists: false,
  platformFeePercent: 10,
});

assert.equal(freeResult.amount, 0);
assert.equal(freeResult.platformFeeCoins, 0);
assert.equal(freeResult.sellerAmountCoins, 0);

assert.throws(() => computePurchaseAmounts({ deckData: {}, buyerId: 'buyer-1', buyerAvailableBalance: 100 }), /Deck seller is missing/);
assert.throws(() => computePurchaseAmounts({ deckData: { ownerId: 'buyer-1', saleStatus: 'listed', visibility: 'public' }, buyerId: 'buyer-1', buyerAvailableBalance: 100 }), /own deck/);
assert.throws(() => computePurchaseAmounts({ deckData: { ownerId: 'seller-1', saleStatus: 'listed', visibility: 'public', isPaid: true, priceCoins: 20 }, buyerId: 'buyer-1', buyerAvailableBalance: 100, purchaseExists: true }), /already own/);
assert.throws(() => computePurchaseAmounts({ deckData: { ownerId: 'seller-1', saleStatus: 'draft', visibility: 'public' }, buyerId: 'buyer-1', buyerAvailableBalance: 100 }), /no longer available/);
assert.throws(() => computePurchaseAmounts({ deckData: { ownerId: 'seller-1', saleStatus: 'listed', visibility: 'private' }, buyerId: 'buyer-1', buyerAvailableBalance: 100 }), /no longer available/);
assert.throws(() => computePurchaseAmounts({ deckData: { ownerId: 'seller-1', saleStatus: 'listed', visibility: 'public', isPaid: true, priceCoins: 200 }, buyerId: 'buyer-1', buyerAvailableBalance: 50 }), /Insufficient coin balance/);

console.log('purchase-flow tests passed');
