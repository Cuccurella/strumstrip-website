// Strumstrip Admin v21 — gestione ordini, preventivi, clienti, prezzi, Originals, stili,
// contenuti, Shop, Biblioteca, messaggi, notifiche, asset, statistiche e impostazioni.
import { $, $$, h, money, date, toast } from "./site.js";
import { auth, db, rpc, storage, eq, missingTable } from "./sb.js";
import { requireStaff } from "./staff.js";
import { DEFAULT_PRICING } from "./catalog.js";
import { SHAPES, graphicCover } from "./covers.js";

const STAGES = ["brief", "storyboard", "illustration", "revision", "ready", "delivered"];
const STAGE_IT = { brief: "Brief", storyboard: "Storyboard", illustration: "Illustrazioni", revision: "Revisioni", ready: "Pronto", delivered: "Consegnato" };
let staticCatalog = null;
const getStatic = async () => staticCatalog ||= await fetch("data/catalog.json").then((r) => r.json());
const safe = async (p, fb = []) => { try { return await p; } catch (e) { if (missingTable(e)) return fb; throw e; } };
const needsMigration = () => h("div", { class: "notice err" }, "Questa sezione richiede la migrazione database v21. Esegui ", h("code", {}, "supabase/migrations/20261201000000_platform_v21.sql"), " (vedi docs/SETUP.md).");

// ---------------- navigazione ----------------
const VIEWS = [
  ["Panoramica"], ["dashboard", "Dashboard"],
  ["Commesse"], ["quotes", "Preventivi"], ["orders", "Ordini e lavorazione"], ["customers", "Clienti"], ["shop", "Ordini Shop"], ["messages", "Messaggi"], ["notify", "Notifiche"],
  ["Catalogo"], ["pricing", "Prezzi e prodotti"], ["originals", "Originals e copertine"], ["styles", "Stili"], ["library", "Digital Library"],
  ["Contenuti"], ["content", "Contenuti del sito"], ["assets", "Libreria asset"], ["projects", "Progetti Folio"],
  ["Sistema"], ["ai", "Utilizzo AI"], ["settings", "Impostazioni"],
];
let view = location.hash.slice(1) || "dashboard";
let counts = {};
function nav() {
  $("#side-nav").replaceChildren(...VIEWS.map(([id, label]) => label
    ? h("button", { type: "button", "aria-current": id === view ? "page" : false, onclick: () => go(id) }, label, counts[id] ? h("span", { class: "count" }, counts[id]) : null)
    : h("div", { class: "grp" }, id)));
}
function go(v) { view = v; location.hash = v; document.body.classList.remove("side-open"); render(); }
$("#menu").onclick = () => document.body.classList.toggle("side-open");
$("#logout").onclick = () => auth.signOut();
addEventListener("hashchange", () => { const v = location.hash.slice(1); if (v && v !== view) { view = v; render(); } });

async function render() {
  nav();
  const label = VIEWS.find(([id]) => id === view)?.[1] || "Dashboard";
  $("#view-title").textContent = label;
  $("#view").replaceChildren(h("div", { class: "skeleton", style: "height:160px" }));
  try {
    const fn = { dashboard, quotes, orders, customers, shop, messages, notify, pricing, originals, styles, library, content, assets, projects, ai, settings }[view] || dashboard;
    const out = await fn();
    $("#view").replaceChildren(...[out].flat().filter(Boolean));
  } catch (e) {
    $("#view").replaceChildren(h("div", { class: "notice err" }, "Errore: " + e.message), h("button", { class: "btn sm", style: "margin-top:10px", onclick: render }, "Riprova"));
  }
}

// ---------------- editor generico ----------------
function field(f, value) {
  const id = "f-" + f.key;
  let input;
  if (f.type === "textarea" || f.type === "json") { input = h("textarea", { id, class: f.type === "json" ? "json-editor" : "", maxlength: f.max || 20000 }); input.value = f.type === "json" ? JSON.stringify(value ?? f.default ?? null, null, 2) : value ?? ""; }
  else if (f.type === "select") { input = h("select", { id }, f.options.map((o) => h("option", { value: Array.isArray(o) ? o[0] : o }, Array.isArray(o) ? o[1] : o))); input.value = value ?? f.options[0]?.[0] ?? f.options[0]; }
  else if (f.type === "checkbox") { input = h("input", { id, type: "checkbox", checked: !!value, style: "width:20px;height:20px" }); }
  else { input = h("input", { id, type: f.type || "text", value: value ?? "", step: f.step, min: f.min, max: f.max }); }
  if (f.required) input.required = true;
  return h("div", { class: f.full ? "full" : "" }, h("label", { for: id }, f.label), input, f.help ? h("p", { class: "small muted", style: "margin:4px 0 0" }, f.help) : null);
}
function readField(f) {
  const el = $("#f-" + f.key);
  if (f.type === "checkbox") return el.checked;
  if (f.type === "number") return el.value === "" ? null : Number(el.value);
  if (f.type === "json") { try { return JSON.parse(el.value || "null"); } catch { throw new Error(`"${f.label}": JSON non valido`); } }
  if (f.type === "tags") return el.value.split(",").map((s) => s.trim()).filter(Boolean);
  if (f.type === "date") return el.value || null;
  return el.value.trim();
}
function editor(title, fields, record, onSave, extra) {
  const dlg = h("dialog", { class: "editor-dialog" });
  const form = h("form", { novalidate: true },
    h("h2", { style: "font-size:26px" }, title),
    extra || null,
    h("div", { class: "form-grid" }, fields.map((f) => field(f, f.type === "tags" ? (record?.[f.key] || []).join(", ") : record?.[f.key]))),
    h("p", { class: "form-error", id: "ed-err" }),
    h("div", { class: "foot" }, h("button", { type: "button", class: "btn ghost", onclick: () => dlg.close() }, "Annulla"), h("button", { class: "btn ink" }, "Salva")));
  form.onsubmit = async (e) => {
    e.preventDefault();
    try {
      const values = Object.fromEntries(fields.map((f) => [f.key, readField(f)]));
      for (const f of fields) if (f.required && (values[f.key] === "" || values[f.key] == null)) throw new Error(`"${f.label}" è obbligatorio`);
      form.querySelector(".foot .ink").disabled = true;
      await onSave(values);
      dlg.close(); toast("Salvato.", "ok"); render();
    } catch (err) { $("#ed-err", dlg).textContent = err.message; form.querySelector(".foot .ink").disabled = false; }
  };
  dlg.append(form); document.body.append(dlg);
  dlg.addEventListener("close", () => dlg.remove());
  dlg.showModal();
}
const kpi = (label, value) => h("div", { class: "panel kpi" }, h("span", {}, label), h("b", {}, value));
const search = (ph, onInput) => { const i = h("input", { type: "search", placeholder: ph }); let t; i.oninput = () => { clearTimeout(t); t = setTimeout(() => onInput(i.value.toLowerCase()), 150); }; return i; };

