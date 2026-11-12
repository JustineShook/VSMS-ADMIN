import { useEffect, useRef, useState, type FormEvent } from 'react';
import { RecaptchaVerifier } from 'firebase/auth';
import { auth } from '../../lib/firebase';
import { useAuth } from '../../hooks/useAuth';
import { validatePhoneCode, validatePhoneNumber } from '../../lib/phone';
import { createPhoneChangeSession, phoneErrorMessage } from '../../services/phone';
import { FormField } from '../FormField';

export function PhoneNumberForm({ disabled, onBusyChange, onClose, onSuccess, embedded = false }: { disabled: boolean; onBusyChange: (busy: boolean) => void; onClose: () => void; onSuccess: (message: string) => void; embedded?: boolean }) {
  const { user, refreshProfile } = useAuth();
  const [number, setNumber] = useState(user?.phoneNumber || '');
  const [code, setCode] = useState('');
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const pending = useRef(false);
  const container = useRef<HTMLDivElement>(null);
  const verifier = useRef<RecaptchaVerifier | null>(null);
  const session = useRef<ReturnType<typeof createPhoneChangeSession> | null>(null);
  const version = useRef(0);

  function clearVerifier() { verifier.current?.clear(); verifier.current = null; }
  useEffect(() => () => {
    version.current++; session.current?.cancel(); clearVerifier(); onBusyChange(false);
  }, [onBusyChange]);

  function cancel() {
    if (disabled || pending.current) return;
    version.current++; session.current?.cancel(); session.current = null;
    clearVerifier(); pending.current = false;
    setSent(false); setCode(''); setNumber(''); setError(''); setMessage('');
    setBusy(false); onBusyChange(false); onClose();
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (disabled || pending.current || !user) return;
    setError(''); setMessage('');
    const validation = sent ? validatePhoneCode(code) : validatePhoneNumber(number);
    if (validation) { setError(validation); return; }
    const attempt = version.current;
    const request = session.current ??= createPhoneChangeSession(user);
    pending.current = true; setBusy(true); onBusyChange(true);
    try {
      if (sent) {
        await request.confirm(code);
        if (attempt !== version.current) return;
        refreshProfile(); setCode(''); setSent(false);
        onSuccess('Phone number updated.');
      } else {
        if (!auth || !container.current) throw new Error('Phone verification is unavailable. Reopen the form and try again.');
        clearVerifier();
        verifier.current = new RecaptchaVerifier(auth, container.current, { size: 'normal' });
        await request.send(number, verifier.current);
        if (attempt !== version.current) return;
        setSent(true); setCode('');
        setMessage('Verification code sent. Your saved phone number has not changed yet.');
      }
    } catch (err) {
      if (attempt === version.current) setError(phoneErrorMessage(err));
    } finally {
      if (attempt === version.current) {
        clearVerifier(); pending.current = false; setBusy(false); onBusyChange(false);
      }
    }
  }

  return <form className={embedded ? 'mt-5 space-y-4 border-t border-slate-200 pt-5' : 'space-y-4'} onSubmit={event => void submit(event)}>
    {embedded && <h3 className="text-sm font-semibold">Change Phone Number</h3>}
    <p className="break-words text-sm text-slate-500">Current number: {user?.phoneNumber || 'Not provided'}</p>
      <fieldset disabled={disabled || busy} className="space-y-4">
        <FormField id="profile-phone" label="New phone number" type="tel" autoComplete="tel" value={number} readOnly={sent} onChange={event => setNumber(event.target.value)} required maxLength={16} hint="Include the country code, for example +639171234567. This changes your Firebase sign-in number." />
        {sent && <FormField id="profile-phone-code" label="Verification code" autoComplete="one-time-code" inputMode="numeric" value={code} onChange={event => setCode(event.target.value)} required pattern="[0-9]{6}" maxLength={6} />}
      </fieldset>
      {!sent && <p className="text-xs text-slate-500">By sending a code, you agree to receive a verification SMS. Google processes this number for authentication and abuse prevention. SMS charges may apply.</p>}
      <div ref={container} className="overflow-x-auto" />
      <div className="flex flex-wrap gap-3">
        <button type="submit" className="primary" disabled={disabled || busy}>{busy ? (sent ? 'Confirming...' : 'Sending code...') : sent ? 'Confirm phone number' : 'Send verification code'}</button>
        <button type="button" className="secondary" disabled={disabled || busy} onClick={cancel}>{embedded ? 'Cancel phone change' : 'Cancel'}</button>
      </div>
      <p className="text-xs text-slate-500">Cancelling cannot recall an SMS already sent.</p>
    {error && <p role="alert" className="mt-3 text-sm text-red-700">{error}</p>}
    {message && <p role="status" className="mt-3 text-sm text-emerald-700">{message}</p>}
  </form>;
}
