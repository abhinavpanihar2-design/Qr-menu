import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Box, Pencil, Plus, Search, Trash2, UtensilsCrossed } from 'lucide-react';
import { api, money } from '../api';
import { useSession } from '../session';
import { ConfirmButton, Empty, ErrorBox, PageHeader, PageLoader, Toggle, useAsync, useToast, VegDot } from '../components/ui';

export default function MenuItems() {
  const { sym } = useSession(); const toast = useToast();
  const { data, error, loading, reload, setData } = useAsync(() => api.get<any[]>('/catalog/menu-items'), []);
  const [q, setQ] = useState(''); const [cat, setCat] = useState('all');
  const cats = useMemo(() => [...new Set((data || []).map((i) => i.categoryName || 'Uncategorised'))], [data]);
  const list = (data || []).filter((i) => (cat === 'all' || (i.categoryName || 'Uncategorised') === cat) && i.name.toLowerCase().includes(q.toLowerCase()));
  async function toggle(i: any, available: boolean) {
    setData((d) => d!.map((x) => (x.id === i.id ? { ...x, available } : x)));
    try { await api.patch(`/catalog/menu-items/${i.id}/availability`, { available }); } catch (e: any) { toast(e.message, 'err'); reload(); }
  }
  async function remove(i: any) { try { await api.del(`/catalog/menu-items/${i.id}`); toast('Item deleted'); reload(); } catch (e: any) { toast(e.message, 'err'); } }
  if (loading) return <PageLoader />; if (error) return <ErrorBox error={error} retry={reload} />;
  return (
    <>
      <PageHeader title="Menu items" sub={`${data!.length} items`} actions={<Link to="/app/menu/new" className="btn-primary"><Plus className="h-4 w-4" />Add item</Link>} />
      {data!.length === 0 ? <Empty icon={<UtensilsCrossed className="h-8 w-8" />} title="Your menu is empty" hint="Add your first dish. Burgers can use the 3D builder so guests can customise ingredients." action={<Link to="/app/menu/new" className="btn-primary"><Plus className="h-4 w-4" />Add your first item</Link>} /> : <>
        <div className="mb-5 flex flex-wrap gap-3"><div className="relative min-w-60 flex-1"><Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-mute" /><input className="field pl-9" placeholder="Search dishes" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search dishes" /></div>
          <select className="field !w-auto" value={cat} onChange={(e) => setCat(e.target.value)} aria-label="Filter by category"><option value="all">All categories</option>{cats.map((c) => <option key={c}>{c}</option>)}</select></div>
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
          {list.map((i) => (
            <article key={i.id} className={`card overflow-hidden ${i.available ? '' : 'opacity-60'}`}>
              <div className="relative aspect-[16/10] bg-panel2">{i.imageUrl ? <img src={i.imageUrl} alt={i.name} className="h-full w-full object-cover" loading="lazy" /> : <div className="grid h-full place-items-center text-zinc-600"><UtensilsCrossed className="h-8 w-8" /></div>}
                {i.hasModel && i.displayMode === '3d' && <span className="absolute left-3 top-3 flex items-center gap-1 rounded-full bg-lime px-2.5 py-1 text-xs font-bold text-lime-ink"><Box className="h-3.5 w-3.5" />3D</span>}</div>
              <div className="p-4">
                <div className="flex items-start justify-between gap-2"><h3 className="flex items-center gap-2 font-bold"><VegDot veg={i.isVeg} />{i.name}</h3><span className="font-extrabold text-lime">{money(i.basePrice, sym)}</span></div>
                <p className="mt-1 line-clamp-2 min-h-10 text-sm text-mute">{i.description || 'No description'}</p>
                <div className="mt-2 text-xs text-zinc-500">{i.categoryName || 'Uncategorised'} · {i.prepTime} min · {i.ingredientCount} ingredients</div>
                <div className="mt-4 flex items-center justify-between"><label className="flex items-center gap-2 text-xs text-mute"><Toggle checked={i.available} onChange={(v) => toggle(i, v)} label={`${i.name} available`} />{i.available ? 'Available' : 'Hidden'}</label>
                  <div className="flex gap-2"><Link to={`/app/menu/${i.id}`} className="btn-ghost !px-3 !py-2" aria-label={`Edit ${i.name}`}><Pencil className="h-4 w-4" /></Link><ConfirmButton className="btn-danger !px-3 !py-2" message={`Delete “${i.name}”?`} onConfirm={() => remove(i)}><Trash2 className="h-4 w-4" /></ConfirmButton></div></div>
              </div>
            </article>))}
        </div>
        {!list.length && <p className="mt-8 text-center text-mute">No dishes match your search.</p>}
      </>}
    </>
  );
}
