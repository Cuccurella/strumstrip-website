// Idee regalo (home → configuratore con occasione) e modulo aziende
const { chromium, devices } = require('playwright'); const mock = require('./mock'); const os = require('os');
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1440, height: 900 } });
  const errs = []; p.on('pageerror', (e) => errs.push(e.message)); const m = mock(p, {});
  await p.goto('http://localhost:8080/index.html', { waitUntil: 'networkidle' });
  console.log('occasioni in home:', await p.locator('#occasions .occasion').count(), '| nav:', (await p.locator('#site-nav > a').allTextContents()).join(' · '));
  await p.click('#occasions .occasion >> text=Anniversario'); await p.waitForLoadState('networkidle');
  console.log('configuratore occasione:', await p.inputValue('#occasion'));
  const d = new Date(Date.now() + 5 * 864e5).toISOString().slice(0, 10);
  await p.fill('#gift-date', d); await p.dispatchEvent('#gift-date', 'change'); console.log('nota data vicina:', (await p.textContent('#date-note')).slice(0, 40));
  await p.goto('http://localhost:8080/aziende.html', { waitUntil: 'networkidle' });
  console.log('formati:', await p.locator('#formats .format').count());
  await p.click('#b-send'); console.log('validazione:', await p.textContent('#b-err'));
  await p.fill('#b-name', 'Laura Bianchi'); await p.fill('#b-role', 'HR Manager'); await p.fill('#b-company', 'Acme Spa'); await p.fill('#b-email', 'laura@acme.it');
  await p.check('#b-needs input[value="Onboarding"]'); await p.check('#b-needs input[value="Sicurezza sul lavoro"]');
  await p.fill('#b-msg', 'Vorremmo un albo di 10 pagine per i nuovi assunti in produzione.'); await p.check('#b-consent'); await p.click('#b-send'); await p.waitForTimeout(600);
  const msg = m.tables.contact_messages?.[0]; console.log('messaggio salvato:', msg?.subject, '|', msg?.message.split('\n')[2]);
  const post = m.log.find((l) => l.method === 'POST' && l.path.includes('contact_messages')); console.log('richiesta senza rilettura (return=minimal) ok:', !!post);
  await p.screenshot({ path: os.tmpdir() + '/ss-aziende-done.png' });
  const mo = await (await b.newContext({ ...devices['iPhone 13'] })).newPage(); mock(mo, {});
  await mo.goto('http://localhost:8080/aziende.html', { waitUntil: 'networkidle' }); await mo.screenshot({ path: os.tmpdir() + '/ss-aziende-m.png', fullPage: false });
  await mo.goto('http://localhost:8080/index.html#regali', { waitUntil: 'networkidle' }); await mo.waitForTimeout(800); await mo.screenshot({ path: os.tmpdir() + '/ss-regali-m.png' });
  console.log('errors', errs); await b.close();
})();
