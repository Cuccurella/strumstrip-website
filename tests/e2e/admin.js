const { chromium } = require('playwright'); const mock = require('./mock');
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1366, height: 900 } });
  const errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('dialog', d => d.type() === 'prompt' ? d.accept('CRO123') : d.accept());
  const tables = { quotes: [{ id: 'q1', customer_id: 'c1', title: 'La nostra estate', package: 'STORY', pages: 10, price: 50, status: 'pending', project_brief: { 'Storia e dialoghi': 'Una storia', 'Stile': 'Watercolor', photos: ['c1/x/01-a.jpg'] }, created_at: '2026-11-30' }], orders: [], profiles: [{ id: 'c1', full_name: 'Maria Rossi' }], site_settings: [], originals: [], styles: [], shop_orders: [{ id: 's1', customer_id: 'c1', items: [{ issue: 6, title: 'Il drago in ritardo', edition: 'digital', edition_label: 'Albo digitale', collection: 'illustrated', qty: 1, unit_price: 2.99 }], total: 2.99, status: 'awaiting_payment', created_at: '2026-12-01' }], library_access: [], contact_messages: [{ id: 'm1', name: 'Luca', email: 'l@x.it', subject: 'Info', message: 'Ciao', handled: false, created_at: '2026-12-01' }], notifications: [], studio_projects: [], studio_assets: [], ai_requests: [], studio_pages: [] };
  const m = mock(p, { admin: true, tables });
  await p.goto('http://localhost:8080/admin.html', { waitUntil: 'networkidle' });
  await p.fill('#g-email', 'staff@s.it'); await p.fill('#g-pass', 'password123'); await p.click('#gate-form button');
  await p.waitForTimeout(800); await p.screenshot({ path: require('path').join(require('os').tmpdir(), 'ss-adm-dash.png') });
  for (const v of ['quotes', 'orders', 'customers', 'shop', 'messages', 'notify', 'pricing', 'originals', 'styles', 'library', 'content', 'assets', 'projects', 'ai', 'settings']) {
    await p.evaluate(v => location.hash = v, v); await p.waitForTimeout(500);
    const txt = await p.textContent('#view'); console.log(v, txt.includes('Errore') ? 'ERROR ' + txt.slice(0, 120) : 'ok');
  }
  // flussi
  await p.evaluate(() => location.hash = 'quotes'); await p.waitForTimeout(400);
  await p.click('text=Accetta → crea ordine'); await p.waitForTimeout(1200);
  console.log('orders', JSON.stringify(m.tables.orders.map(o => ({ s: o.status, q: o.source_quote_id }))), 'quote', m.tables.quotes[0].status, 'notif', m.tables.notifications.length, 'proj', m.tables.studio_projects.length, p.url());
  await p.goto('http://localhost:8080/admin.html#originals', { waitUntil: 'networkidle' }); await p.waitForTimeout(500);
  await p.click('text=Importa catalogo iniziale'); await p.waitForTimeout(1500); console.log('originals imported', m.tables.originals.length);
  await p.evaluate(() => location.hash = 'shop'); await p.waitForTimeout(500); await p.click('text=Segna pagato'); await p.waitForTimeout(800);
  console.log('shop', m.tables.shop_orders[0].status, 'library', JSON.stringify(m.tables.library_access.map(x => x.issue)));
  await p.evaluate(() => location.hash = 'pricing'); await p.waitForTimeout(500); await p.click('text=Pubblica prezzi'); await p.waitForTimeout(500);
  console.log('pricing saved', !!m.tables.site_settings.find(s => s.key === 'pricing'));
  await p.screenshot({ path: require('path').join(require('os').tmpdir(), 'ss-adm-pricing.png') });
  console.log('errors', errs); await b.close();
})();
