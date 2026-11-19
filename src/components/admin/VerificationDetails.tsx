import { useEffect, useRef, useState } from 'react';
import { ExternalLink, X } from 'lucide-react';
import type { Application } from '../../types/verification';
import { approvalProblem, display, documentUrl, field, roleLabels, formatRoleLabel, formatCategoryLabel } from '../../lib/verification';
import { loadApplicantName, reviewApplication, verificationError } from '../../services/verification';

function labelFor(key: string): string {
  return key.replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/[_-]+/g, ' ').replace(/^\w/, value => value.toUpperCase());
}

function isTimestamp(value: unknown): value is { toDate: () => Date } {
  return !!value && typeof value === 'object' && 'toDate' in value && typeof value.toDate === 'function';
}

function isSensitiveKey(key: string): boolean {
  return /date.?of.?birth|birth.?date|government.?id|id.?number|full.?id.?number/i.test(key);
}

function importantField(key: string): boolean {
  return /fullName|businessName|companyName|contactPerson|phone|address|serviceArea|^name$/i.test(key);
}

function detailClass(key: string): string {
  return `min-w-0 rounded-xl border p-4 ${importantField(key) ? 'border-blue-100 bg-blue-50/60' : 'border-slate-100 bg-slate-50/70'}`;
}

function MechanicProfileFields({ data }: { data: Record<string, unknown> }) {
  const entries = Object.entries(data).filter(([, value]) => value !== undefined && value !== null);
  const nested = entries.filter(([, value]) => typeof value === 'object' && !Array.isArray(value) && !isTimestamp(value));
  const arrays = entries.filter(([, value]) => Array.isArray(value));
  const scalars = entries.filter(([, value]) => !Array.isArray(value) && (typeof value !== 'object' || isTimestamp(value)) && !documentUrl(value));
  const files = entries.filter(([key, value]) => !isSensitiveKey(key) && documentUrl(value));

  return <div className="space-y-4">
    {scalars.length > 0 && <dl className="grid gap-3 sm:grid-cols-2">{scalars.map(([key, value]) => {
      const url = documentUrl(value);
      return <div key={key} className={detailClass(key)}><dt className="text-sm text-slate-500">{labelFor(key)}</dt><dd className={`mt-1.5 break-words text-sm leading-6 ${importantField(key) ? 'font-semibold text-slate-900' : 'text-slate-700'}`}>{isSensitiveKey(key) ? 'Hidden for privacy' : isTimestamp(value) ? value.toDate().toLocaleString() : url ? <a href={url} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer" className="inline-flex items-center gap-1 text-brand underline">Open submitted file <ExternalLink size={13} /></a> : (['role', 'providerRole', 'bookingType'].includes(key) ? formatRoleLabel(value) : ['category', 'providerCategory'].includes(key) ? formatCategoryLabel(value) : display(value))}</dd></div>;
    })}</dl>}
    {files.length > 0 && <section className="rounded-xl border border-blue-100 bg-blue-50/40 p-4"><h4 className="text-sm font-semibold text-slate-900">Submitted documents</h4><p className="mt-1 text-xs leading-5 text-slate-500">Open the original file in a new tab to review it.</p><div className="mt-3 grid gap-3 sm:grid-cols-2">{files.map(([key, value]) => <a key={key} href={documentUrl(value)!} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer" className="flex min-w-0 items-center justify-between gap-3 rounded-lg border border-blue-200 bg-white p-3 text-sm font-semibold text-brand hover:bg-blue-50"><span className="break-words">{labelFor(key).replace(/ Url$/, '')}</span><ExternalLink size={16} className="shrink-0" /></a>)}</div></section>}
    {arrays.map(([key, value]) => <div key={key} className={detailClass(key)}><h4 className="mb-2 text-sm font-medium text-slate-500">{labelFor(key)}</h4><p className="break-words text-sm leading-6">{Array.isArray(value) ? value.map(item => typeof item === 'object' ? JSON.stringify(item) : display(item)).join(', ') || 'Not provided' : display(value)}</p></div>)}
    {nested.map(([key, value]) => <section key={key} className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5"><h4 className="mb-4 border-b border-slate-100 pb-3 text-base font-semibold text-slate-900">{labelFor(key)}</h4><MechanicProfileFields data={value as Record<string, unknown>} /></section>)}
  </div>;
}

const fields = {
  owner: [],
  homegarage: [],
  'onsite-mechanic': [],
  'towing-company': [
    ['Business name', 'company.companyName'], ['Representative', 'representative.fullName'], ['Phone', 'company.phone'], ['Address', 'company.address'], ['City / municipality', 'company.cityMunicipality'],
    ['Operating hours', 'company.operatingHours'], ['Services', 'services.towingServices'], ['Service area', 'services.serviceArea'], ['Vehicles supported', 'services.vehicleTypesSupported'], ['Business registration number', 'businessDocuments.permitOrRegistrationNumber'],
  ],
  'shop-owner': [['Business name', 'businessName'], ['Phone', 'phone'], ['Address', 'address'], ['Latitude', 'latitude'], ['Longitude', 'longitude'], ['Availability', 'status']],
};
const documents = {
  owner: [],
  homegarage: [],
  'onsite-mechanic': [],
  'towing-company': [['Representative ID', 'representative.validIdUrl'], ['Business permit / registration', 'businessDocuments.permitOrRegistrationUrl']],
  'shop-owner': [],
};
export function VerificationDetails({ application, onClose, onSaved }: { application: Application; onClose: () => void; onSaved: (message: string) => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [decision, setDecision] = useState<'VERIFIED' | 'REJECTED' | null>(null);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);
  const [error, setError] = useState('');
  const [applicant, setApplicant] = useState('Loading…');
  useEffect(() => { dialog.current?.showModal(); }, []);
  useEffect(() => {
    let active = true;
    void loadApplicantName(application.uid).then(name => { if (active) setApplicant(name); }, () => { if (active) setApplicant('Could not load account name'); });
    return () => { active = false; };
  }, [application.uid]);
  const problem = approvalProblem(application);
  const shopSubmission = application.role === 'shop-owner' && application.path.includes('/shopVerification/');
  const displayedFields = shopSubmission ? [['Business name', 'business.name'], ['Contact person', 'business.contactPerson'], ['Phone', 'business.phone'], ['Address', 'business.address'], ['Latitude', 'business.latitude'], ['Longitude', 'business.longitude']] : fields[application.role];
  const displayedDocuments = shopSubmission ? [['Business permit', 'documents.businessPermitUrl'], ['ID front', 'documents.validIdFrontUrl'], ['ID back', 'documents.validIdBackUrl'], ['Face photo', 'documents.facePhotoUrl'], ['Supporting document', 'documents.supportingDocumentUrl']] : documents[application.role];
  async function save() {
    if (!decision || pending.current) return;
    if (decision === 'REJECTED' && (reason.trim().length < 5 || reason.trim().length > 500)) {
      setError('Enter a rejection reason of 5–500 characters.');
      return;
    }
    pending.current = true;
    setBusy(true); setError('');
    try {
      await reviewApplication(application, decision, reason);
      onSaved(`${application.name} ${decision === 'VERIFIED' ? 'approved' : 'rejected'}. ${decision === 'VERIFIED' && application.role !== 'owner' ? 'The provider can publish through the mobile Public Listing screen.' : decision === 'REJECTED' ? 'The rejection reason was saved.' : 'The vehicle owner verification was saved.'}`);
    } catch (err) { setError(verificationError(err)); }
    finally { pending.current = false; setBusy(false); }
  }
  function cancelRejection() {
    if (pending.current) return;
    setDecision(null); setReason(''); setError('');
  }
  if (decision === 'REJECTED') return <dialog ref={dialog} onCancel={event => { event.preventDefault(); cancelRejection(); }} aria-labelledby="reject-verification-title" className="verification-dialog m-auto max-h-[90dvh] w-[calc(100%_-_2rem)] max-w-lg overflow-y-auto rounded-lg border border-slate-200 bg-white p-0 text-slate-800 shadow-xl backdrop:bg-slate-900/40">
    <div className="flex items-start justify-between gap-4 border-b border-slate-200 p-5"><h2 id="reject-verification-title" className="text-lg font-semibold">Reject application</h2><button type="button" className="admin-icon" onClick={cancelRejection} disabled={busy} aria-label="Close rejection confirmation"><X size={20} /></button></div>
    <form className="space-y-4 p-5" onSubmit={event => { event.preventDefault(); void save(); }}>
      <p className="text-sm">Reject the application from <strong>{application.name}</strong>?</p>
      <p className="break-all text-xs text-slate-500">{roleLabels[application.role]} · Account ID: {application.uid}</p>
      <div><label htmlFor="rejection-reason" className="mb-2 block text-sm font-medium">Rejection reason</label><textarea id="rejection-reason" className="field min-h-28" value={reason} onChange={event => setReason(event.target.value)} required minLength={5} maxLength={500} disabled={busy} autoFocus aria-describedby="rejection-reason-hint" /><p id="rejection-reason-hint" className="mt-2 text-xs text-slate-500">Enter 5–500 characters. This reason will be shared with the applicant.</p></div>
      {error && <p role="alert" className="notice">{error}</p>}
      {busy && <p role="status" className="text-sm text-slate-500">Saving rejection...</p>}
      <div className="flex flex-wrap gap-3"><button type="submit" className="primary" disabled={busy || reason.trim().length < 5 || reason.trim().length > 500}>{busy ? 'Saving...' : 'Confirm rejection'}</button><button type="button" className="secondary" onClick={cancelRejection} disabled={busy}>Cancel</button></div>
    </form>
  </dialog>;
  return <dialog ref={dialog} onCancel={event => { event.preventDefault(); if (!pending.current) onClose(); }} aria-labelledby="verification-title" className="verification-dialog m-auto max-h-[90dvh] w-[calc(100%_-_2rem)] max-w-[880px] overflow-y-auto rounded-2xl border border-slate-200 bg-white p-0 text-slate-800 shadow-xl backdrop:bg-slate-900/40">
    <div className="sticky top-0 z-10 flex items-start justify-between gap-4 border-b border-slate-200 bg-white px-5 py-5 sm:px-7"><div className="min-w-0"><p className="text-xs font-semibold uppercase tracking-widest text-brand">User verification</p><h2 id="verification-title" className="mt-2 break-words text-2xl font-semibold tracking-tight text-slate-900">{application.name}</h2><div className="mt-3 flex flex-wrap items-center gap-2"><span className="rounded-md bg-slate-100 px-2.5 py-1 text-sm font-medium text-slate-600">{roleLabels[application.role]}</span><span className="rounded-md border border-amber-200 bg-amber-50 px-2.5 py-1 text-sm font-semibold text-amber-800">{application.legacy ? 'Unverified legacy shop' : 'Pending review'}</span></div></div><button className="admin-icon" onClick={onClose} disabled={busy} aria-label="Close verification details"><X size={20} /></button></div>
    <div className="space-y-6 bg-slate-50/40 p-5 sm:p-7">
      <section aria-labelledby="verification-overview" className="rounded-xl border border-blue-100 bg-blue-50/50 p-5"><h3 id="verification-overview" className="text-base font-semibold text-slate-900">Application overview</h3><dl className="mt-4 grid gap-5 sm:grid-cols-2"><div className="min-w-0"><dt className="text-sm text-slate-500">Account holder</dt><dd className="mt-1 break-words text-base font-semibold text-slate-900">{applicant}</dd></div><div><dt className="text-sm text-slate-500">Submitted</dt><dd className="mt-1 text-sm font-medium leading-6 text-slate-800">{application.submitted}</dd></div><div className="min-w-0 sm:col-span-2"><dt className="text-xs text-slate-500">Account ID</dt><dd className="mt-1 break-all font-mono text-xs leading-5 text-slate-600">{application.uid}</dd></div></dl></section>
      {application.legacy && <p className="rounded border border-amber-200 bg-amber-50 p-3 text-xs leading-5">The existing shop model has no submission or document-upload workflow. This is an unverified shop profile, not a submitted application. Confirm the business independently before approving it.</p>}
      {application.role === 'owner' || application.role === 'homegarage' ? <MechanicProfileFields data={application.data} /> : application.role === 'onsite-mechanic' ? <div className="space-y-4">{['personal', 'professional', 'identification', 'credentials'].map(group => {
        const value = application.data[group];
        return value && typeof value === 'object' && !Array.isArray(value) ? <section key={group} className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5"><h3 className="mb-4 border-b border-slate-100 pb-3 text-base font-semibold text-slate-900">{labelFor(group)}</h3><MechanicProfileFields data={value as Record<string, unknown>} /></section> : null;
      })}</div> : <section className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5"><h3 className="mb-4 text-base font-semibold text-slate-900">Business and contact details</h3><dl className="grid gap-3 sm:grid-cols-2">{displayedFields.map(([label, path]) => <div key={path} className={detailClass(path)}><dt className="text-sm text-slate-500">{label}</dt><dd className="mt-1.5 break-words text-sm font-semibold leading-6 text-slate-900">{display(field(application.data, path))}</dd></div>)}</dl></section>}
      {application.role !== 'onsite-mechanic' && application.role !== 'owner' && application.role !== 'homegarage' && <section className="rounded-xl border border-blue-100 bg-blue-50/40 p-4 sm:p-5"><h3 className="text-base font-semibold text-slate-900">Submitted documents</h3><p className="mt-1 text-xs text-slate-500">Opens the original submitted file in a new tab.</p><div className="mt-4 grid gap-3 sm:grid-cols-2">{displayedDocuments.map(([label, path]) => {
        const url = documentUrl(field(application.data, path));
        return <div key={path} className="text-sm">{url ? <a href={url} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer" className="flex items-center justify-between gap-3 rounded-lg border border-blue-200 bg-white p-4 font-semibold text-brand hover:bg-blue-50">{label}<ExternalLink size={14} /></a> : <span className="text-slate-500">{label}: no supported document URL provided</span>}</div>;
      })}{application.role === 'shop-owner' && !shopSubmission && <p className="text-sm text-slate-500">No verification documents were provided in this legacy shop record.</p>}</div></section>}
      <p className="rounded-xl border border-slate-200 bg-white p-4 text-sm leading-6 text-slate-600">{application.role === 'owner' ? 'Review the identity details and submitted documents before making a decision. Verification updates the vehicle owner?s account status.' : 'Approval does not publish a listing automatically. Any existing listing is hidden until the approved provider republishes it through the mobile app. Private documents are never copied to public listings.'}</p>
      {problem && <p className="notice">{problem}</p>}
      {error && <p role="alert" className="notice">{error}</p>}
    </div>
    <div className="sticky bottom-0 border-t border-slate-200 bg-white p-5 shadow-[0_-4px_16px_rgba(15,23,42,0.04)] sm:px-7">
      {!decision && <p className="mb-3 text-sm font-medium text-slate-600">Review all submitted details before approving or rejecting.</p>}
      {!decision ? <div className="flex flex-wrap gap-3"><button className="primary" disabled={!!problem} onClick={() => setDecision('VERIFIED')}>Approve</button><button className="secondary border-red-200 text-red-700 hover:bg-red-50" onClick={() => { setReason(''); setError(''); setDecision('REJECTED'); }}>Reject</button></div> : <div className="space-y-3 rounded-lg border border-slate-200 bg-slate-50 p-4">
        <p className="text-sm font-semibold">Confirm {decision === 'VERIFIED' ? 'approval' : 'rejection'} of {application.name}?</p>
        <div><label htmlFor="rejection-reason" className="mb-2 block text-sm font-medium">Note to applicant (optional)</label><textarea id="rejection-reason" className="field min-h-24" value={reason} onChange={event => setReason(event.target.value)} maxLength={500} disabled={busy} aria-describedby="approval-note-hint" /><p id="approval-note-hint" className="mt-2 text-xs text-slate-500">This note will be shared with the applicant.</p></div>
        <div className="flex flex-wrap gap-3"><button className="primary" disabled={busy} onClick={() => void save()}>{busy ? 'Saving…' : 'Confirm decision'}</button><button className="secondary" disabled={busy} onClick={() => { setDecision(null); setError(''); }}>Cancel</button></div>
      </div>}
    </div>
  </dialog>;
}
