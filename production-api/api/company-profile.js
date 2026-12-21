import { authorize } from './_saved.js';
import { cors } from './_shared.js';

function json(res, status, data) {
  return res.status(status).json(data);
}

function validObject(value) {
  return value !== null &&
    typeof value === 'object' &&
    !Array.isArray(value);
}

function payload(req) {
  if (typeof req.body === 'string') {
    try { return JSON.parse(req.body); }
    catch { return null; }
  }
  return req.body;
}

function sizeOK(value, max) {
  try {
    return JSON.stringify(value).length <= max;
  } catch {
    return false;
  }
}

function identify(access) {
  if (!access || !access.db || !access.user?.id) {
    return null;
  }
  return {
    db: access.db,
    userId: access.user.id
  };
}

function methodAllowed(req, res) {
  if (!['GET', 'PUT'].includes(req.method)) {
    res.setHeader('Allow', 'GET, PUT');
    json(res, 405, { error: 'Method not allowed' });
    return false;
  }
  return true;
}

function failure(res) {
  return json(res, 500, {
    error: 'Account storage unavailable'
  });
}

const FIELDS = new Set([
  'name', 'role', 'website', 'services',
  'regions', 'years', 'staff', 'size',
  'insurance', 'bonding', 'certs', 'projects'
]);

function validateProfile(value) {
  if (!validObject(value) || !sizeOK(value, 60000)) {
    return null;
  }

  const cleaned = {};

  for (const [key, input] of Object.entries(value)) {
    if (!FIELDS.has(key) ||
        typeof input !== 'string' ||
        input.length > 10000) return null;

    cleaned[key] = input;
  }

  return cleaned;
}

export default async function handler(req, res) {
  if (cors(req, res)) return;

  res.setHeader('Cache-Control', 'no-store');

  if (!methodAllowed(req, res)) return;

  let access;

  try {
    access = identify(await authorize(req, res));
  } catch {
    return failure(res);
  }

  if (!access) {
    if (!res.headersSent) {
      return json(res, 401, {
        error: 'Authentication required'
      });
    }
    return;
  }

  const { db, userId } = access;

  if (req.method === 'GET') {
    try {
      const { data, error } = await db
        .from('company_profiles')
        .select('profile,updated_at')
        .eq('user_id', userId)
        .maybeSingle();

      if (error) return failure(res);

      return json(res, 200, {
        data: data || null
      });
    } catch {
      return failure(res);
    }
  }

  const body = payload(req);
  const cleaned = validateProfile(body?.profile);

  if (!cleaned) {
    return json(res, 400, {
      error: 'Invalid company profile'
    });
  }

  try {
    const { error } = await db
      .from('company_profiles')
      .upsert({
        user_id: userId,
        profile: cleaned,
        updated_at: new Date().toISOString()
      }, { onConflict: 'user_id' });

    if (error) return failure(res);

    return json(res, 200, { ok: true });
  } catch {
    return failure(res);
  }
}