// ---------------- DASHBOARD ----------------
async function dashboard() {
  let s = null;
  try { s = await rpc("strumstrip_admin_stats"); } catch {}
  const [orders, quotes] = await Promise.all([db.select("orders", "select=id,title,status,price,delivery_date,created_at&order=created_at.desc&limit=200"), db.select("quotes", "select=id,status&limit=500")]);
  s ||= { quotes_pending: quotes.filter((q) => q.status === "pending").length, quotes_total: quotes.length, orders_open: orders.filter((o) => o.status !== "delivered").length, orders_total: orders.length, orders_value: orders.reduce((a, o) => a + Number(o.price || 0), 0) };
  counts = { quotes: s.quotes_pending || 0, messages: s.messages_new || 0, shop: s.shop_awaiting || 0 }; nav();
  const byStage = STAGES.map((st) => [st, orders.filter((o) => o.status === st).length]);
  const max = Math.max(1, ...byStage.map((x) => x[1]));
  const due = orders.filter((o) => o.status !== "delivered" && o.delivery_date).sort((a, b) => a.delivery_date.localeCompare(b.delivery_date)).slice(0, 6);
  return [
    h("div", { class: "kpis" }, kpi("Preventivi da valutare", s.quotes_pending), kpi("Ordini aperti", s.orders_open), kpi("Ordini totali", s.orders_total), kpi("Valore ordini", money(Number(s.orders_value || 0))), s.customers != null ? kpi("Clienti", s.customers) : null, s.messages_new != null ? kpi("Messaggi nuovi", s.messages_new) : null, s.shop_awaiting != null ? kpi("Shop da incassare", s.shop_awaiting) : null, s.projects != null ? kpi("Progetti Folio", s.projects) : null),
    h("div", { class: "grid g2" },
      h("section", { class: "panel" }, h("h3", {}, "Ordini per stato di lavorazione"),
        h("div", { role: "img", "aria-label": byStage.map(([a, b]) => `${STAGE_IT[a]} ${b}`).join(", ") }, byStage.map(([st, n]) => h("div", { style: "display:grid;grid-template-columns:110px 1fr 30px;gap:10px;align-items:center;margin:8px 0" }, h("span", { class: "small" }, STAGE_IT[st]), h("div", { style: `height:14px;border-radius:7px;background:var(--ink);width:${(n / max) * 100}%;min-width:${n ? 6 : 0}px` }), h("strong", { class: "small" }, n))))),
      h("section", { class: "panel" }, h("h3", {}, "Prossime consegne"), due.length ? h("ul", { class: "small" }, due.map((o) => h("li", {}, `${date(o.delivery_date)} — ${o.title} (${STAGE_IT[o.status] || o.status})`))) : h("p", { class: "small muted" }, "Nessuna data di consegna impostata."),
        h("div", { class: "row", style: "margin-top:12px" }, h("button", { class: "btn sm", onclick: () => go("quotes") }, "Valuta preventivi"), h("button", { class: "btn sm ghost", onclick: () => go("orders") }, "Gestisci ordini")))),
    s.customers == null ? h("p", { class: "notice", style: "margin-top:18px" }, "Statistiche complete disponibili dopo la migrazione v21 (funzione strumstrip_admin_stats).") : null,
  ];
}

// ---------------- PREVENTIVI ----------------
async function quotes() {
  const rows = await db.select("quotes", "select=id,customer_id,title,package,pages,price,status,project_brief,created_at&order=created_at.desc&limit=200");
  const [profiles, refs] = await Promise.all([safe(db.select("profiles", "select=id,full_name&limit=1000")), safe(db.select("project_references", "select=quote_id,file_path,original_name,character_name&limit=5000"))]);
  const name = (id) => profiles.find((p) => p.id === id)?.full_name || String(id).slice(0, 8);
  const list = h("div", { class: "rec" });
  let filter = "pending", q = "";
  const draw = () => list.replaceChildren(...rows.filter((r) => (!filter || r.status === filter) && (!q || JSON.stringify(r).toLowerCase().includes(q))).map((r) => {
    const photos = refs.filter((x) => x.quote_id === r.id).map((x) => x.file_path);
    const det = h("details", {}, h("summary", { class: "small" }, "Brief completo, storia e foto (" + photos.length + ")"),
      h("pre", { class: "brief" }, Object.entries(r.project_brief || {}).filter(([k]) => !["extras", "photos"].includes(k)).map(([k, v]) => `${k}: ${typeof v === "string" ? v : JSON.stringify(v)}`).join("\n\n")),
      photos.length ? h("div", { class: "thumbs-row" }) : null);
    det.addEventListener("toggle", () => { const row = det.querySelector(".thumbs-row"); if (det.open && row && !row.childElementCount) photos.forEach((p) => storage.blob("strumstrip-references", p).then((b) => { const u = URL.createObjectURL(b); row.append(h("a", { href: u, target: "_blank", rel: "noopener" }, h("img", { src: u, alt: p.split("/").pop() }))); }).catch(() => row.append(h("span", { class: "small muted" }, "Foto non accessibile")))); }, { once: false });
    return h("article", { class: "panel flat rec-row" },
      h("div", {}, h("h3", {}, r.title), h("p", { class: "small muted", style: "margin:0" }, `${date(r.created_at)} · ${name(r.customer_id)} · ${r.package} · ${r.pages} pag. · ${money(r.price)}`), h("span", { class: "tag " + (r.status === "pending" ? "warn" : r.status === "accepted" ? "ok" : "") }, r.status), det),
      h("div", { class: "rec-actions" },
        r.status === "pending" ? h("button", { class: "btn sm ink", onclick: () => acceptQuote(r) }, "Accetta → crea ordine") : null,
        r.status === "pending" ? h("button", { class: "btn sm ghost", onclick: async () => { if (!confirm("Segnare il preventivo come non accettato?")) return; await db.update("quotes", "id=" + eq(r.id) + "&status=eq.pending", { status: "rejected" }); toast("Aggiornato"); render(); } }, "Rifiuta") : null,
        h("button", { class: "btn sm ghost", onclick: () => editor("Modifica preventivo", [{ key: "title", label: "Titolo", required: true }, { key: "package", label: "Pacchetto" }, { key: "pages", label: "Pagine", type: "number" }, { key: "price", label: "Prezzo (€)", type: "number", step: "0.01" }, { key: "status", label: "Stato", type: "select", options: ["pending", "accepted", "rejected", "expired"] }], r, (v) => db.update("quotes", "id=" + eq(r.id), v)) }, "Modifica")));
  }));
  const sel = h("select", {}, [["pending", "Da valutare"], ["accepted", "Accettati"], ["rejected", "Rifiutati"], ["", "Tutti"]].map(([v, l]) => h("option", { value: v }, l)));
  sel.onchange = () => { filter = sel.value; draw(); };
  draw();
  return [h("div", { class: "toolbar" }, sel, search("Cerca titolo, storia, cliente…", (v) => { q = v; draw(); })), list];
}
const quotePhotos = async (quoteId) => quoteId ? (await safe(db.select("project_references", "select=file_path&quote_id=" + eq(quoteId)))).map((x) => x.file_path) : [];
// Conversione preventivo → ordine: stessa logica di admin-cloud.html (testata), più notifica e progetto Folio
async function acceptQuote(v) {
  if (!confirm(`Creare l'ordine per "${v.title}" a ${money(v.price)}?`)) return;
  const existing = await db.select("orders", "select=id&source_quote_id=" + eq(v.id));
  if (existing.length) { toast("Esiste già un ordine per questo preventivo.", "err"); return; }
  const [order] = await db.insert("orders", { customer_id: v.customer_id, title: v.title, package: v.package, pages: v.pages, price: v.price, status: "brief", completed_pages: 0, delivery_date: null, project_brief: v.project_brief, source_quote_id: v.id });
  try { await db.update("quotes", "id=" + eq(v.id) + "&status=eq.pending", { status: "accepted" }); } catch { toast("Ordine creato, ma stato preventivo non aggiornato: verificare.", "err"); }
  await safe(db.insert("notifications", { user_id: v.customer_id, title: "Preventivo accettato: " + v.title, body: "Il tuo fumetto è entrato in produzione. Segui l'avanzamento dall'Area clienti.", link: "area-clienti.html" }), null);
  if (confirm("Ordine creato. Vuoi aprire anche un progetto in Studio Folio collegato all'ordine?")) {
    const b = v.project_brief || {};
    const proj = await safe(db.insert("studio_projects", { title: v.title, kind: "custom", order_id: order.id, status: "concept", data: { client: { order_id: order.id, customer_id: v.customer_id, package: v.package, pages: v.pages }, brief: { logline: "", synopsis: b["Storia e dialoghi"] || "", genre: b["Genere"] || "", style: b["Stile"] || "", setting: b["Ambientazione"] || "", tone: b["Tono"] || "", characters_text: b["Descrizione personaggi"] || "", photos: await quotePhotos(v.id) } } }), null);
    if (proj?.[0]) location.href = "folio.html#project=" + proj[0].id;
  }
  render();
}

