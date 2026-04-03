function createTotals() {
  return {
    signIns: 0,
    registrations: 0,
    deckDrafts: 0,
    deckListings: 0,
    purchases: 0,
    topUps: 0,
    withdrawals: 0,
  };
}

function createRevenue() {
  return {
    purchaseCoins: 0,
    topUpCoins: 0,
    withdrawalCoins: 0,
  };
}

function createEventGroups() {
  return {
    auth: 0,
    commerce: 0,
    moderation: 0,
    other: 0,
  };
}

function classifyEventGroup(eventName) {
  if (eventName.startsWith('auth_')) return 'auth';
  if (eventName.includes('purchase') || eventName.includes('top_up') || eventName.includes('withdrawal') || eventName.includes('deck_listing')) return 'commerce';
  if (eventName.includes('review') || eventName.includes('admin') || eventName.includes('restored') || eventName.includes('soft_deleted')) return 'moderation';
  return 'other';
}

function normalizePlatform(value) {
  const platform = String(value || '').trim().toLowerCase();
  return platform || 'unknown';
}

function normalizeActorRole(value) {
  const actorRole = String(value || '').trim().toLowerCase();
  return actorRole || 'user';
}

function aggregateAdminMetrics(events, periodDays, now = new Date()) {
  const nowMs = now instanceof Date ? now.getTime() : new Date(now).getTime();
  const currentStartMs = nowMs - periodDays * 24 * 60 * 60 * 1000;
  const previousStartMs = nowMs - periodDays * 2 * 24 * 60 * 60 * 1000;

  const totals = createTotals();
  const previousTotals = createTotals();
  const revenue = createRevenue();
  const previousRevenue = createRevenue();
  const eventGroups = createEventGroups();
  const eventCounts = new Map();
  const dailySeriesMap = new Map();
  const platformMap = new Map();
  const actorRoleMap = new Map();

  for (let index = periodDays - 1; index >= 0; index -= 1) {
    const date = new Date(nowMs - index * 24 * 60 * 60 * 1000);
    const key = date.toISOString().slice(0, 10);
    dailySeriesMap.set(key, {
      day: key,
      purchases: 0,
      topUps: 0,
      registrations: 0,
      purchaseCoins: 0,
      topUpCoins: 0,
    });
  }

  const currentEvents = [];

  events.forEach((event) => {
    const eventName = String(event?.eventName || '');
    const payload = event?.payload && typeof event.payload === 'object' ? event.payload : {};
    const createdAt = event?.createdAt ? new Date(event.createdAt) : null;
    const createdAtMs = createdAt ? createdAt.getTime() : 0;

    if (createdAtMs < previousStartMs || !createdAtMs) {
      return;
    }

    const isCurrent = createdAtMs >= currentStartMs;
    const targetTotals = isCurrent ? totals : previousTotals;
    const targetRevenue = isCurrent ? revenue : previousRevenue;

    if (isCurrent) {
      eventCounts.set(eventName, Number(eventCounts.get(eventName) || 0) + 1);
      currentEvents.push(event);

      const groupKey = classifyEventGroup(eventName);
      eventGroups[groupKey] += 1;

      const platformKey = normalizePlatform(event.platform || payload.platform);
      const platformEntry = platformMap.get(platformKey) || { platform: platformKey, count: 0, purchaseCoins: 0, topUpCoins: 0 };
      platformEntry.count += 1;
      if (eventName === 'deck_purchased') platformEntry.purchaseCoins += Number(payload.amount || 0);
      if (eventName === 'top_up_session_created') platformEntry.topUpCoins += Number(payload.amount || 0);
      platformMap.set(platformKey, platformEntry);

      const actorRoleKey = normalizeActorRole(event.actorRole);
      actorRoleMap.set(actorRoleKey, Number(actorRoleMap.get(actorRoleKey) || 0) + 1);
    }

    if (eventName === 'auth_sign_in') targetTotals.signIns += 1;
    if (eventName === 'auth_register') targetTotals.registrations += 1;
    if (eventName === 'deck_draft_created') targetTotals.deckDrafts += 1;
    if (eventName === 'deck_listing_updated' && String(payload.saleStatus || '') === 'listed') targetTotals.deckListings += 1;
    if (eventName === 'deck_purchased') {
      targetTotals.purchases += 1;
      targetRevenue.purchaseCoins += Number(payload.amount || 0);
    }
    if (eventName === 'top_up_session_created') {
      targetTotals.topUps += 1;
      targetRevenue.topUpCoins += Number(payload.amount || 0);
    }
    if (eventName === 'withdrawal_requested') {
      targetTotals.withdrawals += 1;
      targetRevenue.withdrawalCoins += Number(payload.amount || 0);
    }

    if (isCurrent && createdAt) {
      const dayKey = createdAt.toISOString().slice(0, 10);
      const dayEntry = dailySeriesMap.get(dayKey);
      if (dayEntry) {
        if (eventName === 'auth_register') dayEntry.registrations += 1;
        if (eventName === 'deck_purchased') {
          dayEntry.purchases += 1;
          dayEntry.purchaseCoins += Number(payload.amount || 0);
        }
        if (eventName === 'top_up_session_created') {
          dayEntry.topUps += 1;
          dayEntry.topUpCoins += Number(payload.amount || 0);
        }
      }
    }
  });

  const topEvents = [...eventCounts.entries()]
    .map(([eventName, count]) => ({ eventName, count }))
    .sort((left, right) => right.count - left.count)
    .slice(0, 6);

  const platformBreakdown = [...platformMap.values()]
    .sort((left, right) => right.count - left.count)
    .slice(0, 6);

  const actorRoleBreakdown = [...actorRoleMap.entries()]
    .map(([actorRole, count]) => ({ actorRole, count }))
    .sort((left, right) => right.count - left.count)
    .slice(0, 6);

  currentEvents.sort((left, right) => {
    const leftTime = left?.createdAt ? new Date(left.createdAt).getTime() : 0;
    const rightTime = right?.createdAt ? new Date(right.createdAt).getTime() : 0;
    return rightTime - leftTime;
  });

  return {
    totals,
    previousTotals,
    revenue,
    previousRevenue,
    topEvents,
    platformBreakdown,
    actorRoleBreakdown,
    eventGroups,
    dailySeries: [...dailySeriesMap.values()],
    currentEvents,
  };
}

module.exports = {
  aggregateAdminMetrics,
};
