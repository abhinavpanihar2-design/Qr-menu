import { DragEvent, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ArrowDown, ArrowUp, Box, Check as CheckIcon, Eye, EyeOff, GripVertical, Layers, Pencil, Plus, RotateCcw, Sparkles, Trash2, Upload, Eye as EyeIcon, Image as ImageIcon } from 'lucide-react';
import { api, money } from '../api';
import { useSession } from '../session';
import { Check, ErrorBox, Field, Modal, PageLoader, Spinner, Toggle, useAsync, useToast } from '../components/ui';
import { ImageUploader } from '../components/ImageUploader';
import ItemCustomizer from '../components/ItemCustomizer';
import { StudioPanel } from './ImageStudio';
import { FoodScene, FoodSceneHandle, useGlbMeshNames } from '../three/FoodScene';
import { FoodIng, ModelCfg, PROCEDURAL_KEYS, guessKey, keyColor } from '../three/layers';

type Form = { name: string; description: string; basePrice: string; categoryId: string; isVeg: boolean; prepTime: string; available: boolean; imageUrl: string | null; originalImageUrl: string | null; model: ModelCfg; ingredients: FoodIng[] };
const xl = (n: string) => (/^extra/i.test(n) ? n : `Extra ${n}`);
const tmp = () => 'tmp_' + Math.random().toString(36).slice(2, 10);
const BURGER = ['Top Bun', 'Lettuce', 'Tomato', 'Onion', 'Cheese', 'Veg Patty', 'Sauce', 'Bottom Bun'];
const EXTRAS: [string, number][] = [['Cheese', 30], ['Veg Patty', 60], ['Sauce', 20]];

