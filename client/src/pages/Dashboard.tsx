import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { IndianRupee, ReceiptText, UtensilsCrossed, Users, Clock3 } from 'lucide-react';
import { api, money, timeAgo } from '../api';
import { useSession } from '../session';
import { ErrorBox, PageHeader, PageLoader, Stat, StatusBadge, useAsync, Empty } from '../components/ui';

export function RevenueChart({ data, sym }: { data: any[]; sym: string }) {
  return (
    <ResponsiveContainer width="100%" height={260}>
      <AreaChart data={data} margin={{ left: -10, right: 8, top: 8 }}>
        <defs><linearGradient id="rv" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#e6f53c" stopOpacity={0.35} /><stop offset="100%" stopColor="#e6f53c" stopOpacity={0} /></linearGradient></defs>
        <CartesianGrid stroke="#27272b" vertical={false} /><XAxis dataKey="label" stroke="#71717a" fontSize={12} tickLine={false} axisLine={false} /><YAxis stroke="#71717a" fontSize={12} tickLine={false} axisLine={false} />
        <Tooltip contentStyle={{ background: '#131315', border: '1px solid #27272b', borderRadius: 12 }} formatter={(v: any, n: any) => [n === 'revenue' ? money(v, sym) : v, n === 'revenue' ? 'Revenue' : 'Orders']} />
        <Area type="monotone" dataKey="revenue" stroke="#e6f53c" strokeWidth={2.5} fill="url(#rv)" />
      </AreaChart>
    </ResponsiveContainer>
  );
}

export default function Dashboard() {
  const { sym, me } = useSession(); const { data, error, loading, reload } = useAsync(() => api.get('/insights/dashboard'), []);
  const [range, setRange] = useState<'daily' | 'weekly' | 'monthly'>('daily');
  if (loading) return <PageLoader />; if (error || !data) return <ErrorBox error={error || 'Could not load'} retry={reload} />;
  return (
    <>
      <PageHeader title={`Hi, ${me?.user.name.split(' ')[0]}`} sub={`Here is how ${me?.restaurant?.name} is doing.`} />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
        <Stat label="Total orders" value={data.totalOrders} icon={<ReceiptText className="h-5 w-5" />} />
        <Stat label="Total revenue" value={money(data.totalRevenue, sym)} icon={<IndianRupee className="h-5 w-5" />} tone="lime" />
        <Stat label="Menu items" value={data.menuItems} icon={<UtensilsCrossed className="h-5 w-5" />} />
        <Stat label="Customers" value={data.customers} icon={<Users className="h-5 w-5" />} />
        <Stat label="Pending orders" value={data.pendingOrders} icon={<Clock3 className="h-5 w-5" />} />
      </div>
      <div className="mt-6 grid gap-6 xl:grid-cols-[2fr_1fr]">
        <section className="card p-5">
          <div className="mb-4 flex items-center justify-between"><h2 className="font-bold">Sales</h2>
            <div className="flex rounded-lg border border-line p-0.5 text-xs">{(['daily', 'weekly', 'monthly'] as const).map((r) => <button key={r} onClick={() => setRange(r)} className={`rounded-md px-3 py-1.5 capitalize ${range === r ? 'bg-lime text-lime-ink font-semibold' : 'text-mute'}`}>{r}</button>)}</div></div>
          <RevenueChart data={data[range]} sym={sym} />
        </section>
        <section className="card p-5"><h2 className="mb-4 font-bold">Popular dishes</h2>
          {data.popular.length ? <ol className="grid gap-3">{data.popular.map((p: any, i: number) => <li key={p.name} className="flex items-center gap-3"><span className="grid h-7 w-7 place-items-center rounded-lg bg-panel2 text-xs font-bold text-lime">{i + 1}</span><span className="flex-1 truncate text-sm">{p.name}</span><span className="text-sm text-mute">{p.qty} sold</span></li>)}</ol> : <p className="text-sm text-mute">Popular dishes show up after your first orders.</p>}
        </section>
      </div>
      <section className="card mt-6 p-5">
        <div className="mb-4 flex items-center justify-between"><h2 className="font-bold">Recent orders</h2><Link to="/app/orders" className="text-sm text-lime">View all</Link></div>
        {data.recent.length ? <div className="overflow-x-auto"><table className="w-full min-w-[520px] text-sm"><thead className="text-left text-mute"><tr><th className="pb-2 font-medium">Order</th><th className="font-medium">Table</th><th className="font-medium">Customer</th><th className="font-medium">Status</th><th className="font-medium">Total</th><th className="text-right font-medium">When</th></tr></thead>
          <tbody>{data.recent.map((o: any) => <tr key={o.id} className="border-t border-line"><td className="py-3 font-semibold">{o.orderNumber}</td><td>{o.tableLabel}</td><td>{o.customerName || '—'}</td><td><StatusBadge status={o.status} /></td><td>{money(o.total, sym)}</td><td className="text-right text-mute">{timeAgo(o.createdAt)}</td></tr>)}</tbody></table></div>
          : <Empty icon={<ReceiptText />} title="No orders yet" hint="Add tables, print their QR codes, and orders will appear here the moment guests place them." action={<Link to="/app/tables" className="btn-primary">Set up table QR codes</Link>} />}
      </section>
    </>
  );
}
