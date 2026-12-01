// Strumstrip AI Director — Supabase Edge Function (Deno)
// Deploy:  supabase functions deploy ai-director
// Secrets: supabase secrets set ANTHROPIC_API_KEY=... [AI_DIRECTOR_MODEL=claude-opus-5-5] [ALLOWED_ORIGINS=https://cuccurella.github.io]
// La chiave API resta solo su Supabase: il frontend invia il JWT dell'utente, la funzione
// verifica che sia un amministratore Strumstrip e poi chiama Claude.
import Anthropic from "npm:@anthropic-ai/sdk";
import { createClient } from "npm:@supabase/supabase-js@2";

const MODEL = Deno.env.get("AI_DIRECTOR_MODEL") ?? "claude-opus-5-5";
const ORIGINS = (Deno.env.get("ALLOWED_ORIGINS") ?? "https://cuccurella.github.io,http://localhost:8080")
  .split(",").map((s) => s.trim()).filter(Boolean);

const TASKS: Record<string, string> = {
  ideazione: "Proponi idee di storia: premessa, conflitto, arco dei personaggi, tre varianti di finale.",
  personaggi: "Sviluppa o rivedi i personaggi: aspetto, personalità, voce, obiettivi, segni distintivi per la continuità visiva.",
  dialoghi: "Scrivi o migliora i dialoghi: battute brevi adatte ai balloon (massimo ~25 parole per balloon), voce coerente per ogni personaggio.",
  sceneggiatura: "Scrivi la sceneggiatura per pagine e vignette: per ogni vignetta inquadratura, azione, dialoghi, didascalie, onomatopee.",
  storyboard: "Trasforma la storia in storyboard: elenco di pagine e vignette con composizione, inquadratura, ritmo e transizioni.",
  prompt: "Scrivi prompt per generare le immagini delle vignette, coerenti con la Character Bible e lo stile scelto. Un prompt per vignetta, in inglese, con descrizione fissa dei personaggi ripetuta identica.",
  composizione: "Suggerisci la composizione delle scene: regola dei terzi, punti di vista, profondità, gestione dello spazio per i balloon.",
  continuita: "Controlla la continuità di personaggi, oggetti, abiti, luoghi e tempo tra pagine e vignette. Elenca incongruenze con riferimento a pagina/vignetta.",
  stile: "Verifica la coerenza dello stile grafico e della palette rispetto all'identità visiva del progetto.",
  editoriale: "Dai suggerimenti editoriali: titolo, sinossi, copertina, posizionamento nella collana, target.",
  errori: "Correggi errori di ortografia, grammatica, punteggiatura e lettering. Restituisci elenco puntuale: originale → corretto.",
  revisione: "Fai una revisione complessiva del progetto: punti di forza, problemi prioritari, azioni consigliate in ordine.",
  stampa: "Prepara una checklist di stampa: formato, abbondanze, margini di sicurezza, risoluzione, profilo colore, font, numerazione pagine, file finali.",
  libero: "Rispondi alla richiesta del direttore creativo.",
};

const SYSTEM = `Sei l'AI Director di Strumstrip, studio italiano che crea fumetti personalizzati e la linea editoriale Strumstrip Originals.
Mascotte: Sketch (fumettista) e Strummy (lemure pasticcione).
Lavori come assistente alla direzione creativa per lo staff dello studio: sei concreto, professionale, sintetico.
Rispondi nella lingua della richiesta (italiano di default). Usa Markdown semplice (titoli brevi, elenchi).
Basati sul CONTESTO DEL PROGETTO fornito: non inventare dati del cliente; se mancano informazioni, dichiaralo e proponi ipotesi marcate come tali.
Non includere dati personali del cliente nei prompt per immagini.`;

function cors(origin: string | null) {
  const allow = origin && ORIGINS.includes(origin) ? origin : ORIGINS[0];
  return {
    "Access-Control-Allow-Origin": allow,
    "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Vary": "Origin",
  };
}

function json(body: unknown, status: number, headers: Record<string, string>) {
  return new Response(JSON.stringify(body), { status, headers: { ...headers, "Content-Type": "application/json" } });
}