// ---------------- ORDINI ----------------
async function orders() {
  const rows = await db.select("orders", "select=id,customer_id,title,package,pages,completed_pages,price,status,delivery_date,project_brief,source_quote_id,created_at&order=created_at.desc&limit=300");
  const [profiles, projects] = await Promise.all([safe(db.select("profiles", "select=id,full_name&limit=1000")), safe(db.select("studio_projects", "select=id,order_id,title&limit=1000"))]);
  const name = (id) => profiles.find((p) => p.id === id)?.full_name || String(id).slice(0, 8);
  let st = "", q = "";
  const list = h("div", { class: "rec" });
  const draw = () => list.replaceChildren(...rows.filter((r) => (!st || r.status === st) && (!q || (r.title + name(r.customer_id)).toLowerCase().includes(q))).map((r) => {
    const proj = projects.find((p) => p.order_id === r.id);
    const statusSel = h("select", { "aria-label": "Stato", style: "width:auto;padding:6px 10px" }, STAGES.map((s) => h("option", { value: s }, STAGE_IT[s])));
    statusSel.value = r.status;
    statusSel.onchange = async () => {
      const prev = r.status;
      try { await db.update("orders", "id=" + eq(r.id), { status: statusSel.value }); r.status = statusSel.value; toast("Stato aggiornato: " + STAGE_IT[r.status], "ok");
        await safe(db.insert("notifications", { user_id: r.customer_id, title: `${r.title}: ${STAGE_IT[r.status]}`, body: "Il tuo ordine è passato alla fase " + STAGE_IT[r.status] + ".", link: "area-clienti.html" }), null);
      } catch (e) { statusSel.value = prev; toast(e.message, "err"); }
    };
    return h("article", { class: "panel flat rec-row" },
      h("div", {}, h("h3", {}, r.title), h("p", { class: "small muted", style: "margin:0 0 6px" }, `${date(r.created_at)} · ${name(r.customer_id)} · ${r.package} · ${r.completed_pages || 0}/${r.pages} pag. · ${money(r.price)} · consegna ${r.delivery_date ? date(r.delivery_date) : "da definire"}`),
        h("div", { class: "bar", style: "height:8px;border-radius:4px;background:var(--paper-2);overflow:hidden" }, h("span", { style: `display:block;height:100%;background:var(--sun);width:${r.pages ? Math.min(100, (r.completed_pages || 0) / r.pages * 100) : 0}%` }))),
      h("div", { class: "rec-actions" }, statusSel,
        h("button", { class: "btn sm ghost", onclick: () => editor("Lavorazione ordine", [{ key: "title", label: "Titolo", required: true }, { key: "completed_pages", label: "Tavole completate", type: "number", min: 0 }, { key: "pages", label: "Pagine totali", type: "number", min: 1 }, { key: "delivery_date", label: "Data di consegna prevista", type: "date" }, { key: "price", label: "Prezzo (€)", type: "number", step: "0.01" }], r, (v) => db.update("orders", "id=" + eq(r.id), v)) }, "Modifica"),
        proj ? h("a", { class: "btn sm", href: "folio.html#project=" + proj.id }, "Apri in Folio") : h("button", { class: "btn sm", onclick: async () => { const b = r.project_brief || {}; const p = await db.insert("studio_projects", { title: r.title, kind: "custom", order_id: r.id, data: { client: { order_id: r.id, customer_id: r.customer_id, package: r.package, pages: r.pages }, brief: { synopsis: b["Storia e dialoghi"] || "", genre: b["Genere"] || "", style: b["Stile"] || "", setting: b["Ambientazione"] || "", tone: b["Tono"] || "", characters_text: b["Descrizione personaggi"] || "", photos: await quotePhotos(r.source_quote_id) } } }); location.href = "folio.html#project=" + p[0].id; } }, "Crea progetto Folio"),
        h("a", { class: "btn sm ghost", href: "production-cloud.html" }, "Consegne")));
  }));
  const sel = h("select", {}, h("option", { value: "" }, "Tutti gli stati"), STAGES.map((s) => h("option", { value: s }, STAGE_IT[s])));
  sel.onchange = () => { st = sel.value; draw(); };
  draw();
  return [h("div", { class: "toolbar" }, sel, search("Cerca titolo o cliente…", (v) => { q = v; draw(); }), h("span", { class: "small muted" }, "Anteprime e PDF finali: modulo Produzione esistente (production-cloud.html).")), list];
}

