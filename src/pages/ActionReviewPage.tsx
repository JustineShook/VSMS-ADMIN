import { ActionReviewModal } from '../components/admin/ActionReviewModal';
import { formatRoleLabel } from '../lib/verification';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, RefreshCw, ShieldAlert } from 'lucide-react';
import { bookingError, loadActionRiskQueue, loadAutomaticSuspensionCases, updateProviderAccountStatus, type ActionRiskCase } from '../services/bookings';

// Production Hosting is manual-review only. Automatic cases are local demo UI.
const automaticPolicyAvailable = import.meta.env.DEV && import.meta.env.VITE_FIREBASE_PROJECT_ID?.startsWith('demo-') === true;

function actionLabel(item: ActionRiskCase): string {
  return item.eventType === 'owner_cancel_after_acceptance' ? 'Owner cancellation after provider acceptance' : 'Provider declined a pending request';
}

export function ActionReviewPage() {
  const [cases, setCases] = useState<ActionRiskCase[]>([]);
  const [busy, setBusy] = useState(true);
  const [working, setWorking] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [selected, setSelected] = useState<ActionRiskCase | null>(null);
  const [reason, setReason] = useState('');
  const [automaticUnavailable, setAutomaticUnavailable] = useState(false);
  const saving = useRef(false);

  const refresh = useCallback(async () => {
    setBusy(true);
    setError('');
    try {
      const legacy = await loadActionRiskQueue();
      let automatic: ActionRiskCase[] = [];
      setAutomaticUnavailable(false);
      try { if (automaticPolicyAvailable) automatic = await loadAutomaticSuspensionCases(); }
      catch (cause) {
        // New rules/functions are deliberately not deployed for this version.
        // The existing manual queue must keep working on the live project.
        if ((cause as { code?: string }).code !== 'permission-denied') throw cause;
        setAutomaticUnavailable(true);
      }
      const openProviders = new Set(automatic.filter(item => item.caseStatus === 'open').map(item => item.id));
      setCases([...automatic, ...legacy.filter(item => !openProviders.has(item.id))]);
    }
    catch (cause) { setError(bookingError(cause)); }
    finally { setBusy(false); }
  }, []);
  useEffect(() => { void refresh(); }, [refresh]);

  async function saveStatus() {
    if (!selected?.account || saving.current) return;
    saving.current = true;
    const nextStatus = selected.accountStatus === 'suspended' ? 'active' : 'suspended';
    setWorking(selected.automaticCaseId || `${selected.id}:${selected.eventType}`);
    setError(''); setNotice('');
    try {
      const result = await updateProviderAccountStatus(selected.account, nextStatus, reason);
      setNotice(nextStatus === 'suspended'
        ? `${selected.name} was suspended. Existing bookings were kept in their current state.${selected.role === 'owner' ? '' : ' The public listing was hidden and its previous visibility was recorded.'}`
        : selected.role === 'owner'
          ? `${selected.name} was reactivated.`
          : result.listingVisibility === 'active'
            ? `${selected.name} was reactivated, and the public listing is visible again.`
            : result.listingVisibility === 'missing'
              ? `${selected.name} was reactivated. No public listing is published for this account.`
            : result.listingCanBePublished
              ? `${selected.name} was reactivated. The public listing remains hidden; the provider can publish it from Public Listing.`
              : `${selected.name} was reactivated, but the public listing remains hidden because current publishing requirements are not met.`);
      setSelected(null); setReason('');
      await refresh();
    } catch (cause) { setError(bookingError(cause)); }
    finally { saving.current = false; setWorking(null); }
  }

  return <div className="space-y-6">
    <div className="flex flex-wrap items-start justify-between gap-4">
      <div><p className="mb-2 text-[10px] font-semibold tracking-[.16em] text-slate-400">ACCOUNT SAFETY</p><h2 className="text-2xl font-semibold tracking-tight">Action Review</h2><p className="mt-2 max-w-2xl text-xs leading-5 text-slate-500">{automaticPolicyAvailable ? 'Automatic suspension cases and historical manual-review records.' : 'Accounts with four or more matching actions in the last 30 days appear here for manual review.'} Owner cancellations and provider declines are counted separately.</p></div>
      <button className="secondary inline-flex items-center gap-2" onClick={() => void refresh()} disabled={busy}><RefreshCw size={15} className={busy ? 'animate-spin' : ''} />Refresh</button>
    </div>
    <div className="notice flex items-start gap-2"><AlertTriangle size={16} className="mt-0.5 shrink-0" /><p>Counts come from booking records and may omit actions from older app versions. Suspension requires an admin decision; reaching four actions does not automatically suspend an account.</p></div>
    {automaticUnavailable && <p className="notice">Automatic policy records are unavailable under the current deployed rules. Manual review remains available.</p>}
    {error && !selected && <p role="alert" className="notice">{error}</p>}
    {notice && <p role="status" className="rounded-md border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">{notice}</p>}
    {busy && <p role="status" className="admin-panel p-6 text-sm text-slate-500">Loading recent booking activity…</p>}
    {!busy && !error && cases.length === 0 && <div className="admin-panel p-7 text-center"><CheckCircle2 size={24} className="mx-auto text-emerald-600" /><h3 className="mt-3 font-semibold">No accounts need review</h3><p className="mt-1 text-sm text-slate-500">No account has reached four matching actions in the last 30 days.</p></div>}
    {!busy && cases.map(item => {
      const key = item.automaticCaseId || `${item.id}:${item.eventType}`;
      const updating = working === key;
      return <section key={key} className="admin-panel overflow-hidden">
        {item.automaticCaseId && <p className="px-5 pt-4 text-xs font-semibold text-blue-800">Automatic suspension ? {item.caseStatus} ? Case {item.automaticCaseId}</p>}
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 p-5">
          <div className="flex items-start gap-3"><span className="rounded-lg bg-amber-50 p-2 text-amber-700"><ShieldAlert size={19} /></span><div><div className="flex flex-wrap items-center gap-2"><h3 className="font-semibold text-slate-900">{item.name}</h3><span className="rounded-full bg-amber-100 px-2.5 py-1 text-[10px] font-semibold text-amber-900">{item.count} actions</span><span className={`rounded-full px-2.5 py-1 text-[10px] font-semibold ${item.accountStatus === 'suspended' ? 'bg-red-100 text-red-800' : 'bg-emerald-50 text-emerald-800'}`}>{item.accountStatus === 'suspended' ? 'Suspended' : 'Active'}</span></div><p className="mt-1 text-xs text-slate-500">{item.role === 'owner' ? 'Vehicle owner' : formatRoleLabel(item.account?.role ?? item.role)} · {actionLabel(item)}</p></div></div>
          <button className="secondary" disabled={updating} onClick={() => { setSelected(item); setReason(''); setError(''); }}>View / Review</button>
        </div>
      </section>;
    })}
    {selected && <ActionReviewModal key={selected.automaticCaseId || selected.id + ":" + selected.eventType} item={selected} working={working !== null} reason={reason} error={error} automatic={automaticPolicyAvailable} onReason={setReason} onClose={() => { if (!saving.current) { setSelected(null); setReason(''); setError(''); } }} onSave={() => void saveStatus()} />}
  </div>;
}
