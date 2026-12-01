const { chromium } = require('playwright'); const mock = require('./mock'); const fs = require('fs');
(async () => {
  const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true }); const p = await ctx.newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('dialog', d => d.accept());
  mock(p, {});
  await p.goto('http://localhost:8080/creative-studio.html?local=1', { waitUntil: 'networkidle' }); await p.waitForTimeout(1200);
  console.log('fabric', await p.evaluate(() => typeof fabric), 'state', await p.textContent('#save-state'));
  await p.click('.tpl >> nth=4'); await p.waitForTimeout(300);
  const count = () => p.evaluate(() => document.querySelector('#c').__fabric ? 0 : 0);
  await p.click('[data-add=speech]'); await p.click('[data-add=caption]'); await p.click('[data-add=sfx]'); await p.click('[data-add=text]'); await p.click('[data-add=thought]'); await p.click('[data-add=shout]');
  // seleziona la prima vignetta e inserisci un asset al suo interno
  await p.click('#left-tabs >> text=Livelli'); await p.waitForTimeout(200);
  console.log('layers', await p.locator('#left-body .layer').count());
  await p.click('#left-body .layer >> text=Vignetta 1'); await p.click('#left-tabs >> text=Asset'); await p.waitForTimeout(400);
  await p.click('.thumb-grid button >> nth=15'); await p.waitForTimeout(800);
  console.log('props for image', (await p.textContent('#props')).includes('Filtri'));
  await p.click('#props >> text=Bianco e nero'); await p.waitForTimeout(200);
  await p.click('#props >> text=Ritaglia…'); await p.waitForTimeout(200); await p.locator('dialog input[type=range] >> nth=0').fill('20'); await p.click('dialog >> text=Fatto');
  await p.click('#props >> text=Duplica'); await p.waitForTimeout(1200); console.log('undo enabled', await p.isEnabled('#undo'));
  await p.click('#undo'); await p.waitForTimeout(1200); console.log('redo enabled', await p.isEnabled('#redo')); await p.click('#redo'); await p.waitForTimeout(400);
  await p.fill('#page-title', 'Tavola di prova');
  await p.click('#save'); await p.waitForTimeout(1200);
  console.log('state', await p.textContent('#save-state'), 'url', p.url().split('?')[1]);
  await p.screenshot({ path: require('path').join(require('os').tmpdir(), 'ss-cs-main.png') });
  // esportazioni
  for (const k of ['png', 'jpg', 'pdf']) {
    await p.click('#export-btn'); const [dlx] = await Promise.all([p.waitForEvent('download'), p.click(`[data-exp=${k}]`)]);
    const path = await dlx.path(); console.log('export', k, dlx.suggestedFilename(), fs.statSync(path).size, 'bytes');
  }
  // riapertura
  await p.reload({ waitUntil: 'networkidle' }); await p.waitForTimeout(1800);
  console.log('reopened title', await p.inputValue('#page-title'), 'objects', await p.evaluate(() => { const c = window.__cs; return document.querySelectorAll('#left-body .layer').length; }));
  await p.click('#left-tabs >> text=Livelli'); await p.waitForTimeout(300); console.log('layers after reopen', await p.locator('#left-body .layer').count());
  await p.screenshot({ path: require('path').join(require('os').tmpdir(), 'ss-cs-reopen.png') });
  // mobile/tablet
  const t = await (await b.newContext({ viewport: { width: 820, height: 1180 }, hasTouch: true })).newPage(); mock(t, {});
  const terr = []; t.on('pageerror', e => terr.push(e.message));
  await t.goto('http://localhost:8080/creative-studio.html?local=1', { waitUntil: 'networkidle' }); await t.waitForTimeout(800); await t.click('#toggle-left'); await t.waitForTimeout(400); await t.screenshot({ path: require('path').join(require('os').tmpdir(), 'ss-cs-tablet.png') });
  console.log('tablet errors', terr, 'errors', errs); await b.close();
})();
