const TOKEN_KEY = 'qrmenu_token';
export const getToken = () => localStorage.getItem(TOKEN_KEY) || sessionStorage.getItem(TOKEN_KEY);
export function setToken(t: string | null, remember = true) {
  localStorage.removeItem(TOKEN_KEY); sessionStorage.removeItem(TOKEN_KEY);
  if (t) (remember ? localStorage : sessionStorage).setItem(TOKEN_KEY, t);
}

export class ApiError extends Error {
  constructor(public status: number, message: string, public code?: string) { super(message); }
}

async function raw(method: string, path: string, body?: any, isForm = false) {
  const headers: Record<string, string> = {};
  const t = getToken();
  if (t) headers.Authorization = `Bearer ${t}`;
  if (body && !isForm) headers['Content-Type'] = 'application/json';
  let res: Response;
  try { res = await fetch('/api' + path, { method, headers, body: isForm ? body : body ? JSON.stringify(body) : undefined }); }
  catch { throw new ApiError(0, 'Cannot reach the server. Check that the backend is running.'); }
  if (res.status === 401 && t && !path.startsWith('/auth/login')) { setToken(null); window.dispatchEvent(new Event('qrmenu:logout')); }
  return res;
}
async function json<T>(method: string, path: string, body?: any, isForm = false): Promise<T> {
  const res = await raw(method, path, body, isForm);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(res.status, data.error || `Request failed (${res.status})`, data.code);
  return data as T;
}
export const api = {
  get: <T = any>(p: string) => json<T>('GET', p),
  post: <T = any>(p: string, b?: any) => json<T>('POST', p, b ?? {}),
  put: <T = any>(p: string, b?: any) => json<T>('PUT', p, b ?? {}),
  patch: <T = any>(p: string, b?: any) => json<T>('PATCH', p, b ?? {}),
  del: <T = any>(p: string, b?: any) => json<T>('DELETE', p, b),
  upload: <T = any>(p: string, file: File) => { const f = new FormData(); f.append('file', file); return json<T>('POST', p, f, true); },
  blob: async (p: string) => { const r = await raw('GET', p); if (!r.ok) throw new ApiError(r.status, 'Download failed'); return r.blob(); },
};

export const money = (n: number, sym = '₹') => `${sym}${(Math.round(n * 100) / 100).toLocaleString('en-IN', { minimumFractionDigits: Number.isInteger(n) ? 0 : 2, maximumFractionDigits: 2 })}`;
export const fmtDate = (d?: string | null) => (d ? new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '—');
export const fmtDateTime = (d?: string | null) => (d ? new Date(d).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : '—');
export const timeAgo = (d: string) => { const s = Math.max(0, (Date.now() - new Date(d).getTime()) / 1000); if (s < 60) return 'just now'; if (s < 3600) return `${Math.floor(s / 60)} min ago`; if (s < 86400) return `${Math.floor(s / 3600)} h ago`; return fmtDate(d); };
