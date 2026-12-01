# Strumstrip — Launch readiness 21.0 (aggiorna la 10.0)

Status: PRE-LAUNCH — not approved for real customer data or payments.

## Release gates
- [ ] Verify desktop/mobile navigation and deployment of all current modules.
- [ ] Test configurator, extra prices, exported project brief and admin order creation with fictional data.
- [ ] Test character, storyboard, prompt, illustration and PDF delivery workflow.
- [ ] Test two distinct non-admin customer accounts: each can access only its own records, including via direct REST and storage requests. Verify anonymous denial, admin permissions and published-only assets. Review RLS and storage policies in Supabase; client-side filtering is not authorization.
- [ ] Verify session expiration, logout and failed requests.
- [ ] Confirm backup, retention, deletion and recovery process.
- [ ] Confirm identity of seller, tax arrangements, prices, inclusions, revision policy, delivery times, cancellations and refund terms with qualified advisers.
- [ ] Review privacy notice, consent/rights for reference photos, and external AI service data processing before any real personal data is used.
- [ ] Confirm customer contact channel, payment workflow, receipts and reconciliation. No online payment is active.
- [ ] Review portfolio rights, SEO, accessibility and mobile layout.

## Release gates aggiunti in v21
- [x] Migrazioni applicate il 1/12/2026 (verifica comunque Admin → Impostazioni).
- [ ] Configurare Site URL e Redirect URLs di Supabase Auth (docs/SETUP.md §2).
- [ ] Test con dati fittizi: configuratore con foto → preventivo → Admin accetta → ordine → stati → anteprime → consegna PDF.
- [x] Verificare che un cliente non veda foto, ordini, Shop e Biblioteca di un altro cliente — prova a livello database superata il 1/12/2026 (`supabase/tests/rls_isolation.sql`). Resta da ripetere dal browser con due account reali.
- [x] Shop: prezzo manomesso → ricalcolato dal server (verificato sul database il 1/12/2026).
- [ ] AI Director: distribuire la funzione, impostare limite di spesa sulla chiave, provare il Copilot.
- [ ] Completare i campi gialli di privacy.html e condizioni.html.

## Known limitations
STORY: 10 pages / EUR 50 is agreed; other prices and extras remain proposals. No API billing enabled. Fusion is a manual workflow. Studio Folio and Creative Studio persist projects, pages and assets (Supabase, or IndexedDB in local mode). Margin simulation is local; payment records are not reconciled bank receipts. Public configurator (v21) submits a non-binding quote request with optional private photo upload; the studio confirms the final price. Authenticated cloud features remain subject to isolation testing. No live launch until release gates pass.
