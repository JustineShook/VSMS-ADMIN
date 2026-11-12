import { EmailAuthProvider, reauthenticateWithCredential, updatePassword, updateProfile, validatePassword, type User } from 'firebase/auth';
import { auth } from '../lib/firebase';
import { validatePasswordChange, validateProfile } from '../lib/profile';

function requireCurrentUser(user: User) {
  if (!auth || auth.currentUser?.uid !== user.uid) throw new Error('Your session has changed. Sign in again before continuing.');
  return auth;
}

export async function saveAccountProfile(user: User, name: string, photoURL?: string) {
  requireCurrentUser(user);
  const error = validateProfile(name, photoURL ?? '');
  if (error) throw new Error(error);
  await updateProfile(user, { displayName: name.trim(), ...(photoURL === undefined ? {} : { photoURL: photoURL.trim() || null }) });
}

export async function changeAccountPassword(user: User, current: string, next: string, confirm: string) {
  const instance = requireCurrentUser(user);
  if (!user.email || !user.providerData.some(provider => provider.providerId === 'password')) throw new Error('Change your password through your sign-in provider.');
  const error = validatePasswordChange(current, next, confirm);
  if (error) throw new Error(error);
  const policy = await validatePassword(instance, next);
  if (!policy.isValid) throw new Error('Your new password does not meet the account password policy. Use a longer password with uppercase, lowercase, numbers and symbols.');
  requireCurrentUser(user);
  await reauthenticateWithCredential(user, EmailAuthProvider.credential(user.email, current));
  requireCurrentUser(user);
  await updatePassword(user, next);
}

export function profileErrorMessage(error: unknown): string {
  const code = (error as { code?: string })?.code;
  if (!code) return error instanceof Error ? error.message : 'Could not complete the request. Please try again.';
  switch (code) {
    case 'auth/invalid-credential': case 'auth/wrong-password': return 'Your current password is incorrect. Please try again.';
    case 'auth/weak-password': case 'auth/password-does-not-meet-requirements': return 'Your new password does not meet the account password policy. Use a longer password with uppercase, lowercase, numbers and symbols.';
    case 'auth/requires-recent-login': case 'auth/user-token-expired': case 'auth/invalid-user-token': return 'Your session has expired. Sign in again and retry.';
    case 'auth/too-many-requests': return 'Too many attempts. Please wait before trying again.';
    case 'auth/network-request-failed': return 'Unable to connect. Check your internet connection and try again.';
    default: return 'Could not complete the request. Please try again later.';
  }
}
