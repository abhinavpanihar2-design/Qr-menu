import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bell, ChefHat, LogOut, ReceiptText, Volume2, VolumeX } from 'lucide-react';
import { api, fmtDateTime, money, timeAgo } from '../api';
import { useSession } from '../session';
import { Empty, ErrorBox, PageHeader, PageLoader, StatusBadge, useAsync, useToast } from '../components/ui';
import { Logo } from '../components/Logo';

const FLOW: Record<string, [string, string][]> = { new: [['accepted', 'Accept']], accepted: [['preparing', 'Start preparing']], preparing: [['ready', 'Mark ready']], ready: [['completed', 'Complete']], completed: [], cancelled: [] };

function OrderCard({ o, sym, onChange }: { o: any; sym: string; onChange: (id: string, s: string) => void }) {
  return (
    <article className={`card flex flex-col p-4 ${o.status === 'new' ? 'border-sky-400/50' : ''}`}>
      <div className="flex items-start justify-between"><div><div className="text-xl font-extrabold">{o.orderNumber}</div><div className="text-sm text-mute">Table <b className="text-white">{o.tableLabel}</b> · {timeAgo(o.createdAt)}</div></div><StatusBadge status={o.status} /></div>
      <ul className="my-3 grid gap-3 border-y border-line py-3">{o.items.map((it: any) => (
        <li key={it.id} className="text-sm"><div className="flex justify-between font-semibold"><span>{it.quantity} × {it.name}</span><span>{money(it.lineTotal, sym)}</span></div>
          {it.removed.length > 0 && <div className="mt-1 text-red-300">No: {it.removed.join(', ')}</div>}
          {it.extras.length > 0 && <div className="mt-0.5 text-lime">Extra: {it.extras.map((e: any) => e.name).join(', ')}</div>}
          {it.base.length > 0 && <div className="mt-0.5 text-xs text-zinc-500">With: {it.base.join(', ')}</div>}
          {it.instructions && <div className="mt-1 rounded-lg bg-amber-400/10 px-2 py-1 text-amber-200">“{it.instructions}”</div>}</li>))}</ul>
      {o.note && <div className="mb-2 rounded-lg bg-amber-400/10 px-2 py-1 text-sm text-amber-200">Order note: {o.note}</div>}
      <div className="text-xs text-mute">{o.customerName} · {o.customerPhone} · {fmtDateTime(o.createdAt)}</div>
      <div className="mt-1 flex justify-between text-sm"><span className="text-mute">Cash{o.tax > 0 ? ` · incl. tax ${money(o.tax, sym)}` : ''}</span><b className="text-lg">{money(o.total, sym)}</b></div>
      {(FLOW[o.status].length > 0 || ['new', 'accepted', 'preparing', 'ready'].includes(o.status)) && <div className="mt-3 flex gap-2">{FLOW[o.status].map(([s, l]) => <button key={s} className="btn-primary flex-1" onClick={() => onChange(o.id, s)}>{l}</button>)}{['new', 'accepted', 'preparing', 'ready'].includes(o.status) && <button className="btn-danger" onClick={() => window.confirm('Cancel this order?') && onChange(o.id, 'cancelled')}>Cancel</button>}</div>}
    </article>
  );
}

function useOrders(query: string, poll = 5000) {
  const [orders, setOrders] = useState<any[] | null>(null); const [error, setError] = useState(''); const [lastOk, setLastOk] = useState(true);
  const load = useCallback(async () => { try { setOrders(await api.get(`/orders?${query}`)); setError(''); setLastOk(true); } catch (e: any) { setError(e.message); setLastOk(false); } }, [query]);
  useEffect(() => { load(); const t = setInterval(() => document.visibilityState === 'visible' && load(), poll); return () => clearInterval(t); }, [load, poll]);
  return { orders, error, lastOk, reload: load };
}

