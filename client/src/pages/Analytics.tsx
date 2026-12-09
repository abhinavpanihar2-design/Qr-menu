import { useState } from 'react';
import { Bar, BarChart, CartesianGrid, Cell, Legend, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { api, money } from '../api';
import { useSession } from '../session';
import { ErrorBox, PageHeader, PageLoader, Stat, useAsync } from '../components/ui';
import { RevenueChart } from './Dashboard';
import { IndianRupee, ReceiptText, TrendingUp } from 'lucide-react';

const COLORS: Record<string, string> = { new: '#38bdf8', accepted: '#818cf8', preparing: '#fbbf24', ready: '#e6f53c', completed: '#34d399', cancelled: '#f87171' };
const tip = { contentStyle: { background: '#131315', border: '1px solid #27272b', borderRadius: 12 } };

export default function Analytics() {
  const { sym } = useSession(); const [days, setDays] = useState(30); const [view, setView] = useState<'trend' | 'daily' | 'weekly' | 'monthly'>('trend');
  const { data, error, loading, reload } = useAsync(() => api.get(`/insights/analytics?days=${days}`), [days]);
  if (error) return <ErrorBox error={error} retry={reload} />;
  return (
    <>
      <PageHeader title="Analytics" sub="Cancelled orders are excluded from revenue." actions={<select className="field !w-auto" value={days} onChange={(e) => setDays(Number(e.target.value))} aria-label="Date range">{[7, 30, 90, 365].map((d) => <option key={d} value={d}>Last {d} days</option>)}</select>} />
      {loading || !data ? <PageLoader /> : <>
        <div className="grid gap-4 sm:grid-cols-3"><Stat label="Revenue" value={money(data.revenue, sym)} icon={<IndianRupee className="h-5 w-5" />} tone="lime" /><Stat label="Orders" value={data.orders} icon={<ReceiptText className="h-5 w-5" />} /><Stat label="Average order value" value={money(data.aov, sym)} icon={<TrendingUp className="h-5 w-5" />} /></div>
        <section className="card mt-6 p-5"><div className="mb-4 flex flex-wrap items-center justify-between gap-2"><h2 className="font-bold">Revenue</h2><div className="flex rounded-lg border border-line p-0.5 text-xs">{([['trend', `${days}-day trend`], ['daily', 'Daily'], ['weekly', 'Weekly'], ['monthly', 'Monthly']] as const).map(([k, l]) => <button key={k} onClick={() => setView(k)} className={`rounded-md px-3 py-1.5 ${view === k ? 'bg-lime font-semibold text-lime-ink' : 'text-mute'}`}>{l}</button>)}</div></div><RevenueChart data={data[view]} sym={sym} /></section>
        <div className="mt-6 grid gap-6 lg:grid-cols-2">
          <section className="card p-5"><h2 className="mb-4 font-bold">Most popular items</h2>{data.top.length ? <ResponsiveContainer width="100%" height={280}><BarChart data={data.top} layout="vertical" margin={{ left: 20 }}><CartesianGrid stroke="#27272b" horizontal={false} /><XAxis type="number" stroke="#71717a" fontSize={12} allowDecimals={false} /><YAxis type="category" dataKey="name" width={120} stroke="#a1a1aa" fontSize={12} /><Tooltip {...tip} cursor={{ fill: '#1a1a1d' }} formatter={(v: any) => [v, 'Sold']} /><Bar dataKey="qty" fill="#e6f53c" radius={[0, 6, 6, 0]} /></BarChart></ResponsiveContainer> : <p className="py-16 text-center text-sm text-mute">No sales in this period.</p>}</section>
          <section className="card p-5"><h2 className="mb-4 font-bold">Order status</h2>{data.statuses.length ? <ResponsiveContainer width="100%" height={280}><PieChart><Pie data={data.statuses} dataKey="count" nameKey="status" innerRadius={60} outerRadius={100} paddingAngle={3} stroke="none">{data.statuses.map((s: any) => <Cell key={s.status} fill={COLORS[s.status]} />)}</Pie><Tooltip {...tip} /><Legend formatter={(v) => <span className="capitalize text-zinc-300">{v}</span>} /></PieChart></ResponsiveContainer> : <p className="py-16 text-center text-sm text-mute">No orders in this period.</p>}</section>
        </div></>}
    </>
  );
}
