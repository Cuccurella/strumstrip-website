// Mock Supabase per i test: auth, rpc, REST in memoria, storage
module.exports = function mock(page, opts = {}) {
  const log = []; const tables = opts.tables || {};
  page.route(/fonts\.(googleapis|gstatic)/, r => r.abort());
  page.route(/supabase\.co/, async (route) => {
    const req = route.request(); const url = new URL(req.url()); const path = url.pathname; const method = req.method();
    let body = null; try { body = req.postDataJSON(); } catch {}
    log.push({ method, path: path + url.search, body: body && JSON.stringify(body).slice(0, 4000) });
    const json = (d, s = 200) => route.fulfill({ status: s, contentType: 'application/json', body: JSON.stringify(d) });
    if (path.startsWith('/auth/v1/token')) return json({ access_token: 'tok', refresh_token: 'ref', expires_in: 3600, user: { id: opts.uid || 'user-1', email: body?.email || 'x@y.z' } });
    if (path.startsWith('/auth/v1/signup')) return json({ id: 'user-1', email: body.email });
    if (path.startsWith('/auth/v1/')) return json({});
    if (path === '/rest/v1/rpc/strumstrip_is_admin') return json(!!opts.admin);
    if (path === '/rest/v1/rpc/strumstrip_admin_stats') return json({ quotes_pending: 2, quotes_total: 5, orders_open: 3, orders_total: 4, orders_value: 230, customers: 7, messages_new: 1, shop_awaiting: 1, projects: 2 });
    if (path.startsWith('/storage/v1/object/sign/')) return json({ signedURL: '/object/sign/x?token=1' });
    if (path.startsWith('/storage/v1/')) return json({ Key: 'ok' });
    if (path.startsWith('/functions/v1/')) return json({ text: '## Risposta AI di test\n- punto 1', model: 'claude-opus-5-5' });
    const m = path.match(/^\/rest\/v1\/([a-z_]+)/);
    if (m) {
      const t = m[1]; tables[t] ||= [];
      if (method === 'GET') {
        let rows = tables[t];
        for (const [k, v] of url.searchParams) if (v.startsWith('eq.')) rows = rows.filter(r => String(r[k]) === decodeURIComponent(v.slice(3)));
        return json(rows);
      }
      if (method === 'POST') { const arr = (Array.isArray(body) ? body : [body]).map(r => ({ id: r.id || ('id-' + Math.random().toString(36).slice(2, 8)), created_at: new Date().toISOString(), updated_at: new Date().toISOString(), ...r })); for (const r of arr) { const i = tables[t].findIndex(x => x.id === r.id || (t === 'site_settings' && x.key === r.key)); if (i >= 0) tables[t][i] = { ...tables[t][i], ...r }; else tables[t].push(r); } return json(arr, 201); }
      if (method === 'PATCH') { let rows = tables[t]; for (const [k, v] of url.searchParams) if (v.startsWith('eq.')) rows = rows.filter(r => String(r[k]) === decodeURIComponent(v.slice(3))); rows.forEach(r => Object.assign(r, body)); return json(rows); }
      if (method === 'DELETE') { for (const [k, v] of url.searchParams) if (v.startsWith('eq.')) tables[t] = tables[t].filter(r => String(r[k]) !== decodeURIComponent(v.slice(3))); return route.fulfill({ status: 204 }); }
    }
    return json({ message: 'not mocked' }, 404);
  });
  return { log, tables };
};
