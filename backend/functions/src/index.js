const admin = require('firebase-admin');
const { onCall, HttpsError } = require('firebase-functions/v2/https');
const { onSchedule } = require('firebase-functions/v2/scheduler');
const { logger } = require('firebase-functions');
const vision = require('@google-cloud/vision');
const { FieldValue, Timestamp } = require('firebase-admin/firestore');
const {
  normalizeModerationReason,
  sanitizeDeckSaleStatus,
  sanitizeDeckVisibility,
  sanitizeSellerStatus,
  sanitizeUserRole,
} = require('./admin-moderation');
const { aggregateAdminMetrics } = require('./admin-metrics');
const { buildRateLimitDocId, evaluateRateLimit } = require('./rate-limit');
const { computePurchaseAmounts } = require('./purchase-flow');
const { evaluateWithdrawalReview } = require('./withdrawal-review');
const { evaluateSellerApplicationReview } = require('./seller-review');
const { createRetentionPolicies } = require('./retention-policy');

admin.initializeApp();

const db = admin.firestore();
const visionClient = new vision.ImageAnnotatorClient();

const PLATFORM_OWNER_UID = process.env.PLATFORM_OWNER_UID || 'EfXLHrGh1ogwfc5Dn8ijgJVIDZB3';
const ADMIN_ROLES = ['admin'];

function isAdminRole(role) {
  return ADMIN_ROLES.includes(String(role || '').trim());
}


async function getAdminActor(auth) {
  if (!auth?.uid) {
    throw new HttpsError('unauthenticated', 'Authentication is required.');
  }

  const actorSnap = await db.collection('users').doc(auth.uid).get();
  const actorData = actorSnap.data() || {};

  if (!actorSnap.exists || !isAdminRole(actorData.role)) {
    throw new HttpsError('permission-denied', 'Admin access is required.');
  }

  return {
    uid: auth.uid,
    role: String(actorData.role || ''),
    email: String(actorData.email || ''),
    displayName: String(actorData.displayName || ''),
  };
}


async function enforceRateLimit({ scope, actorId, limit, windowMs }) {
  const nowMs = Date.now();
  const rateLimitRef = db.collection('_system_rate_limits').doc(buildRateLimitDocId(scope, actorId));

  await db.runTransaction(async (transaction) => {
    const rateLimitSnap = await transaction.get(rateLimitRef);
    const decision = evaluateRateLimit(rateLimitSnap.exists ? rateLimitSnap.data() : null, {
      limit,
      windowMs,
      nowMs,
    });

    if (!decision.allowed) {
      throw new HttpsError('resource-exhausted', `Too many ${scope} actions. Try again in ${Math.ceil(decision.retryAfterMs / 1000)} seconds.`);
    }

    transaction.set(rateLimitRef, {
      scope,
      actorId,
      limit: Math.max(1, Number(limit || 1)),
      windowMs: Math.max(1000, Number(windowMs || 60_000)),
      bucketStartMs: decision.nextState.bucketStartMs,
      count: decision.nextState.count,
      updatedAt: FieldValue.serverTimestamp(),
      expiresAt: Timestamp.fromMillis(decision.nextState.bucketStartMs + Math.max(1000, Number(windowMs || 60_000))),
    }, { merge: true });
  });
}

async function writeAdminAuditLog(entry) {
  try {
    await db.collection('admin_audit_logs').add({
      ...entry,
      createdAt: FieldValue.serverTimestamp(),
    });
  } catch (error) {
    logger.error('Failed to write admin audit log', error);
  }
}

async function writeUserNotification(entry) {
  const userId = String(entry?.userId || '').trim();

  if (!userId) {
    return;
  }

  try {
    await db.collection('users').doc(userId).collection('notifications').add({
      title: String(entry.title || ''),
      body: String(entry.body || ''),
      type: String(entry.type || 'system'),
      targetId: String(entry.targetId || ''),
      targetType: String(entry.targetType || ''),
      action: String(entry.action || ''),
      isRead: false,
      createdAt: FieldValue.serverTimestamp(),
    });
  } catch (error) {
    logger.error('Failed to write user notification', error);
  }
}

exports.trackAnalyticsEvent = onCall({ invoker: 'public' }, async (request) => {
  const auth = request.auth || null;
  const eventName = String(request.data?.eventName || '').trim();
  const payload = request.data?.payload && typeof request.data.payload === 'object' ? request.data.payload : {};

  if (!eventName) {
    throw new HttpsError('invalid-argument', 'eventName is required.');
  }

  let actorRole = '';
  if (auth?.uid) {
    try {
      const actorSnap = await db.collection('users').doc(auth.uid).get();
      actorRole = String(actorSnap.data()?.role || '');
    } catch (error) {
      logger.warn('Failed to resolve analytics actor role', error);
    }
  }

  await db.collection('analytics_events').add({
    eventName,
    payload,
    userId: String(auth?.uid || ''),
    actorRole,
    platform: String(payload.platform || ''),
    createdAt: FieldValue.serverTimestamp(),
  });

  return { status: 'tracked' };
});

async function deleteDocsByQuery(query, batchSize = 100) {
  while (true) {
    const snap = await query.limit(batchSize).get();
    if (snap.empty) break;
    const batch = db.batch();
    snap.docs.forEach((docSnap) => batch.delete(docSnap.ref));
    await batch.commit();
    if (snap.size < batchSize) break;
  }
}

async function deleteDeckDocument(deckRef) {
  await db.recursiveDelete(deckRef);
}
async function deleteDocsBefore({ collection, field, cutoffDate, batchSize = 100 }) {
  let deletedCount = 0;

  while (true) {
    const snap = await db
      .collection(collection)
      .where(field, '<=', Timestamp.fromDate(cutoffDate))
      .limit(batchSize)
      .get();

    if (snap.empty) {
      break;
    }

    const batch = db.batch();
    snap.docs.forEach((docSnap) => batch.delete(docSnap.ref));
    await batch.commit();
    deletedCount += snap.size;

    if (snap.size < batchSize) {
      break;
    }
  }

  return deletedCount;
}

const PLATFORM_FEE_PERCENT = Number(process.env.PLATFORM_FEE_PERCENT || 10);

function walletDefaults(userId) {
  return {
    userId,
    availableBalance: 0,
    pendingBalance: 0,
    pendingWithdrawalBalance: 0,
    totalEarned: 0,
    totalSpent: 0,
    totalTopUp: 0,
    totalWithdrawn: 0,
    updatedAt: FieldValue.serverTimestamp(),
  };
}

function createWalletTransactionData({ userId, amount, direction, type, status, referenceId, providerOrderId, metadata = {} }) {
  return {
    userId,
    amount,
    channel: 'system',
    createdAt: FieldValue.serverTimestamp(),
    currency: 'THB',
    direction,
    providerOrderId,
    referenceId,
    status,
    type,
    updatedAt: FieldValue.serverTimestamp(),
    ...metadata,
  };
}


function thaiDigitsToArabic(value) {
  const thaiDigits = '\u0e50\u0e51\u0e52\u0e53\u0e54\u0e55\u0e56\u0e57\u0e58\u0e59';
  return value.replace(/[\u0E50-\u0E59]/g, (char) => String(thaiDigits.indexOf(char)));
}

function normalizeText(value) {
  return thaiDigitsToArabic(value || '').replace(/\u200b/g, ' ').replace(/\s+/g, ' ').trim();
}

function digitsOnly(value) {
  return thaiDigitsToArabic(value || '').replace(/\D/g, '');
}

function parseAmountCandidates(text) {
  const matches = [...text.matchAll(/\b\d{1,3}(?:,\d{3})*(?:\.\d{2})\b|\b\d+(?:\.\d{2})\b/g)];
  return matches
    .map((match) => Number(match[0].replace(/,/g, '')))
    .filter((amount) => Number.isFinite(amount) && amount > 0);
}

function pickAmount(amounts, expectedAmount) {
  if (!amounts.length) {
    return null;
  }

  const exact = amounts.find((amount) => Math.abs(amount - expectedAmount) < 0.001);
  if (typeof exact === 'number') {
    return exact;
  }

  return amounts[0] ?? null;
}

function extractReference(text) {
  const patterns = [
    /(?:ref|reference|transaction id|trans id)[^\d]{0,20}([a-z0-9-]{6,})/i,
  ];

  for (const pattern of patterns) {
    const match = text.match(pattern);
    if (match?.[1]) {
      return match[1];
    }
  }

  return '';
}

function shouldCheckDuplicateReference(reference) {
  return typeof reference === 'string' && reference.length >= 6;
}

function isBlockingSubmissionStatus(status) {
  return ['uploaded', 'processing', 'pending_review', 'paid', 'matched'].includes(String(status || ''));
}

function extractPaidAt(text) {
  const dateMatch = text.match(/(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{2,4})/);
  const timeMatch = text.match(/(\d{1,2}):(\d{2})(?::(\d{2}))?/);

  if (!dateMatch || !timeMatch) {
    return null;
  }

  let year = Number(dateMatch[3]);
  if (year < 100) {
    year += 2000;
  }
  if (year > 2400) {
    year -= 543;
  }

  const month = Number(dateMatch[2]) - 1;
  const day = Number(dateMatch[1]);
  const hour = Number(timeMatch[1]);
  const minute = Number(timeMatch[2]);
  const second = Number(timeMatch[3] || '0');
  const date = new Date(Date.UTC(year, month, day, hour - 7, minute, second));

  return Number.isNaN(date.getTime()) ? null : date;
}

function matchesRecipient(text, recipientId) {
  const digits = digitsOnly(text);
  const normalizedRecipient = digitsOnly(recipientId);

  if (!normalizedRecipient) {
    return false;
  }

  if (digits.includes(normalizedRecipient)) {
    return true;
  }

  const shortRecipient = normalizedRecipient.slice(-4);
  return shortRecipient.length === 4 && digits.includes(shortRecipient);
}

function inferSellerApplicationUserId(application = {}, applicationId = '') {
  const directUserId = String(application.userId || application.uid || application.ownerId || application.createdBy || '').trim();

  if (directUserId) {
    return directUserId;
  }

  const documentUrl = String(application.idDocumentUrl || application.documentUrl || '');

  if (documentUrl) {
    try {
      const decodedUrl = decodeURIComponent(documentUrl);
      const pathMatch = decodedUrl.match(/seller_applications\/([^/?]+)/);
      const pathUserId = String(pathMatch?.[1] || '').trim();

      if (pathUserId) {
        return pathUserId;
      }
    } catch {
      // Ignore malformed URLs and continue with other fallbacks.
    }
  }

  return '';
}

function buildConfidence({ amountMatched, recipientMatched, paidAt, reference }) {
  let confidence = 0;
  if (amountMatched) confidence += 0.55;
  if (recipientMatched) confidence += 0.3;
  if (paidAt) confidence += 0.1;
  if (reference) confidence += 0.05;
  return Number(confidence.toFixed(2));
}

function looksLikeSlipText(text) {
  const normalized = String(text || '').toLowerCase();
  const slipHints = [
    /promptpay/i,
    /transaction/i,
    /reference/i,
    /receipt/i,
    /transfer/i,
    /successful/i,
    /paid/i,
    /thb/i,
    /บาท/u,
    /เวลา/u,
    /รายการ/u,
    /หมายเลข/u,
    /อ้างอิง/u,
    /ผู้รับ/u,
    /โอน/u,
    /สำเร็จ/u,
  ];

  const hintCount = slipHints.reduce((count, pattern) => count + (pattern.test(normalized) ? 1 : 0), 0);
  return hintCount >= 2;
}

