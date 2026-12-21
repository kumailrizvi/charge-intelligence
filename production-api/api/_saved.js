import { createClient } from '@supabase/supabase-js';
import { env, session, fail, cors } from './_shared.js';

export { fail, cors };

export async function authorize(req, res) {
  const user = await session(req);
  if (!user) {
    fail(res, 401, 'Sign in required');
    return null;
  }

  const match = String(req.headers.authorization || '')
    .match(/^Bearer (.+)$/i);

  if (!match) {
    fail(res, 401, 'Bearer token required');
    return null;
  }

  // Authenticated client: Supabase RLS is enforced.
  // Never use a service-role client for saved user data.
  const db = createClient(
    env('SUPABASE_URL'),
    env('SUPABASE_ANON_KEY'),
    {
      global: {
        headers: { Authorization: 'Bearer ' + match[1] }
      },
      auth: {
        persistSession: false,
        autoRefreshToken: false
      }
    }
  );

  return { user, db };
}

export function bodyObject(req) {
  let body = req.body;
  if (typeof body === 'string') {
    try { body = JSON.parse(body); }
    catch { return null; }
  }
  return body && typeof body === 'object' &&
    !Array.isArray(body) ? body : null;
}

export function validType(value) {
  return value === 'tender' || value === 'permit';
}

export function validText(value, max, allowEmpty = false) {
  return typeof value === 'string' &&
    value.length <= max &&
    (allowEmpty || value.trim().length > 0);
}

export function queryString(value) {
  return typeof value === 'string' ? value : null;
}

export function dbError(res, error) {
  // Do not expose database internals or credentials.
  console.error('Saved workspace query failed:', error?.code || 'unknown');
  return fail(res, 500, 'Saved workspace request failed');
}
