const assert = require('node:assert/strict');

const { aggregateAdminMetrics } = require('./admin-metrics');

const now = new Date('2026-04-02T12:00:00.000Z');

function runMainAggregationScenario() {
  const result = aggregateAdminMetrics(
    [
      { id: 'current-late', eventName: 'auth_sign_in', createdAt: '2026-04-02T11:00:00.000Z', actorRole: '', platform: 'android', payload: {} },
      { id: 'current-purchase', eventName: 'deck_purchased', createdAt: '2026-04-02T10:00:00.000Z', actorRole: 'buyer', platform: 'android', payload: { amount: 50 } },
      { id: 'current-top-up', eventName: 'top_up_session_created', createdAt: '2026-04-01T10:00:00.000Z', actorRole: 'buyer', platform: 'ios', payload: { amount: 100 } },
      { id: 'current-register', eventName: 'auth_register', createdAt: '2026-03-31T10:00:00.000Z', actorRole: '', platform: 'web', payload: {} },
      { id: 'current-listed', eventName: 'deck_listing_updated', createdAt: '2026-03-30T10:00:00.000Z', actorRole: 'seller', platform: 'android', payload: { saleStatus: 'listed' } },
      { id: 'current-draft', eventName: 'deck_draft_created', createdAt: '2026-03-30T08:00:00.000Z', actorRole: 'seller', platform: 'android', payload: {} },
      { id: 'current-withdrawal', eventName: 'withdrawal_requested', createdAt: '2026-03-29T10:00:00.000Z', actorRole: 'seller', platform: 'web', payload: { amount: 30 } },
      { id: 'previous-purchase', eventName: 'deck_purchased', createdAt: '2026-03-26T10:00:00.000Z', actorRole: 'buyer', platform: 'android', payload: { amount: 20 } },
      { id: 'previous-top-up', eventName: 'top_up_session_created', createdAt: '2026-03-25T10:00:00.000Z', actorRole: 'buyer', platform: 'ios', payload: { amount: 40 } },
      { id: 'previous-register', eventName: 'auth_register', createdAt: '2026-03-24T10:00:00.000Z', actorRole: '', platform: 'web', payload: {} },
      { id: 'previous-withdrawal', eventName: 'withdrawal_requested', createdAt: '2026-03-23T10:00:00.000Z', actorRole: 'seller', platform: 'web', payload: { amount: 15 } },
      { id: 'outside-window', eventName: 'deck_purchased', createdAt: '2026-03-10T10:00:00.000Z', actorRole: 'buyer', platform: 'android', payload: { amount: 999 } },
      { id: 'invalid-date', eventName: 'top_up_session_created', createdAt: null, actorRole: 'buyer', platform: 'ios', payload: { amount: 999 } },
    ],
    7,
    now
  );

  assert.equal(result.totals.signIns, 1);
  assert.equal(result.totals.purchases, 1);
  assert.equal(result.totals.topUps, 1);
  assert.equal(result.totals.registrations, 1);
  assert.equal(result.totals.deckListings, 1);
  assert.equal(result.totals.deckDrafts, 1);
  assert.equal(result.totals.withdrawals, 1);

  assert.equal(result.revenue.purchaseCoins, 50);
  assert.equal(result.revenue.topUpCoins, 100);
  assert.equal(result.revenue.withdrawalCoins, 30);

  assert.equal(result.previousTotals.purchases, 1);
  assert.equal(result.previousTotals.topUps, 1);
  assert.equal(result.previousTotals.registrations, 1);
  assert.equal(result.previousTotals.withdrawals, 1);
  assert.equal(result.previousRevenue.purchaseCoins, 20);
  assert.equal(result.previousRevenue.topUpCoins, 40);
  assert.equal(result.previousRevenue.withdrawalCoins, 15);

  assert.equal(result.topEvents.length, 6);
  assert.equal(result.topEvents[0].eventName, 'auth_sign_in');
  assert.equal(result.topEvents[0].count, 1);
  assert.equal(result.dailySeries.length, 7);
  assert.equal(result.currentEvents.length, 7);
  assert.deepEqual(
    result.currentEvents.map((event) => event.id),
    ['current-late', 'current-purchase', 'current-top-up', 'current-register', 'current-listed', 'current-draft', 'current-withdrawal']
  );
  assert.deepEqual(result.eventGroups, { auth: 2, commerce: 4, moderation: 0, other: 1 });
  assert.equal(result.platformBreakdown[0].platform, 'android');
  assert.equal(result.platformBreakdown[0].count, 4);
  assert.equal(result.platformBreakdown[0].purchaseCoins, 50);
  assert.equal(result.actorRoleBreakdown[0].actorRole, 'seller');
  assert.equal(result.actorRoleBreakdown[0].count, 3);
}

