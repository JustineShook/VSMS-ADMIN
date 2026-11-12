import { useEffect, useId, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';

export function ProfileActionModal({ title, busy, onClose, children }: { title: string; busy: boolean; onClose: () => void; children: ReactNode }) {
  const titleId = useId();
  const panel = useRef<HTMLElement>(null);
  const latest = useRef({ busy, onClose });
  latest.current = { busy, onClose };

  useEffect(() => {
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const focusable = () => Array.from(panel.current?.querySelectorAll<HTMLElement>('input:not(:disabled), button:not(:disabled), a[href], iframe, [tabindex="0"]') ?? [])
      .filter(element => element.getClientRects().length > 0);
    (panel.current?.querySelector<HTMLElement>('input:not(:disabled)') ?? panel.current)?.focus();

    // Google can render its reCAPTCHA challenge outside the modal's DOM tree.
    function captchaFrame(element: Element | null) {
      if (!(element instanceof HTMLIFrameElement)) return false;
      try {
        const url = new URL(element.src);
        return url.protocol === 'https:' && ['www.google.com', 'www.recaptcha.net', 'recaptcha.google.com'].includes(url.hostname) && url.pathname.startsWith('/recaptcha/');
      } catch { return false; }
    }
    function focusInside(event: FocusEvent) {
      const target = event.target instanceof Element ? event.target : null;
      if (target && !panel.current?.contains(target) && !captchaFrame(target)) (focusable()[0] ?? panel.current)?.focus();
    }
    function keydown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        event.preventDefault(); event.stopPropagation();
        if (!latest.current.busy) latest.current.onClose();
      } else if (event.key === 'Tab' && !captchaFrame(document.activeElement)) {
        const elements = focusable();
        const first = elements[0]; const last = elements.at(-1);
        if (!first) { event.preventDefault(); panel.current?.focus(); }
        else if (event.shiftKey && (document.activeElement === first || document.activeElement === panel.current)) { event.preventDefault(); last?.focus(); }
        else if (!event.shiftKey && (document.activeElement === last || !panel.current?.contains(document.activeElement))) { event.preventDefault(); first.focus(); }
      }
    }
    document.addEventListener('keydown', keydown, true);
    document.addEventListener('focusin', focusInside);
    return () => {
      document.removeEventListener('keydown', keydown, true);
      document.removeEventListener('focusin', focusInside);
      document.body.style.overflow = previousOverflow;
      if (previousFocus?.isConnected) previousFocus.focus();
    };
  }, []);

  return createPortal(<div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-3 sm:p-6">
    <section ref={panel} role="dialog" aria-modal="true" aria-labelledby={titleId} aria-busy={busy} tabIndex={-1} className="max-h-[90dvh] w-full max-w-lg overflow-y-auto rounded-lg border border-slate-200 bg-white text-slate-800 shadow-xl">
      <div className="flex items-center justify-between gap-4 border-b border-slate-200 px-5 py-4 sm:px-6">
        <h2 id={titleId} className="text-lg font-semibold">{title}</h2>
        <button type="button" className="admin-icon shrink-0" disabled={busy} onClick={() => { if (!latest.current.busy) latest.current.onClose(); }} aria-label={`Close ${title.toLowerCase()}`}><X size={20} /></button>
      </div>
      <div className="p-5 sm:p-6">{children}</div>
    </section>
  </div>, document.body);
}
