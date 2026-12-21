import { admin, session, fail, cors } from './_shared.js';

export default async function handler(req, res) {
  if (cors(req, res)) return;

  if (req.method !== 'GET') {
    return fail(res, 405, 'Method not allowed');
  }

  try {
    const user = await session(req);

    if (!user) {
      return fail(res, 401, 'Sign in required');
    }

    const parseInteger = (value, fallback, max) => {
      if (value === undefined) return fallback;
      if (typeof value !== 'string' ||
          !/^\d+$/.test(value)) return null;
      const number = Number(value);
      if (!Number.isSafeInteger(number) ||
          number > max) return null;
      return number;
    };

    const limit = parseInteger(req.query.limit, 100, 500);
    const page = parseInteger(req.query.page, 0, 1000);

    if (limit === null || limit < 1 || page === null) {
      return fail(res, 400, 'Invalid pagination parameters');
    }

    const filters = {};

    for (const key of ['source', 'status', 'buyer']) {
      const value = req.query[key];

      if (value !== undefined) {
        if (typeof value !== 'string' ||
            value.length < 1 || value.length > 120) {
          return fail(res, 400, 'Invalid filter: ' + key);
        }
        filters[key] = value;
      }
    }

    let query = admin()
      .from('tenders')
      .select(
        'source,external_id,title,buyer,' +
        'solicitation_number,published_on,' +
        'closing_at_local,amendment_number,' +
        'notice_url,status,payload,' +
        'first_seen_at,last_seen_at',
        { count: 'exact' }
      )
      .order('published_on', {
        ascending: false,
        nullsFirst: false
      })
      .order('source', { ascending: true })
      .order('external_id', { ascending: true })
      .range(page * limit, (page + 1) * limit - 1);

    for (const [key, value] of Object.entries(filters)) {
      query = query.eq(key, value);
    }

    const { data, error, count } = await query;

    if (error) {
      console.error('Tender database query failed:', error.code);
      return fail(res, 500, 'Could not load tenders');
    }

    const tenders = (data || []).map(row => ({
      ...(row.payload &&
         typeof row.payload === 'object' &&
         !Array.isArray(row.payload)
           ? row.payload
           : {}),
      id: row.external_id,
      t: row.title,
      b: row.buyer,
      s: row.solicitation_number,
      p: row.published_on,
      c: row.closing_at_local,
      amendment: row.amendment_number,
      url: row.notice_url,
      status: row.status,
      source: row.source,
      first_seen_at: row.first_seen_at,
      last_seen_at: row.last_seen_at
    }));

    return res.status(200).json({
      data: tenders,
      count,
      page,
      limit,
      has_more: (page + 1) * limit < count
    });

  } catch (error) {
    console.error(
      'Tender API error:',
      error instanceof Error ? error.name : 'Unknown'
    );
    return fail(res, 500, 'Could not load tenders');
  }
}
