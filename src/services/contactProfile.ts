import { auth, getDb } from '../lib/firebase';
import { validatePhoneNumber } from '../lib/phone';

function requireAccount(uid: string) {
  if (!auth?.currentUser || auth.currentUser.uid !== uid) throw new Error('Your session changed. Sign in again before saving your contact number.');
}

export async function saveContactPhone(uid: string, number: string) {
  requireAccount(uid);
  const error = validatePhoneNumber(number);
  if (error) throw new Error(error);
  const { doc, runTransaction } = await import('firebase/firestore');
  const db = await getDb();
  await runTransaction(db, async transaction => {
    requireAccount(uid);
    const ref = doc(db, 'users', uid);
    const snapshot = await transaction.get(ref);
    requireAccount(uid);
    const contact = { contactPhone: number.trim(), contactPhoneVerified: false };
    if (snapshot.exists()) transaction.update(ref, contact);
    else transaction.set(ref, { uid, ...contact });
  });
}

export function subscribeContactPhone(uid: string, onValue: (number: string) => void, onError: () => void) {
  let stopped = false;
  let unsubscribe: (() => void) | undefined;
  void (async () => {
    requireAccount(uid);
    const { doc, onSnapshot } = await import('firebase/firestore');
    const db = await getDb();
    if (stopped) return;
    requireAccount(uid);
    unsubscribe = onSnapshot(doc(db, 'users', uid), snapshot => {
      if (stopped || auth?.currentUser?.uid !== uid) return;
      const number = snapshot.data()?.contactPhone;
      onValue(typeof number === 'string' && !validatePhoneNumber(number) ? number : '');
    }, () => { if (!stopped) onError(); });
  })().catch(() => { if (!stopped) onError(); });
  return () => { stopped = true; unsubscribe?.(); };
}

export function contactPhoneError(error: unknown): string {
  const code = (error as { code?: string })?.code;
  if (code === 'permission-denied') return 'Your contact number could not be saved. Contact-profile permissions need attention. You can retry after they are resolved.';
  if (code === 'unavailable' || code === 'deadline-exceeded') return 'Could not connect to save your contact number. Check your connection and retry.';
  return code ? 'Could not save your contact number. Please retry.' : error instanceof Error ? error.message : 'Could not save your contact number. Please retry.';
}
