# Strumstrip — Inventario del repository (1 dicembre 2026)

Analisi dello stato reale di `main` al commit `f86954c` (171 commit, GitHub Pages statico + Supabase).

## 1. Pagine esistenti (tutte preservate)

| File | Ruolo | Stato |
|---|---|---|
| `index.html` (v1) | Prima homepage, 4,4 MB con 6 immagini incorporate in base64; prezzi superati (STORY 149 €) | Copiata in `legacy/index-v1-2026-11.html`, sostituita dalla nuova home |
| `home-apple.html`, `home-v3.html` | Homepage editoriali successive | Preservate |
| `gallery.html` | Portfolio e 8 stili | Preservata |
| `shop.html` | Formati e prezzi Custom | Preservata |
| `crea-fumetto.html` | Configuratore + invio preventivo su Supabase (**testato**) | Preservato; hero ora da `assets/` |
| `universi.html` | Originals: Graphic + Illustrated Collection, 20 titoli, reader anteprime, lista interessi | Preservata |
| `account-recovery.html` | Registrazione, recupero password Supabase | Preservata |
| `customer-cloud.html`, `customer-studio.html` | Area cliente (ordini, preventivi, revisioni, consegne) | Preservate |
| `cloud.html`, `admin-cloud.html` | Accesso e dashboard admin (preventivi → ordini, BI) | Preservate |
| `production-cloud.html` | Produzione e consegne (upload PDF su storage privato) | Preservata |
| `creative-cloud.html`, `creative-lab.html` | Creative Lab: personaggi, storyboard, prompt multi-motore | Preservate |
| `visual-assets.html`, `comic-layout.html`, `cover-studio.html` | Asset, impaginazione, copertine | Preservate |
| `originals-studio.html` | Gestione editoriale Originals (locale + backup JSON) | Preservata |
| `ai-director.html` | AI Director locale (prompt e link a provider esterni, nessuna API) | Preservata |
| `studio-one.html` | **Folio Studio One**: shell con login unico e 9 moduli in iframe | Preservata |
| `studio-hub.html` | Control Center | Preservata |
| `creative-studio.html` (V1) | Editor canvas 2D semplice | Copiato in `legacy/creative-studio-v1.html`, sostituito da Creative Studio 2 |
| `creative-studio-20-0-1.html` | AI Director / Creative Memory Engine (1 MB, 21 immagini incorporate) | Preservata |

## 2. Asset

- `covers/originals-01…20.jpg` — 20 copertine illustrate 1024×1536, **tutte presenti e verificate** rispetto ai titoli.
  - **06 · Il drago in ritardo** e **20 · Il vento delle sfide**: copertine presenti e coerenti con i titoli. Differenza: il numero è scritto nel titolo ("06 –", "20 –") invece che nel badge "COLLEZIONE 01 #NN" usato da 05, 07–17. Anche 01, 03, 04, 18, 19 non hanno il badge. **Non sostituite**: segnalato per una eventuale revisione grafica.
- Estratti da `index.html` v1 → `assets/brand/` e `assets/portfolio/` (JPG originali + WebP).
- Estratti da `creative-studio-20-0-1.html` → `assets/brand/strumstrip-logo.png`, `assets/studio/desk-background.webp`, 19 asset in `assets/library/`.
- Nuovi derivati: `assets/covers-web/*.webp` (miniature 600×900), `assets/styles/*.webp` (8 ritagli dal catalogo stili).

## 3. Supabase (progetto `tgihxngsxcxnqlkhtvri`)

Dedotto dal codice (lo schema SQL non era nel repository):

- Tabelle: `profiles`, `quotes`, `orders`, `comics`, `characters`, `panels`, `revisions`, `deliveries`, `payments`.
- RPC: `strumstrip_is_admin()` → boolean.
- Storage: bucket privato `strumstrip-private`.
- Chiave: publishable (`sb_publishable_…`), corretta lato client. Nessuna chiave segreta trovata nel frontend.
- Flussi testati da preservare: `quotes` insert (`customer_id, title, package, pages, price, status:'pending', project_brief`), conversione preventivo → `orders` con `source_quote_id`, revisioni, consegne pubblicate solo a ordine `delivered`.

## 4. Regressioni e problemi trovati

1. `crea-fumetto`, `shop`, `gallery`, `home-apple`, `home-v3`, `customer-studio` scaricavano l'intero `index.html` (4,4 MB) per estrarre un'immagine → ora puntano alla copia in `legacy/` (comportamento invariato) o ad `assets/`.
2. Prezzi incoerenti: `index.html` v1 (STORY 149 €) vs `crea-fumetto` (STORY 10 pagine 50 €, concordato). La nuova piattaforma usa 50 €/10 pagine e prezzi modificabili da admin.
3. Il sito pubblico non aveva una vera homepage su `/` coerente con la navigazione (`home-apple.html` era la home di fatto).
4. Nessuna pagina FAQ/contatti/privacy/condizioni.
5. Le foto cliente non venivano caricate (solo locali).
6. Originals: catalogo hard-coded in HTML, non gestibile da admin.
7. AI Director: nessuna integrazione API reale (solo link esterni) — corretto, non simulava.
8. Lo schema DB non era versionato → aggiunto `supabase/` con migrazioni.
