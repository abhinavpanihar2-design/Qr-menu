import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { ReactNode } from 'react';
import { useSession } from './session';
import { PageLoader } from './components/ui';
import Auth, { ResetPassword, postAuthPath } from './pages/Auth';
import Plans, { PayResult } from './pages/Plans';
import Setup from './pages/Setup';
import Layout from './components/Layout';
import Dashboard from './pages/Dashboard';
import MenuItems from './pages/MenuItems';
import FoodEditor from './pages/FoodEditor';
import ImageStudio from './pages/ImageStudio';
import { Categories, Ingredients } from './pages/Catalog';
import { Orders, Kitchen } from './pages/Orders';
import TableQR from './pages/TableQR';
import Customers from './pages/Customers';
import Analytics from './pages/Analytics';
import Subscription from './pages/Subscription';
import Settings from './pages/Settings';
import PublicMenu from './pages/PublicMenu';

function Gate({ children, need }: { children: ReactNode; need: 'login' | 'owner' | 'owner-sub' | 'staff' }) {
  const { me, loading } = useSession(); const loc = useLocation();
  if (loading) return <PageLoader />;
  if (!me) return <Navigate to={`/?next=${encodeURIComponent(loc.pathname)}`} replace />;
  if (me.user.role === 'kitchen' && need !== 'staff') return <Navigate to="/kitchen" replace />;
  if (need === 'owner-sub') {
    if (!me.subscription.active && loc.pathname !== '/app/subscription') return <Navigate to="/app/subscription" replace />;
    if (me.subscription.active && !me.restaurant) return <Navigate to="/setup" replace />;
  }
  if (need === 'staff' && me.user.role === 'owner' && !me.subscription.active) return <Navigate to="/plans" replace />;
  return <>{children}</>;
}
function Home() {
  const { me, loading } = useSession();
  if (loading) return <PageLoader />;
  return me ? <Navigate to={postAuthPath(me)} replace /> : <Auth />;
}

export default function App() {
  const { me } = useSession();
  return (
    <Routes>
      <Route path="/" element={<Home />} />
      <Route path="/reset" element={<ResetPassword />} />
      <Route path="/m/:token" element={<PublicMenu />} />
      <Route path="/plans" element={<Gate need="login"><Plans /></Gate>} />
      <Route path="/pay/success" element={<Gate need="login"><PayResult ok /></Gate>} />
      <Route path="/pay/failed" element={<Gate need="login"><PayResult ok={false} /></Gate>} />
      <Route path="/setup" element={<Gate need="login">{me && !me.subscription.active ? <Navigate to="/plans" replace /> : me?.restaurant ? <Navigate to="/app" replace /> : <Setup />}</Gate>} />
      <Route path="/kitchen" element={<Gate need="staff"><Kitchen /></Gate>} />
      <Route path="/app" element={<Gate need="owner-sub"><Layout /></Gate>}>
        <Route index element={<Dashboard />} />
        <Route path="menu" element={<MenuItems />} />
        <Route path="menu/:id" element={<FoodEditor />} />
        <Route path="builder" element={<FoodEditor />} />
        <Route path="studio" element={<ImageStudio />} />
        <Route path="categories" element={<Categories />} />
        <Route path="ingredients" element={<Ingredients />} />
        <Route path="orders" element={<Orders />} />
        <Route path="tables" element={<TableQR />} />
        <Route path="customers" element={<Customers />} />
        <Route path="analytics" element={<Analytics />} />
        <Route path="subscription" element={<Subscription />} />
        <Route path="settings" element={<Settings />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
