const { chromium, devices } = require('playwright');
(async () => {
  const b = await chromium.launch(); const p = await (await b.newContext({ viewport: { width: 1366, height: 900 } })).newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.route(/supabase\.co|fonts\./, r => r.fulfill({ status: 404, body: '{}' }));
  await p.goto('http://localhost:8080/originals.html', { waitUntil: 'networkidle' });
  console.log('cards', await p.locator('#catalog .book').count());
  await p.fill('#q', 'drago'); await p.waitForTimeout(400); console.log('search drago', await p.locator('#catalog .book').count());
  await p.click('#reset'); await p.click('#c-graphic'); console.log('graphic svgs', await p.locator('#catalog svg').count());
  await p.screenshot({ path: require('path').join(require('os').tmpdir(), 'ss-orig-graphic.png') });
  await p.click('#c-illustrated'); await p.locator('#catalog .book').nth(5).click(); await p.waitForTimeout(600);
  await p.screenshot({ path: require('path').join(require('os').tmpdir(), 'ss-orig-sheet.png') });
  await p.click('#s-editions .btn >> nth=0'); console.log('cart pill', await p.textContent('#cart-n'));
  await p.goto('http://localhost:8080/originals.html?issue=20'); await p.waitForTimeout(800); console.log('deep title', await p.textContent('#s-title'));
  console.log('errors', errs); await b.close();
})();