async function runOcrFromStoragePath(imagePath) {
  const bucket = admin.storage().bucket().name;
  const gcsImageUri = 'gs://' + bucket + '/' + imagePath;
  const [result] = await visionClient.textDetection(gcsImageUri);
  const text = normalizeText(result.fullTextAnnotation?.text || result.textAnnotations?.[0]?.description || '');
  return text;
}

async function creditWalletForSlip({ submissionRef, sessionRef, transactionRef, walletRef, submission, ocr }) {
  await db.runTransaction(async (transaction) => {
    const freshSubmission = await transaction.get(submissionRef);
    const freshSession = await transaction.get(sessionRef);
    const freshTransaction = await transaction.get(transactionRef);
    const freshWallet = await transaction.get(walletRef);

    if (!freshSubmission.exists || !freshSession.exists || !freshTransaction.exists) {
      throw new Error('Missing records required for wallet credit.');
    }

    const submissionData = freshSubmission.data();
    const sessionData = freshSession.data();
    const transactionData = freshTransaction.data();
    const walletData = freshWallet.exists ? freshWallet.data() : walletDefaults(submission.userId);

    if (!freshWallet.exists) {
      transaction.set(walletRef, walletDefaults(submission.userId), { merge: true });
    }

    if (sessionData.status === 'paid' && transactionData.status === 'paid') {
      return;
    }

    if (!['pending', 'paid'].includes(String(sessionData.status || '')) || !['pending', 'paid'].includes(String(transactionData.status || ''))) {
      throw new Error('Session or transaction is no longer pending.');
    }

    const currentPending = Number(walletData.pendingBalance || 0);
    const creditedAmount = Number(
      sessionData.requestedAmount || transactionData.amount || submission.requestedAmount || submission.amount || 0
    );

    transaction.update(submissionRef, {
      ocrText: ocr.text,
      ocrAmount: ocr.amount,
      ocrPaidAt: ocr.paidAt ? Timestamp.fromDate(ocr.paidAt) : null,
      ocrReceiver: ocr.recipientText,
      ocrReference: ocr.reference,
      confidence: ocr.confidence,
      status: 'paid',
      rejectionReason: '',
      updatedAt: FieldValue.serverTimestamp(),
    });

    transaction.update(sessionRef, {
      status: 'paid',
      updatedAt: FieldValue.serverTimestamp(),
    });

    transaction.update(transactionRef, {
      status: 'paid',
      updatedAt: FieldValue.serverTimestamp(),
    });

    transaction.update(walletRef, {
      availableBalance: FieldValue.increment(creditedAmount),
      pendingBalance: Math.max(0, currentPending - creditedAmount),
      totalTopUp: FieldValue.increment(creditedAmount),
      updatedAt: FieldValue.serverTimestamp(),
    });
  });
}

async function cleanupExpiredTopUpsForUser(userId) {
  const sessionSnaps = await db.collection('top_up_sessions').where('userId', '==', userId).get();
  const now = Date.now();
  let cleanedCount = 0;

  for (const sessionDoc of sessionSnaps.docs) {
    const session = sessionDoc.data();
    const expiresAt = session.expiresAt?.toDate ? session.expiresAt.toDate() : null;
    const status = String(session.status || '');

    if (!expiresAt || expiresAt.getTime() > now || ['paid', 'expired', 'cancelled', 'failed'].includes(status)) {
      continue;
    }

    const slipSnaps = await db.collection('slip_submissions').where('sessionId', '==', sessionDoc.id).get();
    const hasPendingReview = slipSnaps.docs.some((slipDoc) => String(slipDoc.data().status || '') === 'pending_review');

    if (hasPendingReview) {
      continue;
    }

    const transactionId = String(session.transactionId || '');
    const transactionRef = transactionId ? db.collection('wallet_transactions').doc(transactionId) : null;
    const walletRef = db.collection('wallets').doc(userId);
    const sessionRef = sessionDoc.ref;

    await db.runTransaction(async (transaction) => {
      const freshSession = await transaction.get(sessionRef);
      const freshWallet = await transaction.get(walletRef);
      const freshTransaction = transactionRef ? await transaction.get(transactionRef) : null;

      if (!freshSession.exists || !freshWallet.exists) {
        return;
      }

      const freshSessionData = freshSession.data();
      const freshSessionStatus = String(freshSessionData.status || '');
      if (['paid', 'expired', 'cancelled', 'failed'].includes(freshSessionStatus)) {
        return;
      }

      const amount = Number(
        freshSessionData.requestedAmount ||
        freshSessionData.amount ||
        freshTransaction?.data()?.amount ||
        0
      );
      const currentPending = Number(freshWallet.data().pendingBalance || 0);
      const nextPending = Math.max(0, currentPending - amount);

      transaction.update(walletRef, {
        pendingBalance: nextPending,
        updatedAt: FieldValue.serverTimestamp(),
      });

      transaction.update(sessionRef, {
        status: 'expired',
        updatedAt: FieldValue.serverTimestamp(),
      });

      if (freshTransaction?.exists) {
        const transactionStatus = String(freshTransaction.data().status || '');
        if (!['paid', 'expired', 'cancelled', 'failed'].includes(transactionStatus)) {
          transaction.update(transactionRef, {
            status: 'expired',
            updatedAt: FieldValue.serverTimestamp(),
          });
        }
      }
    });

    for (const slipDoc of slipSnaps.docs) {
      const slipStatus = String(slipDoc.data().status || '');
      if (['paid', 'pending_review', 'rejected', 'expired', 'failed'].includes(slipStatus)) {
        continue;
      }

      await slipDoc.ref.update({
        status: 'expired',
        reviewReason: 'Top-up session expired after 15 minutes.',
        updatedAt: FieldValue.serverTimestamp(),
      });
    }

    cleanedCount += 1;
  }

  return { cleanedCount };
}

async function processSlipSubmissionById(submissionId, authUid) {
  const submissionRef = db.collection('slip_submissions').doc(submissionId);
  const submissionSnap = await submissionRef.get();

  if (!submissionSnap.exists) {
    throw new HttpsError('not-found', 'Slip submission was not found.');
  }

  const submission = submissionSnap.data();

  if (authUid && submission.userId !== authUid) {
    throw new HttpsError('permission-denied', 'You can only process your own slip submissions.');
  }

  const existingSessionSubmissions = await db
    .collection('slip_submissions')
    .where('sessionId', '==', submission.sessionId)
    .get();
  const hasOtherBlockingSubmission = existingSessionSubmissions.docs.some((doc) => {
    if (doc.id === submissionRef.id) {
      return false;
    }

    return isBlockingSubmissionStatus(doc.data().status);
  });

  if (hasOtherBlockingSubmission) {
    await submissionRef.update({
      status: 'rejected',
      reviewReason: 'This top-up session already has a submitted slip under review or already paid.',
      updatedAt: FieldValue.serverTimestamp(),
    });
    return {
      status: 'rejected',
      reviewReason: 'This top-up session already has a submitted slip under review or already paid.',
    };
  }

  if (submission.imageHash) {
    const duplicateImageHash = await db.collection('slip_submissions').where('imageHash', '==', submission.imageHash).get();
    const hasDuplicateImage = duplicateImageHash.docs.some((doc) => {
      if (doc.id === submissionRef.id) {
        return false;
      }

      return isBlockingSubmissionStatus(doc.data().status);
    });

    if (hasDuplicateImage) {
      await submissionRef.update({
        status: 'rejected',
        reviewReason: 'This slip image has already been submitted.',
        updatedAt: FieldValue.serverTimestamp(),
      });
      return { status: 'rejected', reviewReason: 'This slip image has already been submitted.' };
    }
  }

  await submissionRef.update({
    status: 'processing',
    updatedAt: FieldValue.serverTimestamp(),
  });

  const sessionRef = db.collection('top_up_sessions').doc(submission.sessionId);
  const transactionRef = db.collection('wallet_transactions').doc(submission.transactionId);
  const walletRef = db.collection('wallets').doc(submission.userId);
  const sessionSnap = await sessionRef.get();
  const transactionSnap = await transactionRef.get();

  if (!sessionSnap.exists || !transactionSnap.exists) {
    await submissionRef.update({
      status: 'failed',
      reviewReason: 'Linked session or transaction was not found.',
      updatedAt: FieldValue.serverTimestamp(),
    });
    return { status: 'failed', reviewReason: 'Linked session or transaction was not found.' };
  }

  const session = sessionSnap.data();
  const transaction = transactionSnap.data();
  const expectedAmount = Number(submission.amount || session.amount || 0);
  const recipientId = String(session.recipientId || '');

  if (
    submission.status === 'paid' &&
    String(session.status || '') !== 'paid' &&
    String(transaction.status || '') !== 'paid'
  ) {
    await creditWalletForSlip({
      submissionRef,
      sessionRef,
      transactionRef,
      walletRef,
      submission,
      ocr: {
        text: String(submission.ocrText || ''),
        amount: submission.ocrAmount ?? submission.amount ?? expectedAmount,
        paidAt: submission.ocrPaidAt?.toDate ? submission.ocrPaidAt.toDate() : null,
        recipientText: String(submission.ocrReceiver || recipientId),
        reference: String(submission.ocrReference || ''),
        confidence: Number(submission.confidence || 1),
      },
    });

    logger.info('Recovered paid slip wallet credit', {
      submissionId,
      sessionId: submission.sessionId,
      transactionId: submission.transactionId,
      userId: submission.userId,
      creditedAmount: submission.ocrAmount ?? submission.amount ?? expectedAmount,
    });

    return { status: 'paid', reviewReason: '' };
  }

  if (submission.status === 'paid') {
    return { status: 'paid', reviewReason: '' };
  }

  const ocrText = await runOcrFromStoragePath(submission.imagePath);

  if (!ocrText) {
    await submissionRef.update({
      status: 'rejected',
      reviewReason: 'The uploaded image does not contain readable slip text.',
      updatedAt: FieldValue.serverTimestamp(),
    });
    return { status: 'rejected', reviewReason: 'The uploaded image does not contain readable slip text.' };
  }

  if (!looksLikeSlipText(ocrText)) {
    await submissionRef.update({
      ocrText,
      status: 'rejected',
      reviewReason: 'The uploaded image does not look like a bank transfer slip.',
      updatedAt: FieldValue.serverTimestamp(),
    });
    return { status: 'rejected', reviewReason: 'The uploaded image does not look like a bank transfer slip.' };
  }

  const amounts = parseAmountCandidates(ocrText);
  const ocrAmount = pickAmount(amounts, expectedAmount);
  const amountMatched = typeof ocrAmount === 'number' && Math.abs(ocrAmount - expectedAmount) < 0.01;
  const recipientMatched = recipientId ? matchesRecipient(ocrText, recipientId) : false;
  const paidAt = extractPaidAt(ocrText);
  const reference = extractReference(ocrText);
  const confidence = buildConfidence({ amountMatched, recipientMatched, paidAt, reference });

  if (shouldCheckDuplicateReference(reference)) {
    const duplicateRef = await db.collection('slip_submissions').where('ocrReference', '==', reference).get();
    const hasDuplicateReference = duplicateRef.docs.some((doc) => {
      if (doc.id === submissionRef.id) {
        return false;
      }

      const status = String(doc.data().status || '');
      return status === 'paid' || status === 'matched';
    });

    if (hasDuplicateReference) {
      await submissionRef.update({
        ocrText,
        ocrAmount,
        ocrPaidAt: paidAt ? Timestamp.fromDate(paidAt) : null,
        ocrReceiver: recipientMatched ? recipientId : '',
        ocrReference: reference,
        confidence,
        status: 'rejected',
        reviewReason: 'Duplicate transfer reference detected.',
        updatedAt: FieldValue.serverTimestamp(),
      });
      return { status: 'rejected', reviewReason: 'Duplicate transfer reference detected.' };
    }
  }

  if (!amountMatched || !recipientMatched || confidence < 0.85) {
    const reviewReason = !amountMatched
      ? 'Slip amount does not match the requested top-up amount.'
      : !recipientMatched
        ? 'Slip receiver does not match the configured PromptPay recipient.'
        : 'OCR confidence is too low for automatic approval.';

    await submissionRef.update({
      ocrText,
      ocrAmount,
      ocrPaidAt: paidAt ? Timestamp.fromDate(paidAt) : null,
      ocrReceiver: recipientMatched ? recipientId : '',
      ocrReference: reference,
      confidence,
      status: 'pending_review',
      reviewReason,
      updatedAt: FieldValue.serverTimestamp(),
    });
    return { status: 'pending_review', reviewReason };
  }

  await creditWalletForSlip({
    submissionRef,
    sessionRef,
    transactionRef,
    walletRef,
    submission,
    ocr: {
      text: ocrText,
      amount: ocrAmount,
      paidAt,
      recipientText: recipientId,
      reference,
      confidence,
    },
  });

  return { status: 'paid', reviewReason: '' };
}

