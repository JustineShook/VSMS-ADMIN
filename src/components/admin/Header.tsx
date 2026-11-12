import { Bell, Menu, Search } from 'lucide-react';
export function Header({ onMenu, onNotifications, unreadCount = 0, title = 'Dashboard' }: { onMenu: () => void; onNotifications: () => void; unreadCount?: number; title?: string }) {
  return <header className="sticky top-0 z-20 flex h-20 shrink-0 items-center justify-between gap-4 border-b border-blue-100 bg-white px-4 sm:px-8">
    <div className="flex items-center gap-3"><button className="admin-icon lg:hidden" onClick={onMenu} aria-label="Open navigation"><Menu size={21} /></button><h1 className="text-lg font-semibold tracking-tight">{title}</h1></div>
    <div className="flex items-center gap-2 sm:gap-5">
      <label className="hidden items-center gap-2 rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-slate-400 md:flex"><Search size={16} /><input className="w-36 bg-transparent text-xs outline-none lg:w-44" placeholder="Search workspace…" aria-label="Search workspace (preview only)" disabled /><span className="text-[9px]">PREVIEW</span></label>
      <button className="admin-icon relative" onClick={onNotifications} aria-label={unreadCount ? `Notifications, ${unreadCount} unread` : 'Notifications'} title="Admin notifications"><Bell size={19} />{unreadCount > 0 && <span className="absolute -right-1 -top-1 inline-flex min-h-4 min-w-4 items-center justify-center rounded-full bg-brand px-1 text-[9px] font-semibold text-white">{unreadCount > 99 ? '99+' : unreadCount}</span>}</button>

    </div>
  </header>;
}
