const { chromium, devices } = require('playwright'); const mock = require('./mock');
(async () => {
  const b = await chromium.launch();
  for (const mode of ['desktop', 'mobile']) {
    const ctx = await b.newContext(mode === 'mobile' ? { ...devices['iPhone 13'] } : { viewport: { width: 1366, height: 900 } });
    for (const pg of ['404.html','universi.html','studio-hub.html','admin.html','folio.html','creative-studio.html','index.html','aziende.html','originals.html','configuratore.html','area-clienti.html','negozio.html','biblioteca.html','stili.html','portfolio.html','faq.html','contatti.html','privacy.html','condizioni.html']) {
      const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message)); mock(p, {});
      await p.goto('http://localhost:8080/' + pg, { waitUntil: 'networkidle' });
      const ov = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      // link interni rotti
      const links = await p.evaluate(() => [...document.querySelectorAll('a[href]')].map(a => a.getAttribute('href')).filter(h => h && !h.startsWith('http') && !h.startsWith('mailto') && !h.startsWith('#') && !h.startsWith('blob')));
      const bad = [];
      for (const l of [...new Set(links)]) { const u = new URL(l, 'http://localhost:8080/' + pg); const r = await p.request.get(u.origin + u.pathname); if (r.status() >= 400) bad.push(l); }
      console.log(mode, pg, 'overflow', ov, 'errors', errs.length ? errs : '-', 'broken', bad.length ? bad : '-');
      if (mode === 'mobile' && ['negozio.html','area-clienti.html','biblioteca.html'].includes(pg)) await p.screenshot({ path: require('path').join(require('os').tmpdir(), 'ss-m-' + pg + '.png') });
      if (mode === 'desktop' && ['negozio.html','biblioteca.html','stili.html','contatti.html'].includes(pg)) await p.screenshot({ path: require('path').join(require('os').tmpdir(), 'ss-d-' + pg + '.png') });
      await p.close();
    }
  }
  await b.close();
})();