exports.cleanupExpiredTopUps = onCall({ invoker: 'public' }, async (request) => {
  if (!request.auth) {
    throw new HttpsError('unauthenticated', 'Authentication is required.');
  }

  try {
    return await cleanupExpiredTopUpsForUser(request.auth.uid);
  } catch (error) {
    logger.error('Failed to clean up expired top ups', error);
    throw error;
  }
});

exports.processSlipSubmissionNow = onCall({ invoker: 'public' }, async (request) => {
  if (!request.auth) {
    throw new HttpsError('unauthenticated', 'Authentication is required.');
  }

  const submissionId = String(request.data?.submissionId || '');

  if (!submissionId) {
    throw new HttpsError('invalid-argument', 'submissionId is required.');
  }

  try {
    return await processSlipSubmissionById(submissionId, request.auth.uid);
  } catch (error) {
    logger.error('Failed to process slip submission on demand', error);
    throw error;
  }
});

exports.reviewSlipSubmission = onCall({ invoker: 'public' }, async (request) => {
  const actor = await getAdminActor(request.auth);
  await enforceRateLimit({ scope: 'admin_review_slip', actorId: actor.uid, limit: 30, windowMs: 10 * 60 * 1000 });

  const submissionId = String(request.data?.submissionId || '');
  const action = String(request.data?.action || '');

  if (!submissionId || !['approve', 'reject'].includes(action)) {
    throw new HttpsError('invalid-argument', 'submissionId and valid action are required.');
  }

  const submissionRef = db.collection('slip_submissions').doc(submissionId);
  const submissionSnap = await submissionRef.get();

  if (!submissionSnap.exists) {
    throw new HttpsError('not-found', 'Slip submission was not found.');
  }

  const submission = submissionSnap.data();

  if (action === 'reject') {
    const reviewReason = String(request.data?.reviewReason || 'Rejected by admin.');

    await submissionRef.update({
      status: 'rejected',
      reviewReason,
      reviewedAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    });

    await writeAdminAuditLog({
      actorUid: actor.uid,
      actorRole: actor.role,
      actorEmail: actor.email,
      actorDisplayName: actor.displayName,
      action: 'slip_submission.reviewed',
      targetType: 'slip_submission',
      targetId: submissionId,
      targetUserId: String(submission.userId || ''),
      before: { status: String(submission.status || 'pending_review') },
      after: { status: 'rejected' },
      reason: reviewReason,
    });

    await writeUserNotification({
      userId: String(submission.userId || ''),
      type: 'billing',
      action: 'slip_submission.reviewed',
      targetType: 'slip_submission',
      targetId: submissionId,
      title: 'Top-up slip rejected',
      body: reviewReason || 'Your payment slip was rejected by admin review.',
    });

    return { status: 'rejected' };
  }

  const linkedUserSnap = await db.collection('users').doc(submission.userId).get();

  if (!linkedUserSnap.exists) {
    throw new HttpsError(
      'failed-precondition',
      'Cannot approve this slip because the linked user record no longer exists. Reject it instead.'
    );
  }

  const sessionRef = db.collection('top_up_sessions').doc(submission.sessionId);
  const transactionRef = db.collection('wallet_transactions').doc(submission.transactionId);
  const walletRef = db.collection('wallets').doc(submission.userId);
  const [sessionSnap, transactionSnap] = await Promise.all([sessionRef.get(), transactionRef.get()]);

  if (!sessionSnap.exists) {
    throw new HttpsError('failed-precondition', 'Linked top-up session was not found.');
  }

  if (!transactionSnap.exists) {
    throw new HttpsError('failed-precondition', 'Linked wallet transaction was not found.');
  }

  await creditWalletForSlip({
    submissionRef,
    sessionRef,
    transactionRef,
    walletRef,
    submission,
    ocr: {
      text: String(submission.ocrText || ''),
      amount: submission.ocrAmount ?? submission.amount,
      paidAt: submission.ocrPaidAt?.toDate ? submission.ocrPaidAt.toDate() : null,
      recipientText: String(submission.ocrReceiver || ''),
      reference: String(submission.ocrReference || ''),
      confidence: Number(submission.confidence || 1),
    },
  });

  await submissionRef.update({
    reviewedAt: FieldValue.serverTimestamp(),
    reviewReason: '',
    updatedAt: FieldValue.serverTimestamp(),
  });

  await writeAdminAuditLog({
    actorUid: actor.uid,
    actorRole: actor.role,
    actorEmail: actor.email,
    actorDisplayName: actor.displayName,
    action: 'slip_submission.reviewed',
    targetType: 'slip_submission',
    targetId: submissionId,
    targetUserId: String(submission.userId || ''),
    before: { status: String(submission.status || 'pending_review') },
    after: { status: 'paid' },
  });

  await writeUserNotification({
    userId: String(submission.userId || ''),
    type: 'billing',
    action: 'slip_submission.reviewed',
    targetType: 'slip_submission',
    targetId: submissionId,
    title: 'Top-up approved',
    body: `Your top-up for ${Number(submission.amount || 0)} THB was approved and credited to your wallet.`,
  });

  return { status: 'paid' };
});


exports.reviewSellerApplication = onCall({ invoker: 'public' }, async (request) => {
  const actor = await getAdminActor(request.auth);
  await enforceRateLimit({ scope: 'admin_review_seller', actorId: actor.uid, limit: 20, windowMs: 10 * 60 * 1000 });

  const applicationId = String(request.data?.applicationId || '');
  const action = String(request.data?.action || '');
  const reviewReason = String(request.data?.reviewReason || request.data?.rejectionReason || '').trim();

  if (!applicationId || !['approve', 'reject'].includes(action)) {
    throw new HttpsError('invalid-argument', 'applicationId and valid action are required.');
  }

  const applicationRef = db.collection('seller_applications').doc(applicationId);
  const applicationSnap = await applicationRef.get();

  if (!applicationSnap.exists) {
    throw new HttpsError('not-found', 'Seller application was not found.');
  }

  const application = applicationSnap.data() || {};
  const resolvedUserId = inferSellerApplicationUserId(application, applicationSnap.id);

  if (!resolvedUserId) {
    throw new HttpsError('failed-precondition', 'Seller application does not have a resolvable userId.');
  }

  const userRef = db.collection('users').doc(resolvedUserId);
  const previousApplicationStatus = String(application.status || 'pending');
  let previousUserRole = '';
  let previousSellerStatus = '';

  await db.runTransaction(async (transaction) => {
    const freshApplication = await transaction.get(applicationRef);

    if (!freshApplication.exists) {
      throw new HttpsError('not-found', 'Seller application was not found.');
    }

    const applicationData = freshApplication.data() || {};
    const freshUser = await transaction.get(userRef);
    const userData = freshUser.exists ? (freshUser.data() || {}) : {};

    if (freshUser.exists) {
      previousUserRole = String(userData.role || 'buyer');
      previousSellerStatus = String(userData.sellerStatus || 'none');
    }

    let reviewPlan;
    try {
      reviewPlan = evaluateSellerApplicationReview({
        action,
        userExists: freshUser.exists,
        userRole: String(userData.role || 'buyer'),
      });
    } catch (error) {
      throw new HttpsError('failed-precondition', error.message);
    }

    transaction.update(applicationRef, {
      userId: String(applicationData.userId || '').trim() || resolvedUserId,
      status: reviewPlan.applicationStatus,
      rejectionReason: action === 'reject' ? reviewReason || 'Rejected by admin.' : '',
      orphanedUser: reviewPlan.orphanedUser,
      reviewedBy: request.auth.uid,
      reviewedAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    });

    if (!freshUser.exists) {
      return;
    }

    const userPatch = {
      sellerStatus: reviewPlan.userPatch?.sellerStatus,
      updatedAt: new Date().toISOString(),
    };

    if (reviewPlan.userPatch?.role) {
      userPatch.role = reviewPlan.userPatch.role;
    }

    transaction.set(userRef, userPatch, { merge: true });
  });

  await writeAdminAuditLog({
    actorUid: actor.uid,
    actorRole: actor.role,
    actorEmail: actor.email,
    actorDisplayName: actor.displayName,
    action: 'seller_application.reviewed',
    targetType: 'seller_application',
    targetId: applicationId,
    targetUserId: resolvedUserId,
    before: { applicationStatus: previousApplicationStatus, role: previousUserRole, sellerStatus: previousSellerStatus },
    after: {
      applicationStatus: action === 'approve' ? 'approved' : 'rejected',
      role: previousUserRole ? (!isAdminRole(previousUserRole) ? (action === 'approve' ? 'seller' : 'buyer') : previousUserRole) : null,
      sellerStatus: action === 'approve' ? 'verified' : 'rejected',
    },
    reason: reviewReason || '',
  });

  await writeUserNotification({
    userId: resolvedUserId,
    type: 'seller_application',
    action: 'seller_application.reviewed',
    targetType: 'seller_application',
    targetId: applicationId,
    title: action === 'approve' ? 'Seller application approved' : 'Seller application needs changes',
    body: action === 'approve' ? 'Your seller profile is now verified and ready to publish paid decks.' : reviewReason || 'Your seller application was rejected by admin review.',
  });

  return { status: action === 'approve' ? 'approved' : 'rejected' };
});


