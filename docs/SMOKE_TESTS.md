# Smoke Tests

## Account
- Register with email/password.
- Sign out and sign back in.
- Update display name.
- Send password reset email.

## Images
- Upload profile photo under 5 MB.
- Upload deck cover under 5 MB.
- Try a non-image or oversized image and confirm validation blocks it.

## Wallet
- Start a top-up session.
- Submit a payment slip.
- Approve and reject slips from admin.
- Verify user notifications land in Profile.

## Marketplace
- Create a draft deck.
- Add notes.
- Publish a paid deck.
- Purchase the deck from another account.

## Withdrawals
- Submit a withdrawal as a verified seller.
- Approve, reject, and mark paid from admin.
- Verify notification deep links route back to Wallet.

## Admin
- Soft-delete and restore a deck.
- Soft-delete and restore a user.
- Search Ops by target id, actor, and reason.
- Filter Ops by Recovery, Reviews, and Updates.


## Emulator
- Run `npm.cmd run test:emulator` from the repo root.
- This seeds Auth + Firestore emulator data and exercises callable flows for seller review, purchase, withdrawal review, and deck moderation.
- Use this before production deploys when backend business rules change.
