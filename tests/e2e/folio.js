const { chromium } = require('playwright'); const mock = require('./mock');
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1440, height: 950 } });
  const errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('dialog', d => d.accept(d.type() === 'prompt' ? 'Nuovo nome' : undefined));
  mock(p, {});
  await p.goto('http://localhost:8080/folio.html', { waitUntil: 'networkidle' });
  await p.click('#offline'); await p.waitForTimeout(600);
  console.log('mode', await p.textContent('#mode-tag'));
  await p.click('text=+ Nuovo progetto >> nth=0'); await p.fill('#np-t', 'La nostra estate'); await p.click('dialog .btn.ink'); await p.waitForTimeout(800);
  console.log('hash', await p.evaluate(() => location.hash.slice(0, 30)));
  // brief
  await p.fill('textarea >> nth=0', 'Una famiglia parte per Napoli e Strummy perde le valigie in un mare di avventure. Finale con tramonto e gelato.');
  // bible
  await p.click('#tabs >> text=Character Bible'); await p.waitForTimeout(300); await p.click('text=+ Personaggio'); await p.waitForTimeout(300);
  await p.fill('.char-editor .form-grid input >> nth=0', 'Anna'); await p.fill('.char-editor .form-grid textarea >> nth=0', 'Capelli ricci castani, occhiali tondi, lentiggini');
  await p.click('.slot >> nth=0 >> span'); await p.waitForTimeout(600); console.log('picker open', await p.locator('dialog[open]').count()); // apre picker
  await p.click('dialog .asset >> nth=0'); await p.waitForTimeout(500);
  console.log('main image set', await p.locator('.char-editor .slot img').count());
  await p.click('text=Duplica'); await p.waitForTimeout(300);
  await p.click('text=← Tutti i personaggi'); await p.waitForTimeout(300); console.log('chars', await p.locator('.char-card').count());
  // script
  await p.click('#tabs >> text=Sceneggiatura'); await p.waitForTimeout(300);
  console.log('pages', await p.locator('.page-block').count(), 'panels', await p.locator('.panel-row').count());
  await p.fill('.panel-row textarea >> nth=0', 'Anna apre la valigia e trova Strummy dentro.');
  await p.click('.panel-row >> text=+ battuta'); await p.waitForTimeout(200);
  await p.selectOption('.dlg-line select >> nth=0', 'Anna'); await p.fill('.dlg-line input[data-k=text]', 'Strummy! Cosa ci fai qui?');
  await p.click('.page-block header >> text=Duplica pagina'); await p.waitForTimeout(200); console.log('pages after dup', await p.locator('.page-block').count());
  // storyboard, lab, lettering, qc, identity, continuity, references, assets, layout, export, versions, copilot
  for (const t of ['Storyboard', 'Ambientazioni', 'Identità visiva', 'Continuità e vincoli', 'Reference Board', 'Asset Library', 'Creative Lab', 'Comic Layout', 'Lettering', 'AI Copilot', 'Controllo qualità', 'Esporta e consegna', 'Versioni', 'Moduli classici', 'Progetti', 'Commesse']) {
    await p.click('#tabs >> text=' + t); await p.waitForTimeout(400);
    const txt = await p.textContent('#view'); console.log(t, txt.includes('Errore:') ? 'ERROR ' + txt.slice(0, 160) : 'ok');
    if (t === 'Creative Lab') console.log('  prompt sample:', (await p.inputValue('#view textarea >> nth=0')).split('\n').slice(0, 4).join(' | '));
    if (t === 'Lettering') console.log('  lettering rows', await p.locator('#view tbody tr').count());
    if (t === 'Controllo qualità') await p.screenshot({ path: require('path').join(require('os').tmpdir(), 'ss-folio-qc.png') });
    if (t === 'AI Copilot') { await p.fill('#view textarea', 'Suggerisci un titolo'); await p.click('#view >> text=Invia'); await p.waitForTimeout(800); console.log('  copilot reply', (await p.textContent('.copilot-log')).slice(0, 80)); }
  }
  await p.waitForTimeout(1800);
  // ricarica e verifica persistenza
  await p.goto('http://localhost:8080/folio.html', { waitUntil: 'networkidle' }); await p.click('#offline'); await p.waitForTimeout(800);
  console.log('projects after reload', await p.locator('.proj-card:not(.new)').count());
  await p.click('.proj-card:not(.new) >> nth=0'); await p.waitForTimeout(800);
  await p.click('#tabs >> text=Sceneggiatura'); await p.waitForTimeout(300);
  console.log('persisted action', await p.inputValue('.panel-row textarea >> nth=0'), '| state', await p.textContent('#save-state'));
  await p.click('#tabs >> text=Versioni'); await p.waitForTimeout(300); console.log('versions rows', await p.locator('#view tbody tr').count());
  await p.click('#tabs >> text=Sceneggiatura'); await p.screenshot({ path: require('path').join(require('os').tmpdir(), 'ss-folio-script.png') });
  await p.click('#tabs >> text=Character Bible'); await p.waitForTimeout(300); await p.screenshot({ path: require('path').join(require('os').tmpdir(), 'ss-folio-bible.png') });
  console.log('errors', errs); await b.close();
})();