exports.getAdminMetrics = onCall({ invoker: 'public' }, async (request) => {
  await getAdminActor(request.auth);

  const periodDays = Math.min(30, Math.max(1, Number(request.data?.periodDays || 7)));
  const eventsLimit = Math.min(300, Math.max(20, Number(request.data?.eventsLimit || 120)));
  const now = new Date();
  const previousStartDate = new Date(now.getTime() - periodDays * 2 * 24 * 60 * 60 * 1000);
  const eventsSnap = await db
    .collection('analytics_events')
    .where('createdAt', '>=', Timestamp.fromDate(previousStartDate))
    .get();

  const normalizedEvents = eventsSnap.docs.map((docSnap) => {
    const data = docSnap.data() || {};
    const payload = data.payload && typeof data.payload === 'object' ? data.payload : {};
    const createdAtDate = data.createdAt?.toDate ? data.createdAt.toDate() : null;
    return {
      id: docSnap.id,
      eventName: String(data.eventName || ''),
      userId: String(data.userId || ''),
      actorRole: String(data.actorRole || ''),
      platform: String(data.platform || payload.platform || ''),
      payload,
      createdAt: createdAtDate ? createdAtDate.toISOString() : null,
    };
  });

  const aggregated = aggregateAdminMetrics(normalizedEvents, periodDays, now);

  return {
    periodDays,
    totals: aggregated.totals,
    previousTotals: aggregated.previousTotals,
    revenue: aggregated.revenue,
    previousRevenue: aggregated.previousRevenue,
    topEvents: aggregated.topEvents,
    platformBreakdown: aggregated.platformBreakdown,
    actorRoleBreakdown: aggregated.actorRoleBreakdown,
    eventGroups: aggregated.eventGroups,
    dailySeries: aggregated.dailySeries,
    events: aggregated.currentEvents.slice(0, eventsLimit),
  };
});

exports.getAdminDashboard = onCall({ invoker: 'public' }, async (request) => {
  await getAdminActor(request.auth);

  const [
    sellerPendingSnap,
    slipPendingSnap,
    withdrawalPendingSnap,
    adminUsersSnap,
    suspendedUsersSnap,
    rejectedUsersSnap,
  ] = await Promise.all([
    db.collection('seller_applications').where('status', '==', 'pending').get(),
    db.collection('slip_submissions').where('status', '==', 'pending_review').get(),
    db.collection('withdrawal_requests').where('status', '==', 'pending').get(),
    db.collection('users').where('role', '==', 'admin').get(),
    db.collection('users').where('sellerStatus', '==', 'suspended').get(),
    db.collection('users').where('sellerStatus', '==', 'rejected').get(),
  ]);

  const pendingSlipDocs = slipPendingSnap.docs;
  const pendingSlipUserIds = [...new Set(pendingSlipDocs
    .map((docSnap) => String((docSnap.data() || {}).userId || '').trim())
    .filter(Boolean))];

  let actionableSlipCount = pendingSlipDocs.length;

  if (pendingSlipUserIds.length) {
    const existingUsers = new Set();

    for (let offset = 0; offset < pendingSlipUserIds.length; offset += 250) {
      const batch = pendingSlipUserIds.slice(offset, offset + 250);
      const userRefs = batch.map((uid) => db.collection('users').doc(uid));
      const userSnaps = await db.getAll(...userRefs);

      userSnaps.forEach((snap, index) => {
        if (snap.exists) {
          existingUsers.add(batch[index]);
        }
      });
    }

    actionableSlipCount = pendingSlipDocs.filter((docSnap) => {
      const userId = String((docSnap.data() || {}).userId || '').trim();
      return userId && existingUsers.has(userId);
    }).length;
  } else if (pendingSlipDocs.length) {
    actionableSlipCount = 0;
  }

  const latestSellerApplications = sellerPendingSnap.docs
    .map((docSnap) => {
      const data = docSnap.data() || {};
      const submittedAtDate = data.submittedAt?.toDate ? data.submittedAt.toDate() : null;

      return {
        id: docSnap.id,
        userId: String(data.userId || ''),
        fullName: String(data.fullName || ''),
        status: String(data.status || 'pending'),
        payoutMethod: String(data.payoutMethod || 'promptpay'),
        idDocumentUrl: String(data.idDocumentUrl || ''),
        submittedAt: submittedAtDate ? submittedAtDate.toISOString() : null,
        _sortTime: submittedAtDate?.getTime?.() ?? 0,
      };
    })
    .sort((left, right) => right._sortTime - left._sortTime)
    .slice(0, 5)
    .map(({ _sortTime, ...application }) => application);

  return {
    counts: {
      pendingSellerReviews: sellerPendingSnap.size,
      pendingSlipReviews: actionableSlipCount,
      pendingWithdrawalReviews: withdrawalPendingSnap.size,
      flaggedUsers: suspendedUsersSnap.size + rejectedUsersSnap.size,
      adminUsers: adminUsersSnap.size,
      openReviews: sellerPendingSnap.size + actionableSlipCount + withdrawalPendingSnap.size,
    },
    latestSellerApplications,
  };
});

exports.getAdminSlipSubmissions = onCall({ invoker: 'public' }, async (request) => {
  await getAdminActor(request.auth);

  const submissionsSnap = await db.collection('slip_submissions').where('status', '==', 'pending_review').get();

  const submissions = submissionsSnap.docs
    .map((docSnap) => {
      const data = docSnap.data() || {};
      const createdAtDate = data.createdAt?.toDate ? data.createdAt.toDate() : null;
      const updatedAtDate = data.updatedAt?.toDate ? data.updatedAt.toDate() : null;
      const reviewedAtDate = data.reviewedAt?.toDate ? data.reviewedAt.toDate() : null;
      const paidAtDate = data.ocrPaidAt?.toDate ? data.ocrPaidAt.toDate() : null;

      return {
        id: docSnap.id,
        userId: String(data.userId || ''),
        sessionId: String(data.sessionId || ''),
        transactionId: String(data.transactionId || ''),
        fileName: String(data.fileName || ''),
        contentType: String(data.contentType || ''),
        imageUrl: String(data.imageUrl || ''),
        amount: Number(data.amount || 0),
        ocrAmount: data.ocrAmount == null ? null : Number(data.ocrAmount || 0),
        ocrReference: String(data.ocrReference || ''),
        ocrReceiver: String(data.ocrReceiver || ''),
        confidence: Number(data.confidence || 0),
        status: String(data.status || 'pending_review'),
        reviewReason: String(data.reviewReason || ''),
        createdAt: createdAtDate ? createdAtDate.toISOString() : null,
        updatedAt: updatedAtDate ? updatedAtDate.toISOString() : null,
      deletedAt: data.deletedAt?.toDate ? data.deletedAt.toDate().toISOString() : null,
        reviewedAt: reviewedAtDate ? reviewedAtDate.toISOString() : null,
        paidAt: paidAtDate ? paidAtDate.toISOString() : null,
        _sortTime: createdAtDate?.getTime?.() ?? updatedAtDate?.getTime?.() ?? 0,
      };
    })
    .sort((left, right) => right._sortTime - left._sortTime)
    .slice(0, 30)
    .map(({ _sortTime, ...submission }) => submission);

  return { submissions };
});

exports.getAdminUsers = onCall({ invoker: 'public' }, async (request) => {
  await getAdminActor(request.auth);

  const queryText = String(request.data?.query || '').trim();
  const role = String(request.data?.role || '').trim();
  const sellerStatus = String(request.data?.sellerStatus || '').trim();
  const limitCount = Math.min(100, Math.max(1, Number(request.data?.limit || 50)));

  if (queryText && !queryText.includes('@') && queryText.length >= 16) {
    const userSnap = await db.collection('users').doc(queryText).get();

    if (!userSnap.exists) {
      return { users: [] };
    }

    const userData = userSnap.data() || {};
    return {
      users: [
        {
          uid: userSnap.id,
          email: String(userData.email || ''),
          displayName: String(userData.displayName || ''),
          role: String(userData.role || 'buyer'),
          sellerStatus: String(userData.sellerStatus || 'none'),
          createdAt: String(userData.createdAt || ''),
          updatedAt: String(userData.updatedAt || ''),
          deletedAt: userData.deletedAt?.toDate ? userData.deletedAt.toDate().toISOString() : String(userData.deletedAt || ''),
        },
      ],
    };
  }

  let usersQuery = db.collection('users');

  if (role && ['buyer', 'seller', 'admin'].includes(role)) {
    usersQuery = usersQuery.where('role', '==', role);
  }

  if (sellerStatus && ['none', 'pending', 'verified', 'rejected', 'suspended'].includes(sellerStatus)) {
    usersQuery = usersQuery.where('sellerStatus', '==', sellerStatus);
  }

  if (queryText && queryText.includes('@')) {
    const emailSnap = await usersQuery.where('email', '==', queryText).limit(limitCount).get();
    const emailUsers = emailSnap.docs
      .filter((docSnap) => !Boolean((docSnap.data() || {}).isDeleted))
      .map((docSnap) => {
      const data = docSnap.data() || {};
      return {
        uid: docSnap.id,
        email: String(data.email || ''),
        displayName: String(data.displayName || ''),
        role: String(data.role || 'buyer'),
        sellerStatus: String(data.sellerStatus || 'none'),
        createdAt: String(data.createdAt || ''),
        updatedAt: String(data.updatedAt || ''),
        deletedAt: data.deletedAt?.toDate ? data.deletedAt.toDate().toISOString() : String(data.deletedAt || ''),
      };
    });

    return { users: emailUsers };
  }

  const usersSnap = await usersQuery.orderBy('updatedAt', 'desc').limit(limitCount).get();
  const users = usersSnap.docs
    .filter((docSnap) => !Boolean((docSnap.data() || {}).isDeleted))
    .map((docSnap) => {
    const data = docSnap.data() || {};
    return {
      uid: docSnap.id,
      email: String(data.email || ''),
      displayName: String(data.displayName || ''),
      role: String(data.role || 'buyer'),
      sellerStatus: String(data.sellerStatus || 'none'),
      createdAt: String(data.createdAt || ''),
      updatedAt: String(data.updatedAt || ''),
      deletedAt: data.deletedAt?.toDate ? data.deletedAt.toDate().toISOString() : String(data.deletedAt || ''),
    };
  });

  return { users };
});

exports.updateAdminUser = onCall({ invoker: 'public' }, async (request) => {
  const actor = await getAdminActor(request.auth);
  await enforceRateLimit({ scope: 'admin_update_user', actorId: actor.uid, limit: 40, windowMs: 10 * 60 * 1000 });

  const userId = String(request.data?.userId || '').trim();
  const sellerStatus = String(request.data?.sellerStatus || '').trim();

  if (!userId) {
    throw new HttpsError('invalid-argument', 'userId is required.');
  }

  if (userId === request.auth.uid) {
    throw new HttpsError('failed-precondition', 'You cannot modify your own seller status.');
  }

  if (userId === PLATFORM_OWNER_UID) {
    throw new HttpsError('failed-precondition', 'Platform owner account cannot be modified.');
  }

  if (!sellerStatus) {
    throw new HttpsError('invalid-argument', 'sellerStatus is required.');
  }

  if (!['none', 'pending', 'verified', 'rejected', 'suspended'].includes(sellerStatus)) {
    throw new HttpsError('invalid-argument', 'sellerStatus is invalid.');
  }

  const userRef = db.collection('users').doc(userId);
  const userSnap = await userRef.get();

  if (!userSnap.exists) {
    throw new HttpsError('not-found', 'User record was not found.');
  }

  const currentUserData = userSnap.data() || {};
  const previousSellerStatus = String(currentUserData.sellerStatus || 'none');

  await userRef.set(
    {
      sellerStatus,
      updatedAt: new Date().toISOString(),
    },
    { merge: true }
  );

  await writeAdminAuditLog({
    actorUid: actor.uid,
    actorRole: actor.role,
    actorEmail: actor.email,
    actorDisplayName: actor.displayName,
    action: 'user.seller_status_updated',
    targetType: 'user',
    targetId: userId,
    targetUserId: userId,
    before: { sellerStatus: previousSellerStatus },
    after: { sellerStatus },
  });

  return { status: 'updated' };
});


