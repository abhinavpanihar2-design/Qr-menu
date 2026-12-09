import { FormEvent, useEffect, useState } from 'react';
import { Download, Plus, Printer, QrCode, Trash2, Pencil } from 'lucide-react';
import { api } from '../api';
import { useSession } from '../session';
import { ConfirmButton, Empty, ErrorBox, Field, Modal, PageHeader, PageLoader, useAsync, useToast } from '../components/ui';

function QrImg({ id, size = 160 }: { id: string; size?: number }) {
  const [src, setSrc] = useState('');
  useEffect(() => { let u = ''; api.blob(`/tables/${id}/qr`).then((b) => { u = URL.createObjectURL(b); setSrc(u); }).catch(() => {}); return () => { if (u) URL.revokeObjectURL(u); }; }, [id]);
  return src ? <img src={src} alt="QR code" width={size} height={size} className="rounded-lg bg-white" /> : <div style={{ width: size, height: size }} className="animate-pulse rounded-lg bg-panel2" />;
}

export default function TableQR() {
  const { me } = useSession(); const toast = useToast();
  const { data, error, loading, reload } = useAsync(() => api.get<any[]>('/tables'), []); const branches = useAsync(() => api.get<any[]>('/restaurant/branches'), []);
  const [edit, setEdit] = useState<any>(null); const [bn, setBn] = useState('');
  async function save(e: FormEvent) { e.preventDefault(); const b = { tableNumber: edit.tableNumber, seats: edit.seats ? Number(edit.seats) : null, branchId: edit.branchId || null }; try { edit.id ? await api.put(`/tables/${edit.id}`, b) : await api.post('/tables', b); setEdit(null); reload(); toast('Table saved'); } catch (er: any) { toast(er.message, 'err'); } }
  async function download(t: any) { const blob = await api.blob(`/tables/${t.id}/qr`); const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `table-${t.tableNumber}-qr.png`; a.click(); URL.revokeObjectURL(a.href); }
  async function addBranch(e: FormEvent) { e.preventDefault(); if (!bn.trim()) return; try { await api.post('/restaurant/branches', { name: bn.trim() }); setBn(''); branches.reload(); } catch (er: any) { toast(er.message, 'err'); } }
  if (loading) return <PageLoader />; if (error) return <ErrorBox error={error} retry={reload} />;
  return (
    <>
      <PageHeader title="Table QR codes" sub="Each table gets its own code. Guests scan it with a normal phone camera; no app needed." actions={<><button className="btn-ghost no-print" onClick={() => window.print()} disabled={!data!.length}><Printer className="h-4 w-4" />Print all</button><button className="btn-primary no-print" onClick={() => setEdit({ tableNumber: String((data!.length || 0) + 1), seats: '', branchId: '' })}><Plus className="h-4 w-4" />Add table</button></>} />
      <form onSubmit={addBranch} className="mb-5 flex flex-wrap items-center gap-2 no-print"><span className="text-sm text-mute">Branches:</span>{branches.data?.map((b) => <span key={b.id} className="chip gap-1">{b.name}<button type="button" aria-label={`Delete branch ${b.name}`} className="ml-1 text-zinc-500 hover:text-red-400" onClick={async () => { if (window.confirm(`Delete branch “${b.name}”? Its tables stay, without a branch.`)) { await api.del(`/restaurant/branches/${b.id}`); branches.reload(); reload(); } }}>×</button></span>)}<input className="field !w-44 !py-1.5" placeholder="New branch name" value={bn} onChange={(e) => setBn(e.target.value)} /><button className="btn-ghost !py-1.5">Add</button></form>
      {!data!.length ? <Empty icon={<QrCode className="h-8 w-8" />} title="No tables yet" hint="Add your tables to generate printable QR codes." action={<button className="btn-primary" onClick={() => setEdit({ tableNumber: '1', seats: '', branchId: '' })}>Add table</button>} /> :
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4 print:grid-cols-3">{data!.map((t) => (
          <article key={t.id} className="card qr-card flex flex-col items-center p-5 text-center"><div className="print-only mb-1 text-lg font-bold">{me?.restaurant?.name}</div><div className="text-xs text-mute">{t.branchName || me?.restaurant?.name}</div><div className="mb-3 text-2xl font-extrabold">Table {t.tableNumber}</div><QrImg id={t.id} /><div className="mt-2 text-xs text-mute">Scan to view menu &amp; order</div>
            <div className="mt-4 flex gap-2 no-print"><button className="btn-ghost !px-3 !py-2" onClick={() => download(t)} aria-label={`Download QR for table ${t.tableNumber}`}><Download className="h-4 w-4" /></button><button className="btn-ghost !px-3 !py-2" aria-label="Edit table" onClick={() => setEdit({ id: t.id, tableNumber: t.tableNumber, seats: t.seats || '', branchId: t.branchId || '' })}><Pencil className="h-4 w-4" /></button>
              <ConfirmButton className="btn-danger !px-3 !py-2" message={`Delete table ${t.tableNumber}? Its printed QR code will stop working.`} onConfirm={async () => { await api.del(`/tables/${t.id}`); reload(); }}><Trash2 className="h-4 w-4" /></ConfirmButton></div>
            <a href={t.url} target="_blank" rel="noreferrer" className="mt-3 break-all text-[11px] text-zinc-500 no-print hover:text-lime">{t.url}</a></article>))}</div>}
      <Modal open={!!edit} onClose={() => setEdit(null)} title={edit?.id ? 'Edit table' : 'Add table'}>{edit && <form onSubmit={save} className="grid gap-4"><Field label="Table number / name"><input className="field" required value={edit.tableNumber} onChange={(e) => setEdit({ ...edit, tableNumber: e.target.value })} /></Field><Field label="Seats (optional)"><input className="field" type="number" min={1} value={edit.seats} onChange={(e) => setEdit({ ...edit, seats: e.target.value })} /></Field>
        <Field label="Branch"><select className="field" value={edit.branchId} onChange={(e) => setEdit({ ...edit, branchId: e.target.value })}><option value="">Main</option>{branches.data?.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select></Field><button className="btn-primary">Save table</button></form>}</Modal>
    </>
  );
}