// ---------------- CLIENTI ----------------
async function customers() {
  const [profiles, orders, quotes] = await Promise.all([safe(db.select("profiles", "select=id,full_name,created_at&order=created_at.desc&limit=1000")), db.select("orders", "select=customer_id,price&limit=2000"), db.select("quotes", "select=customer_id&limit=2000")]);
  const ids = [...new Set([...profiles.map((p) => p.id), ...orders.map((o) => o.customer_id), ...quotes.map((q) => q.customer_id)])];
  const rows = ids.map((id) => ({ id, name: profiles.find((p) => p.id === id)?.full_name || "—", since: profiles.find((p) => p.id === id)?.created_at, orders: orders.filter((o) => o.customer_id === id).length, value: orders.filter((o) => o.customer_id === id).reduce((a, o) => a + Number(o.price || 0), 0), quotes: quotes.filter((q) => q.customer_id === id).length }));
  return [h("p", { class: "small muted" }, "Le email dei clienti sono gestite da Supabase Auth (Dashboard → Authentication → Users) e non sono esposte al frontend."),
    h("div", { class: "table-wrap" }, h("table", {}, h("thead", {}, h("tr", {}, ["Cliente", "ID", "Dal", "Preventivi", "Ordini", "Valore"].map((x) => h("th", {}, x)))),
      h("tbody", {}, rows.map((r) => h("tr", {}, h("td", {}, r.name), h("td", { class: "small muted" }, r.id.slice(0, 8)), h("td", {}, date(r.since)), h("td", {}, r.quotes), h("td", {}, r.orders), h("td", {}, money(r.value)))))))];
}

// ---------------- SHOP ----------------
async function shop() {
  const rows = await safe(db.select("shop_orders", "select=*&order=created_at.desc&limit=300"), null);
  if (!rows) return needsMigration();
  const S = { awaiting_payment: "In attesa di pagamento", paid: "Pagato", fulfilled: "Evaso", cancelled: "Annullato" };
  return h("div", { class: "rec" }, rows.length ? rows.map((r) => h("article", { class: "panel flat rec-row" },
    h("div", {}, h("h3", {}, `Ordine ${String(r.id).slice(0, 8)} · ${money(r.total)}`), h("p", { class: "small muted", style: "margin:0" }, `${date(r.created_at)} · cliente ${String(r.customer_id).slice(0, 8)}`), h("ul", { class: "small" }, (r.items || []).map((i) => h("li", {}, `#${i.issue} ${i.title} · ${i.edition_label} × ${i.qty} — ${money(i.unit_price * i.qty)}`))), h("span", { class: "tag " + (r.status === "awaiting_payment" ? "warn" : r.status === "cancelled" ? "err" : "ok") }, S[r.status])),
    h("div", { class: "rec-actions" },
      r.status === "awaiting_payment" ? h("button", { class: "btn sm ink", onclick: async () => {
        const ref = prompt("Riferimento del pagamento ricevuto (es. CRO bonifico):"); if (!ref) return;
        await db.update("shop_orders", "id=" + eq(r.id), { status: "paid", payment_ref: ref.slice(0, 120) });
        const digital = [...new Set((r.items || []).filter((i) => i.collection === "illustrated" && ["digital", "deluxe"].includes(i.edition)).map((i) => i.issue))];
        for (const issue of digital) await safe(db.insert("library_access", { customer_id: r.customer_id, issue, source: "purchase" }), null);
        await safe(db.insert("notifications", { user_id: r.customer_id, title: "Pagamento ricevuto", body: digital.length ? "I titoli digitali sono nella tua Digital Library." : "Stiamo preparando il tuo ordine.", link: digital.length ? "biblioteca.html" : "area-clienti.html?tab=shop" }), null);
        toast("Pagato" + (digital.length ? ` · ${digital.length} titoli aggiunti alla Biblioteca del cliente` : ""), "ok"); render();
      } }, "Segna pagato") : null,
      r.status === "paid" ? h("button", { class: "btn sm", onclick: async () => { await db.update("shop_orders", "id=" + eq(r.id), { status: "fulfilled" }); render(); } }, "Segna evaso") : null,
      r.status !== "cancelled" && r.status !== "fulfilled" ? h("button", { class: "btn sm ghost", onclick: async () => { if (confirm("Annullare l'ordine?")) { await db.update("shop_orders", "id=" + eq(r.id), { status: "cancelled" }); render(); } } }, "Annulla") : null))) : h("p", { class: "muted" }, "Nessun ordine Shop."));
}

// ---------------- MESSAGGI ----------------
async function messages() {
  const rows = await safe(db.select("contact_messages", "select=*&order=created_at.desc&limit=300"), null);
  if (!rows) return needsMigration();
  return h("div", { class: "rec" }, rows.length ? rows.map((m) => h("article", { class: "panel flat rec-row", style: m.handled ? "opacity:.65" : "" },
    h("div", {}, h("h3", {}, m.subject || "Messaggio"), h("p", { class: "small muted", style: "margin:0 0 8px" }, `${date(m.created_at)} · ${m.name} · `, h("a", { href: "mailto:" + encodeURIComponent(m.email) + "?subject=" + encodeURIComponent("Re: " + (m.subject || "Strumstrip")) }, m.email)), h("p", { style: "white-space:pre-wrap;margin:0" }, m.message)),
    h("div", { class: "rec-actions" }, h("button", { class: "btn sm" + (m.handled ? " ghost" : " ink"), onclick: async () => { await db.update("contact_messages", "id=" + eq(m.id), { handled: !m.handled }); render(); } }, m.handled ? "Riapri" : "Segna gestito"),
      h("button", { class: "btn sm ghost", onclick: async () => { if (confirm("Eliminare definitivamente il messaggio?")) { await db.remove("contact_messages", "id=" + eq(m.id)); render(); } } }, "Elimina")))) : h("p", { class: "muted" }, "Nessun messaggio."));
}

