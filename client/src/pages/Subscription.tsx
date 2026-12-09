import { useNavigate } from 'react-router-dom';
import { CalendarClock, FlaskConical } from 'lucide-react';
import { api, fmtDate, fmtDateTime } from '../api';
import { useSession } from '../session';
import { ErrorBox, PageHeader, PageLoader, StatusBadge, useAsync } from '../components/ui';
import { PlanCards, usePayment } from './Plans';

export default function Subscription() {
  const nav = useNavigate(); const { refresh } = useSession(); const { data, error, loading, reload } = useAsync(() => api.get('/subscription'), []);
  const { pay, busy, devModal } = usePayment(async (ok) => { await refresh(); if (ok) reload(); else nav('/pay/failed?from=renew'); });
  if (loading) return <PageLoader />; if (error || !data) return <ErrorBox error={error || ''} retry={reload} />;
  const cur = data.current || data.last; const left = data.current ? Math.max(0, Math.ceil((new Date(data.current.expires_at).getTime() - Date.now()) / 864e5)) : 0;
  return (
    <>
      <PageHeader title="Subscription" />
      <section className="card mb-6 grid gap-5 p-6 sm:grid-cols-4">
        <div><div className="text-xs text-mute">Status</div><div className={`mt-1 text-lg font-extrabold ${data.active ? 'text-lime' : 'text-red-400'}`}>{data.active ? 'Active' : 'Expired'}</div></div>
        <div><div className="text-xs text-mute">Plan</div><div className="mt-1 text-lg font-bold capitalize">{cur?.plan || '—'}</div></div>
        <div><div className="text-xs text-mute">Started</div><div className="mt-1 text-lg font-bold">{fmtDate(cur?.starts_at)}</div></div>
        <div><div className="text-xs text-mute">{data.active ? 'Expires' : 'Expired on'}</div><div className="mt-1 text-lg font-bold">{fmtDate(cur?.expires_at)}</div>{data.active && <div className="flex items-center gap-1 text-xs text-mute"><CalendarClock className="h-3.5 w-3.5" />{left} days left</div>}</div>
        {cur && <div className="text-sm text-mute sm:col-span-4">Amount paid for this plan: <b className="text-white">₹{cur.amount_paise / 100}</b>{data.upcoming.length > 0 && <> · Renewal already queued from {fmtDate(data.upcoming[0].starts_at)} to {fmtDate(data.upcoming.at(-1).expires_at)}</>}</div>}
      </section>
      {!data.active && <p className="mb-4 rounded-xl border border-amber-400/30 bg-amber-400/10 p-4 text-sm text-amber-200">Your menu, ingredients, orders and customers are all still saved. Renew to turn the dashboard and QR menus back on.</p>}
      {data.mode === 'dev' && <p className="mb-4 flex items-center gap-2 text-sm text-amber-200"><FlaskConical className="h-4 w-4" />Development mode: payments are simulated.</p>}
      <h2 className="mb-3 font-bold">{data.active ? 'Renew or extend' : 'Renew'}</h2>
      <PlanCards onPay={pay} busy={busy} current />
      <h2 className="mb-3 mt-10 font-bold">Payment history</h2>
      {!data.payments.length ? <p className="text-sm text-mute">No payments yet.</p> : <div className="card overflow-x-auto"><table className="w-full min-w-[560px] text-sm"><thead className="text-left text-mute"><tr className="border-b border-line"><th className="p-4 font-medium">Date</th><th className="font-medium">Plan</th><th className="font-medium">Amount</th><th className="font-medium">Status</th><th className="font-medium">Reference</th></tr></thead>
        <tbody>{data.payments.map((p: any) => <tr key={p.id} className="border-b border-line last:border-0"><td className="p-4">{fmtDateTime(p.created_at)}</td><td className="capitalize">{p.plan}</td><td>₹{p.amount_paise / 100}</td><td><StatusBadge status={p.status} />{p.dev_mode && <span className="chip ml-2">test</span>}</td><td className="max-w-48 truncate text-xs text-mute" title={p.failure_reason || ''}>{p.razorpay_payment_id || p.failure_reason || p.razorpay_order_id}</td></tr>)}</tbody></table></div>}
      {devModal}
    </>
  );
}
