import { createContext, ReactNode, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { X, Loader2, CheckCircle2, AlertCircle } from 'lucide-react';

export const Spinner = ({ className = '' }: { className?: string }) => <Loader2 className={`h-4 w-4 animate-spin ${className}`} aria-label="Loading" />;
export const PageLoader = () => <div className="grid h-full min-h-[40vh] place-items-center text-mute"><Spinner className="h-6 w-6" /></div>;

export function Field({ label, error, hint, children }: { label?: string; error?: string; hint?: string; children: ReactNode }) {
  return <label className="block">{label && <span className="label">{label}</span>}{children}{hint && !error && <span className="mt-1 block text-xs text-zinc-500">{hint}</span>}{error && <span className="mt-1 block text-xs text-red-400" role="alert">{error}</span>}</label>;
}
export function Toggle({ checked, onChange, label, disabled }: { checked: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean }) {
  return (
    <button type="button" role="switch" aria-checked={checked} aria-label={label} disabled={disabled} onClick={() => onChange(!checked)}
      className={`relative h-6 w-11 shrink-0 rounded-full transition disabled:opacity-40 ${checked ? 'bg-lime' : 'bg-zinc-700'}`}>
      <span className={`absolute top-0.5 h-5 w-5 rounded-full shadow transition-all ${checked ? 'left-[22px] bg-lime-ink' : 'left-0.5 bg-zinc-300'}`} />
    </button>
  );
}
export function Check({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label?: string }) {
  return (
    <button type="button" role="checkbox" aria-checked={checked} aria-label={label} onClick={() => onChange(!checked)}
      className={`grid h-5 w-5 shrink-0 place-items-center rounded-md border transition ${checked ? 'border-lime bg-lime text-lime-ink' : 'border-zinc-600 bg-transparent'}`}>
      {checked && <svg viewBox="0 0 12 12" className="h-3 w-3"><path d="M2 6.5l2.5 2.5L10 3.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>}
    </button>
  );
}
export function Modal({ open, onClose, title, children, wide }: { open: boolean; onClose: () => void; title: string; children: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => { if (!open) return; const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose(); window.addEventListener('keydown', k); ref.current?.focus(); return () => window.removeEventListener('keydown', k); }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/70 p-4 backdrop-blur-sm no-print" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={ref} tabIndex={-1} role="dialog" aria-modal="true" aria-label={title} className={`card max-h-[90vh] w-full overflow-auto p-6 shadow-2xl outline-none ${wide ? 'max-w-2xl' : 'max-w-md'}`}>
        <div className="mb-5 flex items-center justify-between"><h2 className="text-lg font-bold">{title}</h2><button className="rounded-lg p-1.5 text-mute hover:bg-panel2" onClick={onClose} aria-label="Close"><X className="h-5 w-5" /></button></div>
        {children}
      </div>
    </div>
  );
}
export function Empty({ icon, title, hint, action }: { icon: ReactNode; title: string; hint?: string; action?: ReactNode }) {
  return <div className="card grid place-items-center gap-3 px-6 py-14 text-center"><div className="text-mute">{icon}</div><div className="font-semibold">{title}</div>{hint && <p className="max-w-sm text-sm text-mute">{hint}</p>}{action}</div>;
}
export function PageHeader({ title, sub, actions }: { title: string; sub?: string; actions?: ReactNode }) {
  return <div className="mb-6 flex flex-wrap items-end justify-between gap-3"><div><h1 className="text-2xl font-extrabold tracking-tight">{title}</h1>{sub && <p className="mt-1 text-sm text-mute">{sub}</p>}</div><div className="flex flex-wrap gap-2">{actions}</div></div>;
}
export function Stat({ label, value, icon, tone }: { label: string; value: ReactNode; icon: ReactNode; tone?: 'lime' }) {
  return <div className="card flex items-center gap-4 p-5"><div className={`grid h-11 w-11 place-items-center rounded-xl ${tone === 'lime' ? 'bg-lime text-lime-ink' : 'bg-panel2 text-lime'}`}>{icon}</div><div><div className="text-xs text-mute">{label}</div><div className="text-2xl font-extrabold tabular-nums">{value}</div></div></div>;
}
const STATUS: Record<string, string> = { new: 'bg-sky-500/15 text-sky-300', accepted: 'bg-indigo-500/15 text-indigo-300', preparing: 'bg-amber-500/15 text-amber-300', ready: 'bg-lime/15 text-lime', completed: 'bg-emerald-500/15 text-emerald-300', cancelled: 'bg-red-500/15 text-red-300', paid: 'bg-emerald-500/15 text-emerald-300', failed: 'bg-red-500/15 text-red-300', created: 'bg-amber-500/15 text-amber-300' };
export const StatusBadge = ({ status, label }: { status: string; label?: string }) => <span className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-semibold capitalize ${STATUS[status] || 'bg-zinc-700 text-zinc-300'}`}>{label || (status === 'created' ? 'pending' : status)}</span>;
export const VegDot = ({ veg }: { veg: boolean }) => <span title={veg ? 'Vegetarian' : 'Non-vegetarian'} className={`inline-grid h-4 w-4 place-items-center rounded-[3px] border-2 ${veg ? 'border-emerald-500' : 'border-red-500'}`}><span className={`h-1.5 w-1.5 rounded-full ${veg ? 'bg-emerald-500' : 'bg-red-500'}`} /></span>;

type Toast = { id: number; kind: 'ok' | 'err'; text: string };
const ToastCtx = createContext<(text: string, kind?: 'ok' | 'err') => void>(() => {});
export const useToast = () => useContext(ToastCtx);
export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<Toast[]>([]);
  const push = useCallback((text: string, kind: 'ok' | 'err' = 'ok') => { const id = Date.now() + Math.random(); setItems((i) => [...i, { id, kind, text }]); setTimeout(() => setItems((i) => i.filter((t) => t.id !== id)), kind === 'err' ? 6000 : 3000); }, []);
  return (
    <ToastCtx.Provider value={push}>{children}
      <div className="pointer-events-none fixed bottom-4 right-4 z-[60] grid gap-2 no-print" role="status" aria-live="polite">
        {items.map((t) => <div key={t.id} className={`pointer-events-auto flex max-w-sm items-start gap-2 rounded-xl border px-4 py-3 text-sm shadow-xl ${t.kind === 'ok' ? 'border-lime/30 bg-panel text-zinc-100' : 'border-red-500/40 bg-panel text-red-200'}`}>{t.kind === 'ok' ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-lime" /> : <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />}{t.text}</div>)}
      </div>
    </ToastCtx.Provider>
  );
}
export function useAsync<T>(fn: () => Promise<T>, deps: any[] = []) {
  const [data, setData] = useState<T | null>(null); const [error, setError] = useState<string | null>(null); const [loading, setLoading] = useState(true);
  const run = useCallback(async () => { try { setError(null); setData(await fn()); } catch (e: any) { setError(e.message); } finally { setLoading(false); } }, deps); // eslint-disable-line
  useEffect(() => { setLoading(true); run(); }, [run]);
  return { data, error, loading, reload: run, setData };
}
export const ErrorBox = ({ error, retry }: { error: string; retry?: () => void }) => <div className="card flex items-center justify-between gap-3 border-red-500/30 p-4 text-sm text-red-300"><span>{error}</span>{retry && <button className="btn-ghost" onClick={retry}>Try again</button>}</div>;
export function ConfirmButton({ onConfirm, children, message = 'Delete this? This cannot be undone.', className = 'btn-danger' }: { onConfirm: () => void; children: ReactNode; message?: string; className?: string }) {
  return <button type="button" className={className} onClick={() => window.confirm(message) && onConfirm()}>{children}</button>;
}
