import { useEffect, useMemo, useRef, useState } from 'react';
import { Clock3, Search, ShieldAlert, X } from 'lucide-react';
import { subscribeToComplaints, updateComplaintReview } from '../services/complaints';
import type { Complaint, ComplaintStatus } from '../types/complaint';
import { BookingDetails } from '../components/admin/BookingDetails';
import type { RecentBooking } from '../services/bookings';

type Tab = 'All' | ComplaintStatus;
const tabs: Tab[] = ['All', 'Pending', 'Under Review', 'Resolved', 'Dismissed'];
const services: Record<Complaint['bookingType'], string> = {
  'onsite-mechanic': 'Independent Mechanic', 'towing-company': 'Towing', 'shop-owner': 'Repair Shop', homegarage: 'Home Garage',
};
function displayDate(value?: { toDate: () => Date }) {
  return value ? value.toDate().toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }) : '—';
}
function statusStyle(status: ComplaintStatus) {
  if (status === 'Pending') return 'bg-amber-50 text-amber-800';
  if (status === 'Under Review') return 'bg-blue-50 text-blue-700';
  if (status === 'Resolved') return 'bg-emerald-50 text-emerald-700';
  return 'bg-slate-100 text-slate-600';
}

export function ComplaintsPage() {
  const [items, setItems] = useState<Complaint[]>([]);
  const [tab, setTab] = useState<Tab>('All');
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<Complaint | null>(null);
  const [bookingForDetails, setBookingForDetails] = useState<RecentBooking | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    let unsubscribe: (() => void) | undefined;
    let mounted = true;
    void subscribeToComplaints(setItems, reason => { if (mounted) setError(reason.message); })
      .then(stop => { if (mounted) unsubscribe = stop; else stop(); })
      .catch(reason => { if (mounted) setError(reason instanceof Error ? reason.message : 'Could not load complaints.'); })
      .finally(() => { if (mounted) setLoading(false); });
    return () => { mounted = false; unsubscribe?.(); };
  }, []);
  const counts = useMemo(() => ({ All: items.length, Pending: items.filter(item => item.status === 'Pending').length,
    'Under Review': items.filter(item => item.status === 'Under Review').length,
    Resolved: items.filter(item => item.status === 'Resolved').length,
    Dismissed: items.filter(item => item.status === 'Dismissed').length }), [items]);
  const visible = useMemo(() => {
    const term = search.trim().toLocaleLowerCase();
    return items.filter(item => (tab === 'All' || item.status === tab)
      && (!term || [item.id, item.bookingReference, services[item.bookingType], item.reporterName, item.reportedUserName, item.category].some(value => value.toLocaleLowerCase().includes(term))));
  }, [items, search, tab]);
  return <div className="space-y-6">
    <header className="flex flex-wrap items-start justify-between gap-4"><div><p className="mb-2 text-[10px] font-semibold tracking-[.16em] text-slate-400">TRUST & SAFETY</p><h2 className="flex items-center gap-2 text-2xl font-semibold tracking-tight"><ShieldAlert size={23} className="text-brand" />Complaints</h2><p className="mt-2 text-xs text-slate-500">Review concerns reported by vehicle owners and providers.</p></div><span className="inline-flex items-center gap-2 rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-[10px] font-semibold tracking-wide text-emerald-900"><ShieldAlert size={14} />LIVE REPORTS</span></header>
    {error && <p role="alert" className="rounded border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</p>}
    <section className="admin-panel min-w-0"><div className="flex flex-col gap-4 border-b border-slate-100 px-5 py-4 lg:flex-row lg:items-center lg:justify-between"><div className="flex flex-wrap gap-1" role="tablist" aria-label="Filter complaints by status">{tabs.map(status => <button key={status} type="button" role="tab" aria-selected={tab === status} onClick={() => setTab(status)} className={`rounded-md px-3 py-2 text-xs font-medium ${tab === status ? 'bg-red-50 text-brand' : 'text-slate-500 hover:bg-slate-50'}`}>{status}<span className={`ml-2 rounded px-1.5 py-0.5 text-[10px] ${tab === status ? 'bg-white' : 'bg-slate-100'}`}>{counts[status]}</span></button>)}</div><label className="flex items-center gap-2 rounded-md border border-slate-200 px-3 py-2 text-slate-400"><Search size={14} /><input className="w-full bg-transparent text-xs text-slate-700 outline-none sm:w-60" placeholder="Search complaints…" aria-label="Search complaints" value={search} onChange={event => setSearch(event.target.value)} /></label></div>
      {loading ? <div className="px-5 py-14 text-center text-sm text-slate-500">Loading reports…</div> : visible.length === 0 ? <div className="px-5 py-14 text-center"><div className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-slate-50 text-slate-400"><Search size={18} /></div><h3 className="mt-3 text-sm font-semibold text-slate-700">No complaints found</h3><p className="mt-1 text-xs text-slate-500">Try another status tab or search term.</p></div> : <div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Complaints list"><table className="admin-table min-w-[1120px]"><thead><tr>{['Booking reference', 'Service type', 'Reporter', 'Reported user', 'Category', 'Date', 'Status', ''].map((label, index) => <th scope="col" key={`${label}-${index}`}>{label}</th>)}</tr></thead><tbody>{visible.map(item => <tr key={item.id}><td><button type="button" className="font-mono font-medium text-brand underline decoration-transparent underline-offset-2 hover:decoration-current" onClick={() => setSelected(item)}>{item.bookingReference}</button><span className="mt-1 block text-[9px] text-slate-400">{item.id}</span></td><td>{services[item.bookingType]}</td><td><span className="block font-medium text-slate-700">{item.reporterName}</span><span className="text-[10px] text-slate-400">{item.reporterType}</span></td><td><span className="block font-medium text-slate-700">{item.reportedUserName}</span><span className="text-[10px] text-slate-400">{item.reporterType === 'Provider' ? 'Vehicle Owner' : 'Provider'}</span></td><td>{item.category}</td><td>{displayDate(item.createdAt)}</td><td><span className={`rounded px-2 py-1 text-[10px] font-medium ${statusStyle(item.status)}`}>{item.status}</span></td><td><button type="button" className="secondary whitespace-nowrap" onClick={() => setSelected(item)}>View Details</button></td></tr>)}</tbody></table></div>}
      <div className="border-t border-slate-100 px-5 py-3 text-[10px] text-slate-400">{visible.length} of {counts[tab]} live reports · Reviews are saved to Firestore.</div>
    </section>
    {selected && <ComplaintDetails key={selected.id} complaint={selected} onClose={() => setSelected(null)} onViewBooking={() => setBookingForDetails({
      id: selected.bookingId,
      customer: selected.reporterType === 'Vehicle Owner' ? selected.reporterName : selected.reportedUserName,
      provider: selected.reporterType === 'Provider' ? selected.reporterName : selected.reportedUserName,
      service: services[selected.bookingType],
      category: selected.bookingType,
      status: 'unknown',
      createdAt: null,
    })} onSaved={item => { setItems(current => current.map(row => row.id === item.id ? item : row)); setSelected(item); }} />}
    {bookingForDetails && <BookingDetails key={bookingForDetails.id} booking={bookingForDetails} onClose={() => setBookingForDetails(null)} />}
  </div>;
}

