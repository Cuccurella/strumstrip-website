// Strumstrip — dati di catalogo condivisi (prezzi, stili, Originals).
// Fonte primaria: Supabase (gestito dal pannello admin). Fallback: data/catalog.json + prezzi di default.
import { db } from "./sb.js";

export const DEFAULT_PRICING = {
  currency: "EUR",
  base: { code: "STORY", pages: 10, price: 50 },
  packages: [
    { code: "SNAP", pages: 1, price: 9.9, label_it: "Una vignetta", label_en: "Single panel" },
    { code: "MINI", pages: 4, price: 19.9, label_it: "Mini storia", label_en: "Mini story" },
    { code: "STORY", pages: 10, price: 50, label_it: "Il fumetto Strumstrip", label_en: "The Strumstrip comic", featured: true },
    { code: "CINEMA", pages: 20, price: 89.9, label_it: "Edizione cinema", label_en: "Cinema edition" },
    { code: "LEGACY", pages: 30, price: 129.9, label_it: "Graphic novel", label_en: "Graphic novel" },
  ],
  extras: [
    { id: "pages", label_it: "Pagina aggiuntiva", label_en: "Extra page", price: 5, unit: true, max: 30 },
    { id: "people", label_it: "Personaggio aggiuntivo", label_en: "Extra character", price: 3, unit: true, max: 30 },
    { id: "cover", label_it: "Copertina premium", label_en: "Premium cover", price: 5, unit: false },
    { id: "poster", label_it: "Poster personalizzato", label_en: "Custom poster", price: 9.9, unit: false },
    { id: "revision", label_it: "Revisione aggiuntiva", label_en: "Extra revision", price: 5, unit: true, max: 10 },
    { id: "trailer", label_it: "Trailer animato", label_en: "Animated trailer", price: 19.9, unit: false, from: true },
    { id: "rush", label_it: "Consegna prioritaria (+30%)", label_en: "Priority delivery (+30%)", percent: 30, unit: false },
  ],
  print_on_quote: true,
  notes_it: "Prezzo di riferimento: 50 € per un fumetto di 10 pagine. Stampa e spedizione su preventivo.",
  notes_en: "Reference price: €50 for a 10-page comic. Printing and shipping quoted separately.",
};

let staticCatalog = null;
async function staticData() {
  if (!staticCatalog) staticCatalog = fetch("data/catalog.json", { cache: "no-cache" }).then((r) => r.json());
  return staticCatalog;
}

const cache = {};
async function tryDb(key, fn, fallback) {
  if (!cache[key]) cache[key] = (async () => {
    try { const v = await fn(); if (v && (!Array.isArray(v) || v.length)) return { data: v, source: "db" }; } catch {}
    return { data: await fallback(), source: "static" };
  })();
  return cache[key];
}

export async function getPricing() {
  return tryDb("pricing", async () => (await db.select("site_settings", "select=value&key=eq.pricing"))?.[0]?.value, async () => DEFAULT_PRICING);
}
export async function getSetting(key, fallback = null) {
  return tryDb("setting:" + key, async () => (await db.select("site_settings", "select=value&key=eq." + encodeURIComponent(key)))?.[0]?.value, async () => fallback);
}
export async function getStyles() {
  return tryDb("styles", () => db.select("styles", "select=*&active=eq.true&order=sort.asc"), async () => (await staticData()).styles);
}
export async function getOriginals() {
  return tryDb("originals", async () => {
    const rows = await db.select("originals", "select=*&published=eq.true&order=sort.asc,issue.asc");
    const st = await staticData();
    // integra le miniature web statiche quando la copertina è quella del repository
    return rows.map((r) => withThumbs({ ...r, cover_web: st.originals.find((o) => o.issue === r.issue && o.cover_url === r.cover_url)?.cover_web || r.cover_url }));
  }, async () => (await staticData()).originals.map(withThumbs));
}
// miniatura 320 px per le copertine del repository (striscia, scaffale, carrello); per copertine caricate dall'Admin resta l'originale
function withThumbs(o) {
  const m = /^covers\/originals-(\d+)\.jpg$/.exec(o.cover_url || "");
  return { ...o, cover_thumb: m ? `assets/covers-thumb/originals-${m[1]}.webp` : o.cover_web || o.cover_url, cover_md: m ? `assets/covers-md/originals-${m[1]}.webp` : null };
}
// attributi immagine responsive: il browser sceglie 320 o 600 px in base allo spazio reale
export function coverSrcset(o) {
  return o.cover_md ? { srcset: `${o.cover_thumb} 320w, ${o.cover_md} 440w, ${o.cover_web} 600w`, sizes: "(max-width: 520px) 46vw, 240px" } : {};
}

// Calcolo del preventivo (unica implementazione per configuratore, shop e admin)
export function quote(pricing, { code, extras = {}, print = false }) {
  const pkg = pricing.packages.find((p) => p.code === code) || pricing.packages.find((p) => p.featured) || pricing.packages[0];
  let subtotal = pkg.price;
  const lines = [{ id: "package", label_it: `${pkg.code} — ${pkg.pages} pagine`, label_en: `${pkg.code} — ${pkg.pages} pages`, qty: 1, amount: pkg.price }];
  let percent = 0, from = false;
  for (const ex of pricing.extras) {
    let n = Number(extras[ex.id] || 0);
    n = ex.unit ? Math.max(0, Math.min(ex.max ?? 30, Math.floor(n))) : n ? 1 : 0;
    if (!n) continue;
    if (ex.percent) { percent += ex.percent; lines.push({ id: ex.id, label_it: ex.label_it, label_en: ex.label_en, qty: 1, amount: null, percent: ex.percent }); continue; }
    const amount = Math.round(ex.price * n * 100) / 100;
    subtotal += amount; from ||= !!ex.from;
    lines.push({ id: ex.id, label_it: ex.label_it, label_en: ex.label_en, qty: n, amount });
  }
  const total = Math.round(subtotal * (1 + percent / 100) * 100) / 100;
  const pages = pkg.pages + (extras.pages ? Math.max(0, Math.floor(Number(extras.pages))) : 0);
  return { pkg, lines, total, pages, from: from || !!print, print: !!print };
}