export function Orders() {
  const { sym } = useSession(); const toast = useToast(); const [status, setStatus] = useState('all');
  const { orders, error, reload } = useOrders(`status=${status}`, 8000);
  async function change(id: string, s: string) { try { await api.patch(`/orders/${id}/status`, { status: s }); reload(); } catch (e: any) { toast(e.message, 'err'); reload(); } }
  return (
    <>
      <PageHeader title="Orders" sub="Cash orders placed from table QR codes. Updates every few seconds." />
      <div className="mb-5 flex flex-wrap gap-2">{['all', 'new', 'accepted', 'preparing', 'ready', 'completed', 'cancelled'].map((s) => <button key={s} onClick={() => setStatus(s)} className={`rounded-full border px-3.5 py-1.5 text-sm capitalize ${status === s ? 'border-lime bg-lime text-lime-ink font-semibold' : 'border-line text-mute'}`}>{s}</button>)}</div>
      {error && <ErrorBox error={error} retry={reload} />}
      {!orders ? <PageLoader /> : !orders.length ? <Empty icon={<ReceiptText className="h-8 w-8" />} title="No orders here yet" hint="Orders appear the moment a guest places one." /> : <div className="grid gap-4 md:grid-cols-2 2xl:grid-cols-3">{orders.map((o) => <OrderCard key={o.id} o={o} sym={sym} onChange={change} />)}</div>}
    </>
  );
}

export function Kitchen() {
  const { me, sym, logout } = useSession(); const toast = useToast(); const { orders, error, lastOk, reload } = useOrders('active=1', 4000);
  const [sound, setSound] = useState(true); const seen = useRef<Set<string> | null>(null);
  useEffect(() => {
    if (!orders) return; const ids = new Set(orders.filter((o) => o.status === 'new').map((o) => o.id));
    if (seen.current && sound && [...ids].some((i) => !seen.current!.has(i))) { try { const a = new AudioContext(); const o = a.createOscillator(); o.connect(a.destination); o.frequency.value = 880; o.start(); o.stop(a.currentTime + 0.25); } catch {} }
    seen.current = ids;
  }, [orders, sound]);
  async function change(id: string, s: string) { try { await api.patch(`/orders/${id}/status`, { status: s }); reload(); } catch (e: any) { toast(e.message, 'err'); reload(); } }
  const cols = ['new', 'accepted', 'preparing', 'ready'];
  return (
    <div className="flex min-h-full flex-col">
      <header className="flex items-center justify-between border-b border-line px-5 py-3"><div className="flex items-center gap-6"><Logo size={26} /><span className="flex items-center gap-2 text-lg font-bold"><ChefHat className="h-5 w-5 text-lime" />Kitchen</span></div>
        <div className="flex items-center gap-3 text-sm"><span className={`flex items-center gap-1.5 ${lastOk ? 'text-lime' : 'text-red-400'}`}><span className={`h-2 w-2 rounded-full ${lastOk ? 'bg-lime' : 'bg-red-400'}`} />{lastOk ? 'Live' : 'Offline – retrying'}</span>
          <button className="btn-ghost !p-2" onClick={() => setSound(!sound)} aria-label="Toggle alert sound">{sound ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}</button>
          {me?.user.role === 'owner' ? <Link to="/app" className="btn-ghost">Dashboard</Link> : <button className="btn-ghost" onClick={logout}><LogOut className="h-4 w-4" />Log out</button>}</div></header>
      {error && !orders && <div className="p-5"><ErrorBox error={error} retry={reload} /></div>}
      {!orders ? <PageLoader /> : <div className="grid flex-1 gap-4 overflow-x-auto p-4 md:grid-cols-2 xl:grid-cols-4">{cols.map((c) => { const list = orders.filter((o) => o.status === c).reverse(); return (
        <section key={c} className="min-w-72"><h2 className="mb-3 flex items-center gap-2 font-bold capitalize">{c === 'new' && <Bell className="h-4 w-4 text-sky-300" />}{c}<span className="chip">{list.length}</span></h2><div className="grid content-start gap-3">{list.map((o) => <OrderCard key={o.id} o={o} sym={sym} onChange={change} />)}{!list.length && <p className="rounded-xl border border-dashed border-line p-6 text-center text-sm text-zinc-600">Nothing here</p>}</div></section>); })}</div>}
    </div>
  );
}
