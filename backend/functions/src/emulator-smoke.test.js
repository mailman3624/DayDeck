const assert = require('node:assert/strict');
const admin = require('firebase-admin');

const projectId = process.env.GCLOUD_PROJECT || 'daydeck-c2ab0';
const functionsBaseUrl = process.env.FUNCTIONS_EMULATOR_BASE_URL || `http://127.0.0.1:5001/${projectId}/us-central1`;
const authBaseUrl = process.env.AUTH_EMULATOR_BASE_URL || 'http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1';
const apiKey = process.env.AUTH_EMULATOR_API_KEY || 'daydeck-emulator';

process.env.GCLOUD_PROJECT = projectId;
process.env.FIRESTORE_EMULATOR_HOST = process.env.FIRESTORE_EMULATOR_HOST || '127.0.0.1:8080';
process.env.FIREBASE_AUTH_EMULATOR_HOST = process.env.FIREBASE_AUTH_EMULATOR_HOST || '127.0.0.1:9099';
process.env.FIREBASE_STORAGE_EMULATOR_HOST = process.env.FIREBASE_STORAGE_EMULATOR_HOST || '127.0.0.1:9199';
process.env.PLATFORM_OWNER_UID = process.env.PLATFORM_OWNER_UID || 'owner-test-uid';

if (!admin.apps.length) {
  admin.initializeApp({ projectId });
}

const db = admin.firestore();

