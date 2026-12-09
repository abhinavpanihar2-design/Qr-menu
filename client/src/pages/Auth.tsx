import { FormEvent, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Eye, EyeOff, Loader2 } from 'lucide-react';
import { api, ApiError } from '../api';
import { useSession } from '../session';
import { Logo } from '../components/Logo';
import { Check, Field, Modal, useToast } from '../components/ui';

const PHONE = /^[+]?[0-9 ()-]{8,16}$/;
export function postAuthPath(m: any) {
  if (!m) return '/';
  if (m.user.role === 'kitchen') return '/kitchen';
  if (!m.subscription.active) return '/plans';
  return m.restaurant ? '/app' : '/setup';
}

function PasswordInput({ value, onChange, placeholder, autoComplete }: any) {
  const [show, setShow] = useState(false);
  return (
    <div className="relative">
      <input className="field pr-11" type={show ? 'text' : 'password'} value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} autoComplete={autoComplete} />
      <button type="button" onClick={() => setShow(!show)} className="absolute right-2 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-mute hover:text-white" aria-label={show ? 'Hide password' : 'Show password'}>{show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}</button>
    </div>
  );
}

export default function Auth({ initial }: { initial?: 'signin' | 'signup' }) {
  const [mode, setMode] = useState<'signin' | 'signup'>(initial || 'signin');
  const [f, setF] = useState({ name: '', email: '', phone: '', password: '', confirm: '' });
  const [remember, setRemember] = useState(true);
  const [errs, setErrs] = useState<Record<string, string>>({});
  const [formErr, setFormErr] = useState(''); const [busy, setBusy] = useState(false);
  const [forgot, setForgot] = useState(false); const [fEmail, setFEmail] = useState('');
  const { login } = useSession(); const nav = useNavigate(); const toast = useToast(); const [sp] = useSearchParams();
  const set = (k: string) => (v: string) => setF((s) => ({ ...s, [k]: v }));

  function validate() {
    const e: Record<string, string> = {};
    if (mode === 'signup') {
      if (f.name.trim().length < 2) e.name = 'Enter the owner’s name';
      if (!PHONE.test(f.phone.trim())) e.phone = 'Enter a valid phone number';
      if (f.password.length < 8 || !/[A-Za-z]/.test(f.password) || !/[0-9]/.test(f.password)) e.password = 'Use 8+ characters with a letter and a number';
      if (f.confirm !== f.password) e.confirm = 'Passwords do not match';
    } else if (!f.password) e.password = 'Enter your password';
    if (!/^\S+@\S+\.\S+$/.test(f.email.trim())) e.email = 'Enter a valid email address';
    setErrs(e); return !Object.keys(e).length;
  }
  async function submit(ev: FormEvent) {
    ev.preventDefault(); setFormErr('');
    if (!validate()) return;
    setBusy(true);
    try {
      const r = mode === 'signup'
        ? await api.post('/auth/signup', { name: f.name.trim(), email: f.email.trim(), phone: f.phone.trim(), password: f.password })
        : await api.post('/auth/login', { email: f.email.trim(), password: f.password, remember });
      const m = await login(r.token, mode === 'signup' ? true : remember);
      nav(mode === 'signup' ? '/plans' : sp.get('next') || postAuthPath(m), { replace: true });
    } catch (e: any) { setFormErr(e instanceof ApiError ? e.message : 'Something went wrong'); } finally { setBusy(false); }
  }
  async function sendForgot(ev: FormEvent) {
    ev.preventDefault();
    try { const r = await api.post('/auth/forgot', { email: fEmail }); toast(r.message); setForgot(false); } catch (e: any) { toast(e.message, 'err'); }
  }

  return (
    <div className="grid min-h-full lg:grid-cols-[1.1fr_1fr]">
      <aside className="relative hidden overflow-hidden border-r border-line bg-panel lg:block">
        <div className="absolute inset-0 bg-[radial-gradient(60%_50%_at_30%_30%,rgba(230,245,60,.14),transparent)]" />
        <div className="relative flex h-full flex-col justify-between p-12">
          <Logo size={36} />
          <div>
            <h2 className="max-w-lg text-5xl font-extrabold leading-[1.05] tracking-tight">Let guests build their burger before they order it.</h2>
            <p className="mt-5 max-w-md text-mute">Digital menus, table QR codes and a 3D food builder where removing the cheese actually removes the cheese.</p>
            <ul className="mt-8 grid gap-3 text-sm text-zinc-300">
              {['Interactive 3D ingredient customisation', 'Table-wise QR codes, no app for guests', 'Live kitchen screen with every change called out'].map((t) => <li key={t} className="flex items-center gap-3"><span className="h-1.5 w-6 rounded-full bg-lime" />{t}</li>)}
            </ul>
          </div>
          <p className="text-xs text-zinc-500">Monthly ₹349 · Quarterly ₹749</p>
        </div>
      </aside>
      <main className="grid place-items-center p-5 sm:p-10">
        <div className="w-full max-w-md">
          <div className="mb-8 lg:hidden"><Logo /></div>
          <div className="mb-6 grid grid-cols-2 rounded-xl border border-line bg-panel p-1" role="tablist">
            {(['signin', 'signup'] as const).map((m) => <button key={m} role="tab" aria-selected={mode === m} onClick={() => { setMode(m); setErrs({}); setFormErr(''); }} className={`rounded-lg py-2.5 text-sm font-semibold transition ${mode === m ? 'bg-lime text-lime-ink' : 'text-mute hover:text-white'}`}>{m === 'signin' ? 'Sign in' : 'Create account'}</button>)}
          </div>
          <h1 className="text-2xl font-extrabold tracking-tight">{mode === 'signin' ? 'Welcome back' : 'Start your restaurant’s digital menu'}</h1>
          <p className="mb-6 mt-1 text-sm text-mute">{mode === 'signin' ? 'Sign in to manage your menu and orders.' : 'Create your owner account. You’ll choose a plan next.'}</p>
          <form onSubmit={submit} className="grid gap-4" noValidate>
            {mode === 'signup' && <Field label="Restaurant owner name" error={errs.name}><input className="field" value={f.name} onChange={(e) => set('name')(e.target.value)} autoComplete="name" /></Field>}
            <Field label="Email address" error={errs.email}><input className="field" type="email" value={f.email} onChange={(e) => set('email')(e.target.value)} autoComplete="email" /></Field>
            {mode === 'signup' && <Field label="Phone number" error={errs.phone}><input className="field" type="tel" value={f.phone} onChange={(e) => set('phone')(e.target.value)} autoComplete="tel" placeholder="+91 98765 43210" /></Field>}
            <Field label="Password" error={errs.password} hint={mode === 'signup' ? '8+ characters, with a letter and a number' : undefined}><PasswordInput value={f.password} onChange={set('password')} autoComplete={mode === 'signup' ? 'new-password' : 'current-password'} /></Field>
            {mode === 'signup' && <Field label="Confirm password" error={errs.confirm}><PasswordInput value={f.confirm} onChange={set('confirm')} autoComplete="new-password" /></Field>}
            {mode === 'signin' && (
              <div className="flex items-center justify-between text-sm">
                <label className="flex cursor-pointer items-center gap-2 text-mute"><Check checked={remember} onChange={setRemember} label="Remember me" />Remember me</label>
                <button type="button" className="text-lime hover:underline" onClick={() => { setFEmail(f.email); setForgot(true); }}>Forgot password?</button>
              </div>
            )}
            {formErr && <div role="alert" className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-300">{formErr}</div>}
            <button className="btn-primary h-12 text-base" disabled={busy}>{busy && <Loader2 className="h-4 w-4 animate-spin" />}{mode === 'signin' ? 'Sign in' : 'Create account'}</button>
          </form>
          <p className="mt-6 text-center text-sm text-mute">{mode === 'signin' ? 'New to QR MENU PRO? ' : 'Already have an account? '}<button className="font-semibold text-lime hover:underline" onClick={() => setMode(mode === 'signin' ? 'signup' : 'signin')}>{mode === 'signin' ? 'Create an account' : 'Sign in'}</button></p>
        </div>
      </main>
      <Modal open={forgot} onClose={() => setForgot(false)} title="Reset your password">
        <form onSubmit={sendForgot} className="grid gap-4"><Field label="Email address"><input className="field" type="email" required value={fEmail} onChange={(e) => setFEmail(e.target.value)} /></Field><button className="btn-primary">Send reset link</button></form>
      </Modal>
    </div>
  );
}

export function ResetPassword() {
  const [sp] = useSearchParams(); const nav = useNavigate(); const toast = useToast();
  const [pw, setPw] = useState('');
  async function go(e: FormEvent) { e.preventDefault(); try { await api.post('/auth/reset', { token: sp.get('token'), newPassword: pw }); toast('Password updated. Sign in with your new password.'); nav('/'); } catch (er: any) { toast(er.message, 'err'); } }
  return <div className="grid min-h-full place-items-center p-6"><form onSubmit={go} className="card grid w-full max-w-sm gap-4 p-6"><Logo /><h1 className="text-xl font-bold">Choose a new password</h1><PasswordInput value={pw} onChange={setPw} autoComplete="new-password" /><button className="btn-primary">Update password</button><Link to="/" className="text-center text-sm text-mute">Back to sign in</Link></form></div>;
}
