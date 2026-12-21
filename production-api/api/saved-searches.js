import {
  authorize, fail, cors, bodyObject, validType,
  validText, dbError
} from './_saved.js';

const validId = id =>
  typeof id === 'string' &&
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id);

export default async function handler(req, res) {
  if (cors(req, res)) return;
  if (!['GET','POST','PATCH','DELETE'].includes(req.method)) {
    return fail(res, 405, 'Method not allowed');
  }

  try {
    const auth = await authorize(req, res);
    if (!auth) return;
    const { user, db } = auth;
    const table = () => db.from('saved_searches');

    if (req.method === 'GET') {
      const { data, error } = await table()
        .select('id,type,name,filters,created_at,updated_at')
        .eq('user_id', user.id)
        .order('created_at', { ascending: false })
        .limit(100);

      if (error) return dbError(res, error);
      return res.status(200).json({ data });
    }

    const body = bodyObject(req);
    if (!body) return fail(res, 400, 'Invalid request body');

    if (req.method === 'POST') {
      if (!validType(body.type) ||
          !validText(body.name, 80) ||
          !body.filters ||
          typeof body.filters !== 'object' ||
          Array.isArray(body.filters) ||
          JSON.stringify(body.filters).length > 10000) {
        return fail(res, 400, 'Invalid saved search');
      }

      const { count, error: countError } = await table()
        .select('*', { count: 'exact', head: true })
        .eq('user_id', user.id);

      if (countError) return dbError(res, countError);
      if (count >= 100) return fail(res, 409, 'Saved search limit reached');

      const { data, error } = await table()
        .insert({
          user_id: user.id,
          type: body.type,
          name: body.name.trim(),
          filters: body.filters
        })
        .select('id,type,name,filters,created_at,updated_at')
        .single();

      if (error) return dbError(res, error);
      return res.status(201).json({ data });
    }

    if (!validId(body.id)) {
      return fail(res, 400, 'Invalid search ID');
    }

    if (req.method === 'DELETE') {
      const { error } = await table().delete()
        .eq('user_id', user.id).eq('id', body.id);

      if (error) return dbError(res, error);
      return res.status(200).json({ ok: true });
    }

    if (!validText(body.name, 80)) {
      return fail(res, 400, 'Invalid search name');
    }

    const { data, error } = await table()
      .update({
        name: body.name.trim(),
        updated_at: new Date().toISOString()
      })
      .eq('user_id', user.id)
      .eq('id', body.id)
      .select('id,name,updated_at')
      .maybeSingle();

    if (error) return dbError(res, error);
    if (!data) return fail(res, 404, 'Search not found');

    return res.status(200).json({ data });
  } catch {
    return fail(res, 500, 'Saved search request failed');
  }
}