async function signIn(email, password) {
  const response = await fetch(`${authBaseUrl}/accounts:signInWithPassword?key=${apiKey}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password, returnSecureToken: true }),
  });
  const data = await response.json();
  if (!response.ok) {
    throw new Error(data?.error?.message || 'Failed to sign in with auth emulator.');
  }
  return data.idToken;
}

async function callCallable(name, authToken, payload) {
  const response = await fetch(`${functionsBaseUrl}/${name}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${authToken}`,
    },
    body: JSON.stringify({ data: payload }),
  });
  const json = await response.json();
  if (!response.ok || json.error) {
    const message = json?.error?.message || `Callable ${name} failed.`;
    throw new Error(message);
  }
  return json.result;
}

async function ensureUser({ uid, email, password, displayName }) {
  try {
    await admin.auth().getUser(uid);
  } catch {
    await admin.auth().createUser({ uid, email, password, displayName });
  }
}

async function seedUsers() {
  const users = [
    { uid: process.env.PLATFORM_OWNER_UID, email: 'owner@test.local', password: 'Password123!', displayName: 'Owner', role: 'buyer', sellerStatus: 'none' },
    { uid: 'admin-test-uid', email: 'admin@test.local', password: 'Password123!', displayName: 'Admin', role: 'admin', sellerStatus: 'none' },
    { uid: 'seller-test-uid', email: 'seller@test.local', password: 'Password123!', displayName: 'Seller', role: 'buyer', sellerStatus: 'pending' },
    { uid: 'buyer-test-uid', email: 'buyer@test.local', password: 'Password123!', displayName: 'Buyer', role: 'buyer', sellerStatus: 'none' },
  ];

  for (const user of users) {
    await ensureUser(user);
    await db.collection('users').doc(user.uid).set({
      uid: user.uid,
      email: user.email,
      displayName: user.displayName,
      role: user.role,
      sellerStatus: user.sellerStatus,
      isDeleted: false,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    }, { merge: true });
  }

  await db.collection('wallets').doc(process.env.PLATFORM_OWNER_UID).set({
    userId: process.env.PLATFORM_OWNER_UID,
    availableBalance: 0,
    pendingBalance: 0,
    pendingWithdrawalBalance: 0,
    totalEarned: 0,
    totalSpent: 0,
    totalTopUp: 0,
    totalWithdrawn: 0,
    updatedAt: new Date().toISOString(),
  }, { merge: true });

  await db.collection('wallets').doc('seller-test-uid').set({
    userId: 'seller-test-uid',
    availableBalance: 0,
    pendingBalance: 0,
    pendingWithdrawalBalance: 120,
    totalEarned: 0,
    totalSpent: 0,
    totalTopUp: 0,
    totalWithdrawn: 0,
    updatedAt: new Date().toISOString(),
  }, { merge: true });

  await db.collection('wallets').doc('buyer-test-uid').set({
    userId: 'buyer-test-uid',
    availableBalance: 500,
    pendingBalance: 0,
    pendingWithdrawalBalance: 0,
    totalEarned: 0,
    totalSpent: 0,
    totalTopUp: 0,
    totalWithdrawn: 0,
    updatedAt: new Date().toISOString(),
  }, { merge: true });
}

async function seedSellerReviewArtifacts() {
  await db.collection('seller_applications').doc('seller-app-1').set({
    userId: 'seller-test-uid',
    status: 'pending',
    fullName: 'Seller Demo',
    payoutMethod: 'promptpay',
    createdAt: new Date(),
    updatedAt: new Date(),
  }, { merge: true });
}

async function seedDeck() {
  const deckRef = db.collection('decks').doc('deck-test-1');
  await deckRef.set({
    ownerId: 'seller-test-uid',
    title: 'Marketplace Deck',
    description: 'Deck for emulator smoke tests',
    noteType: 'basic',
    visibility: 'public',
    saleStatus: 'listed',
    isPaid: true,
    priceCoins: 100,
    cardCount: 1,
    noteCount: 1,
    createdAt: new Date(),
    updatedAt: new Date(),
  }, { merge: true });
  await deckRef.collection('notes').doc('note-1').set({
    ownerId: 'seller-test-uid',
    noteType: 'basic',
    front: 'Front',
    back: 'Back',
    extra: '',
    generatedCardCount: 1,
    createdAt: new Date(),
    updatedAt: new Date(),
  }, { merge: true });
}

async function seedWithdrawal() {
  await db.collection('wallet_transactions').doc('withdrawal-tx-1').set({
    userId: 'seller-test-uid',
    amount: 120,
    direction: 'out',
    type: 'withdrawal',
    status: 'pending',
    createdAt: new Date(),
    updatedAt: new Date(),
  }, { merge: true });

  await db.collection('withdrawal_requests').doc('withdrawal-1').set({
    userId: 'seller-test-uid',
    amount: 120,
    currency: 'THB',
    payoutMethod: 'promptpay',
    accountName: 'Seller Demo',
    accountNumber: '0812345678',
    bankCode: '',
    status: 'pending',
    transactionId: 'withdrawal-tx-1',
    createdAt: new Date(),
    updatedAt: new Date(),
  }, { merge: true });
}

async function readJsonDoc(collection, id) {
  const snap = await db.collection(collection).doc(id).get();
  return snap.data() || null;
}

async function main() {
  await seedUsers();
  await seedSellerReviewArtifacts();
  await seedDeck();
  await seedWithdrawal();

  const adminToken = await signIn('admin@test.local', 'Password123!');
  const buyerToken = await signIn('buyer@test.local', 'Password123!');

  const sellerReviewResult = await callCallable('reviewSellerApplication', adminToken, {
    applicationId: 'seller-app-1',
    action: 'approve',
    reviewReason: 'Approved after emulator verification.',
  });
  assert.equal(sellerReviewResult.status, 'approved');
  const sellerProfile = await readJsonDoc('users', 'seller-test-uid');
  assert.equal(sellerProfile.role, 'seller');
  assert.equal(sellerProfile.sellerStatus, 'verified');

  const purchaseResult = await callCallable('purchaseDeck', buyerToken, { deckId: 'deck-test-1' });
  assert.equal(purchaseResult.status, 'paid');
  const buyerWallet = await readJsonDoc('wallets', 'buyer-test-uid');
  const sellerWallet = await readJsonDoc('wallets', 'seller-test-uid');
  assert.equal(buyerWallet.availableBalance, 400);
  assert.equal(buyerWallet.totalSpent, 100);
  assert.equal(sellerWallet.availableBalance, 90);
  assert.equal(sellerWallet.totalEarned, 90);

  const withdrawalApproveResult = await callCallable('reviewWithdrawalRequest', adminToken, {
    requestId: 'withdrawal-1',
    action: 'approve',
  });
  assert.equal(withdrawalApproveResult.status, 'approved');

  const withdrawalPaidResult = await callCallable('reviewWithdrawalRequest', adminToken, {
    requestId: 'withdrawal-1',
    action: 'mark_paid',
    receiptUrl: 'https://example.test/receipt.jpg',
  });
  assert.equal(withdrawalPaidResult.status, 'paid');
  const updatedSellerWallet = await readJsonDoc('wallets', 'seller-test-uid');
  assert.equal(updatedSellerWallet.pendingWithdrawalBalance, 0);
  assert.equal(updatedSellerWallet.totalWithdrawn, 120);

  const deleteDeckResult = await callCallable('deleteAdminDeck', adminToken, {
    deckId: 'deck-test-1',
    reason: 'Removed during emulator moderation test.',
  });
  assert.equal(deleteDeckResult.status, 'deleted');
  let deckData = await readJsonDoc('decks', 'deck-test-1');
  assert.equal(deckData.isDeleted, true);

  const restoreDeckResult = await callCallable('restoreAdminDeck', adminToken, {
    deckId: 'deck-test-1',
    reason: 'Restored after emulator moderation test.',
  });
  assert.equal(restoreDeckResult.status, 'restored');
  deckData = await readJsonDoc('decks', 'deck-test-1');
  assert.equal(deckData.isDeleted, false);

  console.log('emulator smoke tests passed');
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
