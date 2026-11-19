import { useEffect, useRef, useState } from 'react';
import { ExternalLink, X } from 'lucide-react';
import { bookingError, loadProviderDemoSubscription, loadProviderVerificationData } from '../../services/bookings';
import type { ProviderListing } from '../../services/bookings';
import { display, documentUrl, formatRoleLabel, formatCategoryLabel } from '../../lib/verification';

function labelFor(key: string): string {
  return key.replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/[_-]+/g, ' ').replace(/^\w/, value => value.toUpperCase());
}

function timestamp(value: unknown): string | null {
  if (value && typeof value === 'object' && 'toDate' in value && typeof value.toDate === 'function') {
    return (value.toDate() as Date).toLocaleString();
  }
  return null;
}

function fieldStyle(key: string): string {
  const important = /fullName|businessName|companyName|contactPerson|phone|address|serviceArea|verificationStatus|^name$/i.test(key);
  return `min-w-0 rounded-xl border p-4 ${important ? 'border-blue-100 bg-blue-50/60' : 'border-slate-100 bg-slate-50/70'}`;
}

function ProfileFields({ data, prefix = '' }: { data: Record<string, unknown>; prefix?: string }) {
  const entries = Object.entries(data).filter(([, value]) => value !== undefined && value !== null);
  const nested = entries.filter(([, value]) => value !== null && typeof value === 'object' && !Array.isArray(value) && !('toDate' in value));
  const arrays = entries.filter(([, value]) => Array.isArray(value));
  const scalars = entries.filter(([, value]) => !Array.isArray(value) && !documentUrl(value) && (typeof value !== 'object' || (value !== null && 'toDate' in value)));
  const files = entries.filter(([, value]) => documentUrl(value));

  return <div className="space-y-5">
    {scalars.length > 0 && <dl className="grid gap-3 sm:grid-cols-2">{scalars.map(([key, value]) => {
      const nestedTimestamp = timestamp(value);
      const safeUrl = documentUrl(value);
      return <div key={`${prefix}${key}`} className={fieldStyle(key)}><dt className="text-sm text-slate-500">{labelFor(key)}</dt><dd className="mt-1.5 break-words text-sm font-semibold leading-6 text-slate-900">{nestedTimestamp ?? (safeUrl ? <a href={safeUrl} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer" className="inline-flex items-center gap-1 text-brand underline">Open submitted file <ExternalLink size={13} /></a> : (['role', 'providerRole', 'bookingType'].includes(key) ? formatRoleLabel(value) : ['category', 'providerCategory'].includes(key) ? formatCategoryLabel(value) : display(value)))}</dd></div>;
    })}</dl>}
    {files.length > 0 && <section className="rounded-xl border border-blue-100 bg-blue-50/40 p-4 sm:p-5"><h4 className="text-base font-semibold text-slate-900">Submitted documents</h4><p className="mt-1 text-xs leading-5 text-slate-500">Open the original file in a new tab to review it.</p><div className="mt-4 grid gap-3 sm:grid-cols-2">{files.map(([key, value]) => <a key={`${prefix}${key}`} href={documentUrl(value)!} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer" className="flex min-w-0 items-center justify-between gap-3 rounded-lg border border-blue-200 bg-white p-4 text-sm font-semibold text-brand hover:bg-blue-50"><span className="break-words">{labelFor(key).replace(/ Url$/, '')}</span><ExternalLink size={16} className="shrink-0" /></a>)}</div></section>}
    {arrays.map(([key, value]) => <div key={`${prefix}${key}`} className={fieldStyle(key)}><h4 className="mb-2 text-sm font-medium text-slate-500">{labelFor(key)}</h4><p className="break-words text-sm leading-6 text-slate-800">{Array.isArray(value) ? value.map(item => typeof item === 'object' ? JSON.stringify(item) : display(item)).join(', ') || 'Not provided' : display(value)}</p></div>)}
    {nested.map(([key, value]) => <section key={`${prefix}${key}`} className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5"><h4 className="mb-4 border-b border-slate-100 pb-3 text-base font-semibold text-slate-900">{labelFor(key)}</h4><ProfileFields data={value as Record<string, unknown>} prefix={`${prefix}${key}.`} /></section>)}
  </div>;
}

export function ProviderVerificationProfile({ provider, onClose }: { provider: ProviderListing; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [data, setData] = useState<Record<string, unknown> | null>(null);
  const [subscription, setSubscription] = useState<Awaited<ReturnType<typeof loadProviderDemoSubscription>> | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(true);
  useEffect(() => { dialog.current?.showModal(); }, []);
  useEffect(() => {
    let active = true;
    void Promise.all([
      loadProviderVerificationData(provider),
      provider.role === 'owner' ? Promise.resolve(null) : loadProviderDemoSubscription(provider),
    ]).then(([value, subscriptionValue]) => { if (active) { setData(value); setSubscription(subscriptionValue); } }, reason => { if (active) setError(bookingError(reason)); }).finally(() => { if (active) setBusy(false); });
    return () => { active = false; };
  }, [provider]);

  return <dialog ref={dialog} onCancel={event => { event.preventDefault(); onClose(); }} aria-labelledby="provider-profile-title" className="provider-profile-dialog m-auto max-h-[90dvh] w-[calc(100%_-_2rem)] max-w-[880px] overflow-y-auto rounded-2xl border border-slate-200 bg-white p-0 text-slate-800 shadow-xl backdrop:bg-slate-900/40">
    <div className="sticky top-0 z-10 flex items-start justify-between gap-4 border-b border-slate-200 bg-white px-5 py-5 sm:px-7"><div className="min-w-0"><p className="text-xs font-semibold uppercase tracking-widest text-brand">Provider information</p><h2 id="provider-profile-title" className="mt-2 break-words text-2xl font-semibold tracking-tight text-slate-900">{provider.name}</h2><p className="mt-3 inline-flex rounded-md bg-slate-100 px-2.5 py-1 text-sm font-medium capitalize text-slate-600">{(['onsite-mechanic', 'shop-owner'].includes(provider.role) ? formatRoleLabel(provider.role) : labelFor(provider.role))}</p></div><button className="admin-icon" onClick={onClose} aria-label="Close provider profile"><X size={20} /></button></div>
    <div className="space-y-6 bg-slate-50/40 p-5 sm:p-7">
      <section aria-labelledby="provider-overview-title" className="rounded-xl border border-blue-100 bg-blue-50/50 p-4 sm:p-5">
        <h3 id="provider-overview-title" className="text-base font-semibold text-slate-900">Account overview</h3>
        <dl className="provider-overview mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <div><dt className="text-sm text-slate-500">Account</dt><dd className={`mt-2 inline-flex rounded-md px-2.5 py-1 text-sm font-semibold ${provider.accountStatus === 'active' ? 'bg-emerald-50 text-emerald-700' : 'bg-red-50 text-red-700'}`}>{provider.accountStatus === 'active' ? 'Active' : 'Suspended'}</dd></div>
          {provider.role !== 'owner' && <>
            <div><dt className="text-sm text-slate-500">Listing</dt><dd className="mt-1 text-sm font-medium capitalize">{provider.listingVisibility === 'missing' ? 'Not published' : provider.listingVisibility}</dd></div>
            <div><dt className="text-sm text-slate-500">Availability</dt><dd className="mt-1 text-sm font-medium capitalize">{provider.availability}</dd></div>
            <div><dt className="text-sm text-slate-500">Service area</dt><dd className="mt-1 break-words text-sm font-medium">{provider.serviceArea}</dd></div>
            <div className="sm:col-span-2"><dt className="text-sm text-slate-500">Services</dt><dd className="mt-1 break-words text-sm font-medium">{provider.services.join(', ') || 'Not provided'}</dd></div>
          </>}
          {provider.phone && <div><dt className="text-sm text-slate-500">Phone</dt><dd className="mt-1 break-words text-sm font-medium">{provider.phone}</dd></div>}
          <div className="sm:col-span-2 lg:col-span-3"><dt className="text-sm text-slate-500">Firebase UID</dt><dd className="mt-1 break-all font-mono text-xs text-slate-700">{provider.id}</dd></div>
        </dl>
      </section>
      <p className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-xs leading-5 text-amber-900">This view contains private information submitted for provider verification. Keep it within authorized administration.</p>
      {busy && <p role="status" className="text-sm text-slate-500">Loading submitted profile…</p>}
      {error && <p role="alert" className="notice">{error}</p>}
      {data && <section aria-labelledby="submitted-profile-title" className="space-y-4"><div className="border-b border-slate-200 pb-3"><h3 id="submitted-profile-title" className="text-base font-semibold text-slate-900">Submitted verification details</h3><p className="mt-1 text-xs text-slate-500">Information supplied by this account for review.</p></div><ProfileFields data={data} /></section>}
      {subscription && <section className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
        <h3 className="font-semibold">Demo subscription</h3>
        <dl className="provider-overview mt-4 grid gap-3 text-sm sm:grid-cols-2">
          <div><dt className="text-sm text-slate-500">Status</dt><dd className="mt-1 capitalize">{subscription.status}</dd></div>
          <div><dt className="text-sm text-slate-500">Plan</dt><dd className="mt-1">{subscription.plan ?? 'None'}</dd></div>
          <div><dt className="text-sm text-slate-500">Demo amount</dt><dd className="mt-1">{subscription.demoAmount === null ? '—' : `₱${subscription.demoAmount.toLocaleString('en-PH')} · Demo only`}</dd></div>
          <div><dt className="text-sm text-slate-500">Expiry</dt><dd className="mt-1">{subscription.expiresAt?.toLocaleString() ?? '—'}</dd></div>
        </dl>
        <h4 className="mt-5 text-sm font-semibold">Demo transaction history</h4>
        {subscription.history.length ? <ul className="mt-3 space-y-3">{subscription.history.map(item => <li key={item.id} className="rounded-xl border border-slate-100 bg-slate-50 p-4 text-sm">
          <p className="font-medium">{item.type === 'renewal' ? 'Manual demo renewal' : 'Demo activation'} · {item.plan}</p>
          <p className="mt-1 text-xs text-slate-500">₱{item.demoAmount.toLocaleString('en-PH')} · {item.durationDays} days · {item.createdAt?.toLocaleString() ?? 'Date unavailable'}</p>
          <p className="text-sm text-slate-500">Expires {item.expiresAt?.toLocaleString() ?? 'date unavailable'} · Demo only—no real money was charged.</p>
        </li>)}</ul> : <p className="mt-2 text-sm text-slate-500">No demo transactions.</p>}
        <p className="mt-3 text-xs text-slate-500">Read-only demo records. Subscription status does not restrict listings, discovery, bookings, or account access.</p>
      </section>}
    </div>
    <div className="sticky bottom-0 flex justify-end border-t border-slate-200 bg-white px-5 py-4 sm:px-7"><button type="button" className="secondary" onClick={onClose}>Close details</button></div>
  </dialog>;
}