function runDailyBucketScenario() {
  const result = aggregateAdminMetrics(
    [
      { id: 'day-one-purchase', eventName: 'deck_purchased', createdAt: '2026-04-02T08:00:00.000Z', actorRole: 'buyer', platform: 'android', payload: { amount: 10 } },
      { id: 'day-one-top-up', eventName: 'top_up_session_created', createdAt: '2026-04-02T07:00:00.000Z', actorRole: 'buyer', platform: 'ios', payload: { amount: 20 } },
      { id: 'day-two-register', eventName: 'auth_register', createdAt: '2026-04-01T06:00:00.000Z', actorRole: '', platform: 'web', payload: {} },
    ],
    3,
    now
  );

  assert.deepEqual(
    result.dailySeries,
    [
      { day: '2026-03-31', purchases: 0, topUps: 0, registrations: 0, purchaseCoins: 0, topUpCoins: 0 },
      { day: '2026-04-01', purchases: 0, topUps: 0, registrations: 1, purchaseCoins: 0, topUpCoins: 0 },
      { day: '2026-04-02', purchases: 1, topUps: 1, registrations: 0, purchaseCoins: 10, topUpCoins: 20 },
    ]
  );
}

function runTopEventOrderingScenario() {
  const result = aggregateAdminMetrics(
    [
      { eventName: 'deck_purchased', createdAt: '2026-04-02T08:00:00.000Z', actorRole: 'buyer', platform: 'android', payload: { amount: 10 } },
      { eventName: 'deck_purchased', createdAt: '2026-04-01T08:00:00.000Z', actorRole: 'buyer', platform: 'android', payload: { amount: 10 } },
      { eventName: 'top_up_session_created', createdAt: '2026-04-02T07:00:00.000Z', actorRole: 'buyer', platform: 'ios', payload: { amount: 20 } },
      { eventName: 'top_up_session_created', createdAt: '2026-04-01T07:00:00.000Z', actorRole: 'buyer', platform: 'ios', payload: { amount: 20 } },
      { eventName: 'top_up_session_created', createdAt: '2026-03-31T07:00:00.000Z', actorRole: 'buyer', platform: 'ios', payload: { amount: 20 } },
      { eventName: 'admin_soft_deleted', createdAt: '2026-04-02T06:00:00.000Z', actorRole: 'admin', platform: 'web', payload: {} },
    ],
    7,
    now
  );

  assert.equal(result.topEvents[0].eventName, 'top_up_session_created');
  assert.equal(result.topEvents[0].count, 3);
  assert.equal(result.topEvents[1].eventName, 'deck_purchased');
  assert.equal(result.topEvents[1].count, 2);
  assert.equal(result.eventGroups.moderation, 1);
  assert.equal(result.platformBreakdown[0].platform, 'ios');
  assert.equal(result.actorRoleBreakdown[0].actorRole, 'buyer');
  assert.equal(result.actorRoleBreakdown[0].count, 5);
}

runMainAggregationScenario();
runDailyBucketScenario();
runTopEventOrderingScenario();

console.log('admin-metrics tests passed');
