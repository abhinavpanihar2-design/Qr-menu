import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams, Link } from 'react-router-dom';
import { CheckCircle2, ShieldCheck, XCircle, Loader2, Clock, FlaskConical } from 'lucide-react';
import { api, fmtDate } from '../api';
import { useSession } from '../session';
import { Logo } from '../components/Logo';
import { Modal, PageLoader, useAsync, useToast } from '../components/ui';

declare global { interface Window { Razorpay?: any } }
const FEATURES = ['Unlimited menu items & categories', '3D Food Builder with live ingredient pricing', 'Table-wise QR codes (download & print)', 'Kitchen order screen with live updates', 'Analytics, customers & staff accounts'];

function loadRazorpay() {
  return new Promise<boolean>((res) => {
    if (window.Razorpay) return res(true);
    const s = document.createElement('script'); s.src = 'https://checkout.razorpay.com/v1/checkout.js'; s.onload = () => res(true); s.onerror = () => res(false); document.body.appendChild(s);
  });
}

// Shared by the plan page and the Subscription page (renewals).
export function usePayment(onDone: (ok: boolean) => void) {
  const { me, refresh } = useSession(); const toast = useToast();
  const [busy, setBusy] = useState<string | null>(null);
  const [dev, setDev] = useState<{ orderId: string; planName: string; amount: number } | null>(null);
  async function pay(plan: 'monthly' | 'quarterly') {
    setBusy(plan);
    try {
      const o = await api.post('/subscription/order', { plan });
      if (o.devMode) { setDev({ orderId: o.orderId, planName: o.planName, amount: o.amount }); return; }
      if (!(await loadRazorpay())) throw new Error('Could not load Razorpay Checkout. Check your internet connection.');
      const rzp = new window.Razorpay({
        key: o.keyId, amount: o.amount, currency: o.currency, order_id: o.orderId, name: 'QR MENU PRO', description: `${o.planName} subscription`,
        prefill: { name: me?.user.name, email: me?.user.email, contact: me?.user.phone }, theme: { color: '#e6f53c' },
        handler: async (r: any) => { try { await api.post('/subscription/verify', r); await refresh(); onDone(true); } catch (e: any) { toast(e.message, 'err'); onDone(false); } },
        modal: { ondismiss: () => { api.post('/subscription/fail', { razorpay_order_id: o.orderId, reason: 'Checkout closed before payment' }).catch(() => {}); setBusy(null); } },
      });
      rzp.on('payment.failed', (r: any) => { api.post('/subscription/fail', { razorpay_order_id: o.orderId, reason: r?.error?.description }).catch(() => {}); onDone(false); });
      rzp.open();
    } catch (e: any) { toast(e.message, 'err'); } finally { setBusy(null); }
  }
  async function devComplete(outcome: 'success' | 'failure') {
    if (!dev) return;
    try { await api.post('/subscription/dev/complete', { orderId: dev.orderId, outcome }); await refresh(); setDev(null); onDone(outcome === 'success'); } catch (e: any) { toast(e.message, 'err'); }
  }
  const devModal = (
    <Modal open={!!dev} onClose={() => { setDev(null); }} title="Test payment (development mode)">
      <div className="grid gap-4 text-sm">
        <div className="flex gap-3 rounded-xl border border-amber-400/30 bg-amber-400/10 p-3 text-amber-200"><FlaskConical className="h-5 w-5 shrink-0" /><p>Razorpay keys are not configured, so no real money moves. This only exists in development and the payment is recorded as a <b>test</b>.</p></div>
        <div className="flex justify-between"><span className="text-mute">Plan</span><b>{dev?.planName}</b></div>
        <div className="flex justify-between"><span className="text-mute">Amount</span><b>₹{(dev?.amount || 0) / 100}</b></div>
        <button className="btn-primary" onClick={() => devComplete('success')}>Simulate successful payment</button>
        <button className="btn-ghost" onClick={() => devComplete('failure')}>Simulate declined payment</button>
      </div>
    </Modal>
  );
  return { pay, busy, devModal };
}

