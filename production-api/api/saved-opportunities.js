import {
  authorize, fail, cors, bodyObject, validType,
  validText, queryString, dbError
} from './_saved.js';

export default async function handler(req, res) {
  if (cors(req, res)) return;
  if (!['GET','POST','DELETE'].includes(req.method)) {
    return fail(res, 405, 'Method not allowed');
  }

  try {
    const auth = await authorize(req, res);
    if (!auth) return;
    const { user, db } = auth;
    const table = () => db.from('saved_opportunities');

    if (req.method === 'GET') {
      const { data, error } = await table()
        .select('type,external_id,title,source,saved_at')
        .eq('user_id', user.id)
        .order('saved_at', { ascending: false })
        .limit(500);

      if (error) return dbError(res, error);
      return res.status(200).json({ data });
    }

    const body = bodyObject(req);
    if (!body || !validType(body.type) ||
        !validText(body.id, 200)) {
      return fail(res, 400, 'Invalid opportunity');
    }

    if (req.method === 'DELETE') {
      const { error } = await table().delete()
        .eq('user_id', user.id)
        .eq('type', body.type)
        .eq('external_id', body.id);

      if (error) return dbError(res, error);
      return res.status(200).json({ ok: true });
    }

    if (!validText(body.title ?? '', 300, true) ||
        !validText(body.source ?? '', 120, true)) {
      return fail(res, 400, 'Invalid opportunity details');
    }

    const { data: existing, error: lookupError } = await table()
      .select('external_id')
      .eq('user_id', user.id)
      .eq('type', body.type)
      .eq('external_id', body.id)
      .maybeSingle();

    if (lookupError) return dbError(res, lookupError);

    if (!existing) {
      const { count, error: countError } = await table()
        .select('*', { count: 'exact', head: true })
        .eq('user_id', user.id);

      if (countError) return dbError(res, countError);
      if (count >= 500) return fail(res, 409, 'Saved opportunity limit reached');
    }

    const row = {
      user_id: user.id,
      type: body.type,
      external_id: body.id,
      title: body.title ?? '',
      source: body.source ?? ''
    };

    const { error } = await table().upsert(row, {
      onConflict: 'user_id,type,external_id'
    });

    if (error) return dbError(res, error);
    return res.status(200).json({ ok: true });
  } catch {
    return fail(res, 500, 'Saved opportunity request failed');
  }
}
