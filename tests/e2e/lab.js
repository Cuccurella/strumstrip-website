// Creative Lab: banco di regia per Gemini / ChatGPT (modalità locale)
const { chromium } = require('playwright'); const mock = require('./mock'); const fs = require('fs'); const path = require('path');
(async () => {
  const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true, permissions: ['clipboard-read', 'clipboard-write'] });
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message)); p.on('dialog', (d) => d.accept()); mock(p, {});
  await ctx.route(/gemini\.google\.com|chatgpt\.com|labs\.google/, (r) => r.fulfill({ status: 200, body: 'ok' }));
  await p.goto('http://localhost:8080/folio.html', { waitUntil: 'networkidle' }); await p.click('#offline'); await p.waitForTimeout(500);
  await p.click('text=+ Nuovo progetto >> nth=0'); await p.fill('#np-t', 'Il drago in ritardo'); await p.selectOption('#np-tpl', '4'); await p.click('dialog .btn.ink'); await p.waitForTimeout(700);
  // personaggio con immagine principale ed espressione
  await p.click('#tabs >> text=Character Bible'); await p.click('text=+ Personaggio'); await p.waitForTimeout(300);
  await p.fill('.char-editor .form-grid input >> nth=0', 'Fumo'); await p.fill('.char-editor .form-grid textarea >> nth=0', 'piccolo drago rosso con occhi verdi');
  await p.click('.slot >> nth=0 >> span'); await p.waitForTimeout(400); await p.click('dialog .asset >> nth=16'); await p.waitForTimeout(400);
  // vignetta che cita il personaggio
  await p.click('#tabs >> text=Sceneggiatura'); await p.waitForTimeout(300);
  await p.fill('.panel-row textarea >> nth=0', 'Fumo arriva in ritardo alla lezione di volo.'); await p.waitForTimeout(1600);
  await p.click('#tabs >> text=Creative Lab'); await p.waitForTimeout(500);
  const prompt = await p.inputValue('#view .panel-row textarea >> nth=0');
  console.log('prompt cita le schede:', prompt.includes('reference sheet') && prompt.includes('Fumo'), '| formato:', /Aspect ratio 3:4/.test(prompt));
  await p.click('text=Copia prompt di sessione'); console.log('prompt di sessione negli appunti:', (await p.evaluate(() => navigator.clipboard.readText())).includes('Il drago in ritardo'));
  const [dl] = await Promise.all([p.waitForEvent('download'), p.click('text=⬇ Fumo')]);
  const f = await dl.path(); const buf = fs.readFileSync(f); console.log('scheda PNG:', dl.suggestedFilename(), buf.readUInt32BE(16) + 'x' + buf.readUInt32BE(20), buf.length, 'byte');
  // trascina un'immagine sulla prima vignetta
  const img = fs.readFileSync(path.join(__dirname, '../../assets/library/robot-portrait.webp')).toString('base64');
  await p.evaluate(async (b64) => { const bin = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)); const dt = new DataTransfer(); dt.items.add(new File([bin], 'gemini.webp', { type: 'image/webp' })); const t = document.querySelector('#view .panel-row .panel-thumb'); t.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true })); }, img);
  await p.waitForTimeout(1500);
  console.log('vignette con immagine:', await p.textContent('#view .sec-head p'));
  const [popup] = await Promise.all([ctx.waitForEvent('page'), p.click('#view .panel-row >> nth=0 >> text=Copia e apri Gemini')]);
  console.log('apre:', popup.url(), '| appunti = prompt vignetta:', (await p.evaluate(() => navigator.clipboard.readText())).startsWith('Comic book panel'));
  console.log('trailer inquadrature:', await p.locator('#view ol.small >> nth=1 >> li').count());
  await p.screenshot({ path: require('os').tmpdir() + '/ss-lab.png' });
  console.log('errors', errs); await b.close();
})();