// ---------------- NOTIFICHE ----------------
async function notify() {
  const [profiles, sent] = await Promise.all([safe(db.select("profiles", "select=id,full_name&limit=1000")), safe(db.select("notifications", "select=*&order=created_at.desc&limit=100"), null)]);
  if (!sent) return needsMigration();
  const form = h("form", { class: "panel", style: "margin-bottom:20px" }, h("h3", {}, "Invia una notifica a un cliente"),
    h("div", { class: "form-grid" }, h("div", {}, h("label", { for: "n-user" }, "Cliente"), h("select", { id: "n-user" }, profiles.map((p) => h("option", { value: p.id }, `${p.full_name || "—"} (${p.id.slice(0, 8)})`)))), h("div", {}, h("label", { for: "n-link" }, "Link (facoltativo)"), h("input", { id: "n-link", placeholder: "area-clienti.html" })),
      h("div", { class: "full" }, h("label", { for: "n-title" }, "Titolo"), h("input", { id: "n-title", required: true, maxlength: 200 })), h("div", { class: "full" }, h("label", { for: "n-body" }, "Testo"), h("textarea", { id: "n-body", maxlength: 2000, style: "min-height:80px" }))),
    h("button", { class: "btn ink", style: "margin-top:12px" }, "Invia"));
  form.onsubmit = async (e) => { e.preventDefault(); if (!$("#n-title").value.trim()) return; await db.insert("notifications", { user_id: $("#n-user").value, title: $("#n-title").value.trim(), body: $("#n-body").value.trim() || null, link: $("#n-link").value.trim() || null }); toast("Notifica inviata", "ok"); render(); };
  return [form, h("h3", {}, "Ultime notifiche"), h("div", { class: "table-wrap" }, h("table", {}, h("thead", {}, h("tr", {}, ["Data", "Destinatario", "Titolo", "Letta"].map((x) => h("th", {}, x)))), h("tbody", {}, sent.map((n) => h("tr", {}, h("td", {}, date(n.created_at)), h("td", {}, profiles.find((p) => p.id === n.user_id)?.full_name || (n.user_id ? n.user_id.slice(0, 8) : "staff")), h("td", {}, n.title), h("td", {}, n.read ? "✓" : "—"))))))];
}

// ---------------- PREZZI ----------------
async function pricing() {
  const row = await safe(db.select("site_settings", "select=value,updated_at&key=eq.pricing"), null);
  if (!row) return needsMigration();
  const p = structuredClone(row[0]?.value || DEFAULT_PRICING);
  const wrap = h("div", {});
  const draw = () => {
    const pk = h("tbody", {}, p.packages.map((x, i) => h("tr", {},
      h("td", {}, h("input", { value: x.code, style: "width:100px", oninput: (e) => x.code = e.target.value.toUpperCase().replace(/[^A-Z0-9_]/g, "") })),
      h("td", {}, h("input", { type: "number", min: 1, value: x.pages, style: "width:80px", oninput: (e) => x.pages = Number(e.target.value) })),
      h("td", {}, h("input", { type: "number", min: 0, step: "0.01", value: x.price, style: "width:100px", oninput: (e) => x.price = Number(e.target.value) })),
      h("td", {}, h("input", { value: x.label_it || "", oninput: (e) => x.label_it = e.target.value })), h("td", {}, h("input", { value: x.label_en || "", oninput: (e) => x.label_en = e.target.value })),
      h("td", {}, h("input", { type: "radio", name: "feat", checked: !!x.featured, onchange: () => p.packages.forEach((y, j) => y.featured = j === i) })),
      h("td", {}, h("button", { class: "btn sm ghost", type: "button", onclick: () => { p.packages.splice(i, 1); draw(); } }, "×")))));
    const ex = h("tbody", {}, p.extras.map((x, i) => h("tr", {},
      h("td", {}, h("input", { value: x.id, style: "width:100px", oninput: (e) => x.id = e.target.value.replace(/[^a-z0-9_]/g, "") })),
      h("td", {}, h("input", { value: x.label_it || "", oninput: (e) => x.label_it = e.target.value })), h("td", {}, h("input", { value: x.label_en || "", oninput: (e) => x.label_en = e.target.value })),
      h("td", {}, h("input", { type: "number", min: 0, step: "0.01", value: x.price ?? "", style: "width:90px", disabled: !!x.percent, oninput: (e) => x.price = Number(e.target.value) })),
      h("td", {}, h("input", { type: "number", min: 0, value: x.percent ?? "", style: "width:70px", placeholder: "%", oninput: (e) => { x.percent = e.target.value ? Number(e.target.value) : undefined; } })),
      h("td", {}, h("input", { type: "checkbox", checked: !!x.unit, onchange: (e) => x.unit = e.target.checked })),
      h("td", {}, h("button", { class: "btn sm ghost", type: "button", onclick: () => { p.extras.splice(i, 1); draw(); } }, "×")))));
    wrap.replaceChildren(
      h("p", { class: "notice info" }, "Le modifiche si applicano subito a configuratore, Shop e homepage. I preventivi già inviati non cambiano. Prezzo di riferimento concordato: STORY 10 pagine = 50 €."),
      h("h3", { style: "margin-top:20px" }, "Formati"),
      h("div", { class: "table-wrap" }, h("table", {}, h("thead", {}, h("tr", {}, ["Codice", "Pagine", "Prezzo €", "Nome IT", "Nome EN", "In evidenza", ""].map((x) => h("th", {}, x)))), pk)),
      h("button", { class: "btn sm ghost", type: "button", style: "margin-top:8px", onclick: () => { p.packages.push({ code: "NUOVO", pages: 10, price: 50, label_it: "", label_en: "" }); draw(); } }, "+ Formato"),
      h("h3", { style: "margin-top:24px" }, "Extra"),
      h("div", { class: "table-wrap" }, h("table", {}, h("thead", {}, h("tr", {}, ["ID", "Nome IT", "Nome EN", "Prezzo €", "% sul totale", "Per unità", ""].map((x) => h("th", {}, x)))), ex)),
      h("button", { class: "btn sm ghost", type: "button", style: "margin-top:8px", onclick: () => { p.extras.push({ id: "extra" + p.extras.length, label_it: "", label_en: "", price: 0, unit: false }); draw(); } }, "+ Extra"),
      h("div", { class: "form-grid", style: "margin-top:20px" }, h("div", {}, h("label", {}, "Nota prezzi IT"), h("textarea", { style: "min-height:70px", oninput: (e) => p.notes_it = e.target.value }, p.notes_it || "")), h("div", {}, h("label", {}, "Nota prezzi EN"), h("textarea", { style: "min-height:70px", oninput: (e) => p.notes_en = e.target.value }, p.notes_en || ""))),
      h("div", { class: "row", style: "margin-top:18px" }, h("button", { class: "btn ink", type: "button", onclick: async () => {
        if (!p.packages.length || p.packages.some((x) => !x.code || !(x.pages > 0) || !(x.price >= 0))) return toast("Controlla codici, pagine e prezzi dei formati.", "err");
        if (new Set(p.packages.map((x) => x.code)).size !== p.packages.length) return toast("Codici formato duplicati.", "err");
        p.base = { code: (p.packages.find((x) => x.featured) || p.packages[0]).code, pages: (p.packages.find((x) => x.featured) || p.packages[0]).pages, price: (p.packages.find((x) => x.featured) || p.packages[0]).price };
        await db.upsert("site_settings", { key: "pricing", value: p, updated_by: auth.user.id }, "key"); toast("Prezzi pubblicati", "ok");
      } }, "Pubblica prezzi"), h("span", { class: "small muted" }, row[0] ? "Ultimo aggiornamento " + date(row[0].updated_at) : "Valori predefiniti (non ancora salvati)")));
  };
  draw();
  return wrap;
}