exports.deleteAdminUser = onCall({ invoker: 'public' }, async (request) => {
  const actor = await getAdminActor(request.auth);
  await enforceRateLimit({ scope: 'admin_destructive_user', actorId: actor.uid, limit: 10, windowMs: 10 * 60 * 1000 });
  const userId = String(request.data?.userId || '').trim();
  let reason = String(request.data?.reason || '').trim();
  if (!userId) throw new HttpsError('invalid-argument', 'userId is required.');
  try {
    reason = normalizeModerationReason(reason, 'reason');
  } catch (error) {
    throw new HttpsError('invalid-argument', error.message);
  }
  if (userId === request.auth.uid) throw new HttpsError('failed-precondition', 'You cannot delete your own account from the admin console.');
  if (userId === PLATFORM_OWNER_UID) throw new HttpsError('failed-precondition', 'Platform owner account cannot be deleted.');
  const userRef = db.collection('users').doc(userId);
  const userSnap = await userRef.get();
  if (!userSnap.exists) throw new HttpsError('not-found', 'User record was not found.');
  const userData = userSnap.data() || {};
  const previousRole = sanitizeUserRole(userData.role, 'buyer');
  const previousSellerStatus = sanitizeSellerStatus(userData.sellerStatus, 'none');
  const ownedDecksSnap = await db.collection('decks').where('ownerId', '==', userId).get();
  if (!ownedDecksSnap.empty) {
    const batch = db.batch();
    ownedDecksSnap.docs.forEach((deckDoc) => {
      const deckData = deckDoc.data() || {};
      batch.set(deckDoc.ref, {
        isDeleted: true,
        deletedAt: FieldValue.serverTimestamp(),
        deletedBy: actor.uid,
        deletedByAction: 'user.soft_deleted',
        deletionReason: reason,
        moderationSnapshot: {
          visibility: sanitizeDeckVisibility(deckData.visibility, 'private'),
          saleStatus: sanitizeDeckSaleStatus(deckData.saleStatus, 'draft'),
        },
        visibility: 'private',
        saleStatus: 'paused',
        updatedAt: FieldValue.serverTimestamp(),
      }, { merge: true });
    });
    await batch.commit();
  }
  await userRef.set({
    isDeleted: true,
    deletedAt: FieldValue.serverTimestamp(),
    deletedBy: actor.uid,
    deletedByAction: 'user.soft_deleted',
    deletionReason: reason,
    moderationSnapshot: {
      role: previousRole,
      sellerStatus: previousSellerStatus,
    },
    role: 'buyer',
    sellerStatus: 'suspended',
    updatedAt: new Date().toISOString(),
  }, { merge: true });
  try { await admin.auth().updateUser(userId, { disabled: true }); } catch (error) { logger.error('Failed to disable deleted user auth', error); }
  await writeAdminAuditLog({ actorUid: actor.uid, actorRole: actor.role, actorEmail: actor.email, actorDisplayName: actor.displayName, action: 'user.soft_deleted', targetType: 'user', targetId: userId, targetUserId: userId, before: { role: previousRole, sellerStatus: previousSellerStatus, ownedDeckCount: ownedDecksSnap.size }, after: { isDeleted: true }, reason });
  await writeUserNotification({ userId, type: 'account', action: 'user.soft_deleted', targetType: 'user', targetId: userId, title: 'Account access removed', body: reason });
  return { status: 'deleted' };
});


exports.restoreAdminUser = onCall({ invoker: 'public' }, async (request) => {
  const actor = await getAdminActor(request.auth);
  await enforceRateLimit({ scope: 'admin_destructive_user', actorId: actor.uid, limit: 10, windowMs: 10 * 60 * 1000 });
  const userId = String(request.data?.userId || '').trim();
  let reason = String(request.data?.reason || '').trim();
  if (!userId) throw new HttpsError('invalid-argument', 'userId is required.');
  try {
    reason = normalizeModerationReason(reason, 'reason');
  } catch (error) {
    throw new HttpsError('invalid-argument', error.message);
  }
  const userRef = db.collection('users').doc(userId);
  const userSnap = await userRef.get();
  if (!userSnap.exists) throw new HttpsError('not-found', 'User record was not found.');
  const userData = userSnap.data() || {};
  if (!Boolean(userData.isDeleted)) throw new HttpsError('failed-precondition', 'User is not deleted.');
  const snapshot = userData.moderationSnapshot && typeof userData.moderationSnapshot === 'object' ? userData.moderationSnapshot : {};
  const restoredRole = sanitizeUserRole(snapshot.role, sanitizeUserRole(userData.role, 'buyer'));
  const restoredSellerStatus = sanitizeSellerStatus(snapshot.sellerStatus, 'none');
  const ownedDeletedDecksSnap = await db.collection('decks').where('ownerId', '==', userId).where('deletedByAction', '==', 'user.soft_deleted').get();
  if (!ownedDeletedDecksSnap.empty) {
    const batch = db.batch();
    ownedDeletedDecksSnap.docs.forEach((deckDoc) => {
      const deckData = deckDoc.data() || {};
      const deckSnapshot = deckData.moderationSnapshot && typeof deckData.moderationSnapshot === 'object' ? deckData.moderationSnapshot : {};
      batch.set(deckDoc.ref, {
        isDeleted: false,
        deletedAt: FieldValue.delete(),
        deletedBy: FieldValue.delete(),
        deletedByAction: FieldValue.delete(),
        deletionReason: FieldValue.delete(),
        moderationSnapshot: FieldValue.delete(),
        visibility: sanitizeDeckVisibility(deckSnapshot.visibility, 'private'),
        saleStatus: sanitizeDeckSaleStatus(deckSnapshot.saleStatus, 'draft'),
        updatedAt: FieldValue.serverTimestamp(),
      }, { merge: true });
    });
    await batch.commit();
  }
  await userRef.set({
    isDeleted: false,
    deletedAt: FieldValue.delete(),
    deletedBy: FieldValue.delete(),
    deletedByAction: FieldValue.delete(),
    deletionReason: FieldValue.delete(),
    moderationSnapshot: FieldValue.delete(),
    role: restoredRole,
    sellerStatus: restoredSellerStatus,
    updatedAt: new Date().toISOString(),
  }, { merge: true });
  try { await admin.auth().updateUser(userId, { disabled: false }); } catch (error) { logger.error('Failed to re-enable restored user auth', error); }
  await writeAdminAuditLog({ actorUid: actor.uid, actorRole: actor.role, actorEmail: actor.email, actorDisplayName: actor.displayName, action: 'user.restored', targetType: 'user', targetId: userId, targetUserId: userId, before: { isDeleted: true }, after: { role: restoredRole, sellerStatus: restoredSellerStatus, restoredDeckCount: ownedDeletedDecksSnap.size }, reason });
  await writeUserNotification({ userId, type: 'account', action: 'user.restored', targetType: 'user', targetId: userId, title: 'Account restored', body: reason });
  return { status: 'restored' };
});

exports.deleteAdminDeck = onCall({ invoker: 'public' }, async (request) => {
  const actor = await getAdminActor(request.auth);
  await enforceRateLimit({ scope: 'admin_destructive_deck', actorId: actor.uid, limit: 12, windowMs: 10 * 60 * 1000 });
  const deckId = String(request.data?.deckId || '').trim();
  let reason = String(request.data?.reason || '').trim();
  if (!deckId) throw new HttpsError('invalid-argument', 'deckId is required.');
  try {
    reason = normalizeModerationReason(reason, 'reason');
  } catch (error) {
    throw new HttpsError('invalid-argument', error.message);
  }
  const deckRef = db.collection('decks').doc(deckId);
  const deckSnap = await deckRef.get();
  if (!deckSnap.exists) throw new HttpsError('not-found', 'Deck was not found.');
  const deckData = deckSnap.data() || {};
  const previousVisibility = sanitizeDeckVisibility(deckData.visibility, 'private');
  const previousSaleStatus = sanitizeDeckSaleStatus(deckData.saleStatus, 'draft');
  await deckRef.set({
    isDeleted: true,
    deletedAt: FieldValue.serverTimestamp(),
    deletedBy: actor.uid,
    deletedByAction: 'deck.soft_deleted',
    deletionReason: reason,
    moderationSnapshot: {
      visibility: previousVisibility,
      saleStatus: previousSaleStatus,
    },
    visibility: 'private',
    saleStatus: 'paused',
    updatedAt: FieldValue.serverTimestamp(),
  }, { merge: true });
  await writeAdminAuditLog({ actorUid: actor.uid, actorRole: actor.role, actorEmail: actor.email, actorDisplayName: actor.displayName, action: 'deck.soft_deleted', targetType: 'deck', targetId: deckId, targetUserId: String(deckData.ownerId || ''), before: { ownerId: String(deckData.ownerId || ''), title: String(deckData.title || ''), visibility: previousVisibility, saleStatus: previousSaleStatus }, after: { isDeleted: true }, reason });
  await writeUserNotification({ userId: String(deckData.ownerId || ''), type: 'deck', action: 'deck.soft_deleted', targetType: 'deck', targetId: deckId, title: 'Deck removed from marketplace', body: reason });
  return { status: 'deleted' };
});


exports.restoreAdminDeck = onCall({ invoker: 'public' }, async (request) => {
  const actor = await getAdminActor(request.auth);
  await enforceRateLimit({ scope: 'admin_destructive_deck', actorId: actor.uid, limit: 12, windowMs: 10 * 60 * 1000 });
  const deckId = String(request.data?.deckId || '').trim();
  let reason = String(request.data?.reason || '').trim();
  if (!deckId) throw new HttpsError('invalid-argument', 'deckId is required.');
  try {
    reason = normalizeModerationReason(reason, 'reason');
  } catch (error) {
    throw new HttpsError('invalid-argument', error.message);
  }
  const deckRef = db.collection('decks').doc(deckId);
  const deckSnap = await deckRef.get();
  if (!deckSnap.exists) throw new HttpsError('not-found', 'Deck was not found.');
  const deckData = deckSnap.data() || {};
  if (!Boolean(deckData.isDeleted)) throw new HttpsError('failed-precondition', 'Deck is not deleted.');
  const snapshot = deckData.moderationSnapshot && typeof deckData.moderationSnapshot === 'object' ? deckData.moderationSnapshot : {};
  const restoredVisibility = sanitizeDeckVisibility(snapshot.visibility, 'private');
  const restoredSaleStatus = sanitizeDeckSaleStatus(snapshot.saleStatus, 'draft');
  await deckRef.set({
    isDeleted: false,
    deletedAt: FieldValue.delete(),
    deletedBy: FieldValue.delete(),
    deletedByAction: FieldValue.delete(),
    deletionReason: FieldValue.delete(),
    moderationSnapshot: FieldValue.delete(),
    visibility: restoredVisibility,
    saleStatus: restoredSaleStatus,
    updatedAt: FieldValue.serverTimestamp(),
  }, { merge: true });
  await writeAdminAuditLog({ actorUid: actor.uid, actorRole: actor.role, actorEmail: actor.email, actorDisplayName: actor.displayName, action: 'deck.restored', targetType: 'deck', targetId: deckId, targetUserId: String(deckData.ownerId || ''), before: { isDeleted: true }, after: { visibility: restoredVisibility, saleStatus: restoredSaleStatus }, reason });
  await writeUserNotification({ userId: String(deckData.ownerId || ''), type: 'deck', action: 'deck.restored', targetType: 'deck', targetId: deckId, title: 'Deck restored', body: reason });
  return { status: 'restored' };
});

