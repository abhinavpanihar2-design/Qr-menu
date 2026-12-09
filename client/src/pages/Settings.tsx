import { FormEvent, useState } from 'react';
import { Trash2, UserPlus } from 'lucide-react';
import { api, fmtDate } from '../api';
import { useSession } from '../session';
import { ConfirmButton, Field, PageHeader, useAsync, useToast } from '../components/ui';
import { RestaurantForm } from './Setup';

export default function Settings() {
  const { me, refresh } = useSession(); const toast = useToast(); const [tab, setTab] = useState('restaurant');
  const [acct, setAcct] = useState({ name: me!.user.name, phone: me!.user.phone || '' }); const [pw, setPw] = useState({ currentPassword: '', newPassword: '' });
  const staff = useAsync(() => api.get<any[]>('/restaurant/staff'), []); const [ns, setNs] = useState({ name: '', email: '', password: '' });
  const act = (fn: () => Promise<any>, ok: string) => async (e: FormEvent) => { e.preventDefault(); try { await fn(); toast(ok); } catch (er: any) { toast(er.message, 'err'); } };
  const tabs = [['restaurant', 'Restaurant'], ['account', 'Account'], ['staff', 'Staff'], ['plan', 'Subscription']];
  return (
    <>
      <PageHeader title="Settings" />
      <div className="mb-6 flex gap-2 overflow-x-auto" role="tablist">{tabs.map(([k, l]) => <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)} className={`rounded-full border px-4 py-2 text-sm ${tab === k ? 'border-lime bg-lime font-semibold text-lime-ink' : 'border-line text-mute'}`}>{l}</button>)}</div>
      <div className="max-w-3xl">
        {tab === 'restaurant' && <RestaurantForm initial={me!.restaurant} submitLabel="Save changes" onSaved={refresh} />}
        {tab === 'account' && <div className="grid gap-8">
          <form className="card grid gap-4 p-5" onSubmit={act(async () => { await api.put('/auth/profile', acct); await refresh(); }, 'Account updated')}><h2 className="font-bold">Account details</h2><Field label="Owner name"><input className="field" value={acct.name} onChange={(e) => setAcct({ ...acct, name: e.target.value })} /></Field><Field label="Phone"><input className="field" value={acct.phone} onChange={(e) => setAcct({ ...acct, phone: e.target.value })} /></Field><Field label="Email"><input className="field" value={me!.user.email} disabled /></Field><button className="btn-primary">Save</button></form>
          <form className="card grid gap-4 p-5" onSubmit={act(async () => { await api.put('/auth/password', pw); setPw({ currentPassword: '', newPassword: '' }); }, 'Password changed')}><h2 className="font-bold">Change password</h2><Field label="Current password"><input className="field" type="password" autoComplete="current-password" value={pw.currentPassword} onChange={(e) => setPw({ ...pw, currentPassword: e.target.value })} /></Field><Field label="New password" hint="8+ characters with a letter and a number"><input className="field" type="password" autoComplete="new-password" value={pw.newPassword} onChange={(e) => setPw({ ...pw, newPassword: e.target.value })} /></Field><button className="btn-primary">Change password</button></form></div>}
        {tab === 'staff' && <div className="grid gap-6">
          <p className="text-sm text-mute">Staff accounts can only open the Kitchen screen: they see orders and update their status, nothing else.</p>
          <form className="card grid gap-4 p-5 sm:grid-cols-3" onSubmit={act(async () => { await api.post('/restaurant/staff', ns); setNs({ name: '', email: '', password: '' }); staff.reload(); }, 'Staff account created')}><Field label="Name"><input className="field" required value={ns.name} onChange={(e) => setNs({ ...ns, name: e.target.value })} /></Field><Field label="Email"><input className="field" type="email" required value={ns.email} onChange={(e) => setNs({ ...ns, email: e.target.value })} /></Field><Field label="Password"><input className="field" type="password" minLength={8} required value={ns.password} onChange={(e) => setNs({ ...ns, password: e.target.value })} /></Field><button className="btn-primary sm:col-span-3"><UserPlus className="h-4 w-4" />Add kitchen staff</button></form>
          <div className="card divide-y divide-line">{staff.data?.map((s) => <div key={s.id} className="flex items-center gap-3 p-4"><div className="flex-1"><div className="font-semibold">{s.name}</div><div className="text-sm text-mute">{s.email} · kitchen</div></div><ConfirmButton className="btn-danger !px-3 !py-2" message={`Remove ${s.name}?`} onConfirm={async () => { await api.del(`/restaurant/staff/${s.id}`); staff.reload(); }}><Trash2 className="h-4 w-4" /></ConfirmButton></div>)}{staff.data && !staff.data.length && <p className="p-4 text-sm text-mute">No staff accounts yet.</p>}</div></div>}
        {tab === 'plan' && <div className="card p-5 text-sm"><p>Plan: <b className="capitalize">{me!.subscription.plan || 'none'}</b></p><p className="mt-1">Expires: <b>{fmtDate(me!.subscription.expiresAt)}</b></p><a href="/app/subscription" className="btn-primary mt-4">Manage subscription</a></div>}
      </div>
    </>
  );
}
