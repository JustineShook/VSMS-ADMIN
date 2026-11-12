import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useAuth } from '../../hooks/useAuth';
import { useContactPhone } from '../../hooks/useContactPhone';
import { saveContactPhone, contactPhoneError } from '../../services/contactProfile';
import { validatePhoneNumber } from '../../lib/phone';
import { FormField } from '../FormField';

export function ContactPhoneForm({ disabled = false, embedded = false, onBusyChange, onClose, onSuccess }: { disabled?: boolean; embedded?: boolean; onBusyChange?: (busy: boolean) => void; onClose?: () => void; onSuccess?: (message: string) => void }) {
  const { user } = useAuth();
  const contact = useContactPhone();
  const [number, setNumber] = useState('');
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);
  const dirty = useRef(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  useEffect(() => { if (!dirty.current && !contact.loading) setNumber(contact.number); }, [contact.number, contact.loading]);
  useEffect(() => () => { onBusyChange?.(false); }, [onBusyChange]);
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!user || pending.current || disabled) return;
    setError(''); setMessage('');
    const error = validatePhoneNumber(number);
    if (error) { setError(error); return; }
    pending.current = true; setBusy(true); onBusyChange?.(true);
    try {
      await saveContactPhone(user.uid, number);
      dirty.current = false;
      const text = 'Contact number saved. It remains unverified.';
      setMessage(text); onSuccess?.(text);
    } catch (err) { setError(contactPhoneError(err)); }
    finally { pending.current = false; setBusy(false); onBusyChange?.(false); }
  }
  return <form className={embedded ? 'mt-5 space-y-4 border-t border-slate-200 pt-5' : 'my-5 space-y-4 rounded-lg border border-slate-200 p-4'} onSubmit={event => void save(event)} noValidate aria-busy={busy}>
    <h3 className="text-sm font-semibold">Contact phone number</h3>
    <FormField id="contact-phone-edit" label="Contact phone number" type="tel" autoComplete="tel" value={number} required maxLength={16} disabled={disabled || busy} onChange={event => { dirty.current = true; setNumber(event.target.value); setMessage(''); }} hint="Include the country code, for example +639171234567. Unverified contact information only." />
    {contact.loading && <p role="status" className="text-xs text-slate-500">Loading saved contact number...</p>}
    {contact.error && <p role="alert" className="text-xs text-red-700">{contact.error}</p>}
    <div className="flex flex-wrap gap-3"><button className="primary" type="submit" disabled={disabled || busy || !user}>{busy ? 'Saving...' : 'Save contact number'}</button><button className="secondary" type="button" disabled={disabled || busy} onClick={() => { if (pending.current) return; dirty.current = false; setNumber(contact.number); setError(''); setMessage(''); onClose?.(); }}>{embedded ? 'Cancel contact change' : 'Cancel'}</button></div>
    {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
    {message && <p role="status" className="text-sm text-emerald-700">{message}</p>}
  </form>;
}
