import { useMemo, useRef, useState } from 'react';
import { Minus, Plus, RotateCcw, Layers } from 'lucide-react';
import { money } from '../api';
import { Check, VegDot } from './ui';
import { FoodScene, FoodSceneHandle } from '../three/FoodScene';
import { FoodIng, ModelCfg, Selection } from '../three/layers';

const xl = (n: string) => (/^extra/i.test(n) ? n : `Extra ${n}`);
export type Customised = { quantity: number; removedIds: string[]; extraIds: string[]; instructions: string; unitPrice: number };

// Used by the public QR menu AND the owner's "Customer View" tab so they can never drift apart.
export default function ItemCustomizer({ item, sym, onAdd, preview, ctaLabel = 'Add to cart' }: { item: { name: string; description?: string | null; basePrice: number; imageUrl?: string | null; isVeg: boolean; model?: ModelCfg | null; ingredients: FoodIng[] }; sym: string; onAdd?: (c: Customised) => void; preview?: boolean; ctaLabel?: string }) {
  const [removed, setRemoved] = useState<Set<string>>(new Set()); const [extras, setExtras] = useState<Set<string>>(new Set());
  const [qty, setQty] = useState(1); const [note, setNote] = useState(''); const [exploded, setExploded] = useState(false);
  const scene = useRef<FoodSceneHandle>(null);
  const ings = useMemo(() => item.ingredients.filter((i) => i.enabled), [item.ingredients]);
  const base = ings.filter((i) => i.kind === 'base').sort((a, b) => a.sortOrder - b.sortOrder); const ext = ings.filter((i) => i.kind === 'extra');
  const sel: Selection = useMemo(() => ({ removed, extras }), [removed, extras]);
  const unit = item.basePrice + ext.filter((e) => extras.has(e.id)).reduce((s, e) => s + e.extraPrice, 0);
  const flip = (set: Set<string>, id: string, fn: (s: Set<string>) => void) => { const n = new Set(set); n.has(id) ? n.delete(id) : n.add(id); fn(n); };
  const has3d = item.model && item.model.type !== 'none';
  return (
    <div className="grid gap-5">
      <div className="relative overflow-hidden rounded-2xl border border-line bg-[radial-gradient(70%_60%_at_50%_40%,#26262b,#0d0d0f)]">
        {has3d ? <>
          <FoodScene ref={scene} model={item.model!} ings={item.ingredients} sel={sel} exploded={exploded} fallbackImage={item.imageUrl} className="h-72 w-full sm:h-96" />
          <div className="absolute right-3 top-3 flex gap-2">
            {item.model!.type === 'procedural' && <button className="btn-ghost !bg-black/50 !px-3 !py-2 text-xs" onClick={() => setExploded(!exploded)} aria-pressed={exploded}><Layers className="h-4 w-4" />{exploded ? 'Stack' : 'Explode'}</button>}
            <button className="btn-ghost !bg-black/50 !px-3 !py-2 text-xs" onClick={() => scene.current?.reset()}><RotateCcw className="h-4 w-4" />Reset</button>
          </div>
          <p className="absolute bottom-2 left-0 right-0 text-center text-xs text-zinc-500">Drag to rotate · scroll or pinch to zoom</p>
        </> : item.imageUrl ? <img src={item.imageUrl} alt={item.name} className="h-72 w-full object-cover sm:h-96" /> : <div className="grid h-60 place-items-center text-sm text-mute">No photo yet</div>}
      </div>
      <div><h2 className="flex items-center gap-2 text-xl font-extrabold"><VegDot veg={item.isVeg} />{item.name || 'Untitled dish'}</h2>{item.description && <p className="mt-1 text-sm text-mute">{item.description}</p>}<div className="mt-1 font-bold text-lime">{money(item.basePrice, sym)}</div></div>
      {base.length > 0 && <section><h3 className="mb-2 text-sm font-semibold">Included ingredients <span className="font-normal text-mute">(untick to remove)</span></h3>
        <ul className="grid gap-1.5">{base.map((i) => { const on = !removed.has(i.id); return <li key={i.id} className="flex items-center gap-3 rounded-xl bg-panel2 px-3 py-2.5"><Check checked={on} label={`${i.name} included`} onChange={() => (i.removable || !on) && flip(removed, i.id, setRemoved)} /><span className={`flex-1 text-sm ${on ? '' : 'text-zinc-500 line-through'}`}>{i.name}</span>{!i.removable && <span className="text-xs text-zinc-500">Always included</span>}</li>; })}</ul></section>}
      {ext.length > 0 && <section><h3 className="mb-2 text-sm font-semibold">Add extras</h3>
        <ul className="grid gap-1.5">{ext.map((i) => <li key={i.id} className="flex items-center gap-3 rounded-xl bg-panel2 px-3 py-2.5"><Check checked={extras.has(i.id)} label={`Add ${xl(i.name)}`} onChange={() => flip(extras, i.id, setExtras)} /><span className="flex-1 text-sm">{xl(i.name)}</span><span className="text-sm font-semibold text-lime">+{money(i.extraPrice, sym)}</span></li>)}</ul></section>}
      <label className="block"><span className="label">Special instructions</span><input className="field" maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Allergies, spice level…" /></label>
      <div className="sticky bottom-0 -mx-1 flex items-center gap-3 rounded-2xl border border-line bg-panel p-3">
        <div className="flex items-center rounded-xl bg-panel2"><button className="p-3" aria-label="Decrease quantity" onClick={() => setQty(Math.max(1, qty - 1))}><Minus className="h-4 w-4" /></button><span className="w-7 text-center font-bold tabular-nums" aria-live="polite">{qty}</span><button className="p-3" aria-label="Increase quantity" onClick={() => setQty(Math.min(50, qty + 1))}><Plus className="h-4 w-4" /></button></div>
        <button className="btn-primary h-12 flex-1" disabled={preview && !onAdd} onClick={() => onAdd?.({ quantity: qty, removedIds: [...removed], extraIds: [...extras], instructions: note, unitPrice: unit })}>{ctaLabel} · {money(unit * qty, sym)}</button>
      </div>
    </div>
  );
}