// ---------------- ORIGINALS ----------------
async function originals() {
  const rows = await safe(db.select("originals", "select=*&order=issue.asc"), null);
  if (!rows) return needsMigration();
  const st = await getStatic();
  const seed = h("button", { class: "btn sm", onclick: async () => {
    if (!confirm("Importare i 20 titoli del catalogo statico (solo quelli mancanti)?")) return;
    const missing = st.originals.filter((o) => !rows.some((r) => r.issue === o.issue));
    for (const o of missing) { const { cover_web, ...rest } = o; await db.insert("originals", rest); }
    toast(missing.length + " titoli importati", "ok"); render();
  } }, "Importa catalogo iniziale");
  const fields = [
    { key: "issue", label: "Numero d'uscita", type: "number", required: true, min: 1 }, { key: "status", label: "Stato", type: "select", options: [["in_sviluppo", "In sviluppo"], ["anteprima", "Anteprima"], ["disponibile", "Disponibile"], ["archiviato", "Archiviato"]] },
    { key: "title", label: "Titolo", required: true }, { key: "title_en", label: "Titolo EN" },
    { key: "genre", label: "Genere" }, { key: "style", label: "Stile" }, { key: "universe", label: "Universo narrativo" }, { key: "sort", label: "Ordine", type: "number" },
    { key: "logline", label: "Logline", full: true }, { key: "synopsis", label: "Sinossi", type: "textarea", full: true },
    { key: "tags", label: "Tag (separati da virgola)", type: "tags", full: true },
    { key: "cover_url", label: "URL copertina illustrata", full: true, help: "Percorso del repository (covers/originals-NN.jpg) o URL caricato con il pulsante Copertina." },
    { key: "characters", label: "Personaggi (JSON)", type: "json", full: true, help: '[{"name":"…","role":"…","traits":"…"}]' },
    { key: "graphic", label: "Copertina grafica (JSON)", type: "json", full: true, help: `{"bg":"#051a2d","accent":"#fea24f","shape":"hero","number":3} · forme: ${SHAPES.join(", ")}` },
    { key: "editions", label: "Edizioni e prezzi (JSON)", type: "json", full: true, help: '[{"id":"digital","collection":"illustrated","label":"Albo digitale","label_en":"Digital issue","price_cents":299}]' },
    { key: "preview_pages", label: "Pagine anteprima pubblica (URL, separati da virgola)", type: "tags", full: true },
    { key: "library_pages", label: "Pagine albo completo (percorsi bucket library, es. 6/page-001.webp)", type: "tags", full: true },
    { key: "published", label: "Pubblicato sul sito", type: "checkbox" },
  ];
  const save = (r) => async (v) => { if (!Array.isArray(v.characters) || !Array.isArray(v.editions)) throw new Error("Personaggi ed edizioni devono essere liste JSON"); return r ? db.update("originals", "issue=" + eq(r.issue), v) : db.insert("originals", v); };
  const coverUpload = (r) => { const inp = h("input", { type: "file", accept: "image/jpeg,image/png,image/webp", hidden: true }); inp.onchange = async () => { const f = inp.files[0]; if (!f) return; if (!confirm(`Sostituire la copertina di "${r.title}"? La copertina precedente resta nel repository/storage come copia.`)) return; const path = `covers/originals-${String(r.issue).padStart(2, "0")}-${Date.now()}.${f.name.split(".").pop().toLowerCase()}`; await storage.upload("public-media", path, f); await db.update("originals", "issue=" + eq(r.issue), { cover_url: storage.publicUrl("public-media", path) }); toast("Copertina aggiornata", "ok"); render(); }; return h("label", { class: "btn sm ghost" }, "Copertina…", inp); };
  return [h("div", { class: "toolbar" }, h("button", { class: "btn sm ink", onclick: () => editor("Nuovo titolo Originals", fields, { published: true, characters: [], editions: st.originals[0].editions, graphic: { bg: "#051a2d", accent: "#fea24f", shape: "abstract" }, status: "in_sviluppo", sort: 100 }, save(null)) }, "+ Nuovo titolo"), rows.length < st.originals.length ? seed : null, h("a", { class: "btn sm ghost", href: "originals-studio.html" }, "Originals Studio (locale)")),
    rows.length ? h("div", { class: "rec" }, rows.map((r) => h("article", { class: "panel flat rec-row" },
      h("div", {}, h("img", { class: "cover-mini", src: (st.originals.find((o) => o.issue === r.issue && o.cover_url === r.cover_url)?.cover_web) || r.cover_url, alt: "" }), h("div", { style: "width:36px;float:left;margin-right:12px" }, graphicCover(r, "")), h("h3", {}, `#${String(r.issue).padStart(2, "0")} ${r.title}`), h("p", { class: "small muted", style: "margin:0" }, `${r.genre} · ${r.style} · ${r.universe || "—"} · ${r.status}${r.published ? "" : " · NASCOSTO"}`), h("p", { class: "small", style: "margin:4px 0 0" }, r.logline)),
      h("div", { class: "rec-actions" }, h("button", { class: "btn sm", onclick: () => editor("Scheda editoriale #" + r.issue, fields, r, save(r)) }, "Modifica"), coverUpload(r),
        h("button", { class: "btn sm ghost", onclick: () => editor("Duplica come nuovo titolo", fields, { ...r, issue: Math.max(...rows.map((x) => x.issue)) + 1, title: r.title + " (copia)" }, save(null)) }, "Duplica"))))) : h("p", { class: "notice" }, "Nessun titolo nel database: il sito mostra il catalogo statico. Usa “Importa catalogo iniziale” per renderlo modificabile.")];
}

