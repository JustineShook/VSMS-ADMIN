import { useRef, useState, type FormEvent } from 'react';
import { sendPasswordResetEmail } from 'firebase/auth';
import { auth } from '../lib/firebase';
import { authErrorMessage } from '../services/auth';
import { FormField } from './FormField';

export function ForgotPasswordForm() {
  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState('');
  const [error, setError] = useState('');
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending.current || sent) return;
    setError('');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) || email.trim().length > 254) {
      setError('Enter a valid email address.');
      return;
    }
    if (!auth) {
      setError('Firebase configuration needs attention. Contact your administrator.');
      return;
    }
    pending.current = true;
    setBusy(true);
    try {
      await sendPasswordResetEmail(auth, email.trim());
      setSent(true);
    } catch (err) {
      // Keep the response the same for addresses without an account.
      if ((err as { code?: string })?.code === 'auth/user-not-found') setSent(true);
      else setError(authErrorMessage(err));
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  if (!open) return <div className="mt-4 text-center"><button type="button" className="text-sm font-semibold text-[#0F52BA] hover:underline" onClick={() => setOpen(true)}>Forgot password?</button></div>;
  return <section className="mt-5 rounded-xl border border-slate-200 p-4" aria-labelledby="forgot-password-title">
    <h3 id="forgot-password-title" className="text-sm font-semibold text-slate-900">Reset your password</h3>
    <p className="mt-1 text-sm text-slate-500">Enter your account email to request a password reset link.</p>
    <form onSubmit={submit} noValidate className="mt-4 space-y-3" aria-busy={busy}>
      <FormField id="reset-email" label="Email address" type="email" autoComplete="email" value={email} required maxLength={254} disabled={busy || sent} onChange={event => { setEmail(event.target.value); setError(''); }} />
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      {sent && <p role="status" className="text-sm text-green-700">If an email/password account exists for this address, a reset link has been requested. Check your inbox and spam folder.</p>}
      <div className="flex flex-wrap gap-3">
        {!sent && <button type="submit" className="primary" disabled={busy}>{busy ? 'Sending...' : 'Send reset link'}</button>}
        <button type="button" className="secondary" disabled={busy} onClick={() => { setOpen(false); setEmail(''); setError(''); setSent(false); }}>{sent ? 'Back to sign in' : 'Cancel'}</button>
      </div>
    </form>
  </section>;
}
