# Creare un fumetto con l'AI — flusso Strumstrip

## Ruoli degli strumenti
| Fase | Strumento | Dove |
|---|---|---|
| Storia, sceneggiatura, dialoghi, continuità, revisione | Claude (AI Director) | Studio Folio → AI Copilot *(attivo dopo la chiave API su Supabase)* |
| Prompt coerenti, schede di riferimento personaggi | Studio Folio (dati del progetto) | Studio Folio → Creative Lab |
| Immagini delle vignette | **Gemini** (abbonamento) o **ChatGPT Plus** | app web, con il proprio abbonamento |
| Trailer animato (extra a catalogo) | **Google Flow / Veo** (abbonamento) | labs.google/fx/tools/flow |
| Impaginazione, balloon, lettering, PDF | Creative Studio | sempre testi dello studio, mai disegnati dall'AI |

Gli abbonamenti consumer (Gemini, ChatGPT Plus) **non includono l'accesso API**: il sito non può chiamarli da solo.
Per questo Studio Folio fa da *banco di regia* e lo staff genera nell'app. L'automazione completa richiede in futuro una chiave Gemini API (a consumo, separata dall'abbonamento), con lo stesso schema sicuro dell'AI Director.

## Procedura (Studio Folio → Creative Lab)
1. **Character Bible**: per ogni personaggio almeno un'immagine principale (ideale: turnaround fronte/3-4/profilo/retro e 2-4 espressioni) e una descrizione fissa dell'aspetto.
2. **Prepara la sessione**: scegli Gemini o ChatGPT, scarica le **schede di riferimento** (una PNG per personaggio), apri una nuova chat, allega le schede e incolla il **prompt di sessione**.
3. **Vignetta per vignetta**: “Copia e apri” → incolla nella chat → genera (2-3 varianti) → nell'app “Copia immagine” → torna in Folio, clic sulla vignetta e **Ctrl+V** (oppure trascina il file). L'immagine finisce nella Visual Asset Library e l'origine viene registrata.
4. **Storyboard → Apri in Creative Studio**: la tavola si compone da sola con le immagini nelle vignette e i dialoghi nei balloon; rifinisci lettering e layout.
5. **Controllo qualità** e consegna come da flusso esistente.
6. **Trailer** (se richiesto): sezione “Trailer animato” del Creative Lab → sequenza di inquadrature da 8 s per Google Flow; usa come immagine iniziale la vignetta corrispondente.

## Coerenza dei personaggi: regole pratiche
- Sempre la **stessa chat** per tutto il fumetto (la chat “ricorda” stile e personaggi); se cambia molto, apri una nuova chat e ripeti il passo 2.
- Allega di nuovo la scheda del personaggio quando compare dopo molte vignette o se l'aspetto “deriva”.
- Descrizione del personaggio identica in ogni prompt (Folio la ripete automaticamente dalla Character Bible).
- Niente testo nelle immagini: i balloon si fanno in Creative Studio.

## Privacy e diritti
- **Foto dei clienti**: non caricarle nelle app consumer senza consenso esplicito del cliente e senza aver disattivato l'uso dei dati per l'addestramento (Gemini: *Attività nelle app Gemini*; ChatGPT: *Migliora il modello per tutti*). Valutare con il consulente privacy prima di usare foto di minori.
- **Uso commerciale**: verificare i termini d'uso aggiornati di Google e OpenAI per le immagini generate e conservarne l'origine (Folio registra lo strumento per ogni vignetta).
- Gli **Strumstrip Originals** non contengono dati personali: sono il terreno ideale per il pilota.

## Pilota consigliato
*Il drago in ritardo* (Original #06), 10 pagine: misurare tempo per tavola, numero di rigenerazioni e qualità della coerenza prima di applicare il flusso agli ordini dei clienti.
