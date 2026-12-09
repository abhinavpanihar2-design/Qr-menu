import { createContext, useCallback, useContext, useEffect, useState, ReactNode } from 'react';
import { api, getToken, setToken } from './api';

export type Me = {
  user: { id: string; name: string; email: string; phone?: string; role: 'owner' | 'kitchen' };
  restaurant: any | null;
  subscription: { active: boolean; plan: string | null; expiresAt: string | null };
};
type Ctx = { me: Me | null; loading: boolean; refresh: () => Promise<Me | null>; login: (token: string, remember: boolean) => Promise<Me | null>; logout: () => void; sym: string };
const C = createContext<Ctx>(null as any);
export const useSession = () => useContext(C);

export function SessionProvider({ children }: { children: ReactNode }) {
  const [me, setMe] = useState<Me | null>(null);
  const [loading, setLoading] = useState(!!getToken());
  const refresh = useCallback(async () => {
    if (!getToken()) { setMe(null); setLoading(false); return null; }
    try { const m = await api.get<Me>('/auth/me'); setMe(m); return m; } catch { setMe(null); return null; } finally { setLoading(false); }
  }, []);
  useEffect(() => { refresh(); const h = () => setMe(null); window.addEventListener('qrmenu:logout', h); return () => window.removeEventListener('qrmenu:logout', h); }, [refresh]);
  const login = async (token: string, remember: boolean) => { setToken(token, remember); setLoading(true); return refresh(); };
  const logout = () => { setToken(null); setMe(null); };
  return <C.Provider value={{ me, loading, refresh, login, logout, sym: me?.restaurant?.currency_symbol || '₹' }}>{children}</C.Provider>;
}