exports.getAdminDecks = onCall({ invoker: 'public' }, async (request) => {
  await getAdminActor(request.auth);

  const deckId = String(request.data?.deckId || '').trim();
  const ownerId = String(request.data?.ownerId || '').trim();
  const limitCount = Math.min(100, Math.max(1, Number(request.data?.limit || 50)));

  if (deckId) {
    const deckSnap = await db.collection('decks').doc(deckId).get();

    if (!deckSnap.exists) {
      return { decks: [] };
    }

    const data = deckSnap.data() || {};
    const createdAtDate = data.createdAt?.toDate ? data.createdAt.toDate() : null;
    const updatedAtDate = data.updatedAt?.toDate ? data.updatedAt.toDate() : null;
    const publishedAtDate = data.publishedAt?.toDate ? data.publishedAt.toDate() : null;

    return {
      decks: [
        {
          id: deckSnap.id,
          ownerId: String(data.ownerId || ''),
          title: String(data.title || ''),
          description: String(data.description || ''),
          noteType: String(data.noteType || 'basic'),
          visibility: String(data.visibility || 'private'),
          saleStatus: String(data.saleStatus || 'draft'),
          isPaid: Boolean(data.isPaid),
          priceCoins: Number(data.priceCoins || 0),
          cardCount: Number(data.cardCount || 0),
          noteCount: Number(data.noteCount || 0),
          publishedAt: publishedAtDate ? publishedAtDate.toISOString() : null,
          createdAt: createdAtDate ? createdAtDate.toISOString() : null,
          updatedAt: updatedAtDate ? updatedAtDate.toISOString() : null,
          deletedAt: data.deletedAt?.toDate ? data.deletedAt.toDate().toISOString() : null,
        },
      ],
    };
  }

  let decksQuery = db.collection('decks');

  if (ownerId) {
    decksQuery = decksQuery.where('ownerId', '==', ownerId);
  }

  const decksSnap = await decksQuery.orderBy('updatedAt', 'desc').limit(limitCount).get();

  const decks = decksSnap.docs
    .filter((docSnap) => !Boolean((docSnap.data() || {}).isDeleted))
    .map((docSnap) => {
    const data = docSnap.data() || {};
    const createdAtDate = data.createdAt?.toDate ? data.createdAt.toDate() : null;
    const updatedAtDate = data.updatedAt?.toDate ? data.updatedAt.toDate() : null;
    const publishedAtDate = data.publishedAt?.toDate ? data.publishedAt.toDate() : null;

    return {
      id: docSnap.id,
      ownerId: String(data.ownerId || ''),
      title: String(data.title || ''),
      description: String(data.description || ''),
      noteType: String(data.noteType || 'basic'),
      visibility: String(data.visibility || 'private'),
      saleStatus: String(data.saleStatus || 'draft'),
      isPaid: Boolean(data.isPaid),
      priceCoins: Number(data.priceCoins || 0),
      cardCount: Number(data.cardCount || 0),
      noteCount: Number(data.noteCount || 0),
      publishedAt: publishedAtDate ? publishedAtDate.toISOString() : null,
      createdAt: createdAtDate ? createdAtDate.toISOString() : null,
      updatedAt: updatedAtDate ? updatedAtDate.toISOString() : null,
      deletedAt: data.deletedAt?.toDate ? data.deletedAt.toDate().toISOString() : null,
    };
  });

  return { decks };
});

exports.updateAdminDeck = onCall({ invoker: 'public' }, async (request) => {
  const actor = await getAdminActor(request.auth);
  await enforceRateLimit({ scope: 'admin_update_deck', actorId: actor.uid, limit: 40, windowMs: 10 * 60 * 1000 });

  const deckId = String(request.data?.deckId || '').trim();

  if (!deckId) {
    throw new HttpsError('invalid-argument', 'deckId is required.');
  }

  const visibility = request.data?.visibility != null ? String(request.data.visibility).trim() : '';
  const saleStatus = request.data?.saleStatus != null ? String(request.data.saleStatus).trim() : '';

  const patch = {
    updatedAt: FieldValue.serverTimestamp(),
  };

  if (visibility) {
    if (!['private', 'public'].includes(visibility)) {
      throw new HttpsError('invalid-argument', 'visibility must be private or public.');
    }
    patch.visibility = visibility;
  }

  if (saleStatus) {
    if (!['draft', 'listed', 'paused'].includes(saleStatus)) {
      throw new HttpsError('invalid-argument', 'saleStatus is invalid.');
    }
    patch.saleStatus = saleStatus;
  }

  const hasChange = Object.keys(patch).some((key) => key !== 'updatedAt');

  if (!hasChange) {
    throw new HttpsError('invalid-argument', 'No changes were provided.');
  }

  const deckRef = db.collection('decks').doc(deckId);
  const deckSnap = await deckRef.get();

  if (!deckSnap.exists) {
    throw new HttpsError('not-found', 'Deck was not found.');
  }

  const currentDeck = deckSnap.data() || {};

  await deckRef.set(patch, { merge: true });

  await writeAdminAuditLog({
    actorUid: actor.uid,
    actorRole: actor.role,
    actorEmail: actor.email,
    actorDisplayName: actor.displayName,
    action: 'deck.moderated',
    targetType: 'deck',
    targetId: deckId,
    targetUserId: String(currentDeck.ownerId || ''),
    before: {
      visibility: String(currentDeck.visibility || 'private'),
      saleStatus: String(currentDeck.saleStatus || 'draft'),
    },
    after: {
      visibility: patch.visibility || String(currentDeck.visibility || 'private'),
      saleStatus: patch.saleStatus || String(currentDeck.saleStatus || 'draft'),
    },
  });

  return { status: 'updated' };
});

exports.getAdminAuditLogs = onCall({ invoker: 'public' }, async (request) => {
  await getAdminActor(request.auth);
  const limitCount = Math.min(100, Math.max(1, Number(request.data?.limit || 60)));
  const queryText = String(request.data?.query || '').trim().toLowerCase();
  const filter = String(request.data?.filter || 'all').trim();
  const fetchCount = Math.min(200, Math.max(limitCount, queryText ? limitCount * 3 : limitCount));
  const logsSnap = await db.collection('admin_audit_logs').orderBy('createdAt', 'desc').limit(fetchCount).get();
  const logs = logsSnap.docs.map((docSnap) => {
    const data = docSnap.data() || {};
    const createdAtDate = data.createdAt?.toDate ? data.createdAt.toDate() : null;
    return {
      id: docSnap.id,
      action: String(data.action || ''),
      actorUid: String(data.actorUid || ''),
      actorRole: String(data.actorRole || ''),
      actorEmail: String(data.actorEmail || ''),
      actorDisplayName: String(data.actorDisplayName || ''),
      targetType: String(data.targetType || ''),
      targetId: String(data.targetId || ''),
      targetUserId: String(data.targetUserId || ''),
      reason: String(data.reason || ''),
      before: data.before && typeof data.before === 'object' ? data.before : {},
      after: data.after && typeof data.after === 'object' ? data.after : {},
      createdAt: createdAtDate ? createdAtDate.toISOString() : null,
    };
  }).filter((log) => {
    if (filter === 'recovery' && !log.action.includes('soft_deleted') && !log.action.includes('restored')) {
      return false;
    }
    if (filter === 'reviews' && !log.action.includes('reviewed')) {
      return false;
    }
    if (filter === 'updates' && log.action.includes('reviewed')) {
      return false;
    }
    if (!queryText) {
      return true;
    }

    const haystack = [
      log.action,
      log.targetType,
      log.targetId,
      log.targetUserId,
      log.actorDisplayName,
      log.actorEmail,
      log.reason,
    ].join(' ').toLowerCase();

    return haystack.includes(queryText);
  }).slice(0, limitCount);
  return { logs };
});

exports.getAdminSellerApplications = onCall({ invoker: 'public' }, async (request) => {
  await getAdminActor(request.auth);

  const status = String(request.data?.status || 'pending');
  const statusQuery = ['pending', 'approved', 'rejected'].includes(status) ? status : 'pending';
  const applicationsSnap = await db
    .collection('seller_applications')
    .where('status', '==', statusQuery)
    .get();

  const applications = applicationsSnap.docs
    .map((docSnap) => {
      const data = docSnap.data() || {};
      const submittedAtDate = data.submittedAt?.toDate ? data.submittedAt.toDate() : null;
      const reviewedAtDate = data.reviewedAt?.toDate ? data.reviewedAt.toDate() : null;
      const updatedAtDate = data.updatedAt?.toDate ? data.updatedAt.toDate() : null;
      const createdAtDate = data.createdAt?.toDate ? data.createdAt.toDate() : null;

      return {
        id: docSnap.id,
        userId: String(data.userId || ''),
        fullName: String(data.fullName || ''),
        phone: String(data.phone || ''),
        country: String(data.country || ''),
        dateOfBirth: String(data.dateOfBirth || ''),
        payoutMethod: String(data.payoutMethod || 'promptpay'),
        accountName: String(data.accountName || data.payoutAccountName || ''),
        accountNumber: String(data.accountNumber || data.payoutAccountNumber || ''),
        bankCode: String(data.bankCode || data.payoutBankCode || ''),
        businessName: String(data.businessName || ''),
        taxId: String(data.taxId || ''),
        notes: String(data.notes || ''),
        status: String(data.status || 'pending'),
        rejectionReason: String(data.rejectionReason || ''),
        reviewedBy: String(data.reviewedBy || ''),
        idDocumentUrl: String(data.idDocumentUrl || ''),
        submittedAt: submittedAtDate ? submittedAtDate.toISOString() : null,
        reviewedAt: reviewedAtDate ? reviewedAtDate.toISOString() : null,
        _sortTime: (
          submittedAtDate?.getTime?.() ??
          reviewedAtDate?.getTime?.() ??
          updatedAtDate?.getTime?.() ??
          createdAtDate?.getTime?.() ??
          0
        ),
      };
    })
    .sort((left, right) => right._sortTime - left._sortTime)
    .slice(0, 30)
    .map(({ _sortTime, ...application }) => application);

  return { applications };
});


