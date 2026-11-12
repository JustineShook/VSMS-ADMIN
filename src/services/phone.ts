import { PhoneAuthProvider, updatePhoneNumber, type ApplicationVerifier, type User } from 'firebase/auth';
import { auth } from '../lib/firebase';
import { validatePhoneCode, validatePhoneNumber } from '../lib/phone';

export function createPhoneChangeSession(user: User) {
  let cancelled = false;
  let busy = false;
  let verificationId = '';

  function currentAccount() {
    if (cancelled || !auth || auth.currentUser?.uid !== user.uid) throw new Error('This phone-change request is no longer active. Reopen it and try again.');
    return auth;
  }

  return {
    cancel() { cancelled = true; verificationId = ''; },
    async send(number: string, verifier: ApplicationVerifier) {
      const instance = currentAccount();
      if (busy || verificationId) throw new Error('A verification request is already in progress.');
      const error = validatePhoneNumber(number);
      if (error) throw new Error(error);
      if (number.trim() === user.phoneNumber) throw new Error('Enter a phone number different from your current number.');
      busy = true;
      try {
        const id = await new PhoneAuthProvider(instance).verifyPhoneNumber(number.trim(), verifier);
        currentAccount();
        verificationId = id;
      } finally { busy = false; }
    },
    async confirm(code: string) {
      currentAccount();
      if (busy) throw new Error('A verification request is already in progress.');
      if (!verificationId) throw new Error('Request a new verification code before confirming.');
      const error = validatePhoneCode(code);
      if (error) throw new Error(error);
      busy = true;
      try {
        const credential = PhoneAuthProvider.credential(verificationId, code.trim());
        await updatePhoneNumber(user, credential);
        verificationId = '';
        cancelled = true;
      } catch (error) {
        const code = (error as { code?: string })?.code;
        if (code === 'auth/code-expired' || code === 'auth/session-expired') verificationId = '';
        throw error;
      } finally { busy = false; }
    },
  };
}

export function phoneErrorMessage(error: unknown): string {
  const code = (error as { code?: string })?.code;
  switch (code) {
    case 'auth/invalid-phone-number': return 'Enter a valid international phone number with country code.';
    case 'auth/invalid-verification-code': return 'The verification code is incorrect. Check the SMS and try again.';
    case 'auth/code-expired': case 'auth/session-expired': return 'The verification code expired. Cancel and request a new code.';
    case 'auth/credential-already-in-use': case 'auth/account-exists-with-different-credential': return 'This number is associated with another account. Use a different number.';
    case 'auth/captcha-check-failed': case 'auth/invalid-app-credential': case 'auth/missing-app-credential': return 'Verification could not be completed. Please try the reCAPTCHA again.';
    case 'auth/too-many-requests': case 'auth/quota-exceeded': return 'SMS verification is temporarily limited. Please wait before trying again.';
    case 'auth/operation-not-allowed': case 'auth/unauthorized-domain': case 'auth/operation-not-supported-in-this-environment': return 'Phone verification is unavailable for this app or domain. Contact your administrator.';
    case 'auth/requires-recent-login': case 'auth/user-token-expired': case 'auth/invalid-user-token': return 'Sign in again, then reopen Edit Profile to change your phone number.';
    case 'auth/network-request-failed': return 'Unable to connect. Check your connection and try again.';
    default: return code ? 'Could not update your phone number. Please try again later.' : error instanceof Error ? error.message : 'Could not complete phone verification.';
  }
}