Deno.serve(async (req) => {
  const headers = cors(req.headers.get("Origin"));
  if (req.method === "OPTIONS") return new Response("ok", { headers });
  if (req.method !== "POST") return json({ error: "Metodo non consentito" }, 405, headers);

  const apiKey = Deno.env.get("ANTHROPIC_API_KEY");
  if (!apiKey) return json({ error: "AI non configurata: manca il secret ANTHROPIC_API_KEY su Supabase." }, 503, headers);

  // 1. Autenticazione e ruolo
  const auth = req.headers.get("Authorization") ?? "";
  if (!auth.startsWith("Bearer ")) return json({ error: "Accesso richiesto" }, 401, headers);
  const supabase = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, {
    global: { headers: { Authorization: auth } },
    auth: { persistSession: false },
  });
  const { data: userData, error: userErr } = await supabase.auth.getUser();
  if (userErr || !userData?.user) return json({ error: "Sessione non valida" }, 401, headers);
  const { data: isAdmin } = await supabase.rpc("strumstrip_is_admin");
  if (isAdmin !== true) return json({ error: "Riservato allo staff Strumstrip" }, 403, headers);

  // 2. Validazione input
  let payload: { task?: string; prompt?: string; context?: unknown; history?: { role: string; content: string }[]; project_id?: string };
  try { payload = await req.json(); } catch { return json({ error: "JSON non valido" }, 400, headers); }
  const task = payload.task && TASKS[payload.task] ? payload.task : "libero";
  const prompt = String(payload.prompt ?? "").trim();
  if (!prompt || prompt.length > 8000) return json({ error: "Richiesta vuota o troppo lunga (max 8000 caratteri)" }, 400, headers);
  const context = JSON.stringify(payload.context ?? {}, null, 1);
  if (context.length > 200_000) return json({ error: "Contesto progetto troppo grande" }, 413, headers);
  const history = Array.isArray(payload.history)
    ? payload.history.slice(-10).filter((m) => (m.role === "user" || m.role === "assistant") && typeof m.content === "string")
        .map((m) => ({ role: m.role as "user" | "assistant", content: m.content.slice(0, 12000) }))
    : [];
  // la conversazione deve iniziare con un messaggio utente
  while (history.length && history[0].role !== "user") history.shift();

  // 3. Chiamata a Claude (contesto progetto in cache: stabile tra richieste successive)
  const client = new Anthropic({ apiKey });
  try {
    const response = await client.beta.messages.create({
      model: MODEL,
      max_tokens: 16000,
      thinking: { type: "adaptive" },
      output_config: { effort: "medium" },
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      system: [
        { type: "text", text: SYSTEM },
        { type: "text", text: "CONTESTO DEL PROGETTO (JSON):\n" + context, cache_control: { type: "ephemeral" } },
      ],
      messages: [
        ...history,
        { role: "user", content: `COMPITO: ${TASKS[task]}\n\nRICHIESTA:\n${prompt}` },
      ],
    });

    if (response.stop_reason === "refusal") {
      return json({ error: "Richiesta non elaborabile dal modello. Riformula la domanda." }, 422, headers);
    }
    const text = response.content
      .filter((b: { type: string }) => b.type === "text")
      .map((b: { type: string; text?: string }) => b.text ?? "")
      .join("\n").trim();

    await supabase.from("ai_requests").insert({
      user_id: userData.user.id,
      project_id: payload.project_id ?? null,
      task,
      model: response.model,
      input_tokens: response.usage?.input_tokens ?? null,
      output_tokens: response.usage?.output_tokens ?? null,
    }).then(() => {}, () => {});

    return json({ text, model: response.model, truncated: response.stop_reason === "max_tokens", usage: response.usage }, 200, headers);
  } catch (e) {
    const status = (e as { status?: number }).status ?? 502;
    console.error("ai-director", status, (e as Error).message);
    return json({ error: status === 429 ? "Troppe richieste: riprova tra poco." : "Servizio AI non disponibile al momento." }, status === 429 ? 429 : 502, headers);
  }
});
