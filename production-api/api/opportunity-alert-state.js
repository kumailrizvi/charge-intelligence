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

function validatePreferences(value) {
  if (!validObject(value)) return null;

  const { permits, tenders, threshold } = value;

  if (typeof permits !== 'boolean' ||
      typeof tenders !== 'boolean' ||
      !Number.isInteger(threshold) ||
      threshold < 0 || threshold > 100) return null;

  return { permits, tenders, threshold };
}

function validateSeen(value) {
  if (!validObject(value) ||
      Object.keys(value).length > 3000 ||
      !sizeOK(value, 220000)) return null;

  for (const [key, timestamp] of Object.entries(value)) {
    if (key.length > 250 ||
        typeof timestamp !== 'string' ||
        timestamp.length > 40 ||
        !Number.isFinite(Date.parse(timestamp))) {
      return null;
    }
  }

  return value;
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
        .from('opportunity_alert_state')
        .select('preferences,seen,last_checked_at,updated_at')
        .eq('user_id', userId)
        .maybeSingle();

      if (error) return failure(res);

      return json(res, 200, { data: data || null });
    } catch {
      return failure(res);
    }
  }

  const body = payload(req);

  const preferences = validatePreferences(
    body?.preferences
  );
  const seen = validateSeen(body?.seen);

  const checkedAt = body?.last_checked_at ?? null;

  if (!preferences || !seen ||
      (checkedAt !== null &&
        (typeof checkedAt !== 'string' ||
         !Number.isFinite(Date.parse(checkedAt))))) {
    return json(res, 400, {
      error: 'Invalid alert state'
    });
  }

  try {
    const { error } = await db
      .from('opportunity_alert_state')
      .upsert({
        user_id: userId,
        preferences,
        seen,
        last_checked_at: checkedAt,
        updated_at: new Date().toISOString()
      }, { onConflict: 'user_id' });

    if (error) return failure(res);

    return json(res, 200, { ok: true });
  } catch {
    return failure(res);
  }
}
