# Strumstrip Platform 21 — Guida di attivazione

Il codice è pronto. Per attivare tutte le funzioni servono **4 passaggi manuali** (circa 20 minuti), perché richiedono credenziali che solo tu hai. Fino ad allora il sito funziona comunque: catalogo, prezzi e stili usano i dati statici, Studio Folio e Creative Studio lavorano in modalità locale.

---

## 1. Database Supabase — ✅ FATTO il 1/12/2026

Migrazioni applicate tramite connettore: tabelle nuove, 8 stili, 20 Originals, prezzi (STORY 10 pagine = 50 €). Verifiche: 0 tabelle senza RLS, trigger prezzi Shop e versionamento Folio provati (prova annullata, nessun dato di test rimasto). Policy aggiunte: i clienti possono salvare il proprio profilo. Le istruzioni sotto servono solo per reinstallare su un altro progetto.

1. Apri [supabase.com](https://supabase.com) → progetto `tgihxngsxcxnqlkhtvri` → **SQL Editor** → *New query*.
2. Incolla ed esegui il contenuto di `supabase/migrations/20261201000000_platform_v21.sql`.
3. Nuova query: incolla ed esegui `supabase/migrations/20261201000100_seed_catalog.sql` (8 stili + 20 Originals).
4. In fondo al primo file ci sono due query di **verifica RLS** (commentate): eseguile e controlla che tutte le tabelle esistenti abbiano `rowsecurity = true`.

La migrazione è **additiva e rieseguibile**: non modifica `profiles, quotes, orders, comics, characters, panels, revisions, deliveries, payments` né la funzione `strumstrip_is_admin()`. Crea:

| Elemento | Uso |
|---|---|
| `site_settings` | prezzi, testi home, FAQ, avviso pagamenti (modificabili dall'Admin) |
| `styles`, `originals` | catalogo pubblico gestito dall'Admin |
| `contact_messages` | modulo contatti |
| `shop_orders` (+ trigger prezzi lato server) | ordini Shop "in attesa di pagamento" |
| `library_access` + bucket `library` | Digital Library: lettura solo per chi ha il titolo |
| `notifications` | notifiche ai clienti |
| `studio_projects` (+ versioni automatiche), `studio_pages`, `studio_assets` | Studio Folio e Creative Studio |
| `ai_requests` | registro utilizzo AI |
| bucket `public-media`, `studio-assets`, `library` | copertine pubbliche, asset studio, albi (le foto dei clienti usano il sistema già esistente `strumstrip-references` + `project_references`) |
| `strumstrip_admin_stats()` | statistiche della dashboard |

Dopo l'esecuzione: **Admin → Impostazioni** mostra lo stato di ogni tabella (verde = attiva).

## 2. Autenticazione (obbligatorio, 2 minuti)

Supabase → **Authentication → URL Configuration**:

- **Site URL**: `https://cuccurella.github.io/strumstrip-website/`
- **Redirect URLs**: aggiungi
  - `https://cuccurella.github.io/strumstrip-website/area-clienti.html`
  - `https://cuccurella.github.io/strumstrip-website/account-recovery.html`

Gli account staff restano quelli già riconosciuti da `strumstrip_is_admin()`.

## 3. AI Director — funzione distribuita il 1/12/2026, manca solo la chiave

La funzione `ai-director` è attiva (JWT obbligatorio). Per accenderla: Supabase → **Edge Functions → Secrets** → aggiungi `ANTHROPIC_API_KEY` con la tua chiave (imposta un limite di spesa sulla console Anthropic). I passaggi CLI sotto servono solo per ridistribuirla.

### Procedura completa (riferimento)

L'AI è integrata tramite una **Edge Function** Supabase: la chiave resta sul server, il browser invia solo il token dell'utente staff.

1. Crea una chiave API su [console.anthropic.com](https://console.anthropic.com) (imposta un limite di spesa mensile).
2. Installa la [Supabase CLI](https://supabase.com/docs/guides/cli) sul tuo computer, poi dalla cartella del repository:

```bash
supabase login
```

```bash
supabase link --project-ref tgihxngsxcxnqlkhtvri
```

```bash
supabase secrets set ANTHROPIC_API_KEY=la-tua-chiave
```

```bash
supabase functions deploy ai-director
```

Facoltativi: `AI_DIRECTOR_MODEL` (predefinito `claude-opus-5-5`, con fallback automatico lato server in caso di rifiuto), `ALLOWED_ORIGINS` (predefinito `https://cuccurella.github.io`).

Verifica: Studio Folio → un progetto → **AI Copilot** → *Invia*. Se la funzione non è distribuita, il Copilot lo dice esplicitamente (nessuna risposta simulata). Costi e token: **Admin → Utilizzo AI**.

## 4. Pubblicazione su GitHub Pages

Il sito è statico: GitHub Pages resta la soluzione (gratuita). Il lavoro è sul branch `platform-v21`.

1. Apri la pull request `platform-v21 → main` e uniscila.
2. GitHub → *Settings → Pages*: sorgente `main`, cartella `/ (root)` (impostazione già in uso).

> Nota: da questa sessione il push è stato rifiutato perché l'app GitHub di Claude non è installata sul repository. Vedi la sezione finale.

---

## Pagamenti (non attivi — scelta consapevole)

Il flusso attuale è: **richiesta → conferma dello studio → istruzioni di pagamento → "Segna pagato" in Admin** (che sblocca automaticamente i titoli digitali in Biblioteca). Per attivare il pagamento online servono: identità del venditore e regime fiscale confermati, un account Stripe (o PayPal) e una Edge Function `create-checkout` + webhook. La struttura è predisposta (`site_settings.payments`, stati `awaiting_payment → paid → fulfilled`, `payment_ref`). Quando hai l'account, posso implementarla.

## Contenuti da completare prima del lancio

- `privacy.html` e `condizioni.html`: campi evidenziati in giallo (titolare, P. IVA, tempi di conservazione, numero revisioni). Da validare con un consulente.
- `js/config.js`: `CONTACT_EMAIL` (vuoto = non mostrato; i messaggi arrivano comunque in Admin → Messaggi).
- Albi completi della Digital Library: carica le pagine nel bucket `library/<numero>/page-001.webp` e indica i percorsi nella scheda del titolo (Admin → Originals).
- Anteprime pubbliche: cartella `previews/originals-NN/` con `manifest.json` (`{"pages":["page-01.webp", …]}`) oppure URL nella scheda del titolo.

## Backup

- **Database**: Supabase (piano gratuito) non conserva backup automatici scaricabili: esporta periodicamente da *Database → Backups* o con `supabase db dump`.
- **Progetti Folio**: versionamento automatico (ultime 40 versioni per progetto) + export JSON da *Esporta e consegna*.
- **Tavole**: export `.json` per tavola dal menu Esporta di Creative Studio.

## Push dal repository (per le prossime sessioni)

Per permettere a Claude di pubblicare direttamente su GitHub: installa l'app GitHub di Claude sul repository da <https://github.com/apps/claude/installations/select_target>, oppure ricollega GitHub da claude.ai → Impostazioni → Connettori.
