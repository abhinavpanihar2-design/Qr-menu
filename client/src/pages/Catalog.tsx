import { FormEvent, useState } from 'react';
import { Carrot, Pencil, Plus, Tags, Trash2 } from 'lucide-react';
import { api, money } from '../api';
import { useSession } from '../session';
import { ConfirmButton, Empty, ErrorBox, Field, Modal, PageHeader, PageLoader, Toggle, useAsync, useToast } from '../components/ui';
import { ImageUploader } from '../components/ImageUploader';

export function Categories() {
  const toast = useToast(); const { data, error, loading, reload } = useAsync(() => api.get<any[]>('/catalog/categories'), []);
  const [edit, setEdit] = useState<{ id?: string; name: string } | null>(null);
  async function save(e: FormEvent) { e.preventDefault(); try { edit!.id ? await api.put(`/catalog/categories/${edit!.id}`, { name: edit!.name }) : await api.post('/catalog/categories', { name: edit!.name }); setEdit(null); reload(); toast('Saved'); } catch (er: any) { toast(er.message, 'err'); } }
  if (loading) return <PageLoader />; if (error) return <ErrorBox error={error} retry={reload} />;
  return (
    <>
      <PageHeader title="Categories" sub="Guests browse your menu by category." actions={<button className="btn-primary" onClick={() => setEdit({ name: '' })}><Plus className="h-4 w-4" />Add category</button>} />
      {!data!.length ? <Empty icon={<Tags className="h-8 w-8" />} title="No categories" /> : <div className="card divide-y divide-line">{data!.map((c) => <div key={c.id} className="flex items-center gap-3 p-4"><span className="flex-1 font-semibold">{c.name}</span><span className="text-sm text-mute">{c.item_count} items</span>
        <button className="btn-ghost !px-3 !py-2" aria-label={`Rename ${c.name}`} onClick={() => setEdit({ id: c.id, name: c.name })}><Pencil className="h-4 w-4" /></button>
        <ConfirmButton className="btn-danger !px-3 !py-2" message={`Delete “${c.name}”? Items in it become uncategorised.`} onConfirm={async () => { try { await api.del(`/catalog/categories/${c.id}`); reload(); } catch (e: any) { toast(e.message, 'err'); } }}><Trash2 className="h-4 w-4" /></ConfirmButton></div>)}</div>}
      <Modal open={!!edit} onClose={() => setEdit(null)} title={edit?.id ? 'Rename category' : 'New category'}><form onSubmit={save} className="grid gap-4"><Field label="Name"><input autoFocus className="field" value={edit?.name || ''} onChange={(e) => setEdit({ ...edit!, name: e.target.value })} required /></Field><button className="btn-primary">Save category</button></form></Modal>
    </>
  );
}

const blank = { name: '', description: '', price: 0, imageUrl: null as string | null, available: true, defaultIncluded: true };
export function Ingredients() {
  const { sym } = useSession(); const toast = useToast(); const { data, error, loading, reload } = useAsync(() => api.get<any[]>('/catalog/ingredients'), []);
  const [edit, setEdit] = useState<any>(null);
  async function save(e: FormEvent) {
    e.preventDefault(); const b = { ...edit, price: Number(edit.price) || 0 };
    try { edit.id ? await api.put(`/catalog/ingredients/${edit.id}`, b) : await api.post('/catalog/ingredients', b); setEdit(null); reload(); toast('Ingredient saved'); } catch (er: any) { toast(er.message, 'err'); }
  }
  if (loading) return <PageLoader />; if (error) return <ErrorBox error={error} retry={reload} />;
  return (
    <>
      <PageHeader title="Ingredients" sub="Create ingredients once, then link them to any dish in the 3D Food Builder." actions={<button className="btn-primary" onClick={() => setEdit({ ...blank })}><Plus className="h-4 w-4" />Add ingredient</button>} />
      {!data!.length ? <Empty icon={<Carrot className="h-8 w-8" />} title="No ingredients yet" hint="Start with the basics: buns, cheese, patty, sauce." action={<button className="btn-primary" onClick={() => setEdit({ ...blank })}>Add ingredient</button>} /> :
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{data!.map((i) => (
          <div key={i.id} className={`card flex items-center gap-4 p-4 ${i.available ? '' : 'opacity-60'}`}>
            <div className="grid h-14 w-14 shrink-0 place-items-center overflow-hidden rounded-xl bg-panel2 text-zinc-600">{i.imageUrl ? <img src={i.imageUrl} alt="" className="h-full w-full object-cover" /> : <Carrot className="h-6 w-6" />}</div>
            <div className="min-w-0 flex-1"><div className="truncate font-semibold">{i.name}</div><div className="text-sm text-mute">{i.price ? `Extra ${money(i.price, sym)}` : 'No extra charge'} · used in {i.usedIn}</div>{!i.available && <span className="chip mt-1">Unavailable</span>}</div>
            <button className="btn-ghost !px-3 !py-2" aria-label={`Edit ${i.name}`} onClick={() => setEdit({ ...i, description: i.description || '' })}><Pencil className="h-4 w-4" /></button>
            <ConfirmButton className="btn-danger !px-3 !py-2" message={`Delete “${i.name}”? It will be removed from every dish.`} onConfirm={async () => { try { await api.del(`/catalog/ingredients/${i.id}`); reload(); } catch (e: any) { toast(e.message, 'err'); } }}><Trash2 className="h-4 w-4" /></ConfirmButton>
          </div>))}</div>}
      <Modal open={!!edit} onClose={() => setEdit(null)} title={edit?.id ? 'Edit ingredient' : 'New ingredient'}>
        {edit && <form onSubmit={save} className="grid gap-4">
          <Field label="Name"><input className="field" required value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} /></Field>
          <Field label="Description"><input className="field" value={edit.description} onChange={(e) => setEdit({ ...edit, description: e.target.value })} /></Field>
          <Field label={`Price when added as an extra (${sym})`}><input className="field" type="number" min={0} step="0.01" value={edit.price} onChange={(e) => setEdit({ ...edit, price: e.target.value })} /></Field>
          <ImageUploader label="Image" aspect="aspect-[3/1]" value={edit.imageUrl} onChange={(u) => setEdit({ ...edit, imageUrl: u })} />
          <div className="flex items-center justify-between text-sm"><span>Available</span><Toggle checked={edit.available} onChange={(v) => setEdit({ ...edit, available: v })} label="Available" /></div>
          <div className="flex items-center justify-between text-sm"><span>Included by default in new dishes</span><Toggle checked={edit.defaultIncluded} onChange={(v) => setEdit({ ...edit, defaultIncluded: v })} label="Default included" /></div>
          <button className="btn-primary">Save ingredient</button></form>}
      </Modal>
    </>
  );
}