// ---------------- STILI ----------------
async function styles() {
  const rows = await safe(db.select("styles", "select=*&order=sort.asc"), null);
  if (!rows) return needsMigration();
  const st = await getStatic();
  const fields = [{ key: "id", label: "ID (slug)", required: true }, { key: "sort", label: "Ordine", type: "number" }, { key: "name", label: "Nome", required: true }, { key: "name_en", label: "Nome EN" }, { key: "description", label: "Descrizione", type: "textarea", full: true }, { key: "description_en", label: "Descrizione EN", type: "textarea", full: true }, { key: "image_url", label: "Immagine (URL)", full: true }, { key: "active", label: "Attivo", type: "checkbox" }];
  return [h("div", { class: "toolbar" }, h("button", { class: "btn sm ink", onclick: () => editor("Nuovo stile", fields, { active: true, sort: 100 }, (v) => db.insert("styles", v)) }, "+ Nuovo stile"),
    rows.length < st.styles.length ? h("button", { class: "btn sm", onclick: async () => { for (const s of st.styles.filter((s) => !rows.some((r) => r.id === s.id))) await db.insert("styles", s); render(); } }, "Importa gli 8 stili") : null),
    h("div", { class: "grid g4" }, (rows.length ? rows : []).map((s) => h("article", { class: "panel flat", style: "padding:12px" }, h("img", { src: s.image_url, alt: "", style: "border-radius:8px;aspect-ratio:4/3;object-fit:cover" }), h("h3", { style: "font-size:17px;margin:8px 0 4px" }, s.name, s.active ? "" : " (off)"), h("p", { class: "small muted" }, s.description), h("div", { class: "row" }, h("button", { class: "btn sm", onclick: () => editor("Stile " + s.name, fields, s, (v) => db.update("styles", "id=" + eq(s.id), v)) }, "Modifica"), h("button", { class: "btn sm ghost", onclick: () => editor("Duplica stile", fields, { ...s, id: s.id + "-2", name: s.name + " (copia)" }, (v) => db.insert("styles", v)) }, "Duplica"))))),
    rows.length ? null : h("p", { class: "notice" }, "Il sito usa gli 8 stili statici. Importali per renderli modificabili.")];
}

// ---------------- DIGITAL LIBRARY ----------------
async function library() {
  const [rows, profiles, orig] = await Promise.all([safe(db.select("library_access", "select=*&order=granted_at.desc&limit=500"), null), safe(db.select("profiles", "select=id,full_name&limit=1000")), safe(db.select("originals", "select=issue,title&order=issue.asc"))]);
  if (!rows) return needsMigration();
  const form = h("form", { class: "panel", style: "margin-bottom:18px" }, h("h3", {}, "Concedi un titolo a un cliente"),
    h("div", { class: "form-grid" }, h("div", {}, h("label", { for: "l-u" }, "Cliente"), h("select", { id: "l-u" }, profiles.map((p) => h("option", { value: p.id }, `${p.full_name || "—"} (${p.id.slice(0, 8)})`)))), h("div", {}, h("label", { for: "l-i" }, "Titolo"), h("select", { id: "l-i" }, orig.map((o) => h("option", { value: o.issue }, `#${o.issue} ${o.title}`))))),
    h("button", { class: "btn ink", style: "margin-top:12px" }, "Concedi accesso"));
  form.onsubmit = async (e) => { e.preventDefault(); try { await db.insert("library_access", { customer_id: $("#l-u").value, issue: Number($("#l-i").value), source: "manual" }); toast("Accesso concesso", "ok"); render(); } catch (err) { toast(err.message, "err"); } };
  return [h("p", { class: "notice info" }, "Carica le pagine complete degli albi nel bucket privato “library” (cartella = numero d'uscita) e indica i percorsi nella scheda del titolo. Solo i clienti con accesso possono leggerle."), form,
    h("div", { class: "table-wrap" }, h("table", {}, h("thead", {}, h("tr", {}, ["Data", "Cliente", "Titolo", "Origine", ""].map((x) => h("th", {}, x)))), h("tbody", {}, rows.map((r) => h("tr", {}, h("td", {}, date(r.granted_at)), h("td", {}, profiles.find((p) => p.id === r.customer_id)?.full_name || r.customer_id.slice(0, 8)), h("td", {}, "#" + r.issue + " " + (orig.find((o) => o.issue === r.issue)?.title || "")), h("td", {}, r.source), h("td", {}, h("button", { class: "btn sm ghost", onclick: async () => { if (confirm("Revocare l'accesso?")) { await db.remove("library_access", "id=" + eq(r.id)); render(); } } }, "Revoca")))))))];
}

// ---------------- CONTENUTI ----------------
async function content() {
  const rows = await safe(db.select("site_settings", "select=key,value,updated_at"), null);
  if (!rows) return needsMigration();
  const get = (k, d) => rows.find((r) => r.key === k)?.value ?? d;
  const home = get("home", {}), pay = get("payments", { enabled: false });
  const faq = get("faq", []);
  const homeF = [{ key: "hero_sub_it", label: "Home · sottotitolo hero (IT)", type: "textarea", full: true }, { key: "hero_sub_en", label: "Home · sottotitolo hero (EN)", type: "textarea", full: true }];
  const payF = [{ key: "notice_it", label: "Avviso pagamento (IT)", type: "textarea", full: true }, { key: "notice_en", label: "Avviso pagamento (EN)", type: "textarea", full: true }];
  const up = (key, base) => (v) => db.upsert("site_settings", { key, value: { ...base, ...v }, updated_by: auth.user.id }, "key");
  return [
    h("section", { class: "panel", style: "margin-bottom:16px" }, h("h3", {}, "Homepage"), h("p", { class: "small muted" }, home.hero_sub_it || "Testo predefinito"), h("button", { class: "btn sm", onclick: () => editor("Testi homepage", homeF, home, up("home", home)) }, "Modifica")),
    h("section", { class: "panel", style: "margin-bottom:16px" }, h("h3", {}, "FAQ"), h("p", { class: "small muted" }, faq.length ? faq.length + " domande personalizzate" : "Il sito usa le 9 FAQ predefinite."), h("button", { class: "btn sm", onclick: () => editor("FAQ (JSON)", [{ key: "faq", label: "Domande", type: "json", full: true, help: '[{"q_it":"…","q_en":"…","a_it":"…","a_en":"…"}] — lista vuota = FAQ predefinite' }], { faq }, (v) => { if (!Array.isArray(v.faq)) throw new Error("Deve essere una lista"); return db.upsert("site_settings", { key: "faq", value: v.faq, updated_by: auth.user.id }, "key"); }) }, "Modifica")),
    h("section", { class: "panel", style: "margin-bottom:16px" }, h("h3", {}, "Pagina aziende (formati e prezzi)"), h("p", { class: "small muted" }, (get("b2b", {}).formats || []).length ? (get("b2b", {}).formats.length + " formati personalizzati") : "Il sito usa i 3 formati predefiniti, con prezzo “Su preventivo”."),
      h("button", { class: "btn sm", onclick: () => editor("Formati per le aziende (JSON)", [{ key: "formats", label: "Formati", type: "json", full: true, help: '[{"name_it":"Albo 8–12 pagine","name_en":"…","text_it":"…","text_en":"…","items_it":["…"],"items_en":["…"],"price_it":"da 1.200 €","price_en":"from €1,200","featured":true}] — lista vuota = formati predefiniti' }], { formats: get("b2b", {}).formats || [] }, (v) => { if (!Array.isArray(v.formats)) throw new Error("Deve essere una lista"); return db.upsert("site_settings", { key: "b2b", value: { formats: v.formats }, updated_by: auth.user.id }, "key"); }) }, "Modifica"), " ", h("a", { class: "btn sm ghost", href: "aziende.html", target: "_blank", rel: "noopener" }, "Vedi pagina")),
    h("section", { class: "panel" }, h("h3", {}, "Pagamenti"), h("p", { class: "small" }, "Stato: ", h("span", { class: "tag warn" }, "pagamento online non attivo"), " — vedi docs/SETUP.md, sezione Pagamenti."), h("button", { class: "btn sm", onclick: () => editor("Avviso pagamenti", payF, pay, up("payments", pay)) }, "Modifica avviso")),
    h("p", { class: "small muted", style: "margin-top:16px" }, "Prezzi: sezione “Prezzi e prodotti”. Titoli e copertine: “Originals e copertine”. Stili: “Stili”."),
  ];
}