export function PlanCards({ onPay, busy, current }: { onPay: (p: 'monthly' | 'quarterly') => void; busy: string | null; current?: boolean }) {
  return (
    <div className="grid gap-5 md:grid-cols-2">
      {[
        { id: 'monthly', name: 'Monthly', price: 349, period: '1 month', note: 'Billed once for 1 month. Renew whenever you like.', per: '₹349 / month' },
        { id: 'quarterly', name: 'Quarterly', price: 749, period: '3 months', note: 'Billed once for 3 months. Works out to about ₹250 a month, ₹298 less than three monthly payments.', per: '₹749 / 3 months', best: true },
      ].map((p) => (
        <section key={p.id} className={`card relative flex flex-col p-7 ${p.best ? 'border-lime/60 shadow-glow' : ''}`}>
          {p.best && <span className="absolute -top-3 left-7 rounded-full bg-lime px-3 py-1 text-xs font-bold text-lime-ink">Best value</span>}
          <h2 className="text-lg font-bold">{p.name}</h2>
          <div className="mt-3 flex items-end gap-2"><span className="text-5xl font-extrabold tracking-tight">₹{p.price}</span><span className="pb-1.5 text-mute">for {p.period}</span></div>
          <p className="mt-2 text-sm text-mute">{p.note}</p>
          <ul className="my-6 grid gap-2.5 text-sm">{FEATURES.map((f) => <li key={f} className="flex gap-2.5"><CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-lime" />{f}</li>)}</ul>
          <button disabled={!!busy} onClick={() => onPay(p.id as any)} className={`mt-auto h-12 ${p.best ? 'btn-primary' : 'btn-ghost'}`}>{busy === p.id && <Loader2 className="h-4 w-4 animate-spin" />}{current ? `Renew – ${p.per}` : `Subscribe – ${p.per}`}</button>
          <p className="mt-3 text-center text-xs text-zinc-500">Does not auto-renew. Taxes as applicable.</p>
        </section>
      ))}
    </div>
  );
}

export default function Plans() {
  const { me, logout, loading } = useSession(); const nav = useNavigate();
  const info = useAsync(() => api.get('/subscription/plans'), []);
  const { pay, busy, devModal } = usePayment((ok) => nav(ok ? '/pay/success' : '/pay/failed', { replace: true }));
  if (loading || info.loading) return <PageLoader />;
  const mode = info.data?.mode;
  return (
    <div className="mx-auto min-h-full max-w-5xl px-5 py-8">
      <header className="mb-12 flex items-center justify-between"><Logo /><div className="flex items-center gap-4 text-sm text-mute"><span className="hidden sm:inline">{me?.user.email}</span>{me?.subscription.active && <Link to="/app" className="text-lime">Dashboard</Link>}<button onClick={() => { logout(); nav('/'); }} className="hover:text-white">Log out</button></div></header>
      <div className="mb-10 max-w-2xl"><h1 className="text-4xl font-extrabold tracking-tight">Choose how long you want to run QR MENU PRO</h1><p className="mt-3 text-mute">One flat price, every feature. Pay once for the period you pick; your data is always kept, even if a plan ends.</p></div>
      {mode === 'unconfigured' && <div className="mb-6 rounded-xl border border-red-500/30 bg-red-500/10 p-4 text-sm text-red-300">Payments are not configured on this server. The administrator needs to set the Razorpay keys (see README).</div>}
      {mode === 'dev' && <div className="mb-6 flex items-center gap-2 rounded-xl border border-amber-400/30 bg-amber-400/10 p-4 text-sm text-amber-200"><FlaskConical className="h-4 w-4" />Development mode: payments are simulated and no money is charged.</div>}
      <PlanCards onPay={pay} busy={busy} />
      <p className="mt-8 flex items-center justify-center gap-2 text-sm text-mute"><ShieldCheck className="h-4 w-4 text-lime" />Payments are processed by Razorpay and verified on our server before your plan starts.</p>
      {devModal}
    </div>
  );
}

export function PayResult({ ok }: { ok: boolean }) {
  const { me } = useSession(); const [sp] = useSearchParams();
  const sub = useAsync(() => api.get('/subscription'), []);
  useEffect(() => { document.title = ok ? 'Payment successful' : 'Payment failed'; }, [ok]);
  if (sub.loading) return <PageLoader />;
  const last = sub.data?.last; const pending = sub.data?.payments?.filter((p: any) => p.status === 'created').length;
  return (
    <div className="grid min-h-full place-items-center p-6">
      <div className="card w-full max-w-md p-8 text-center">
        {ok ? <CheckCircle2 className="mx-auto h-14 w-14 text-lime" /> : <XCircle className="mx-auto h-14 w-14 text-red-400" />}
        <h1 className="mt-4 text-2xl font-extrabold">{ok ? 'Payment verified' : 'Payment not completed'}</h1>
        {ok ? <p className="mt-2 text-mute">Your {last?.plan} plan is active until <b className="text-white">{fmtDate(last?.expires_at)}</b>.</p> : <p className="mt-2 text-mute">No subscription was activated and you have not been charged by us. If money left your account, it is refunded by your bank automatically; contact support with your payment time.</p>}
        {!ok && pending ? <p className="mt-3 flex items-center justify-center gap-1.5 text-xs text-amber-300"><Clock className="h-3.5 w-3.5" />{pending} payment(s) are still pending and will activate only if the bank confirms them.</p> : null}
        <div className="mt-6 grid gap-3">{ok ? <Link className="btn-primary" to={me?.restaurant ? '/app' : '/setup'}>{me?.restaurant ? 'Go to dashboard' : 'Set up your restaurant'}</Link> : <Link className="btn-primary" to={sp.get('from') === 'renew' ? '/app/subscription' : '/plans'}>Try again</Link>}</div>
      </div>
    </div>
  );
}
