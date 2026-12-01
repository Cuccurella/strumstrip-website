# Strumstrip 21 — Stato delle funzionalità

Legenda: ✅ funzionante e testato · ⚙️ funzionante dopo la configurazione indicata in `docs/SETUP.md` · ⏸ predisposto, non attivo (dichiarato nel sito)

## Sito pubblico
| Funzione | Stato | Note |
|---|---|---|
| Homepage cinematografica IT/EN, Sketch & Strummy | ✅ | testi home modificabili da Admin |
| 8 stili grafici (pagina e configuratore) | ✅ | modificabili da Admin |
| Portfolio con lightbox | ✅ | |
| Strumstrip Originals: Graphic + Illustrated Collection, 20 titoli, ricerca, filtri, schede, personaggi, universi | ✅ | gestibili da Admin (20 titoli nel database) |
| Anteprime sfogliabili (singola/doppia pagina, swipe) | ✅ | servono le immagini delle pagine |
| Configuratore: formato, stile, personaggi, pagine, extra, preventivo live, anteprima prodotto | ✅ | prezzi da Admin (nel database) |
| Caricamento foto cliente (privato) | ✅ | sistema esistente `strumstrip-references` + `project_references` |
| Invio richiesta di preventivo (stesso formato già testato) | ✅ | tabella `quotes` esistente |
| Registrazione, accesso, recupero password | ✅ | Supabase Auth esistente |
| Area clienti: ordini con avanzamento, anteprime protette, revisioni, consegne, notifiche, profilo | ✅ | |
| Shop: carrello, ordine registrato con prezzi ricalcolati dal server | ✅ | trigger verificato sul database |
| Pagamento online | ⏸ | flusso manuale “Segna pagato” attivo |
| Digital Library con lettore e accessi per titolo | ✅ | servono le pagine degli albi |
| FAQ (modificabili), Contatti (salvati nel DB), Privacy, Condizioni | ✅ | testi legali da completare |

## Studio (staff)
| Funzione | Stato |
|---|---|
| Admin: dashboard, preventivi → ordini (+notifica, +progetto Folio), stati di lavorazione, clienti, Shop, Biblioteca, prezzi, Originals e copertine, stili, contenuti, messaggi, notifiche, uso AI, verifica installazione | ✅ |
| Studio Folio: progetti, commesse, brief, sceneggiatura, storyboard drag&drop, Character Bible (espressioni, pose, turnaround, palette), ambientazioni, identità visiva, continuità, reference board, asset library, Creative Lab (prompt), Comic Layout, lettering, QC, export, versioni | ✅ cloud e locale |
| Creative Studio: canvas, livelli, testi, balloon, didascalie, onomatopee, vignette, 9 template, immagini, ritaglio, filtri, allineamento, undo/redo, autosalvataggio, riapertura, A4 e altri formati, PNG/JPG/PDF, PDF multi-tavola | ✅ |
| AI Copilot / AI Director con contesto del progetto | ⚙️ Edge Function + chiave API |
| Moduli classici (Studio One, Creative Lab Cloud, Produzione, Comic Layout, Cover Design, Originals Studio, Visual Assets, AI Director 20) | ✅ preservati e collegati |

## Test eseguiti (Playwright, Chromium, Supabase simulato)
- 12 pagine pubbliche × desktop 1366px e iPhone 13: 0 errori JS, 0 overflow orizzontale, 0 link interni rotti.
- Configuratore end-to-end: validazioni, login, upload foto, inserimento `quotes` con le chiavi lette da Admin e Creative Lab.
- Admin: 15 sezioni; flussi preventivo→ordine, import catalogo, Shop pagato→Biblioteca, pubblicazione prezzi.
- Studio Folio (modalità locale): creazione, modifica di tutte le sezioni, selettore immagini, duplicazioni, persistenza dopo ricaricamento, versioni.
- Creative Studio: template, balloon, immagini in vignetta, filtri, ritaglio, duplica, undo/redo, salvataggio, riapertura, export PNG/JPG/PDF, tablet.
- Integrazione Folio → Creative Studio: tavola generata dalla sceneggiatura, collegamento salvato, anteprima nel Comic Layout, PDF di tutte le tavole.

**Database (1/12/2026)**: migrazioni applicate e verificate sul progetto reale tramite connettore Supabase (RLS attiva su tutte le tabelle, trigger prezzi Shop e versionamento Folio provati con test annullato). **Non ancora verificato**: flusso completo dal browser con account reali (fallo con dati fittizi) e funzione AI (non distribuita). Le query seguono lo schema dedotto dal codice già funzionante; dopo la migrazione, verifica con *Admin → Impostazioni* e con un ordine di prova (dati fittizi), come da `LAUNCH-CHECKLIST.md`.
