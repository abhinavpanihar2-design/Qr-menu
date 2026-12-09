import { useEffect, useMemo, useState } from 'react';
import { useParams } from 'react-router-dom';
import { ArrowLeft, Box, CheckCircle2, Minus, Plus, Search, ShoppingBag, Trash2, UtensilsCrossed } from 'lucide-react';
import { api, money } from '../api';
import ItemCustomizer, { Customised } from '../components/ItemCustomizer';
import { Spinner, StatusBadge, VegDot } from '../components/ui';

type Line = { key: string; itemId: string; name: string; quantity: number; removedIds: string[]; extraIds: string[]; removedNames: string[]; extraNames: string[]; unitPrice: number; instructions: string };
const STEPS = ['new', 'accepted', 'preparing', 'ready', 'completed'];

export default function PublicMenu() {
  const { token } = useParams(); const storeKey = `cart:${token}`;
  const [menu, setMenu] = useState<any>(null); const [err, setErr] = useState('');
  const [q, setQ] = useState(''); const [cat, setCat] = useState('all'); const [veg, setVeg] = useState(false);
  const [view, setView] = useState<'menu' | 'item' | 'cart' | 'done'>('menu'); const [item, setItem] = useState<any>(null); const [loadingItem, setLoadingItem] = useState(false);
  const [cart, setCart] = useState<Line[]>(() => { try { return JSON.parse(localStorage.getItem(storeKey) || '[]'); } catch { return []; } });
  const [cust, setCust] = useState(() => { try { return JSON.parse(localStorage.getItem('guest') || '{"name":"","phone":""}'); } catch { return { name: '', phone: '' }; } });
  const [note, setNote] = useState(''); const [placing, setPlacing] = useState(false); const [orderErr, setOrderErr] = useState(''); const [order, setOrder] = useState<any>(null);

  useEffect(() => { fetch(`/api/public/menu/${token}`).then(async (r) => { const d = await r.json(); if (!r.ok) throw new Error(d.error); setMenu(d); }).catch((e) => setErr(e.message || 'Could not load the menu')); }, [token]);
  useEffect(() => { localStorage.setItem(storeKey, JSON.stringify(cart)); }, [cart, storeKey]);
  useEffect(() => { if (view !== 'done' || !order) return; const poll = () => fetch(`/api/public/orders/${order.id}/${order.publicToken}`).then((r) => r.json()).then((o) => o.status && setOrder((p: any) => ({ ...p, status: o.status }))).catch(() => {}); const t = setInterval(poll, 5000); return () => clearInterval(t); }, [view, order?.id]); // eslint-disable-line
  useEffect(() => { document.title = menu ? `${menu.restaurant.name} · Table ${menu.table.number}` : 'Menu'; }, [menu]);

  const sym = menu?.restaurant.currencySymbol || '₹';
  const items = useMemo(() => (menu?.items || []).filter((i: any) => (cat === 'all' || i.categoryId === cat) && (!veg || i.isVeg) && (i.name + ' ' + (i.description || '')).toLowerCase().includes(q.toLowerCase())), [menu, cat, q, veg]);
  const subtotal = cart.reduce((s, l) => s + l.unitPrice * l.quantity, 0); const taxOn = menu?.restaurant.taxEnabled; const tax = taxOn ? Math.round(subtotal * menu.restaurant.taxPercent) / 100 : 0;
  const count = cart.reduce((s, l) => s + l.quantity, 0);

  async function open(i: any) { setView('item'); setItem(null); setLoadingItem(true); try { const r = await fetch(`/api/public/menu/${token}/items/${i.id}`); const d = await r.json(); if (!r.ok) throw new Error(d.error); setItem(d); } catch (e: any) { setErr(e.message); setView('menu'); } finally { setLoadingItem(false); } }
  function add(c: Customised) {
    const names = (ids: string[], kind: string) => item.ingredients.filter((x: any) => x.kind === kind && ids.includes(x.id)).map((x: any) => x.name);
    setCart((p) => [...p, { key: Math.random().toString(36).slice(2), itemId: item.id, name: item.name, quantity: c.quantity, removedIds: c.removedIds, extraIds: c.extraIds, removedNames: names(c.removedIds, 'base'), extraNames: names(c.extraIds, 'extra'), unitPrice: c.unitPrice, instructions: c.instructions }]); setView('menu');
  }
  async function place() {
    setOrderErr('');
    if (cust.name.trim().length < 2) return setOrderErr('Enter your name'); if (!/^[+]?[0-9 ()-]{8,16}$/.test(cust.phone.trim())) return setOrderErr('Enter a valid phone number');
    setPlacing(true);
    try {
      const r = await fetch(`/api/public/menu/${token}/orders`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ customer: { name: cust.name.trim(), phone: cust.phone.trim() }, note: note.trim() || null, items: cart.map((l) => ({ menuItemId: l.itemId, quantity: l.quantity, removedIds: l.removedIds, extraIds: l.extraIds, instructions: l.instructions || null })) }) });
      const d = await r.json(); if (!r.ok) throw new Error(d.error || 'Could not place the order');
      localStorage.setItem('guest', JSON.stringify(cust)); setOrder({ ...d, status: 'new' }); setCart([]); setView('done');
    } catch (e: any) { setOrderErr(e.message); } finally { setPlacing(false); }
  }

  if (err && !menu) return <div className="grid min-h-full place-items-center p-8 text-center"><div><UtensilsCrossed className="mx-auto h-10 w-10 text-mute" /><h1 className="mt-4 text-xl font-bold">This menu isn’t available</h1><p className="mt-2 text-mute">{err}</p></div></div>;
  if (!menu) return <div className="grid h-full place-items-center"><Spinner className="h-6 w-6" /></div>;
  if (!menu.open) return <div className="grid min-h-full place-items-center p-8 text-center"><div><h1 className="text-xl font-bold">{menu.restaurant.name}</h1><p className="mt-2 text-mute">Online ordering is paused right now. Please ask a member of staff.</p></div></div>;

  if (view === 'done' && order) {
    const step = STEPS.indexOf(order.status);
    return (
      <div className="mx-auto grid min-h-full max-w-md content-center gap-5 p-6 text-center">
        <CheckCircle2 className="mx-auto h-16 w-16 text-lime" /><h1 className="text-2xl font-extrabold">Order placed</h1>
        <div className="card p-5"><div className="text-4xl font-extrabold text-lime">{order.orderNumber}</div><div className="mt-1 text-mute">Table <b className="text-white">{order.tableLabel}</b></div>
          {order.status === 'cancelled' ? <div className="mt-4"><StatusBadge status="cancelled" /><p className="mt-2 text-sm text-mute">The restaurant cancelled this order. Please speak to a member of staff.</p></div> :
            <ol className="mt-5 grid grid-cols-5 gap-1 text-[11px]">{STEPS.map((s, i) => <li key={s} className="grid gap-1.5"><span className={`h-1.5 rounded-full ${i <= step ? 'bg-lime' : 'bg-zinc-700'}`} /><span className={`capitalize ${i === step ? 'font-bold text-white' : 'text-mute'}`}>{s === 'new' ? 'Sent' : s}</span></li>)}</ol>}
          <div className="mt-5 flex justify-between border-t border-line pt-4 text-sm"><span className="text-mute">Pay with cash</span><b className="text-lg">{money(order.total, sym)}</b></div></div>
        <p className="text-sm text-mute">Please pay cash to the staff when your food arrives.</p>
        <button className="btn-ghost" onClick={() => { setView('menu'); setOrder(null); }}>Order more</button>
      </div>
    );
  }

  if (view === 'item') return (
    <div className="mx-auto max-w-lg p-4 pb-8"><button className="mb-3 flex items-center gap-2 text-sm text-mute" onClick={() => setView('menu')}><ArrowLeft className="h-4 w-4" />Back to menu</button>
      {loadingItem || !item ? <div className="grid h-64 place-items-center"><Spinner className="h-6 w-6" /></div> : <ItemCustomizer item={{ ...item, model: item.displayMode === '3d' ? item.model : null }} sym={sym} onAdd={add} />}</div>
  );

  if (view === 'cart') return (
    <div className="mx-auto max-w-lg p-4 pb-10"><button className="mb-3 flex items-center gap-2 text-sm text-mute" onClick={() => setView('menu')}><ArrowLeft className="h-4 w-4" />Menu</button>
      <h1 className="mb-1 text-2xl font-extrabold">Your order</h1><p className="mb-5 text-sm text-mute">Table {menu.table.number}{menu.table.branch ? ` · ${menu.table.branch}` : ''}</p>
      {!cart.length ? <p className="card p-8 text-center text-mute">Your cart is empty.</p> : <>
        <ul className="grid gap-3">{cart.map((l) => <li key={l.key} className="card p-4"><div className="flex justify-between gap-3"><div className="min-w-0"><div className="font-semibold">{l.name}</div>{l.removedNames.length > 0 && <div className="text-xs text-red-300">No {l.removedNames.join(', ')}</div>}{l.extraNames.length > 0 && <div className="text-xs text-lime">Extra {l.extraNames.join(', ')}</div>}{l.instructions && <div className="text-xs text-mute">“{l.instructions}”</div>}</div><div className="font-bold">{money(l.unitPrice * l.quantity, sym)}</div></div>
          <div className="mt-3 flex items-center justify-between"><div className="flex items-center rounded-xl bg-panel2"><button className="p-2.5" aria-label="Decrease" onClick={() => setCart((p) => p.map((x) => (x.key === l.key ? { ...x, quantity: Math.max(1, x.quantity - 1) } : x)))}><Minus className="h-4 w-4" /></button><span className="w-7 text-center font-bold">{l.quantity}</span><button className="p-2.5" aria-label="Increase" onClick={() => setCart((p) => p.map((x) => (x.key === l.key ? { ...x, quantity: Math.min(50, x.quantity + 1) } : x)))}><Plus className="h-4 w-4" /></button></div><button className="p-2 text-mute hover:text-red-400" aria-label={`Remove ${l.name}`} onClick={() => setCart((p) => p.filter((x) => x.key !== l.key))}><Trash2 className="h-4 w-4" /></button></div></li>)}</ul>
        <div className="card mt-5 grid gap-4 p-4"><label className="block"><span className="label">Your name</span><input className="field" autoComplete="name" value={cust.name} onChange={(e) => setCust({ ...cust, name: e.target.value })} /></label><label className="block"><span className="label">Phone number</span><input className="field" type="tel" autoComplete="tel" value={cust.phone} onChange={(e) => setCust({ ...cust, phone: e.target.value })} /></label><label className="block"><span className="label">Note for the kitchen (optional)</span><input className="field" maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} /></label></div>
        <div className="card mt-5 grid gap-2 p-4 text-sm"><div className="flex justify-between"><span className="text-mute">Subtotal</span><span>{money(subtotal, sym)}</span></div>{taxOn && <div className="flex justify-between"><span className="text-mute">{menu.restaurant.taxName} ({menu.restaurant.taxPercent}%)</span><span>{money(tax, sym)}</span></div>}<div className="flex justify-between border-t border-line pt-3 text-lg font-extrabold"><span>Total</span><span>{money(subtotal + tax, sym)}</span></div><p className="text-xs text-mute">Payment: cash at the table. Final prices are confirmed by the restaurant when you place the order.</p></div>
        {orderErr && <div role="alert" className="mt-4 rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-300">{orderErr}</div>}
        <button className="btn-primary mt-5 h-13 w-full py-3.5 text-base" onClick={place} disabled={placing}>{placing && <Spinner />}Place order (cash)</button></>}
    </div>
  );

  return (
    <div className="mx-auto max-w-2xl pb-28">
      <header className="relative">
        <div className="h-36 bg-panel2">{menu.restaurant.coverUrl && <img src={menu.restaurant.coverUrl} alt="" className="h-full w-full object-cover" />}<div className="absolute inset-0 h-36 bg-gradient-to-t from-ink to-transparent" /></div>
        <div className="-mt-9 flex items-end gap-3 px-4"><div className="grid h-[72px] w-[72px] shrink-0 place-items-center overflow-hidden rounded-2xl border-2 border-ink bg-panel">{menu.restaurant.logoUrl ? <img src={menu.restaurant.logoUrl} alt={`${menu.restaurant.name} logo`} className="h-full w-full object-cover" /> : <UtensilsCrossed className="h-7 w-7 text-lime" />}</div>
          <div className="pb-1"><h1 className="text-xl font-extrabold leading-tight">{menu.restaurant.name}</h1><span className="chip mt-1 !border-lime/40 text-lime">Table {menu.table.number}{menu.table.branch ? ` · ${menu.table.branch}` : ''}</span></div></div>
        {menu.restaurant.description && <p className="mt-3 px-4 text-sm text-mute">{menu.restaurant.description}</p>}
      </header>
      <div className="sticky top-0 z-20 mt-4 bg-ink/95 px-4 pb-2 pt-2 backdrop-blur">
        <div className="relative"><Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-mute" /><input className="field pl-9" placeholder="Search dishes" aria-label="Search dishes" value={q} onChange={(e) => setQ(e.target.value)} /></div>
        <div className="mt-2 flex items-center gap-2 overflow-x-auto pb-1">
          <button onClick={() => setVeg(!veg)} aria-pressed={veg} className={`flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm ${veg ? 'border-emerald-500 text-emerald-300' : 'border-line text-mute'}`}><VegDot veg />Veg</button>
          {[{ id: 'all', name: 'All' }, ...menu.categories].map((c: any) => <button key={c.id} onClick={() => setCat(c.id)} className={`shrink-0 rounded-full border px-3.5 py-1.5 text-sm ${cat === c.id ? 'border-lime bg-lime font-semibold text-lime-ink' : 'border-line text-zinc-300'}`}>{c.name}</button>)}</div>
      </div>
      {err && <p className="mx-4 mt-2 rounded-lg bg-red-500/10 p-3 text-sm text-red-300">{err}</p>}
      <ul className="mt-2 grid gap-3 px-4">{items.map((i: any) => (
        <li key={i.id}><button onClick={() => open(i)} className="card flex w-full gap-3 p-3 text-left transition hover:border-zinc-600">
          <div className="min-w-0 flex-1"><div className="flex items-center gap-2"><VegDot veg={i.isVeg} /><h2 className="truncate font-bold">{i.name}</h2></div><p className="mt-1 line-clamp-2 text-sm text-mute">{i.description}</p><div className="mt-2 flex items-center gap-3"><span className="font-extrabold text-lime">{money(i.basePrice, sym)}</span>{i.has3d && <span className="flex items-center gap-1 rounded-full bg-lime/15 px-2 py-0.5 text-xs font-semibold text-lime"><Box className="h-3 w-3" />Build it in 3D</span>}</div></div>
          <div className="relative h-24 w-24 shrink-0 overflow-hidden rounded-xl bg-panel2">{i.imageUrl ? <img src={i.imageUrl} alt={i.name} className="h-full w-full object-cover" loading="lazy" /> : <div className="grid h-full place-items-center text-zinc-600"><UtensilsCrossed className="h-6 w-6" /></div>}</div></button></li>))}
        {!items.length && <li className="py-12 text-center text-mute">{menu.items.length ? 'Nothing matches your search.' : 'The menu is being set up. Please check back soon.'}</li>}</ul>
      {count > 0 && <div className="fixed inset-x-0 bottom-0 z-30 bg-gradient-to-t from-ink via-ink to-transparent p-4 pb-[max(1rem,env(safe-area-inset-bottom))]"><button className="btn-primary mx-auto flex h-14 w-full max-w-2xl justify-between px-5 text-base" onClick={() => setView('cart')}><span className="flex items-center gap-2"><ShoppingBag className="h-5 w-5" />{count} item{count > 1 ? 's' : ''}</span><span>View cart · {money(subtotal, sym)}</span></button></div>}
    </div>
  );
}