exports.getAdminSellerApplicationDetail = onCall({ invoker: 'public' }, async (request) => {
  await getAdminActor(request.auth);

  const applicationId = String(request.data?.applicationId || '');

  if (!applicationId) {
    throw new HttpsError('invalid-argument', 'applicationId is required.');
  }

  const applicationSnap = await db.collection('seller_applications').doc(applicationId).get();

  if (!applicationSnap.exists) {
    throw new HttpsError('not-found', 'Seller application was not found.');
  }

  const data = applicationSnap.data() || {};
  const submittedAtDate = data.submittedAt?.toDate ? data.submittedAt.toDate() : null;
  const reviewedAtDate = data.reviewedAt?.toDate ? data.reviewedAt.toDate() : null;

  return {
    application: {
      id: applicationSnap.id,
      userId: String(data.userId || ''),
      fullName: String(data.fullName || ''),
      phone: String(data.phone || ''),
      country: String(data.country || ''),
      dateOfBirth: String(data.dateOfBirth || ''),
      payoutMethod: String(data.payoutMethod || 'promptpay'),
      accountName: String(data.accountName || data.payoutAccountName || ''),
      accountNumber: String(data.accountNumber || data.payoutAccountNumber || ''),
      bankCode: String(data.bankCode || data.payoutBankCode || ''),
      businessName: String(data.businessName || ''),
      taxId: String(data.taxId || ''),
      notes: String(data.notes || ''),
      status: String(data.status || 'pending'),
      rejectionReason: String(data.rejectionReason || ''),
      reviewedBy: String(data.reviewedBy || ''),
      idDocumentUrl: String(data.idDocumentUrl || ''),
      submittedAt: submittedAtDate ? submittedAtDate.toISOString() : null,
      reviewedAt: reviewedAtDate ? reviewedAtDate.toISOString() : null,
    },
  };
});

exports.createWithdrawalRequest = onCall({ invoker: 'public' }, async (request) => {
  if (!request.auth) {
    throw new HttpsError('unauthenticated', 'Authentication is required.');
  }

  const amount = Number(request.data?.amount || 0);
  const payoutMethod = String(request.data?.payoutMethod || 'promptpay');
  const accountName = String(request.data?.accountName || request.data?.payoutAccountName || '').trim();
  const accountNumber = String(request.data?.accountNumber || request.data?.payoutAccountNumber || '').trim();
  const bankCode = String(request.data?.bankCode || request.data?.payoutBankCode || '').trim().toUpperCase();

  if (!Number.isFinite(amount) || amount <= 0) {
    throw new HttpsError('invalid-argument', 'A valid withdrawal amount is required.');
  }

  if (!['promptpay', 'bank_account'].includes(payoutMethod)) {
    throw new HttpsError('invalid-argument', 'A valid payout method is required.');
  }

  if (!accountName || !accountNumber) {
    throw new HttpsError('invalid-argument', 'Payout account details are required.');
  }

  if (payoutMethod === 'bank_account' && !bankCode) {
    throw new HttpsError('invalid-argument', 'Bank code is required for bank account withdrawals.');
  }

  const userRef = db.collection('users').doc(request.auth.uid);
  const walletRef = db.collection('wallets').doc(request.auth.uid);
  const transactionRef = db.collection('wallet_transactions').doc();
  const withdrawalRef = db.collection('withdrawal_requests').doc();
  const referenceId = 'withdraw_' + Date.now() + '_' + Math.random().toString(36).slice(2, 8);
  const providerOrderId = 'manual_' + Date.now() + '_' + Math.random().toString(36).slice(2, 8);

  await db.runTransaction(async (transaction) => {
    const [userSnap, walletSnap] = await Promise.all([
      transaction.get(userRef),
      transaction.get(walletRef),
    ]);

    if (!userSnap.exists || !walletSnap.exists) {
      throw new HttpsError('failed-precondition', 'Missing user or wallet record.');
    }

    const userData = userSnap.data() || {};
    const walletData = walletSnap.data() || {};
    const availableBalance = Number(walletData.availableBalance || 0);
    const pendingWithdrawalBalance = Number(walletData.pendingWithdrawalBalance || 0);

    if (userData.sellerStatus !== 'verified' || !['seller', 'admin'].includes(String(userData.role || ''))) {
      throw new HttpsError('permission-denied', 'Only verified sellers can request withdrawals.');
    }

    if (availableBalance < amount) {
      throw new HttpsError('failed-precondition', 'Insufficient available balance.');
    }

    transaction.set(transactionRef, {
      userId: request.auth.uid,
      amount,
      channel: payoutMethod === 'promptpay' ? 'promptpay' : 'system',
      createdAt: FieldValue.serverTimestamp(),
      currency: 'THB',
      direction: 'out',
      providerOrderId,
      referenceId,
      status: 'pending',
      type: 'withdrawal',
      updatedAt: FieldValue.serverTimestamp(),
    });

    transaction.set(withdrawalRef, {
      userId: request.auth.uid,
      amount,
      currency: 'THB',
      payoutMethod,
      accountName,
      accountNumber,
      bankCode,
      status: 'pending',
      rejectionReason: '',
      reviewedBy: '',
      reviewedAt: null,
      paidAt: null,
      receiptUrl: '',
      transactionId: transactionRef.id,
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    });

    transaction.update(walletRef, {
      availableBalance: availableBalance - amount,
      pendingWithdrawalBalance: pendingWithdrawalBalance + amount,
      updatedAt: FieldValue.serverTimestamp(),
    });
  });

  return {
    requestId: withdrawalRef.id,
    transactionId: transactionRef.id,
    status: 'pending',
  };
});

exports.getAdminWithdrawalRequests = onCall({ invoker: 'public' }, async (request) => {
  await getAdminActor(request.auth);

  const status = String(request.data?.status || 'pending');
  const statusQuery = ['pending', 'approved', 'rejected', 'paid'].includes(status) ? status : 'pending';
  const requestsSnap = await db.collection('withdrawal_requests').where('status', '==', statusQuery).get();

  const requests = requestsSnap.docs
    .map((docSnap) => {
      const data = docSnap.data() || {};
      const createdAtDate = data.createdAt?.toDate ? data.createdAt.toDate() : null;
      const reviewedAtDate = data.reviewedAt?.toDate ? data.reviewedAt.toDate() : null;
      const paidAtDate = data.paidAt?.toDate ? data.paidAt.toDate() : null;

      return {
        id: docSnap.id,
        userId: String(data.userId || ''),
        amount: Number(data.amount || 0),
        currency: String(data.currency || 'THB'),
        payoutMethod: String(data.payoutMethod || 'promptpay'),
        accountName: String(data.accountName || data.payoutAccountName || ''),
        accountNumber: String(data.accountNumber || data.payoutAccountNumber || ''),
        bankCode: String(data.bankCode || data.payoutBankCode || ''),
        status: String(data.status || 'pending'),
        rejectionReason: String(data.rejectionReason || data.reviewReason || ''),
        reviewedBy: String(data.reviewedBy || ''),
        reviewedAt: reviewedAtDate ? reviewedAtDate.toISOString() : null,
        paidAt: paidAtDate ? paidAtDate.toISOString() : null,
        receiptUrl: String(data.receiptUrl || ''),
        transactionId: String(data.transactionId || ''),
        createdAt: createdAtDate ? createdAtDate.toISOString() : null,
        _sortTime: createdAtDate?.getTime?.() ?? reviewedAtDate?.getTime?.() ?? paidAtDate?.getTime?.() ?? 0,
      };
    })
    .sort((left, right) => right._sortTime - left._sortTime)
    .slice(0, 30)
    .map(({ _sortTime, ...entry }) => entry);

  return { requests };
});

exports.getAdminWithdrawalRequestDetail = onCall({ invoker: 'public' }, async (request) => {
  await getAdminActor(request.auth);

  const requestId = String(request.data?.requestId || '');

  if (!requestId) {
    throw new HttpsError('invalid-argument', 'requestId is required.');
  }

  const requestSnap = await db.collection('withdrawal_requests').doc(requestId).get();

  if (!requestSnap.exists) {
    throw new HttpsError('not-found', 'Withdrawal request was not found.');
  }

  const data = requestSnap.data() || {};
  const createdAtDate = data.createdAt?.toDate ? data.createdAt.toDate() : null;
  const reviewedAtDate = data.reviewedAt?.toDate ? data.reviewedAt.toDate() : null;
  const paidAtDate = data.paidAt?.toDate ? data.paidAt.toDate() : null;

  return {
    request: {
      id: requestSnap.id,
      userId: String(data.userId || ''),
      amount: Number(data.amount || 0),
      currency: String(data.currency || 'THB'),
      payoutMethod: String(data.payoutMethod || 'promptpay'),
      accountName: String(data.accountName || data.payoutAccountName || ''),
      accountNumber: String(data.accountNumber || data.payoutAccountNumber || ''),
      bankCode: String(data.bankCode || data.payoutBankCode || ''),
      status: String(data.status || 'pending'),
      rejectionReason: String(data.rejectionReason || data.reviewReason || ''),
      reviewedBy: String(data.reviewedBy || ''),
      reviewedAt: reviewedAtDate ? reviewedAtDate.toISOString() : null,
      paidAt: paidAtDate ? paidAtDate.toISOString() : null,
      receiptUrl: String(data.receiptUrl || ''),
      transactionId: String(data.transactionId || ''),
      createdAt: createdAtDate ? createdAtDate.toISOString() : null,
    },
  };
});

