# Strumstrip

Fumetti personalizzati, graphic novel e storie illustrate — con Sketch, la fumettista, e Strummy, il lemure pasticcione.

**Sito**: https://cuccurella.github.io/strumstrip-website/

## Ecosistema

| Ambiente | Pagina |
|---|---|
| Sito pubblico | `index.html`, `stili.html`, `portfolio.html`, `faq.html`, `contatti.html`, `privacy.html`, `condizioni.html` |
| Configuratore e ordini | `configuratore.html` |
| Strumstrip Originals | `originals.html` (catalogo), `universi.html` (versione precedente) |
| Shop | `negozio.html` |
| Digital Library | `biblioteca.html` |
| Area clienti | `area-clienti.html`, `account-recovery.html` |
| Area amministrativa | `admin.html` (+ moduli classici `admin-cloud.html`, `production-cloud.html`) |
| Studio Folio | `folio.html` (+ `studio-one.html` e moduli classici) |
| Creative Studio | `creative-studio.html` |
| AI Director | Copilot in Studio Folio · `supabase/functions/ai-director` |

## Architettura

- **Frontend statico** su GitHub Pages, JavaScript moderno senza build (`js/`), design system in `css/strumstrip.css`.
- **Supabase**: autenticazione, database con Row Level Security, storage privato, Edge Function per l'AI. Schema in `supabase/migrations/`.
- **Librerie incluse** (`js/vendor/`): Fabric.js 5.3.0, jsPDF 2.5.1.
- **Dati di catalogo**: Supabase (gestiti dall'Admin) con fallback a `data/catalog.json`.

## Documentazione

- `docs/SETUP.md` — attivazione (database, autenticazione, AI, pubblicazione)
- `docs/STATO-FUNZIONALITA.md` — cosa è attivo, cosa richiede configurazione, test eseguiti
- `docs/INVENTARIO.md` — analisi del repository e regressioni trovate
- `LAUNCH-CHECKLIST.md` — controlli prima del lancio commerciale
- `legacy/` — copie delle versioni sostituite
