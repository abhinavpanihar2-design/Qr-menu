import { FormEvent, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../api';
import { useSession } from '../session';
import { Logo } from '../components/Logo';
import { ImageUploader } from '../components/ImageUploader';
import { Field, Toggle, useToast, Spinner } from '../components/ui';

export const DAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
export const defaultHours = () => Object.fromEntries(DAYS.map((d) => [d, { open: '09:00', close: '22:00', closed: false }]));
export const CATS = ['Restaurant', 'Cafe', 'Fast food', 'Bakery', 'Hotel', 'Food truck', 'Cloud kitchen', 'Other'];

export function HoursEditor({ value, onChange }: { value: any; onChange: (v: any) => void }) {
  return (
    <div className="grid gap-2">
      {DAYS.map((d) => { const h = value[d] || { open: '09:00', close: '22:00', closed: false }; const up = (p: any) => onChange({ ...value, [d]: { ...h, ...p } });
        return <div key={d} className="grid grid-cols-[3rem_1fr_1fr_auto] items-center gap-2 text-sm"><span className="capitalize text-mute">{d}</span>
          <input aria-label={`${d} opens`} type="time" className="field !py-1.5" disabled={h.closed} value={h.open} onChange={(e) => up({ open: e.target.value })} />
          <input aria-label={`${d} closes`} type="time" className="field !py-1.5" disabled={h.closed} value={h.close} onChange={(e) => up({ close: e.target.value })} />
          <div className="flex items-center gap-2 text-xs text-mute"><Toggle checked={!h.closed} onChange={(v) => up({ closed: !v })} label={`${d} open`} />{h.closed ? 'Closed' : 'Open'}</div></div>; })}
    </div>
  );
}

export function RestaurantForm({ initial, onSaved, submitLabel }: { initial?: any; onSaved: () => void; submitLabel: string }) {
  const toast = useToast();
  const [f, setF] = useState({
    name: initial?.name || '', description: initial?.description || '', phone: initial?.phone || '', address: initial?.address || '', city: initial?.city || '', category: initial?.category || 'Restaurant',
    logoUrl: initial?.logo_url || null, coverUrl: initial?.cover_url || null, currency: initial?.currency || 'INR', taxEnabled: initial?.tax_enabled || false, taxName: initial?.tax_name || 'GST', taxPercent: initial?.tax_percent ?? 5,
    openingHours: initial?.opening_hours && Object.keys(initial.opening_hours).length ? initial.opening_hours : defaultHours(),
  });
  const [busy, setBusy] = useState(false); const [err, setErr] = useState('');
  const set = (k: string) => (v: any) => setF((s) => ({ ...s, [k]: v }));
  async function submit(e: FormEvent) {
    e.preventDefault(); setErr(''); if (f.name.trim().length < 2) return setErr('Enter your restaurant name');
    setBusy(true);
    try { const body = { ...f, taxPercent: Number(f.taxPercent) || 0 }; initial ? await api.put('/restaurant', body) : await api.post('/restaurant', body); toast('Restaurant saved'); onSaved(); } catch (er: any) { setErr(er.message); } finally { setBusy(false); }
  }
  return (
    <form onSubmit={submit} className="grid gap-6">
      <div className="grid gap-4 sm:grid-cols-[1fr_2fr]"><ImageUploader label="Logo" aspect="aspect-square" value={f.logoUrl} onChange={set('logoUrl')} /><ImageUploader label="Cover image" value={f.coverUrl} onChange={set('coverUrl')} /></div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Restaurant name *"><input className="field" value={f.name} onChange={(e) => set('name')(e.target.value)} /></Field>
        <Field label="Restaurant category"><select className="field" value={f.category} onChange={(e) => set('category')(e.target.value)}>{CATS.map((c) => <option key={c}>{c}</option>)}</select></Field>
        <div className="sm:col-span-2"><Field label="Description"><textarea className="field min-h-20" value={f.description} onChange={(e) => set('description')(e.target.value)} maxLength={600} /></Field></div>
        <Field label="Phone number"><input className="field" type="tel" value={f.phone} onChange={(e) => set('phone')(e.target.value)} /></Field>
        <Field label="City"><input className="field" value={f.city} onChange={(e) => set('city')(e.target.value)} /></Field>
        <div className="sm:col-span-2"><Field label="Address"><input className="field" value={f.address} onChange={(e) => set('address')(e.target.value)} /></Field></div>
        <Field label="Currency"><select className="field" value={f.currency} onChange={(e) => set('currency')(e.target.value)}>{['INR', 'USD', 'EUR', 'GBP', 'AED'].map((c) => <option key={c}>{c}</option>)}</select></Field>
      </div>
      <fieldset className="card grid gap-4 p-4"><legend className="px-2 text-sm font-semibold">Tax</legend>
        <div className="flex items-center gap-3 text-sm"><Toggle checked={f.taxEnabled} onChange={set('taxEnabled')} label="Charge tax" />Add tax to customer bills</div>
        {f.taxEnabled && <div className="grid gap-4 sm:grid-cols-2"><Field label="Tax name"><input className="field" value={f.taxName} onChange={(e) => set('taxName')(e.target.value)} /></Field><Field label="Tax rate (%)"><input className="field" type="number" min={0} max={100} step="0.01" value={f.taxPercent} onChange={(e) => set('taxPercent')(e.target.value)} /></Field></div>}
      </fieldset>
      <fieldset className="card p-4"><legend className="px-2 text-sm font-semibold">Opening hours</legend><HoursEditor value={f.openingHours} onChange={set('openingHours')} /></fieldset>
      {err && <div role="alert" className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-300">{err}</div>}
      <button className="btn-primary h-12" disabled={busy}>{busy && <Spinner />}{submitLabel}</button>
    </form>
  );
}

export default function Setup() {
  const { refresh } = useSession(); const nav = useNavigate();
  return (
    <div className="mx-auto max-w-3xl px-5 py-8">
      <Logo />
      <h1 className="mb-1 mt-10 text-3xl font-extrabold tracking-tight">Set up your restaurant</h1>
      <p className="mb-8 text-mute">This is what guests see at the top of your menu. You can change everything later in Settings.</p>
      <RestaurantForm submitLabel="Save and open dashboard" onSaved={async () => { await refresh(); nav('/app', { replace: true }); }} />
    </div>
  );
}
