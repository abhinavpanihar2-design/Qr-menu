import { useState } from 'react';
import { Users } from 'lucide-react';
import { api, fmtDate, fmtDateTime, money } from '../api';
import { useSession } from '../session';
import { Empty, ErrorBox, Modal, PageHeader, PageLoader, StatusBadge, useAsync } from '../components/ui';

export default function Customers() {
  const { sym } = useSession(); const { data, error, loading, reload } = useAsync(() => api.get<any[]>('/insights/customers'), []);
  const [open, setOpen] = useState<any>(null);
  async function show(c: any) { setOpen({ ...c, orders: null }); setOpen(await api.get(`/insights/customers/${c.id}`)); }
  if (loading) return <PageLoader />; if (error) return <ErrorBox error={error} retry={reload} />;
  return (
    <>
      <PageHeader title="Customers" sub="Guests who have ordered. We only keep the name and phone number they enter when ordering." />
      {!data!.length ? <Empty icon={<Users className="h-8 w-8" />} title="No customers yet" hint="Customers appear after their first order." /> :
        <div className="card overflow-x-auto"><table className="w-full min-w-[560px] text-sm"><thead className="text-left text-mute"><tr className="border-b border-line"><th className="p-4 font-medium">Name</th><th className="font-medium">Phone</th><th className="font-medium">Orders</th><th className="font-medium">Total spent</th><th className="font-medium">Last order</th></tr></thead>
          <tbody>{data!.map((c) => <tr key={c.id} className="cursor-pointer border-b border-line last:border-0 hover:bg-panel2" onClick={() => show(c)} tabIndex={0} onKeyDown={(e) => e.key === 'Enter' && show(c)}><td className="p-4 font-semibold">{c.name}</td><td>{c.phone}</td><td>{c.totalOrders}</td><td>{money(c.totalSpent, sym)}</td><td className="text-mute">{fmtDate(c.lastOrderAt)}</td></tr>)}</tbody></table></div>}
      <Modal open={!!open} onClose={() => setOpen(null)} title={open?.name || ''} wide>
        {open && <><p className="mb-4 text-sm text-mute">{open.phone}</p>{!open.orders ? <p className="text-mute">Loading…</p> : <ul className="grid gap-2">{open.orders.map((o: any) => <li key={o.id} className="rounded-xl bg-panel2 p-3 text-sm"><div className="flex items-center justify-between"><b>{o.orderNumber} · Table {o.tableLabel}</b><StatusBadge status={o.status} /></div><div className="mt-1 text-mute">{o.summary}</div><div className="mt-1 flex justify-between text-xs text-zinc-500"><span>{fmtDateTime(o.createdAt)}</span><b className="text-white">{money(o.total, sym)}</b></div></li>)}</ul>}</>}
      </Modal>
    </>
  );
}