export default function FoodEditor() {
  const { id } = useParams(); const isNew = !id || id === 'new'; const nav = useNavigate(); const toast = useToast(); const { sym } = useSession();
  const cats = useAsync(() => api.get<any[]>('/catalog/categories'), []); const lib = useAsync(() => api.get<any[]>('/catalog/ingredients'), []);
  const item = useAsync(() => (isNew ? Promise.resolve(null) : api.get<any>(`/catalog/menu-items/${id}`)), [id]);
  const [f, setF] = useState<Form | null>(null); const [dirty, setDirty] = useState(false);
  const [tab, setTab] = useState<'3d' | 'customer' | 'studio'>('3d'); const [exploded, setExploded] = useState(true); const [spin, setSpin] = useState(false);
  const [removed, setRemoved] = useState<Set<string>>(new Set()); const [extras, setExtras] = useState<Set<string>>(new Set()); const [hidden, setHidden] = useState<Set<string>>(new Set());
  const [saving, setSaving] = useState(false); const [addOpen, setAddOpen] = useState<null | 'base' | 'extra'>(null); const [editIng, setEditIng] = useState<FoodIng | null>(null);
  const [drag, setDrag] = useState<string | null>(null); const [uploading, setUploading] = useState(false);
  const scene = useRef<FoodSceneHandle>(null); const glbInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (item.loading || cats.loading) return;
    if (isNew) setF({ name: '', description: '', basePrice: '', categoryId: cats.data?.find((c) => c.name === 'Burgers')?.id || '', isVeg: true, prepTime: '15', available: true, imageUrl: null, originalImageUrl: null, model: { type: 'none' }, ingredients: [] });
    else if (item.data) { const d = item.data; setF({ name: d.name, description: d.description || '', basePrice: String(d.basePrice), categoryId: d.categoryId || '', isVeg: d.isVeg, prepTime: String(d.prepTime), available: d.available, imageUrl: d.imageUrl, originalImageUrl: d.originalImageUrl, model: d.model ? { type: d.model.type, proceduralKind: d.model.proceduralKind, glbUrl: d.model.glbUrl, config: d.model.config } : { type: 'none' }, ingredients: d.ingredients }); }
    setDirty(false);
  }, [item.loading, item.data, cats.loading, isNew]); // eslint-disable-line
  useEffect(() => { const h = (e: BeforeUnloadEvent) => { if (dirty) { e.preventDefault(); e.returnValue = ''; } }; window.addEventListener('beforeunload', h); return () => window.removeEventListener('beforeunload', h); }, [dirty]);

  const meshNames = useGlbMeshNames(f?.model.type === 'glb' ? f.model.glbUrl : null);
  const upd = (p: Partial<Form>) => { setF((s) => ({ ...s!, ...p })); setDirty(true); };
  const setIngs = (fn: (a: FoodIng[]) => FoodIng[]) => upd({ ingredients: fn(f!.ingredients).map((x, i) => ({ ...x, sortOrder: i })) });
  const sel = useMemo(() => ({ removed, extras, hidden }), [removed, extras, hidden]);
  const base = f?.ingredients.filter((i) => i.kind === 'base') || []; const extraList = f?.ingredients.filter((i) => i.kind === 'extra') || [];
  const total = (Number(f?.basePrice) || 0) + extraList.filter((e) => e.enabled && extras.has(e.id)).reduce((s, e) => s + e.extraPrice, 0);

  if (!f || item.loading || cats.loading || lib.loading) return <PageLoader />;
  if (item.error) return <ErrorBox error={item.error} retry={item.reload} />;

  function flip(set: Set<string>, id: string, fn: (s: Set<string>) => void) { const n = new Set(set); n.has(id) ? n.delete(id) : n.add(id); fn(n); }
  function move(from: number, to: number) {
    if (to < 0 || to >= base.length || from === to) return;
    const order = [...base]; const [m] = order.splice(from, 1); order.splice(to, 0, m); setIngs((all) => [...order, ...all.filter((x) => x.kind === 'extra')]);
  }
  function useBuiltInBurger() {
    // Creates the standard burger: ingredients (reusing library entries by name) + extras, all mapped to model parts.
    (async () => {
      try {
        const have = new Map<string, any>((lib.data || []).map((i) => [i.name.toLowerCase(), i]));
        const make = async (name: string, price = 0) => { const k = name.toLowerCase(); if (!have.has(k)) have.set(k, await api.post('/catalog/ingredients', { name, price })); return have.get(k); };
        const ings: FoodIng[] = [];
        for (const n of BURGER) { const li = await make(n, EXTRAS.find((e) => e[0] === n)?.[1] || 0); ings.push({ id: tmp(), ingredientId: li.id, name: n, kind: 'base', extraPrice: 0, sortOrder: ings.length, enabled: true, removable: true, meshes: [guessKey(n)] }); }
        for (const [n, p] of EXTRAS) { const xn = `Extra ${n.replace('Veg ', '')}`; const li = await make(xn, p); ings.push({ id: tmp(), ingredientId: li.id, name: xn, kind: 'extra', extraPrice: p, sortOrder: ings.length, enabled: true, removable: true, meshes: [guessKey(n)] }); }
        await lib.reload();
        upd({ ingredients: ings, model: { type: 'procedural', proceduralKind: 'burger' }, name: f!.name || 'American Veg Burger', description: f!.description || 'A classic burger with fresh ingredients, crisp veggies and delicious sauce.', basePrice: f!.basePrice || '299' });
        toast('Standard burger loaded. Remove or reorder layers to change it.');
      } catch (e: any) { toast(e.message, 'err'); }
    })();
  }
  async function uploadGlb(file?: File) {
    if (!file) return; setUploading(true);
    try { const r = await api.upload('/media/model', file); upd({ model: { type: 'glb', glbUrl: r.url } }); toast(`Model ready: ${r.meshCount} named meshes found. Map them to ingredients.`); } catch (e: any) { toast(e.message, 'err'); } finally { setUploading(false); if (glbInput.current) glbInput.current.value = ''; }
  }
  async function save() {
    if (!f!.name.trim()) return toast('Enter a food name', 'err');
    const price = Number(f!.basePrice); if (!(price >= 0) || f!.basePrice === '') return toast('Enter a valid base price', 'err');
    setSaving(true);
    try {
      const body = { name: f!.name.trim(), description: f!.description, basePrice: price, categoryId: f!.categoryId || null, isVeg: f!.isVeg, prepTime: Number(f!.prepTime) || 0, available: f!.available, imageUrl: f!.imageUrl, originalImageUrl: f!.originalImageUrl,
        displayMode: f!.model.type === 'none' ? 'image' : '3d', model: { type: f!.model.type, proceduralKind: f!.model.proceduralKind, glbUrl: f!.model.glbUrl, config: f!.model.config || {} },
        ingredients: f!.ingredients.map((i) => ({ id: i.id.startsWith('tmp_') ? undefined : i.id, ingredientId: i.ingredientId, kind: i.kind, extraPrice: i.extraPrice, enabled: i.enabled, removable: i.removable, meshes: f!.model.type === 'none' ? [] : i.meshes.filter(Boolean) })) };
      const saved = isNew ? await api.post('/catalog/menu-items', body) : await api.put(`/catalog/menu-items/${id}`, body);
      setDirty(false); toast('Saved to menu'); if (isNew) nav(`/app/menu/${saved.id}`, { replace: true }); else { setF({ ...f!, ingredients: saved.ingredients }); item.setData(saved); }
    } catch (e: any) { toast(e.message, 'err'); } finally { setSaving(false); }
  }
  const resetPreview = () => { setRemoved(new Set()); setExtras(new Set()); setHidden(new Set()); scene.current?.reset(); };
  const hasModel = f.model.type !== 'none';

  return (
    <div className="-m-4 grid min-h-full gap-0 sm:-m-6 lg:-m-8 xl:grid-cols-[minmax(340px,420px)_1fr]">
      {/* LEFT: details + ingredients */}
      <section className="border-line p-5 xl:max-h-full xl:overflow-auto xl:border-r">
        <nav className="text-sm text-mute"><button className="hover:text-white" onClick={() => nav('/app/menu')}>Menu Items</button> › {isNew ? 'New item' : 'Edit item'}</nav>
        <h1 className="mt-2 text-3xl font-extrabold tracking-tight">{isNew ? 'Add Food Item' : 'Edit Food Item'}</h1>
        <p className="mb-5 text-sm text-mute">Update item details and see the live 3D preview.</p>
        <div className="grid gap-4">
          <Field label="Food name *"><input className="field" value={f.name} onChange={(e) => upd({ name: e.target.value })} /></Field>
          <Field label="Description"><textarea className="field min-h-24" value={f.description} onChange={(e) => upd({ description: e.target.value })} maxLength={600} /></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label={`Base price (${sym}) *`}><input className="field" type="number" min={0} step="0.01" value={f.basePrice} onChange={(e) => upd({ basePrice: e.target.value })} /></Field>
            <Field label="Category *"><select className="field" value={f.categoryId} onChange={(e) => upd({ categoryId: e.target.value })}><option value="">Uncategorised</option>{cats.data!.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></Field>
            <Field label="Food type"><select className="field" value={f.isVeg ? 'veg' : 'nonveg'} onChange={(e) => upd({ isVeg: e.target.value === 'veg' })}><option value="veg">Vegetarian</option><option value="nonveg">Non-vegetarian</option></select></Field>
            <Field label="Preparation (min)"><input className="field" type="number" min={0} max={240} value={f.prepTime} onChange={(e) => upd({ prepTime: e.target.value })} /></Field>
          </div>
          <div className="flex items-center justify-between rounded-xl bg-panel2 px-4 py-3 text-sm"><span>Available to order</span><Toggle checked={f.available} onChange={(v) => upd({ available: v })} label="Available" /></div>
          <ImageUploader label="Food photo (shown when there is no 3D model)" aspect="aspect-[16/7]" value={f.imageUrl} onChange={(u) => upd({ imageUrl: u, ...(u ? {} : { originalImageUrl: null }) })} onOriginal={(u) => upd({ originalImageUrl: u })} />
        </div>

        <div className="mt-7 rounded-2xl border border-line bg-panel p-4">
          <h2 className="mb-1 flex items-center gap-2 font-bold"><Box className="h-4 w-4 text-lime" />3D model</h2>
          <p className="mb-3 text-xs text-mute">Optional. Dishes without a model show the photo.</p>
          <div className="grid grid-cols-3 gap-2 text-sm">
            <button className={f.model.type === 'none' ? 'btn-primary' : 'btn-ghost'} onClick={() => upd({ model: { type: 'none' } })}>None</button>
            <button className={f.model.type === 'procedural' ? 'btn-primary' : 'btn-ghost'} onClick={() => (base.length ? upd({ model: { type: 'procedural', proceduralKind: 'burger' }, ingredients: f.ingredients.map((i) => ({ ...i, meshes: i.meshes[0] ? i.meshes : [guessKey(i.name)] })) }) : useBuiltInBurger())}>Burger</button>
            <button className={f.model.type === 'glb' ? 'btn-primary' : 'btn-ghost'} onClick={() => glbInput.current?.click()} disabled={uploading}>{uploading ? <Spinner /> : <Upload className="h-4 w-4" />}GLB</button>
          </div>
          <input ref={glbInput} type="file" accept=".glb,model/gltf-binary" className="hidden" onChange={(e) => uploadGlb(e.target.files?.[0])} />
          {f.model.type === 'procedural' && <p className="mt-3 text-xs text-mute">Built-in modular burger. Each layer is a separate mesh linked to an ingredient; reorder ingredients to reorder the burger.</p>}
          {f.model.type === 'glb' && <p className="mt-3 text-xs text-mute">{meshNames.length ? `Found ${meshNames.length} named meshes: ${meshNames.slice(0, 8).join(', ')}${meshNames.length > 8 ? '…' : ''}. Use the pencil on each ingredient to map meshes. Unmapped meshes always stay visible.` : 'Upload a self-contained .glb with named meshes (one per ingredient).'}</p>}
        </div>

        <div className="mt-7">
          <h2 className="mb-3 font-bold">Ingredients <span className="font-normal text-mute">(include in base)</span></h2>
          {!base.length && <p className="rounded-xl border border-dashed border-line p-4 text-sm text-mute">No ingredients yet. Add them one by one, or pick the Burger model to load a ready-made set.</p>}
          <ul className="grid gap-1.5">
            {base.map((i, idx) => (
              <li key={i.id} draggable onDragStart={(e: DragEvent) => { setDrag(i.id); e.dataTransfer.effectAllowed = 'move'; }} onDragOver={(e) => e.preventDefault()} onDrop={() => { if (drag) move(base.findIndex((b) => b.id === drag), idx); setDrag(null); }}
                className={`flex items-center gap-2 rounded-xl bg-panel2 px-2.5 py-2 ${drag === i.id ? 'opacity-40' : ''}`}>
                <GripVertical className="h-4 w-4 cursor-grab text-zinc-500" aria-hidden />
                <div className="min-w-0 flex-1"><div className="truncate text-sm font-medium">{i.name}</div><div className="text-xs text-zinc-500">{i.enabled ? 'Included' : 'Not included'}{hasModel && i.meshes[0] ? ` · ${i.meshes.length > 1 ? i.meshes.length + ' meshes' : (PROCEDURAL_KEYS.find((p) => p.key === i.meshes[0])?.label || i.meshes[0])}` : ''}</div></div>
                <div className="flex flex-col"><button className="text-zinc-500 hover:text-white disabled:opacity-20" disabled={idx === 0} onClick={() => move(idx, idx - 1)} aria-label={`Move ${i.name} up`}><ArrowUp className="h-3.5 w-3.5" /></button><button className="text-zinc-500 hover:text-white disabled:opacity-20" disabled={idx === base.length - 1} onClick={() => move(idx, idx + 1)} aria-label={`Move ${i.name} down`}><ArrowDown className="h-3.5 w-3.5" /></button></div>
                <Toggle checked={i.enabled} onChange={(v) => setIngs((a) => a.map((x) => (x.id === i.id ? { ...x, enabled: v } : x)))} label={`${i.name} included`} />
                <button className="p-1.5 text-mute hover:text-white" aria-label={`Edit ${i.name}`} onClick={() => setEditIng(i)}><Pencil className="h-4 w-4" /></button>
                <button className="p-1.5 text-mute hover:text-red-400" aria-label={`Delete ${i.name}`} onClick={() => setIngs((a) => a.filter((x) => x.id !== i.id))}><Trash2 className="h-4 w-4" /></button>
              </li>))}
          </ul>
          <button className="btn-ghost mx-auto mt-3" onClick={() => setAddOpen('base')}><Plus className="h-4 w-4" />Add ingredient</button>
        </div>

        <div className="mt-7">
          <h2 className="mb-3 font-bold">Extras <span className="font-normal text-mute">(customer pays more)</span></h2>
          <ul className="grid gap-1.5">{extraList.map((i) => (
            <li key={i.id} className="flex items-center gap-2 rounded-xl bg-panel2 px-3 py-2">
              <span className="min-w-0 flex-1 truncate text-sm">{xl(i.name)}</span>
              <div className="flex items-center gap-1 text-sm text-mute">+{sym}<input aria-label={`${i.name} extra price`} className="field !w-20 !px-2 !py-1.5" type="number" min={0} step="1" value={i.extraPrice} onChange={(e) => setIngs((a) => a.map((x) => (x.id === i.id ? { ...x, extraPrice: Number(e.target.value) || 0 } : x)))} /></div>
              <Toggle checked={i.enabled} onChange={(v) => setIngs((a) => a.map((x) => (x.id === i.id ? { ...x, enabled: v } : x)))} label={`${i.name} offered`} />
              <button className="p-1.5 text-mute hover:text-white" aria-label={`Edit ${i.name}`} onClick={() => setEditIng(i)}><Pencil className="h-4 w-4" /></button>
              <button className="p-1.5 text-mute hover:text-red-400" aria-label={`Delete ${i.name}`} onClick={() => setIngs((a) => a.filter((x) => x.id !== i.id))}><Trash2 className="h-4 w-4" /></button>
            </li>))}</ul>
          <button className="btn-ghost mt-3" onClick={() => setAddOpen('extra')}><Plus className="h-4 w-4" />Add extra</button>
        </div>
      </section>

      {/* CENTER + RIGHT */}
      <section className="min-w-0 p-5">
        <div className="mb-4 grid grid-cols-3 gap-2 rounded-2xl border border-line bg-panel p-1.5 sm:max-w-2xl" role="tablist">
          {([['3d', 'Box', '3D Preview'], ['customer', 'Eye', 'Customer View'], ['studio', 'Sparkles', 'Image Studio']] as const).map(([k, ic, label]) => (
            <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)} className={`flex items-center justify-center gap-2 rounded-xl px-3 py-3 text-sm font-semibold transition ${tab === k ? 'bg-lime text-lime-ink' : 'text-zinc-300 hover:bg-panel2'}`}>{ic === 'Box' ? <Box className="h-4 w-4" /> : ic === 'Eye' ? <EyeIcon className="h-4 w-4" /> : <Sparkles className="h-4 w-4" />}<span className="hidden sm:inline">{label}</span><span className="sm:hidden">{label.split(' ')[0]}</span></button>))}
        </div>

        {tab === '3d' && (
          <div className="grid gap-4 2xl:grid-cols-[1fr_300px]">
            <div className="relative overflow-hidden rounded-2xl border border-line bg-[radial-gradient(65%_55%_at_50%_42%,#2b2b31,#0b0b0d)]">
              <div className="absolute left-4 top-4 z-10 flex items-center gap-3 rounded-xl border border-line bg-black/50 px-3 py-2 backdrop-blur"><Box className="h-6 w-6 text-lime" /><div className="text-xs leading-tight"><div className="font-bold text-sm">3D View</div><div className="text-mute">Drag to rotate</div><div className="text-mute">Scroll to zoom</div></div></div>
              <div className="absolute right-4 top-4 z-10 flex gap-2">
                {f.model.type === 'procedural' && <button className={`btn-ghost !bg-black/50 text-xs ${exploded ? '!border-lime/60' : ''}`} aria-pressed={exploded} onClick={() => setExploded(!exploded)}><Layers className="h-4 w-4" />Explode</button>}
                <button className={`btn-ghost !bg-black/50 text-xs ${spin ? '!border-lime/60' : ''}`} aria-pressed={spin} onClick={() => setSpin(!spin)}>Spin</button>
                <button className="btn-ghost !bg-black/50 text-xs" onClick={resetPreview}><RotateCcw className="h-4 w-4" />Reset View</button>
              </div>
              {hasModel ? <FoodScene ref={scene} model={f.model} ings={f.ingredients} sel={sel} exploded={exploded} autoRotate={spin} fallbackImage={f.imageUrl} className="h-[520px] w-full xl:h-[600px]" />
                : <div className="grid h-[520px] place-items-center p-8 text-center"><div><Box className="mx-auto h-10 w-10 text-zinc-600" /><p className="mt-3 font-semibold">No 3D model for this dish</p><p className="mx-auto mt-1 max-w-sm text-sm text-mute">Guests will see the photo instead. Choose <b>Burger</b> or upload a <b>GLB</b> on the left to enable live ingredient customisation.</p>{f.imageUrl && <img src={f.imageUrl} alt="" className="mx-auto mt-4 h-40 rounded-xl object-cover" />}</div></div>}
              {hasModel && base.length > 0 && <div className="flex justify-center gap-2 overflow-x-auto px-4 pb-4 pt-1">{base.map((i) => <button key={i.id} title={i.name} aria-label={`Toggle ${i.name}`} onClick={() => flip(removed, i.id, setRemoved)} className={`grid h-14 w-14 shrink-0 place-items-center rounded-xl border bg-black/40 text-[10px] transition ${removed.has(i.id) ? 'border-line opacity-40' : 'border-zinc-600'}`}>{i.imageUrl ? <img src={i.imageUrl} alt="" className="h-full w-full rounded-xl object-cover" /> : <span className="h-7 w-7 rounded-full" style={{ background: keyColor(i.meshes[0]) }} />}</button>)}</div>}
              <p className="pb-3 text-center text-xs text-zinc-500">Live preview: changes you make will reflect here instantly</p>
            </div>

            <aside className="grid content-start gap-4">
              <div className="card p-4">
                <h2 className="mb-3 font-bold">Ingredients</h2>
                <ul className="grid gap-2">{base.filter((i) => i.enabled).map((i) => (
                  <li key={i.id} className="flex items-center gap-3 text-sm"><button aria-label={hidden.has(i.id) ? `Show ${i.name}` : `Hide ${i.name}`} onClick={() => flip(hidden, i.id, setHidden)} className="text-zinc-400 hover:text-white">{hidden.has(i.id) ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}</button><Check checked={!removed.has(i.id)} onChange={() => flip(removed, i.id, setRemoved)} label={i.name} /><span className={removed.has(i.id) ? 'text-zinc-500 line-through' : ''}>{i.name}</span></li>))}
                  {!base.some((i) => i.enabled) && <li className="text-sm text-mute">Nothing included yet.</li>}</ul>
                <div className="my-4 h-px bg-line" />
                <h2 className="mb-3 font-bold">Extras</h2>
                <ul className="grid gap-2">{extraList.filter((i) => i.enabled).map((i) => (
                  <li key={i.id} className="flex items-center gap-3 text-sm"><Plus className="h-4 w-4 text-zinc-500" /><Check checked={extras.has(i.id)} onChange={() => flip(extras, i.id, setExtras)} label={`Add ${i.name}`} /><span className="flex-1">{xl(i.name)}</span><span className={extras.has(i.id) ? 'text-lime' : 'text-mute'}>+{money(i.extraPrice, sym)}</span></li>))}
                  {!extraList.some((i) => i.enabled) && <li className="text-sm text-mute">No extras yet.</li>}</ul>
              </div>
              <div className="card p-4">
                <div className="flex items-center justify-between"><span className="font-semibold">Total Price</span><span className="text-3xl font-extrabold tabular-nums text-lime" aria-live="polite">{money(total, sym)}</span></div>
                <button className="btn-primary mt-4 h-12 w-full text-base" onClick={save} disabled={saving}>{saving ? <Spinner /> : <CheckIcon className="h-5 w-5" />}{isNew ? 'Add to Menu' : 'Save changes'}</button>
                {dirty && <p className="mt-2 text-center text-xs text-amber-300">You have unsaved changes</p>}
              </div>
            </aside>
          </div>
        )}

        {tab === 'customer' && <div className="mx-auto grid max-w-md gap-3"><p className="rounded-xl bg-panel2 p-3 text-center text-xs text-mute">This is exactly what guests see after scanning the QR code (unsaved changes included).</p>
          <ItemCustomizer key={JSON.stringify(f.ingredients.map((i) => [i.id, i.enabled, i.sortOrder, i.meshes]) ) + f.model.type} item={{ name: f.name, description: f.description, basePrice: Number(f.basePrice) || 0, imageUrl: f.imageUrl, isVeg: f.isVeg, model: f.model, ingredients: f.ingredients }} sym={sym} preview ctaLabel="Add to cart (preview)" /></div>}

        {tab === 'studio' && <div className="mx-auto max-w-4xl">{f.imageUrl ? <StudioPanel url={f.imageUrl} originalUrl={f.originalImageUrl} onApply={(u) => { upd({ imageUrl: u }); toast('Photo updated. Save to keep it.'); }} onRevert={f.originalImageUrl ? () => upd({ imageUrl: f.originalImageUrl }) : undefined} />
          : <div className="card grid place-items-center gap-3 p-12 text-center"><ImageIcon className="h-8 w-8 text-mute" /><p className="font-semibold">Add a food photo first</p><p className="max-w-xs text-sm text-mute">Upload a photo in the left panel, then edit it here.</p></div>}</div>}
      </section>

      <AddIngredientModal kind={addOpen} lib={lib.data || []} model={f.model} meshNames={meshNames} onClose={() => setAddOpen(null)} onLibraryChange={lib.reload}
        onAdd={(row) => { setIngs((a) => [...a.filter((x) => x.kind === 'base'), ...(row.kind === 'base' ? [row] : []), ...a.filter((x) => x.kind === 'extra'), ...(row.kind === 'extra' ? [row] : [])]); setAddOpen(null); }} />
      <EditIngredientModal ing={editIng} model={f.model} meshNames={meshNames} onClose={() => setEditIng(null)} sym={sym}
        onSave={async (next, libEdit) => { try { if (libEdit) { await api.put(`/catalog/ingredients/${next.ingredientId}`, libEdit); lib.reload(); } setIngs((a) => a.map((x) => (x.id === next.id ? { ...next, name: libEdit?.name || next.name } : x))); setEditIng(null); } catch (e: any) { toast(e.message, 'err'); } }} lib={lib.data || []} />
    </div>
  );
}

