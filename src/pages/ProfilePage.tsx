import { Avatar } from '../components/admin/Avatar';
import { useAuth } from '../hooks/useAuth';
import { ProfileActions } from '../components/admin/ProfileActions';
import { useContactPhone } from '../hooks/useContactPhone';

function accountDate(value?: string) {
  if (!value) return 'Not provided';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? 'Not provided' : date.toLocaleString();
}

const providerLabels: Record<string, string> = {
  password: 'Email and password',
  'google.com': 'Google',
  'facebook.com': 'Facebook',
  'apple.com': 'Apple',
  'github.com': 'GitHub',
  'microsoft.com': 'Microsoft',
  'twitter.com': 'Twitter',
  phone: 'Phone',
};

export function ProfilePage() {
  const { user, status } = useAuth();
  const contact = useContactPhone();
  const details = [
    ['Name', user?.displayName || 'Not provided'],
    ['Email', user?.email || 'Not provided'],
    ['Contact phone number', contact.loading ? 'Loading...' : contact.error ? 'Unavailable' : contact.number || 'Not provided'],
    ['Account ID', user?.uid || 'Not provided'],
    ['Access', status === 'admin' ? 'Administrator' : 'Not available'],
    ['Account created', accountDate(user?.metadata.creationTime)],
    ['Last sign-in', accountDate(user?.metadata.lastSignInTime)],
    ['Sign-in methods', [...new Set(user?.providerData.map(provider => providerLabels[provider.providerId] || 'Other sign-in provider') ?? [])].join(', ') || 'Not provided'],
  ];
  const groups = [
    { title: 'Personal details', description: 'Your account and contact information.', rows: details.slice(0, 3) },
    { title: 'Account details', description: 'Access and sign-in activity.', rows: details.slice(3) },
  ];
  const photoURL = user?.photoURL?.startsWith('https://') ? user.photoURL : null;
  return <div className="max-w-3xl space-y-5">
    <div><h2 id="profile-heading" className="text-xl font-semibold tracking-tight">My profile</h2><p className="mt-1 text-sm text-slate-500">Your personal information and account details.</p></div>
    <section className="admin-panel" aria-labelledby="profile-heading">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-slate-50/60 px-5 py-4 sm:px-6">
        <div className="flex min-w-0 items-center gap-3">
          {photoURL ? <img src={photoURL} alt="Account profile" referrerPolicy="no-referrer" className="h-10 w-10 shrink-0 rounded-full object-cover" /> : <Avatar name={user?.displayName || user?.email || 'Account'} />}
          <div className="min-w-0"><p className="break-words text-sm font-semibold [overflow-wrap:anywhere]">{user?.displayName || 'Name not provided'}</p><p className="mt-0.5 text-xs text-slate-500">Signed-in account</p></div>
        </div>
        <span className="rounded-full border border-blue-100 bg-blue-50 px-2.5 py-1 text-[11px] font-medium text-brand">{status === 'admin' ? 'Administrator' : 'Access not available'}</span>
      </div>
      {groups.map(({ title, description, rows }) => <div key={title} className="border-b border-slate-100 px-5 py-5 last:border-b-0 sm:px-6">
        <h3 className="text-sm font-semibold text-slate-800">{title}</h3>
        <p className="mt-1 text-xs text-slate-500">{description}</p>
        <dl className="mt-3 divide-y divide-slate-100">
          {rows.map(([label, value]) => <div key={label} className="grid gap-1 py-3 text-sm sm:grid-cols-[150px_minmax(0,1fr)] sm:gap-5"><dt className="text-xs leading-5 text-slate-500">{label}</dt><dd className={`min-w-0 break-words [overflow-wrap:anywhere] ${value === 'Not provided' || value === 'Not available' ? 'text-slate-400' : 'text-slate-700'} ${label === 'Account ID' ? 'font-mono text-xs leading-5' : ''}`}>{value}</dd></div>)}
        </dl>
      </div>)}
    </section>
    {contact.error && <p role="alert" className="text-sm text-red-700">{contact.error}</p>}
    <ProfileActions key={user?.uid || 'signed-out'} />
  </div>;
}
