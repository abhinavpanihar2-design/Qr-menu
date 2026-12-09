import { useEffect, useMemo, useRef, useState } from 'react';
import { Crop, ImageOff, Sparkles, Undo2, Wand2 } from 'lucide-react';
import { api } from '../api';
import { ImageUploader } from '../components/ImageUploader';
import { Empty, ErrorBox, Field, PageHeader, PageLoader, Spinner, Toggle, useAsync, useToast } from '../components/ui';

const ASPECTS: [string, number | null][] = [['Free', null], ['1:1', 1], ['4:3', 4 / 3], ['16:9', 16 / 9]];
const kb = (n: number) => (n > 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.round(n / 1024)} KB`);

export function StudioPanel({ url, originalUrl, onApply, onRevert }: { url: string; originalUrl?: string | null; onApply: (url: string) => void; onRevert?: () => void }) {
  const toast = useToast(); const caps = useAsync(() => api.get('/media/capabilities'), []);
  const source = originalUrl || url; const [dims, setDims] = useState<{ w: number; h: number } | null>(null);
  const [aspect, setAspect] = useState<number | null>(null); const [ratioLabel, setRatioLabel] = useState('Free'); const [zoom, setZoom] = useState(1); const [ox, setOx] = useState(0.5); const [oy, setOy] = useState(0.5);
  const [cropOn, setCropOn] = useState(false); const [width, setWidth] = useState(1200); const [enhance, setEnhance] = useState(false); const [format, setFormat] = useState<'webp' | 'jpeg' | 'png'>('webp'); const [quality, setQuality] = useState(82); const [rmbg, setRmbg] = useState(false);
  const [busy, setBusy] = useState(false); const [result, setResult] = useState<{ url: string; sizeBytes: number } | null>(null); const img = useRef<HTMLImageElement>(null);
  useEffect(() => { setResult(null); setCropOn(false); setZoom(1); setOx(0.5); setOy(0.5); }, [url]);

  const rect = useMemo(() => {
    if (!dims || !cropOn) return null;
    const ia = dims.w / dims.h, a = aspect ?? ia; let w = 1, h = 1;
    if (ia > a) w = a / ia; else h = ia / a;
    w /= zoom; h /= zoom; return { x: ox * (1 - w), y: oy * (1 - h), w, h };
  }, [dims, cropOn, aspect, zoom, ox, oy]);

  async function run() {
    setBusy(true);
    try { const r = await api.post('/media/process', { sourceUrl: source, crop: rect || undefined, width: width || undefined, enhance, removeBackground: rmbg || undefined, format: rmbg && format === 'jpeg' ? 'png' : format, quality }); setResult(r); } catch (e: any) { toast(e.message, 'err'); } finally { setBusy(false); }
  }
  return (
    <div className="grid gap-5 lg:grid-cols-[1.4fr_1fr]">
      <div className="grid gap-3">
        <div className="relative overflow-hidden rounded-2xl border border-line bg-[conic-gradient(#1b1b1e_25%,#141416_0_50%,#1b1b1e_0_75%,#141416_0)] [background-size:24px_24px]">
          <img ref={img} src={source} alt="Original" className="mx-auto max-h-[460px] w-auto" onLoad={(e) => setDims({ w: e.currentTarget.naturalWidth, h: e.currentTarget.naturalHeight })} />
          {rect && <div className="pointer-events-none absolute border-2 border-lime shadow-[0_0_0_9999px_rgba(0,0,0,.6)]" style={{ left: `calc(50% - ${(img.current?.clientWidth || 0) / 2}px + ${rect.x * (img.current?.clientWidth || 0)}px)`, top: rect.y * (img.current?.clientHeight || 0), width: rect.w * (img.current?.clientWidth || 0), height: rect.h * (img.current?.clientHeight || 0) }} />}
        </div>
        {dims && <p className="text-xs text-mute">Original: {dims.w}×{dims.h}px. The original is never changed; edits create a new file.</p>}
        {result && <div className="card grid gap-3 p-4 sm:grid-cols-[160px_1fr]"><img src={result.url} alt="Edited result" className="w-full rounded-xl object-cover" /><div className="grid content-between gap-3"><div><div className="font-semibold">Edited image ready</div><div className="text-sm text-mute">{kb(result.sizeBytes)} · {format.toUpperCase()}</div></div><div className="flex flex-wrap gap-2"><button className="btn-primary" onClick={() => { onApply(result.url); setResult(null); }}>Use this image</button><button className="btn-ghost" onClick={() => setResult(null)}>Discard</button></div></div></div>}
      </div>
      <div className="card grid content-start gap-5 p-5">
        <div><div className="mb-2 flex items-center justify-between"><span className="flex items-center gap-2 font-semibold"><Crop className="h-4 w-4 text-lime" />Crop</span><Toggle checked={cropOn} onChange={setCropOn} label="Crop" /></div>
          {cropOn && <div className="grid gap-3"><div className="flex gap-2">{ASPECTS.map(([l, a]) => <button key={l} onClick={() => { setAspect(a); setRatioLabel(l); }} className={`flex-1 rounded-lg border py-1.5 text-xs ${ratioLabel === l ? 'border-lime text-lime' : 'border-line text-mute'}`}>{l}</button>)}</div>
            {[['Zoom', zoom, 1, 4, 0.05, setZoom], ['Horizontal', ox, 0, 1, 0.01, setOx], ['Vertical', oy, 0, 1, 0.01, setOy]].map(([l, v, mn, mx, st, set]: any) => <label key={l} className="grid grid-cols-[5.5rem_1fr] items-center text-xs text-mute">{l}<input type="range" min={mn} max={mx} step={st} value={v} onChange={(e) => set(Number(e.target.value))} className="accent-[#e6f53c]" /></label>)}</div>}</div>
        <Field label="Resize (max width)"><select className="field" value={width} onChange={(e) => setWidth(Number(e.target.value))}><option value={0}>Keep size</option>{[2000, 1200, 800, 400].map((w) => <option key={w} value={w}>{w}px</option>)}</select></Field>
        <div className="grid grid-cols-2 gap-3"><Field label="Format"><select className="field" value={format} onChange={(e) => setFormat(e.target.value as any)}><option value="webp">WebP (recommended)</option><option value="jpeg">JPEG</option><option value="png">PNG</option></select></Field><Field label={`Quality ${quality}`}><input type="range" min={40} max={100} value={quality} onChange={(e) => setQuality(Number(e.target.value))} className="mt-3 w-full accent-[#e6f53c]" disabled={format === 'png'} /></Field></div>
        <div className="flex items-center justify-between text-sm"><span className="flex items-center gap-2"><Sparkles className="h-4 w-4 text-lime" />Enhance (contrast, colour, sharpness)</span><Toggle checked={enhance} onChange={setEnhance} label="Enhance" /></div>
        <div><div className="flex items-center justify-between text-sm"><span className="flex items-center gap-2"><Wand2 className="h-4 w-4 text-lime" />Remove background</span><Toggle checked={rmbg} onChange={setRmbg} label="Remove background" disabled={!caps.data?.removeBackground} /></div>{caps.data && !caps.data.removeBackground && <p className="mt-1.5 text-xs text-zinc-500">Unavailable: needs a remove.bg API key on the server (REMOVE_BG_API_KEY).</p>}</div>
        <button className="btn-primary h-11" onClick={run} disabled={busy}>{busy && <Spinner />}Apply edits</button>
        {onRevert && <button className="btn-ghost" onClick={onRevert}><Undo2 className="h-4 w-4" />Restore original upload</button>}
      </div>
    </div>
  );
}

export default function ImageStudio() {
  const toast = useToast(); const { data, error, loading, reload } = useAsync(() => api.get<any[]>('/catalog/menu-items'), []);
  const [sel, setSel] = useState<string>(''); const item = data?.find((i) => i.id === sel);
  const pendingOrig = useRef<string | null>(null); const [local, setLocal] = useState<{ url: string | null; original: string | null }>({ url: null, original: null });
  useEffect(() => { setLocal({ url: item?.imageUrl || null, original: item?.originalImageUrl || null }); }, [sel, data]); // eslint-disable-line
  async function persist(url: string | null, original: string | null) {
    setLocal({ url, original });
    if (!sel) return;
    try { await api.patch(`/catalog/menu-items/${sel}/image`, { imageUrl: url, originalImageUrl: original }); toast('Photo saved to menu item'); reload(); } catch (e: any) { toast(e.message, 'err'); }
  }
  if (loading) return <PageLoader />; if (error) return <ErrorBox error={error} retry={reload} />;
  return (
    <>
      <PageHeader title="Image Studio" sub="Crop, resize, enhance and optimise food photos. Originals are always kept." />
      <div className="mb-6 grid max-w-xl gap-4"><Field label="Dish"><select className="field" value={sel} onChange={(e) => setSel(e.target.value)}><option value="">Choose a dish…</option>{data!.map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}</select></Field></div>
      {!sel ? <Empty icon={<ImageOff className="h-8 w-8" />} title="Choose a dish to edit its photo" hint={data!.length ? undefined : 'Add a menu item first.'} /> :
        local.url ? <>
          <StudioPanel url={local.url} originalUrl={local.original} onApply={(u) => persist(u, local.original || local.url)} onRevert={local.original && local.original !== local.url ? () => persist(local.original, local.original) : undefined} />
          <div className="mt-5"><button className="btn-danger" onClick={() => window.confirm('Remove this photo from the dish? The original file is kept on the server.') && persist(null, null)}>Delete photo from dish</button></div></>
        : <div className="max-w-md"><ImageUploader label={`Upload a photo for ${item?.name}`} value={null} onChange={(u) => u && persist(u, pendingOrig.current)} onOriginal={(o) => { pendingOrig.current = o; }} /></div>}
    </>
  );
}
