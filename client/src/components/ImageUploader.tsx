import { useRef, useState } from 'react';
import { ImagePlus, Trash2 } from 'lucide-react';
import { api } from '../api';
import { Spinner, useToast } from './ui';

export function ImageUploader({ value, onChange, label, aspect = 'aspect-video', onOriginal }: { value?: string | null; onChange: (url: string | null) => void; label: string; aspect?: string; onOriginal?: (url: string) => void }) {
  const ref = useRef<HTMLInputElement>(null); const [busy, setBusy] = useState(false); const toast = useToast();
  async function pick(f?: File) {
    if (!f) return; setBusy(true);
    try { const r = await api.upload('/media/image', f); onOriginal?.(r.originalUrl); onChange(r.url); } catch (e: any) { toast(e.message, 'err'); } finally { setBusy(false); if (ref.current) ref.current.value = ''; }
  }
  return (
    <div>
      <span className="label">{label}</span>
      <div className={`relative grid ${aspect} place-items-center overflow-hidden rounded-xl border border-dashed border-line bg-panel2`}>
        {value ? <img src={value} alt={label} className="h-full w-full object-cover" /> : <button type="button" onClick={() => ref.current?.click()} className="flex flex-col items-center gap-1 p-4 text-sm text-mute hover:text-white"><ImagePlus className="h-6 w-6" />Upload image<span className="text-xs text-zinc-500">JPG, PNG or WebP, up to 8 MB</span></button>}
        {busy && <div className="absolute inset-0 grid place-items-center bg-black/60"><Spinner className="h-6 w-6" /></div>}
        {value && <div className="absolute bottom-2 right-2 flex gap-2"><button type="button" className="btn-ghost !px-3 !py-1.5 text-xs" onClick={() => ref.current?.click()}>Replace</button><button type="button" aria-label="Remove image" className="btn-danger !px-2.5 !py-1.5" onClick={() => onChange(null)}><Trash2 className="h-3.5 w-3.5" /></button></div>}
      </div>
      <input ref={ref} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={(e) => pick(e.target.files?.[0])} />
    </div>
  );
}
