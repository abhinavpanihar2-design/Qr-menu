import { z } from 'zod';

export class HttpError extends Error {
  constructor(status, message, details) { super(message); this.status = status; this.details = details; }
}
export const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

export function parse(schema, data) {
  const r = schema.safeParse(data);
  if (!r.success) {
    const first = r.error.issues[0];
    throw new HttpError(400, `${first.path.join('.') || 'input'}: ${first.message}`, r.error.issues);
  }
  return r.data;
}
export const slugify = (s) => s.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'restaurant';
export const uuid = z.string().uuid();
export const money = z.coerce.number().min(0).max(1000000).transform((n) => Math.round(n * 100) / 100);
export const round2 = (n) => Math.round(n * 100) / 100;
export { z };
