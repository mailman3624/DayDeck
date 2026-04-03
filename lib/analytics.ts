import { httpsCallable } from 'firebase/functions';

import { functions } from '@/lib/firebase';

export async function trackAnalyticsEvent(eventName: string, payload: Record<string, unknown> = {}) {
  if (!functions) {
    return;
  }

  try {
    const callable = httpsCallable<{ eventName: string; payload: Record<string, unknown> }, { status: 'tracked' }>(
      functions,
      'trackAnalyticsEvent'
    );
    await callable({ eventName, payload });
  } catch (error) {
    console.warn('Failed to track analytics event', eventName, error);
  }
}