// ---------------- ASSET ----------------
async function assets() {
  const rows = await safe(db.select("studio_assets", "select=*&order=created_at.desc&limit=500"), null);
  if (!rows) return needsMigration();
  return [h("p", { class: "notice info" }, "La libreria completa (con anteprime, categorie e invio a Creative Studio) è in Studio Folio → Visual Asset Library."), h("a", { class: "btn", href: "folio.html#assets" }, "Apri la Visual Asset Library"),
    h("p", { class: "small muted", style: "margin-top:10px" }, rows.length + " asset registrati nel database.")];
}

// ---------------- PROGETTI ----------------
async function projects() {
  const rows = await safe(db.select("studio_projects", "select=id,title,kind,status,order_id,version,updated_at,archived&order=updated_at.desc&limit=300"), null);
  if (!rows) return needsMigration();
  return [h("div", { class: "toolbar" }, h("a", { class: "btn sm ink", href: "folio.html#new" }, "+ Nuovo progetto in Folio")),
    h("div", { class: "table-wrap" }, h("table", {}, h("thead", {}, h("tr", {}, ["Progetto", "Tipo", "Stato", "Versione", "Aggiornato", ""].map((x) => h("th", {}, x)))), h("tbody", {}, rows.map((r) => h("tr", {}, h("td", {}, r.title, r.archived ? " (archiviato)" : ""), h("td", {}, r.kind), h("td", {}, r.status), h("td", {}, "v" + r.version), h("td", {}, date(r.updated_at)), h("td", {}, h("a", { class: "btn sm", href: "folio.html#project=" + r.id }, "Apri")))))))];
}

// ---------------- AI ----------------
async function ai() {
  const rows = await safe(db.select("ai_requests", "select=*&order=created_at.desc&limit=300"), null);
  if (!rows) return needsMigration();
  const tin = rows.reduce((a, r) => a + (r.input_tokens || 0), 0), tout = rows.reduce((a, r) => a + (r.output_tokens || 0), 0);
  return [h("div", { class: "kpis" }, kpi("Richieste AI", rows.length), kpi("Token input", tin.toLocaleString("it-IT")), kpi("Token output", tout.toLocaleString("it-IT"))),
    h("p", { class: "small muted" }, "Costi effettivi: console del fornitore AI. La funzione ai-director richiede il secret ANTHROPIC_API_KEY su Supabase."),
    h("div", { class: "table-wrap" }, h("table", {}, h("thead", {}, h("tr", {}, ["Data", "Compito", "Modello", "In", "Out"].map((x) => h("th", {}, x)))), h("tbody", {}, rows.map((r) => h("tr", {}, h("td", {}, date(r.created_at)), h("td", {}, r.task), h("td", {}, r.model), h("td", {}, r.input_tokens), h("td", {}, r.output_tokens))))))];
}

// ---------------- IMPOSTAZIONI ----------------
async function settings() {
  const checks = await Promise.all([["site_settings", "Impostazioni"], ["originals", "Originals"], ["styles", "Stili"], ["shop_orders", "Shop"], ["library_access", "Biblioteca"], ["contact_messages", "Contatti"], ["notifications", "Notifiche"], ["studio_projects", "Progetti Folio"], ["studio_assets", "Asset"], ["studio_pages", "Tavole Creative Studio"], ["ai_requests", "Registro AI"]].map(async ([t, l]) => { try { await db.select(t, "select=*&limit=1"); return [l, true]; } catch (e) { return [l, !missingTable(e) ? "errore: " + e.message : false]; } }));
  let fn = "non verificata";
  try { const r = await fetch(new URL("functions/v1/ai-director", (await import("./config.js")).SUPABASE_URL + "/").href, { method: "OPTIONS" }); fn = r.ok ? "raggiungibile" : "non distribuita (HTTP " + r.status + ")"; } catch { fn = "non raggiungibile"; }
  return [h("h3", {}, "Stato dell'installazione"), h("div", { class: "table-wrap" }, h("table", {}, h("tbody", {}, checks.map(([l, ok]) => h("tr", {}, h("td", {}, l), h("td", {}, ok === true ? h("span", { class: "tag ok" }, "attivo") : h("span", { class: "tag err" }, ok || "manca migrazione")))), h("tr", {}, h("td", {}, "Funzione AI Director"), h("td", {}, fn))))),
    h("p", { class: "small muted", style: "margin-top:14px" }, "Guida completa di configurazione: docs/SETUP.md nel repository. Account staff: Supabase → Authentication; ruolo admin tramite la funzione strumstrip_is_admin() esistente."),
    h("h3", { style: "margin-top:24px" }, "Moduli esistenti (preservati)"),
    h("div", { class: "row" }, [["admin-cloud.html", "Admin Cloud v15"], ["production-cloud.html", "Produzione e consegne"], ["creative-cloud.html", "Creative Lab"], ["studio-one.html", "Folio Studio One"], ["studio-hub.html", "Control Center"]].map(([href, l]) => h("a", { class: "btn sm ghost", href }, l)))];
}

// ---------------- avvio ----------------
requireStaff({ onReady: (u) => { $("#who").textContent = u.email; render(); } });