function ComplaintDetails({ complaint, onClose, onViewBooking, onSaved }: { complaint: Complaint; onClose: () => void; onViewBooking: () => void; onSaved: (item: Complaint) => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const pending = useRef(false);
  const [mode, setMode] = useState<ComplaintStatus | null>(null);
  const [note, setNote] = useState(complaint.adminNote || '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => { dialog.current?.showModal(); }, []);
  async function save(status: ComplaintStatus) {
    if (pending.current) return;
    if ((status === 'Resolved' || status === 'Dismissed') && !note.trim()) { setError('Add an admin note before saving this decision.'); return; }
    pending.current = true;
    setSaving(true); setError('');
    try {
      await updateComplaintReview(complaint.id, status, note);
      onSaved({ ...complaint, status, adminNote: note.trim() });
      setMode(null);
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not save the review.'); }
    finally { pending.current = false; setSaving(false); }
  }
  return <dialog ref={dialog} onCancel={event => { event.preventDefault(); if (!pending.current) onClose(); }} aria-labelledby="complaint-title" className="complaint-dialog m-auto max-h-[90dvh] w-[calc(100%_-_2rem)] max-w-[880px] overflow-y-auto rounded-2xl border border-slate-200 bg-white p-0 text-slate-800 shadow-xl backdrop:bg-slate-900/40">
    <header className="sticky top-0 z-10 flex items-start justify-between gap-4 border-b border-slate-200 bg-white p-5 sm:px-7"><div className="min-w-0"><p className="text-xs font-semibold uppercase tracking-widest text-brand">Complaint review</p><h2 id="complaint-title" className="mt-2 break-words text-2xl font-semibold tracking-tight text-slate-900">{complaint.category}</h2><div className="mt-3 flex flex-wrap items-center gap-2"><span className={`rounded-md px-2.5 py-1 text-sm font-semibold ${statusStyle(complaint.status)}`}>{complaint.status}</span><span className="rounded-md bg-slate-100 px-2.5 py-1 text-sm font-medium text-slate-600">{services[complaint.bookingType]}</span></div><p className="mt-3 break-all font-mono text-xs leading-5 text-slate-500">Complaint ID: {complaint.id}</p></div><button type="button" className="admin-icon" disabled={saving} onClick={onClose} aria-label="Close complaint details"><X size={20} /></button></header>
    <div className="space-y-6 bg-slate-50/40 p-5 sm:p-7">
      <section aria-labelledby="complaint-overview" className="rounded-xl border border-blue-100 bg-blue-50/50 p-5"><h3 id="complaint-overview" className="text-base font-semibold text-slate-900">Report overview</h3><dl className="mt-4 grid gap-5 sm:grid-cols-2"><div className="min-w-0"><dt className="text-sm text-slate-500">Related booking</dt><dd className="mt-1 break-words text-base font-semibold text-slate-900">{complaint.bookingReference}</dd></div><div><dt className="text-sm text-slate-500">Submitted</dt><dd className="mt-1 text-sm font-medium leading-6">{displayDate(complaint.createdAt)}</dd></div><div><dt className="text-sm text-slate-500">Booking status when reported</dt><dd className="mt-1 text-sm font-semibold capitalize leading-6">{complaint.bookingStatusAtSubmission.replaceAll('_', ' ')}</dd></div>{complaint.reviewedAt && <div><dt className="text-sm text-slate-500">Last reviewed</dt><dd className="mt-1 text-sm font-medium leading-6">{displayDate(complaint.reviewedAt)}</dd></div>}</dl><button type="button" className="secondary mt-4" onClick={onViewBooking} disabled={!complaint.bookingId || saving}>View booking details</button></section>
      <section aria-labelledby="complaint-people" className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5"><h3 id="complaint-people" className="mb-4 text-base font-semibold text-slate-900">People involved</h3><div className="grid gap-3 sm:grid-cols-2"><Info title="Reporter" name={complaint.reporterName} detail={complaint.reporterType} /><Info title="Reported user" name={complaint.reportedUserName} detail={complaint.reporterType === 'Provider' ? 'Vehicle Owner' : 'Provider'} /></div></section>
      <section aria-labelledby="complaint-explanation" className="rounded-xl border border-amber-200 bg-amber-50/60 p-4 sm:p-5"><h3 id="complaint-explanation" className="text-base font-semibold text-amber-950">Report explanation</h3><p className="mt-3 whitespace-pre-wrap break-words text-sm leading-7 text-slate-800">{complaint.explanation || 'No explanation provided.'}</p></section>
      <section className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5"><label htmlFor="complaint-admin-note" className="mb-3 flex items-center gap-2 text-base font-semibold text-slate-900"><Clock3 size={17} className="text-slate-400" />Admin note</label><textarea id="complaint-admin-note" className="field min-h-32 resize-y" value={note} disabled={saving} onChange={event => setNote(event.target.value)} maxLength={2000} aria-describedby="complaint-note-hint" placeholder="Record your review findings and decision." /><div id="complaint-note-hint" className="mt-2 flex flex-wrap justify-between gap-2 text-xs leading-5 text-slate-500"><p>A note is required to resolve or dismiss this report.</p><span>{note.length}/2000</span></div></section>
    </div>
    <footer className="sticky bottom-0 border-t border-slate-200 bg-white p-5 sm:px-7">
      {error && <p role="alert" className="notice mb-4">{error}</p>}
      {saving && <p role="status" className="mb-3 text-sm text-slate-500">Saving complaint review…</p>}
      {mode ? <div className="space-y-3"><p className="text-sm font-semibold text-slate-900">{mode === 'Resolved' ? 'Resolve this complaint?' : 'Dismiss this complaint?'}</p><p className="text-sm leading-6 text-slate-500">Your admin note will be saved with this decision.</p><div className="flex flex-wrap justify-end gap-3"><button type="button" className="secondary" disabled={saving} onClick={() => setMode(null)}>Cancel</button><button type="button" className="primary" disabled={saving || !note.trim()} onClick={() => void save(mode)}>{saving ? 'Saving…' : `Confirm ${mode}`}</button></div></div> : <div className="flex flex-wrap items-center justify-between gap-3"><p className="text-sm text-slate-500">{complaint.status === 'Resolved' || complaint.status === 'Dismissed' ? 'This complaint review is complete.' : 'Review the report and related booking before deciding.'}</p><div className="flex flex-wrap gap-3"><button type="button" className="secondary" disabled={saving} onClick={onClose}>Close details</button>{complaint.status === 'Pending' && <button type="button" className="primary" disabled={saving} onClick={() => void save('Under Review')}>{saving ? 'Saving…' : 'Start Review'}</button>}{complaint.status === 'Under Review' && <><button type="button" className="secondary" disabled={saving} onClick={() => setMode('Dismissed')}>Dismiss</button><button type="button" className="primary" disabled={saving} onClick={() => setMode('Resolved')}>Resolve</button></>}</div></div>}
    </footer>
  </dialog>;
}
function Info({ title, name, detail }: { title: string; name: string; detail: string }) { return <div className="min-w-0 rounded-xl border border-blue-100 bg-blue-50/50 p-4"><h4 className="text-sm text-slate-500">{title}</h4><p className="mt-1.5 break-words text-base font-semibold text-slate-900">{name}</p><p className="mt-1 text-sm leading-6 text-slate-500">{detail}</p></div>; }