function MeshPicker({ model, meshNames, value, onChange }: { model: ModelCfg; meshNames: string[]; value: string[]; onChange: (v: string[]) => void }) {
  if (model.type === 'none') return null;
  if (model.type === 'procedural') return <Field label="3D model part" hint="Which layer of the burger this ingredient controls."><select className="field" value={value[0] || ''} onChange={(e) => onChange(e.target.value ? [e.target.value] : [])}><option value="">None (not shown in 3D)</option>{PROCEDURAL_KEYS.map((k) => <option key={k.key} value={k.key}>{k.label}</option>)}</select></Field>;
  return <fieldset><legend className="label">Mesh(es) in your GLB</legend>{meshNames.length ? <div className="grid max-h-40 gap-1 overflow-auto rounded-xl border border-line p-2">{meshNames.map((m) => <label key={m} className="flex items-center gap-2 text-sm"><Check checked={value.includes(m)} onChange={(c) => onChange(c ? [...value, m] : value.filter((x) => x !== m))} label={m} />{m}</label>)}</div> : <p className="text-sm text-mute">No named meshes found in this file.</p>}</fieldset>;
}

function AddIngredientModal({ kind, lib, model, meshNames, onClose, onAdd, onLibraryChange }: any) {
  const [pick, setPick] = useState(''); const [name, setName] = useState(''); const [price, setPrice] = useState('0'); const [meshes, setMeshes] = useState<string[]>([]); const [busy, setBusy] = useState(false); const toast = useToast();
  useEffect(() => { if (kind) { setPick(''); setName(''); setPrice('0'); setMeshes([]); } }, [kind]);
  const chosen = lib.find((l: any) => l.id === pick);
  useEffect(() => { if (chosen) { setPrice(String(chosen.price)); if (model.type === 'procedural') setMeshes([guessKey(chosen.name)].filter(Boolean)); } }, [pick]); // eslint-disable-line
  async function add() {
    setBusy(true);
    try {
      const li = chosen || (name.trim() ? await api.post('/catalog/ingredients', { name: name.trim(), price: Number(price) || 0 }) : null);
      if (!li) { toast('Pick an ingredient or type a new name', 'err'); return; }
      if (!chosen) onLibraryChange();
      onAdd({ id: tmp(), ingredientId: li.id, name: kind === 'extra' && !/^extra/i.test(li.name) ? `Extra ${li.name}` : li.name, kind, extraPrice: kind === 'extra' ? Number(price) || 0 : 0, sortOrder: 999, enabled: true, removable: true, meshes: meshes.length ? meshes : model.type === 'procedural' ? [guessKey(li.name)].filter(Boolean) : [] });
    } catch (e: any) { toast(e.message, 'err'); } finally { setBusy(false); }
  }
  return (
    <Modal open={!!kind} onClose={onClose} title={kind === 'extra' ? 'Add extra' : 'Add ingredient'}>
      <div className="grid gap-4">
        <Field label="Choose from your ingredients"><select className="field" value={pick} onChange={(e) => setPick(e.target.value)}><option value="">— New ingredient —</option>{lib.map((l: any) => <option key={l.id} value={l.id}>{l.name}</option>)}</select></Field>
        {!pick && <Field label="New ingredient name"><input className="field" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Jalapeño" /></Field>}
        {kind === 'extra' && <Field label="Extra price"><input className="field" type="number" min={0} value={price} onChange={(e) => setPrice(e.target.value)} /></Field>}
        <MeshPicker model={model} meshNames={meshNames} value={meshes} onChange={setMeshes} />
        <button className="btn-primary" onClick={add} disabled={busy}>{busy && <Spinner />}Add to dish</button>
      </div>
    </Modal>
  );
}

function EditIngredientModal({ ing, model, meshNames, onClose, onSave, sym, lib }: any) {
  const [draft, setDraft] = useState<FoodIng | null>(null); const [nm, setNm] = useState('');
  useEffect(() => { setDraft(ing); setNm(ing?.name || ''); }, [ing]);
  if (!draft) return null;
  const libRow = lib.find((l: any) => l.id === draft.ingredientId);
  return (
    <Modal open={!!ing} onClose={onClose} title={`Edit ${ing.name}`}>
      <div className="grid gap-4">
        <Field label="Ingredient name" hint="Renaming changes this ingredient everywhere it is used."><input className="field" value={nm} onChange={(e) => setNm(e.target.value)} /></Field>
        {draft.kind === 'extra' && <Field label={`Extra price (${sym})`}><input className="field" type="number" min={0} value={draft.extraPrice} onChange={(e) => setDraft({ ...draft, extraPrice: Number(e.target.value) || 0 })} /></Field>}
        {draft.kind === 'base' && <div className="flex items-center justify-between text-sm"><span>Customers can remove this</span><Toggle checked={draft.removable} onChange={(v) => setDraft({ ...draft, removable: v })} label="Removable" /></div>}
        <MeshPicker model={model} meshNames={meshNames} value={draft.meshes} onChange={(m) => setDraft({ ...draft, meshes: m })} />
        <button className="btn-primary" onClick={() => onSave(draft, nm.trim() && libRow && nm.trim() !== libRow.name ? { name: nm.trim(), description: libRow.description, price: libRow.price, imageUrl: libRow.imageUrl, available: libRow.available, defaultIncluded: libRow.defaultIncluded } : null)}>Apply</button>
      </div>
    </Modal>
  );
}
