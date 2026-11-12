import { doc, onSnapshot, setDoc, type FirestoreError } from 'firebase/firestore';
import { getDb } from '../lib/firebase';

const DEFAULT_BRAND_COLOR = '#3B507D';

export function subscribeBrandColor(onColor: (color: string) => void, onError: (error: FirestoreError) => void) {
  let unsubscribe: (() => void) | undefined;
  let cancelled = false;
  void getDb().then(db => {
    if (cancelled) return;
    unsubscribe = onSnapshot(doc(db, 'appSettings', 'branding'), snapshot => {
      const color = snapshot.data()?.brandColor;
      onColor(typeof color === 'string' && /^#[0-9a-fA-F]{6}$/.test(color) ? color : DEFAULT_BRAND_COLOR);
    }, onError);
  }).catch(onError);
  return () => { cancelled = true; unsubscribe?.(); };
}

export async function saveBrandColor(color: string) {
  if (!/^#[0-9a-fA-F]{6}$/.test(color)) throw new Error('Enter a valid six-digit hex color.');
  const db = await getDb();
  await setDoc(doc(db, 'appSettings', 'branding'), { brandColor: color.toUpperCase() }, { merge: true });
}

export { DEFAULT_BRAND_COLOR };
