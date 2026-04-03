# Release Checklist

## Before Deploy
- Verify `npx.cmd tsc --noEmit` passes.
- Verify `npm.cmd --prefix backend/functions test` passes.
- Verify `node -c backend/functions/src/index.js` passes.
- Confirm Firebase env values are present in local `.env` and production config.
- Review `git diff --stat` for unrelated changes before release.

## Deploy Order
1. Deploy Firestore rules.
2. Deploy Storage rules if image/upload paths changed.
3. Deploy Functions.
4. Publish the Expo update or rebuild app binaries if native deps changed.

## Function Deploy Set
- `trackAnalyticsEvent`
- `getAdminMetrics`
- `getAdminAuditLogs`
- `reviewSlipSubmission`
- `reviewSellerApplication`
- `reviewWithdrawalRequest`
- `deleteAdminUser`
- `restoreAdminUser`
- `deleteAdminDeck`
- `restoreAdminDeck`
- `cleanupSystemRetention`

## After Deploy
- Sign in with a buyer account.
- Sign in with an admin account.
- Upload a profile photo and a deck cover.
- Confirm notifications appear after an admin review action.
- Confirm Ops search/filter returns expected audit rows.
- Confirm recovery queue restore works for a soft-deleted deck and user.
- Confirm analytics events appear in `analytics_events`.

## Rollback Notes
- If a Functions deploy regresses, redeploy the last known good functions bundle.
- If Firestore rules regress, redeploy the previous ruleset immediately.
- If image uploads fail after native package changes, rebuild the app or revert the dependency bump.
