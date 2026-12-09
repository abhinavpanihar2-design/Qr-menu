import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useState } from 'react';
import { LayoutDashboard, UtensilsCrossed, Box, Image as ImageIcon, Tags, Carrot, ReceiptText, ChefHat, QrCode, Users, LineChart, CreditCard, Settings, LogOut, Menu, X, Store } from 'lucide-react';
import { useSession } from '../session';
import { Logo } from './Logo';

const NAV = [
  ['/app', 'Dashboard', LayoutDashboard, true], ['/app/menu', 'Menu Items', UtensilsCrossed], ['/app/builder', '3D Food Builder', Box], ['/app/studio', 'Image Studio', ImageIcon],
  ['/app/categories', 'Categories', Tags], ['/app/ingredients', 'Ingredients', Carrot], ['/app/orders', 'Orders', ReceiptText], ['/kitchen', 'Kitchen', ChefHat],
  ['/app/tables', 'Table QR', QrCode], ['/app/customers', 'Customers', Users], ['/app/analytics', 'Analytics', LineChart], ['/app/subscription', 'Subscription', CreditCard], ['/app/settings', 'Settings', Settings],
] as const;

export default function Layout() {
  const { me, logout } = useSession(); const nav = useNavigate(); const [open, setOpen] = useState(false);
  const locked = !me?.subscription.active;
  const sidebar = (
    <nav className="flex h-full flex-col" aria-label="Main">
      <div className="px-5 py-5"><Logo /></div>
      <div className="grid flex-1 content-start gap-1 overflow-auto px-3">
        {NAV.map(([to, label, Icon, end]: any) => {
          const disabled = locked && to !== '/app/subscription';
          return disabled ? <span key={to} className="flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm text-zinc-600" title="Renew your subscription to use this"><Icon className="h-[18px] w-[18px]" />{label}</span>
            : <NavLink key={to} to={to} end={end} onClick={() => setOpen(false)} className={({ isActive }) => `flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition ${isActive ? 'bg-lime/15 text-lime' : 'text-zinc-300 hover:bg-panel2'}`}><Icon className="h-[18px] w-[18px]" />{label}</NavLink>;
        })}
      </div>
      <div className="border-t border-line p-3">
        <div className="mb-2 flex items-center gap-3 rounded-xl bg-panel2 p-3"><div className="grid h-9 w-9 place-items-center rounded-lg bg-ink text-lime"><Store className="h-4 w-4" /></div><div className="min-w-0"><div className="truncate text-sm font-semibold">{me?.restaurant?.name || 'Your restaurant'}</div><div className="text-xs text-mute">Restaurant</div></div></div>
        <button onClick={() => { logout(); nav('/'); }} className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm text-zinc-400 hover:bg-panel2 hover:text-white"><LogOut className="h-[18px] w-[18px]" />Logout</button>
      </div>
    </nav>
  );
  return (
    <div className="flex h-full">
      <aside className="hidden w-64 shrink-0 border-r border-line bg-ink lg:block no-print">{sidebar}</aside>
      {open && <div className="fixed inset-0 z-40 bg-black/70 lg:hidden" onClick={() => setOpen(false)}><aside className="h-full w-72 bg-ink" onClick={(e) => e.stopPropagation()}>{sidebar}</aside></div>}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex items-center gap-3 border-b border-line px-4 py-3 lg:hidden no-print"><button onClick={() => setOpen(!open)} aria-label="Menu" className="rounded-lg p-2 hover:bg-panel2">{open ? <X /> : <Menu />}</button><Logo size={24} /></header>
        {locked && <div className="border-b border-amber-400/30 bg-amber-400/10 px-5 py-2.5 text-sm text-amber-200 no-print">Your subscription has expired. Your data is safe; renew to unlock the dashboard, QR menus and orders.</div>}
        <main className="min-h-0 flex-1 overflow-auto p-4 sm:p-6 lg:p-8"><Outlet /></main>
      </div>
    </div>
  );
}
