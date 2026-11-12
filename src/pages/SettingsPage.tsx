import { useEffect, useState } from 'react';
import { Check, Save } from 'lucide-react';
import { sendPasswordResetEmail } from 'firebase/auth';
import { useAuth } from '../hooks/useAuth';
import { auth } from '../lib/firebase';
import { DEFAULT_BRAND_COLOR, saveBrandColor, subscribeBrandColor } from '../services/branding';

export function SettingsPage() {
  const { user } = useAuth();
  const [resetBusy, setResetBusy] = useState(false);
  const [resetSent, setResetSent] = useState(false);
  const [resetError, setResetError] = useState('');
  const passwordAccount = user?.providerData.some(provider => provider.providerId === 'password') ?? false;
  const [color, setColor] = useState(DEFAULT_BRAND_COLOR);
  const [savedColor, setSavedColor] = useState(DEFAULT_BRAND_COLOR);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  useEffect(() => subscribeBrandColor(value => { setColor(value); setSavedColor(value); }, () => setMessage('Could not load the saved brand color.')), []);
  async function save() {
    setBusy(true); setMessage('');
    try { await saveBrandColor(color); setSavedColor(color.toUpperCase()); setMessage('Brand color saved.'); }
    catch (error) { setMessage(error instanceof Error ? error.message : 'Could not save the brand color.'); }
    finally { setBusy(false); }
  }
  async function resetPassword() {
    if (resetBusy || resetSent) return;
    setResetError('');
    if (!auth || !user?.email || auth.currentUser?.uid !== user.uid || !passwordAccount) {
      setResetError('Password reset is unavailable for this account.');
      return;
    }
    setResetBusy(true);
    try {
      await sendPasswordResetEmail(auth, user.email);
      setResetSent(true);
    } catch (error) {
      const code = (error as { code?: string })?.code;
      setResetError(code === 'auth/too-many-requests'
        ? 'Too many requests. Please wait before trying again.'
        : code === 'auth/network-request-failed'
          ? 'Unable to connect. Check your internet connection and try again.'
          : 'Could not send the password reset email. Please try again later.');
    } finally { setResetBusy(false); }
  }
  return <div className="max-w-3xl space-y-6">
    <section className="admin-panel p-5 sm:p-7" aria-labelledby="account-details-heading">
      <h2 id="account-details-heading" className="text-lg font-semibold">Account details</h2>
      <dl className="mt-4 grid gap-4 text-sm sm:grid-cols-2">
        <div><dt className="text-slate-500">Name</dt><dd className="mt-1 break-words font-medium">{user?.displayName || 'Not provided'}</dd></div>
        <div><dt className="text-slate-500">Email</dt><dd className="mt-1 break-all font-medium">{user?.email || 'Not provided'}</dd></div>
      </dl>
      <div className="mt-6 border-t border-slate-200 pt-5">
        <h3 className="text-sm font-semibold">Password reset</h3>
        <p className="mt-1 text-xs text-slate-500">Send a link to your account email to choose a new password.</p>
        {!passwordAccount && <p className="mt-2 text-xs text-slate-500">Password reset is available for email and password accounts.</p>}
        <button type="button" className="secondary mt-4" onClick={() => void resetPassword()} disabled={resetBusy || resetSent || !user?.email || !passwordAccount}>{resetBusy ? 'Sending...' : resetSent ? 'Reset email sent' : 'Send password reset email'}</button>
        {resetSent && <p className="mt-3 text-sm text-slate-600" role="status">Password reset requested. Check your inbox and spam folder for the link.</p>}
        {resetError && <p className="mt-3 text-sm text-red-700" role="alert">{resetError}</p>}
      </div>
    </section>
    <div><p className="mb-2 text-[10px] font-semibold tracking-[.16em] text-slate-400">APP PREFERENCES</p><h2 className="text-2xl font-semibold tracking-tight">Brand color</h2><p className="mt-2 text-sm text-slate-500">Choose the color used for the VeResc V mark on the mobile welcome screen.</p></div>
    <section className="admin-panel p-5 sm:p-7">
      <label htmlFor="brand-color" className="block text-sm font-semibold">V logo color</label>
      <p className="mt-1 text-xs text-slate-500">Enter a six-digit hex color or use the color picker.</p>
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <input id="brand-color" type="color" value={/^#[0-9a-fA-F]{6}$/.test(color) ? color : DEFAULT_BRAND_COLOR} onChange={event => setColor(event.target.value.toUpperCase())} className="h-12 w-16 cursor-pointer rounded border border-slate-300 bg-white p-1" aria-label="Choose brand color" />
        <input type="text" value={color} onChange={event => setColor(event.target.value)} className="field max-w-40 font-mono uppercase" aria-label="Brand color hex value" maxLength={7} />
        <span className="inline-flex h-12 w-12 items-center justify-center rounded-lg text-2xl font-black italic text-white" style={{ backgroundColor: color }} aria-label={`Color preview ${color}`}>V</span>
        <button type="button" className="primary" onClick={() => void save()} disabled={busy || !/^#[0-9a-fA-F]{6}$/.test(color)}>{busy ? 'Saving…' : <><Save size={16} />Save color</>}</button>
      </div>
      <p className="mt-4 flex items-center gap-2 text-xs text-slate-500"><Check size={14} className="text-emerald-600" />Current saved color: <span className="font-mono">{savedColor}</span></p>
      {message && <p className="mt-3 text-sm text-slate-600" role="status">{message}</p>}
    </section>
  </div>;
}