exports.reviewWithdrawalRequest = onCall({ invoker: 'public' }, async (request) => {
  const actor = await getAdminActor(request.auth);
  await enforceRateLimit({ scope: 'admin_review_withdrawal', actorId: actor.uid, limit: 25, windowMs: 10 * 60 * 1000 });

  const requestId = String(request.data?.requestId || '');
  const action = String(request.data?.action || '');
  const reviewReason = String(request.data?.reviewReason || request.data?.rejectionReason || '').trim();
  const receiptUrl = String(request.data?.receiptUrl || '').trim();
  let requestUserId = '';
  let withdrawalAmount = 0;

  if (!requestId || !['approve', 'reject', 'mark_paid'].includes(action)) {
    throw new HttpsError('invalid-argument', 'requestId and valid action are required.');
  }

  if (action === 'reject' && !reviewReason) {
    throw new HttpsError('invalid-argument', 'reviewReason is required when rejecting a withdrawal.');
  }

  const requestRef = db.collection('withdrawal_requests').doc(requestId);
  let previousWithdrawalStatus = '';
  let nextWithdrawalStatus = '';

  await db.runTransaction(async (transaction) => {
    const requestSnap = await transaction.get(requestRef);

    if (!requestSnap.exists) {
      throw new HttpsError('not-found', 'Withdrawal request was not found.');
    }

    const requestData = requestSnap.data() || {};
    requestUserId = String(requestData.userId || '');
    withdrawalAmount = Number(requestData.amount || 0);
    const walletRef = db.collection('wallets').doc(String(requestData.userId || ''));
    const transactionRef = db.collection('wallet_transactions').doc(String(requestData.transactionId || ''));
    const [walletSnap, walletTransactionSnap] = await Promise.all([
      transaction.get(walletRef),
      transaction.get(transactionRef),
    ]);

    if (!walletSnap.exists || !walletTransactionSnap.exists) {
      throw new HttpsError('failed-precondition', 'Missing linked wallet or transaction record.');
    }

    const walletData = walletSnap.data() || {};
    const pendingWithdrawalBalance = Number(walletData.pendingWithdrawalBalance || 0);
    const amount = Number(requestData.amount || 0);
    const currentStatus = String(requestData.status || 'pending');
    previousWithdrawalStatus = currentStatus;

    let reviewResult;
    try {
      reviewResult = evaluateWithdrawalReview({
        action,
        currentStatus,
        amount,
        pendingWithdrawalBalance,
        receiptUrl,
        existingReceiptUrl: String(requestData.receiptUrl || ''),
      });
    } catch (error) {
      const code = error.message.includes('receipt') ? 'invalid-argument' : 'failed-precondition';
      throw new HttpsError(code, error.message);
    }

    nextWithdrawalStatus = reviewResult.nextWithdrawalStatus;

    if (action === 'approve') {
      transaction.update(requestRef, {
        status: 'approved',
        rejectionReason: '',
        reviewedBy: request.auth.uid,
        reviewedAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      });
      return;
    }

    if (action === 'reject') {
      transaction.update(walletRef, {
        availableBalance: FieldValue.increment(reviewResult.walletAvailableIncrement),
        pendingWithdrawalBalance: reviewResult.nextPendingWithdrawalBalance,
        updatedAt: FieldValue.serverTimestamp(),
      });

      transaction.update(transactionRef, {
        status: reviewResult.nextTransactionStatus,
        updatedAt: FieldValue.serverTimestamp(),
      });

      transaction.update(requestRef, {
        status: 'rejected',
        rejectionReason: reviewReason,
        reviewedBy: request.auth.uid,
        reviewedAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      });
      return;
    }

    transaction.update(walletRef, {
      pendingWithdrawalBalance: reviewResult.nextPendingWithdrawalBalance,
      totalWithdrawn: FieldValue.increment(reviewResult.totalWithdrawnIncrement),
      updatedAt: FieldValue.serverTimestamp(),
    });

    transaction.update(transactionRef, {
      status: reviewResult.nextTransactionStatus,
      updatedAt: FieldValue.serverTimestamp(),
    });

    transaction.update(requestRef, {
      status: 'paid',
      receiptUrl: reviewResult.nextReceiptUrl,
      paidAt: FieldValue.serverTimestamp(),
      reviewedBy: request.auth.uid,
      reviewedAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    });
  });

  await writeAdminAuditLog({
    actorUid: actor.uid,
    actorRole: actor.role,
    actorEmail: actor.email,
    actorDisplayName: actor.displayName,
    action: 'withdrawal.reviewed',
    targetType: 'withdrawal_request',
    targetId: requestId,
    before: { status: previousWithdrawalStatus },
    after: { status: nextWithdrawalStatus || (action === 'approve' ? 'approved' : action === 'reject' ? 'rejected' : 'paid') },
    reason: reviewReason || '',
  });

  return { status: action === 'approve' ? 'approved' : action === 'reject' ? 'rejected' : 'paid' };
});



exports.purchaseDeck = onCall({ invoker: 'public' }, async (request) => {
  if (!request.auth) {
    throw new HttpsError('unauthenticated', 'Authentication is required.');
  }

  const deckId = String(request.data?.deckId || '').trim();

  if (!deckId) {
    throw new HttpsError('invalid-argument', 'deckId is required.');
  }

  if (!PLATFORM_OWNER_UID) {
    throw new HttpsError('failed-precondition', 'Platform owner UID is not configured.');
  }

  const buyerId = request.auth.uid;
  await enforceRateLimit({ scope: 'user_purchase_deck', actorId: buyerId, limit: 8, windowMs: 2 * 60 * 1000 });
  const deckRef = db.collection('decks').doc(deckId);
  const notesQuery = db.collection('decks').doc(deckId).collection('notes');
  const buyerRef = db.collection('users').doc(buyerId);
  const buyerWalletRef = db.collection('wallets').doc(buyerId);
  const purchaseRef = db.collection('deck_purchases').doc(`${buyerId}_${deckId}`);
  const libraryDeckRef = db.collection('decks').doc();

  const buyerTransactionRef = db.collection('wallet_transactions').doc();
  const sellerTransactionRef = db.collection('wallet_transactions').doc();
  const platformTransactionRef = db.collection('wallet_transactions').doc();

  const referenceId = 'deck_purchase_' + Date.now() + '_' + Math.random().toString(36).slice(2, 8);
  const providerOrderId = 'deck_market_' + Date.now() + '_' + Math.random().toString(36).slice(2, 8);

  const result = await db.runTransaction(async (transaction) => {
    const [deckSnap, notesSnap, buyerSnap, buyerWalletSnap, purchaseSnap] = await Promise.all([
      transaction.get(deckRef),
      transaction.get(notesQuery),
      transaction.get(buyerRef),
      transaction.get(buyerWalletRef),
      transaction.get(purchaseRef),
    ]);

    if (!deckSnap.exists) {
      throw new HttpsError('not-found', 'Deck was not found.');
    }

    if (!buyerSnap.exists) {
      throw new HttpsError('failed-precondition', 'Buyer profile is missing.');
    }

    if (!buyerWalletSnap.exists) {
      throw new HttpsError('failed-precondition', 'Buyer wallet is missing.');
    }

    const deckData = deckSnap.data() || {};
    const isPaid = Boolean(deckData.isPaid);
    const deckTitle = String(deckData.title || 'Untitled Deck');

    const buyerWalletData = buyerWalletSnap.data() || {};
    const buyerAvailableBalance = Number(buyerWalletData.availableBalance || 0);
    let sellerId = '';
    let amount = 0;
    let platformFeeCoins = 0;
    let sellerAmountCoins = 0;

    try {
      const purchasePlan = computePurchaseAmounts({
        deckData,
        buyerId,
        buyerAvailableBalance,
        purchaseExists: purchaseSnap.exists,
        platformFeePercent: PLATFORM_FEE_PERCENT,
      });
      sellerId = purchasePlan.sellerId;
      amount = purchasePlan.amount;
      platformFeeCoins = purchasePlan.platformFeeCoins;
      sellerAmountCoins = purchasePlan.sellerAmountCoins;
    } catch (error) {
      throw new HttpsError('failed-precondition', error.message);
    }

    const sellerWalletRef = db.collection('wallets').doc(sellerId);
    const platformWalletRef = db.collection('wallets').doc(PLATFORM_OWNER_UID);
    const [sellerWalletSnap, platformWalletSnap] = await Promise.all([
      transaction.get(sellerWalletRef),
      transaction.get(platformWalletRef),
    ]);

    if (!sellerWalletSnap.exists) {
      transaction.set(sellerWalletRef, walletDefaults(sellerId));
    }

    if (!platformWalletSnap.exists) {
      transaction.set(platformWalletRef, walletDefaults(PLATFORM_OWNER_UID));
    }

    transaction.set(libraryDeckRef, {
      ownerId: buyerId,
      title: deckTitle,
      description: String(deckData.description || ''),
      noteType: String(deckData.noteType || 'basic'),
      visibility: 'private',
      saleStatus: 'draft',
      isPaid: false,
      priceCoins: 0,
      publishedAt: null,
      cardCount: Number(deckData.cardCount || 0),
      noteCount: Number(deckData.noteCount || 0),
      sourceDeckId: deckId,
      sourceSellerId: sellerId,
      purchasedAt: FieldValue.serverTimestamp(),
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    });

    notesSnap.docs.forEach((noteDoc) => {
      const noteData = noteDoc.data() || {};
      const clonedNoteRef = libraryDeckRef.collection('notes').doc();
      transaction.set(clonedNoteRef, {
        ownerId: buyerId,
        noteType: String(noteData.noteType || 'basic'),
        front: String(noteData.front || ''),
        back: String(noteData.back || ''),
        extra: String(noteData.extra || ''),
        queue: 'new',
        dueAt: FieldValue.serverTimestamp(),
        intervalMinutes: 0,
        reviewCount: 0,
        lastReviewedAt: null,
        generatedCardCount: Number(noteData.generatedCardCount || 1),
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      });
    });

    transaction.set(purchaseRef, {
      deckId,
      deckTitle,
      buyerId,
      sellerId,
      amount,
      currency: 'THB',
      isPaid,
      platformFeeCoins,
      sellerAmountCoins,
      platformOwnerUid: PLATFORM_OWNER_UID,
      libraryDeckId: libraryDeckRef.id,
      status: 'paid',
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    });

    if (amount > 0) {
      transaction.update(buyerWalletRef, {
        availableBalance: FieldValue.increment(-amount),
        totalSpent: FieldValue.increment(amount),
        updatedAt: FieldValue.serverTimestamp(),
      });

      transaction.update(sellerWalletRef, {
        availableBalance: FieldValue.increment(sellerAmountCoins),
        totalEarned: FieldValue.increment(sellerAmountCoins),
        updatedAt: FieldValue.serverTimestamp(),
      });

      if (platformFeeCoins > 0) {
        transaction.update(platformWalletRef, {
          availableBalance: FieldValue.increment(platformFeeCoins),
          totalEarned: FieldValue.increment(platformFeeCoins),
          updatedAt: FieldValue.serverTimestamp(),
        });
      }

      transaction.set(
        buyerTransactionRef,
        createWalletTransactionData({
          userId: buyerId,
          amount,
          direction: 'out',
          type: 'purchase',
          status: 'paid',
          referenceId,
          providerOrderId,
          metadata: {
            deckId,
            deckTitle,
            counterpartyUserId: sellerId,
          },
        })
      );

      transaction.set(
        sellerTransactionRef,
        createWalletTransactionData({
          userId: sellerId,
          amount: sellerAmountCoins,
          direction: 'in',
          type: 'sale',
          status: 'paid',
          referenceId,
          providerOrderId,
          metadata: {
            deckId,
            deckTitle,
            counterpartyUserId: buyerId,
          },
        })
      );

      if (platformFeeCoins > 0) {
        transaction.set(
          platformTransactionRef,
          createWalletTransactionData({
            userId: PLATFORM_OWNER_UID,
            amount: platformFeeCoins,
            direction: 'in',
            type: 'sale',
            status: 'paid',
            referenceId,
            providerOrderId,
            metadata: {
              deckId,
              deckTitle,
              counterpartyUserId: buyerId,
              sellerUserId: sellerId,
            },
          })
        );
      }
    }

    return {
      purchaseId: purchaseRef.id,
      deckId,
      libraryDeckId: libraryDeckRef.id,
      amount,
      sellerAmountCoins,
      platformFeeCoins,
      status: 'paid',
    };
  });

  return result;
});

exports.cleanupSystemRetention = onSchedule({ schedule: 'every 24 hours', timeZone: 'Asia/Bangkok', region: 'us-central1' }, async () => {
  const policies = createRetentionPolicies(new Date());

  const [rateLimitCount, analyticsCount, auditCount] = await Promise.all([
    deleteDocsBefore(policies.rateLimits),
    deleteDocsBefore(policies.analyticsEvents),
    deleteDocsBefore(policies.adminAuditLogs),
  ]);

  logger.info('Completed retention cleanup', {
    rateLimitCount,
    analyticsCount,
    auditCount,
  });

  return {
    status: 'completed',
    rateLimitCount,
    analyticsCount,
    auditCount,
  };
});
