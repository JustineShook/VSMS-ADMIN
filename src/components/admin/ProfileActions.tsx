import { useRef, useState, type FormEvent } from 'react';
import { useAuth } from '../../hooks/useAuth';
import { FormField } from '../FormField';
import { validatePasswordChange, validateProfile } from '../../lib/profile';
import { changeAccountPassword, profileErrorMessage, saveAccountProfile } from '../../services/profile';
import { ContactPhoneForm } from './ContactPhoneForm';
import { ProfileActionModal } from './ProfileActionModal';

export function ProfileActions() {
  const { user, refreshProfile } = useAuth();
  const [mode, setMode] = useState<'profile' | 'password' | null>(null);
  const [phoneVersion, setPhoneVersion] = useState(0);
  const [name, setName] = useState('');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [busy, setBusy] = useState(false);
  const [phoneBusy, setPhoneBusy] = useState(false);
  const pending = useRef(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const passwordAccount = !!user?.email && user.providerData.some(provider => provider.providerId === 'password');

  function clearPasswords() { setCurrentPassword(''); setNewPassword(''); setConfirmation(''); }
  function open(next: 'profile' | 'password' | null) {
    if (pending.current || phoneBusy) return;
    setMode(next); setError(''); setMessage(''); clearPasswords();
    setName(user?.displayName || '');
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending.current || phoneBusy || !user || !mode) return;
    setError(''); setMessage('');
    const validation = mode === 'profile' ? validateProfile(name, '') : validatePasswordChange(currentPassword, newPassword, confirmation);
    if (validation) { setError(validation); return; }
    pending.current = true; setBusy(true);
    try {
      if (mode === 'profile') {
        await saveAccountProfile(user, name);
        refreshProfile();
        setMessage('Profile updated.');
      } else {
        const request = changeAccountPassword(user, currentPassword, newPassword, confirmation);
        clearPasswords();
        await request;
        setMessage('Password changed successfully.');
      }
      setMode(null);
    } catch (err) { setError(profileErrorMessage(err)); }
    finally { pending.current = false; setBusy(false); }
  }

  return <section className="admin-panel p-5 sm:p-6" aria-label="Profile actions">
    <div className="flex flex-wrap gap-3">
      <button type="button" className="secondary" onClick={() => open('profile')} disabled={busy || phoneBusy || !user || !!mode}>Edit Profile</button>
      {passwordAccount && <button type="button" className="secondary" onClick={() => open('password')} disabled={busy || phoneBusy || !!mode}>Change Password</button>}
    </div>
    {!passwordAccount && <p className="mt-3 text-xs text-slate-500">Manage your password through your sign-in provider.</p>}
    {mode && <ProfileActionModal title={mode === 'profile' ? 'Edit Profile' : 'Change Password'} busy={busy || phoneBusy} onClose={() => open(null)}>
      <form className="space-y-4" onSubmit={event => void submit(event)}>
      <fieldset disabled={busy || phoneBusy} className="space-y-4">
        {mode === 'profile' ? <>
          <FormField id="profile-name" label="Name" value={name} onChange={event => setName(event.target.value)} autoComplete="name" required minLength={2} maxLength={120} />
          <p className="text-xs text-slate-500">Email is read-only here. Your contact number below is saved separately from your name and remains unverified.</p>
        </> : <>
          <FormField id="current-password" label="Current password" type="password" value={currentPassword} onChange={event => setCurrentPassword(event.target.value)} autoComplete="current-password" required />
          <FormField id="new-password" label="New password" type="password" value={newPassword} onChange={event => setNewPassword(event.target.value)} autoComplete="new-password" required minLength={8} hint="Use at least 8 characters and meet your account password policy." />
          <FormField id="confirm-new-password" label="Confirm new password" type="password" value={confirmation} onChange={event => setConfirmation(event.target.value)} autoComplete="new-password" required />
        </>}
      </fieldset>
      <div className="flex gap-3"><button type="submit" className="primary" disabled={busy || phoneBusy}>{busy ? 'Saving...' : mode === 'profile' ? 'Save' : 'Change password'}</button><button type="button" className="secondary" onClick={() => open(null)} disabled={busy || phoneBusy}>Cancel</button></div>
      </form>
      {mode === 'profile' && <ContactPhoneForm key={`${user?.uid}:${phoneVersion}`} embedded disabled={busy} onBusyChange={setPhoneBusy} onClose={() => { setPhoneVersion(phoneVersion + 1); setMessage(''); }} onSuccess={text => { setMessage(text); setPhoneVersion(phoneVersion + 1); }} />}
      {error && <p role="alert" className="mt-3 text-sm text-red-700">{error}</p>}
      {message && <p role="status" className="mt-3 text-sm text-emerald-700">{message}</p>}
    </ProfileActionModal>}
    {!mode && message && <p role="status" className="mt-3 text-sm text-emerald-700">{message}</p>}
  </section>;
}
