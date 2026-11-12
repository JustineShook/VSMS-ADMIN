import type { User } from 'firebase/auth';
import { auth, getDb } from './firebase';

/** Existing trusted administrators retain access through their custom claim. */
export function hasAdminClaim(claims: Record<string, unknown>): boolean {
  return claims.admin === true;
}

/** Approved staff are read from the server so a revoked record cannot be reused from cache. */
export async function hasAdminAccess(user: User, claims?: Record<string, unknown>): Promise<boolean> {
  if (auth?.currentUser?.uid !== user.uid) return false;
  if (hasAdminClaim(claims ?? (await user.getIdTokenResult()).claims)) return true;
  const { doc, getDocFromServer } = await import('firebase/firestore');
  const access = await getDocFromServer(doc(await getDb(), 'adminStaffAccess', user.uid));
  return auth?.currentUser?.uid === user.uid && access.exists() && access.data().status === 'active';
}
