// Strumstrip — Studio Folio v21
// Ambiente di produzione: progetti, commesse, sceneggiatura, storyboard, Character Bible, ambientazioni,
// identità visiva, continuità, reference board, asset library, Creative Lab, Comic Layout, lettering,
// AI Copilot, controllo qualità, esportazione e versioni. Ogni sezione modifica project.data e viene salvata.
import { $, $$, h, toast, date, money } from "./site.js";
import { auth, db, storage, eq, invoke, missingTable } from "./sb.js";
import { requireStaff } from "./staff.js";
import * as S from "./studio-data.js";

// ---------------------------------------------------------------- stato
let project = null;          // progetto aperto (con data)
let section = "dashboard";
let assets = [];
let saveTimer = null, saving = false, dirty = false;
const SHOTS = ["Campo lunghissimo", "Campo lungo", "Campo medio", "Piano americano", "Mezza figura", "Primo piano", "Primissimo piano", "Dettaglio", "Plongée (dall'alto)", "Contre-plongée (dal basso)", "Soggettiva", "Over the shoulder", "Panoramica"];
const DLG_TYPES = [["balloon", "Balloon"], ["pensiero", "Pensiero"], ["urlo", "Urlo"], ["sussurro", "Sussurro"], ["didascalia", "Didascalia"], ["onomatopea", "Onomatopea"]];
const STATUSES = [["concept", "Concept"], ["script", "Sceneggiatura"], ["storyboard", "Storyboard"], ["illustration", "Illustrazione"], ["lettering", "Lettering"], ["review", "Revisione"], ["delivered", "Consegnato"]];
const SECTIONS = [
  ["dashboard", "🗂", "Progetti", "#f6e7c8"], ["orders", "📇", "Commesse", "#f6e7c8"], ["assets", "🖼", "Asset Library", "#e4eef4"],
  ["|"],
  ["brief", "📋", "Brief", "#fde9a8"], ["script", "✍️", "Sceneggiatura", "#fde9a8"], ["storyboard", "🎞", "Storyboard", "#fde9a8"],
  ["bible", "🧑‍🎨", "Character Bible", "#f9d7d3"], ["locations", "🏙", "Ambientazioni", "#f9d7d3"], ["identity", "🎨", "Identità visiva", "#f9d7d3"], ["continuity", "🔗", "Continuità e vincoli", "#f9d7d3"],
  ["references", "📌", "Reference Board", "#d9ecdf"], ["lab", "🧪", "Creative Lab", "#d9ecdf"], ["layout", "📐", "Comic Layout", "#d9ecdf"], ["lettering", "💬", "Lettering", "#d9ecdf"],
  ["copilot", "🤖", "AI Copilot", "#dcd6f0"], ["qc", "✅", "Controllo qualità", "#dcd6f0"], ["export", "📦", "Esporta e consegna", "#dcd6f0"], ["versions", "🕓", "Versioni", "#dcd6f0"],
  ["|"], ["classic", "🗄", "Moduli classici", "#eee"],
];
const PROJECT_SECTIONS = new Set(["brief", "script", "storyboard", "bible", "locations", "identity", "continuity", "references", "lab", "layout", "lettering", "copilot", "qc", "export", "versions"]);
const D = () => project.data;

// ---------------------------------------------------------------- salvataggio
function setState(text, cls = "") { const el = $("#save-state"); el.textContent = text; el.className = "save-state " + cls; }
function changed() {
  if (!project) return;
  dirty = true; setState("Modifiche non salvate…", "dirty");
  try { localStorage.setItem("folio.backup." + project.id, JSON.stringify({ at: Date.now(), data: project.data, title: project.title })); } catch {}
  clearTimeout(saveTimer); saveTimer = setTimeout(save, 1400);
}
async function save() {
  if (!project || saving || !dirty) return;
  saving = true; dirty = false; setState("Salvataggio…");
  try {
    const r = await S.saveProject(project, ["data", "title", "status"]);
    if (r?.version) project.version = r.version;
    setState("Salvato · v" + project.version + " · " + new Date().toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit" }));
  } catch (e) { dirty = true; setState("Errore di salvataggio: " + e.message, "err"); clearTimeout(saveTimer); saveTimer = setTimeout(save, 8000); }
  finally { saving = false; if (dirty) { clearTimeout(saveTimer); saveTimer = setTimeout(save, 1400); } }
}
addEventListener("beforeunload", (e) => { if (dirty) { save(); e.preventDefault(); e.returnValue = ""; } });
addEventListener("keydown", (e) => { if ((e.ctrlKey || e.metaKey) && e.key === "s") { e.preventDefault(); clearTimeout(saveTimer); save(); } });

// ---------------------------------------------------------------- helper UI
const uid = S.newId;
function input(obj, key, attrs = {}) {
  const el = h(attrs.area ? "textarea" : "input", { ...attrs, area: null });
  el.value = obj[key] ?? "";
  el.addEventListener("input", () => { obj[key] = attrs.type === "number" ? Number(el.value) : el.value; changed(); attrs.onchange?.(el.value); });
  return el;
}
function select(obj, key, options, attrs = {}) {
  const el = h("select", attrs, options.map((o) => h("option", { value: Array.isArray(o) ? o[0] : o }, Array.isArray(o) ? o[1] : o)));
  el.value = obj[key] ?? (Array.isArray(options[0]) ? options[0][0] : options[0]);
  el.onchange = () => { obj[key] = el.value; changed(); attrs.onpick?.(el.value); };
  return el;
}
const fieldL = (label, el, full) => h("div", { class: full ? "full" : "" }, h("label", {}, label), el);
const btn = (label, onclick, cls = "icon-btn", title) => h("button", { type: "button", class: cls, onclick, title: title || false, "aria-label": title || false }, label);
function move(arr, i, d) { const j = i + d; if (j < 0 || j >= arr.length) return false; [arr[i], arr[j]] = [arr[j], arr[i]]; return true; }
const clone = (x) => JSON.parse(JSON.stringify(x));
function reIds(x) { if (Array.isArray(x)) return x.map(reIds); if (x && typeof x === "object") { const o = {}; for (const [k, v] of Object.entries(x)) o[k] = k === "id" ? uid() : reIds(v); return o; } return x; }
const words = (s) => (String(s || "").trim().match(/\S+/g) || []).length;
function download(name, content, type = "text/plain;charset=utf-8") {
  const u = URL.createObjectURL(content instanceof Blob ? content : new Blob([content], { type }));
  const a = h("a", { href: u, download: name }); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 3000);
}
function imgOf(ref, attrs = {}) { const i = h("img", { alt: attrs.alt || "", loading: "lazy", ...attrs }); if (ref) S.setImg(i, ref); return i; }
function confirmDel(what) { return confirm(`Eliminare ${what}? L'operazione si può annullare ripristinando una versione precedente.`); }

// ---------------------------------------------------------------- selettore immagini (asset library + upload)
function pickImage({ title = "Scegli un'immagine", category = "reference" } = {}) {
  return new Promise((resolve) => {
    const dlg = h("dialog", { class: "editor-dialog" });
    let filter = "", q = "";
    const grid = h("div", { class: "asset-grid", style: "max-height:56vh;overflow:auto" });
    const draw = () => grid.replaceChildren(...assets.filter((a) => (!filter || a.category === filter) && (!q || (a.name + " " + (a.tags || []).join(" ")).toLowerCase().includes(q))).map((a) => {
      const b = h("button", { type: "button", class: "asset", style: "cursor:pointer;padding:0;text-align:left" }, imgOf(a.ref), h("div", { class: "a-body" }, h("strong", {}, a.name), a.category));
      b.onclick = () => { done({ ...a.ref, asset_id: a.id, name: a.name }); };
      return b;
    }));
    const file = h("input", { type: "file", accept: "image/*", hidden: true });
    file.onchange = async () => { const f = file.files[0]; if (!f) return; try { toast("Caricamento…"); const a = await S.uploadAsset(f, { category, project_id: project?.id || null }); assets.unshift(a); done({ ...a.ref, asset_id: a.id, name: a.name }); } catch (e) { toast(e.message, "err"); } };
    const cats = [...new Set(assets.map((a) => a.category))].sort();
    const sel = h("select", { style: "width:auto" }, h("option", { value: "" }, "Tutte le categorie"), cats.map((c) => h("option", { value: c }, c)));
    sel.onchange = () => { filter = sel.value; draw(); };
    const srch = h("input", { type: "search", placeholder: "Cerca…", style: "width:auto" }); srch.oninput = () => { q = srch.value.toLowerCase(); draw(); };
    function done(v) { resolve(v); dlg.close(); }
    dlg.append(h("form", { method: "dialog", style: "padding:22px" }, h("h2", { style: "font-size:24px" }, title),
      h("div", { class: "toolbar" }, h("label", { class: "btn sm ink", style: "margin:0" }, "⬆ Carica nuova immagine", file), sel, srch),
      grid, h("div", { class: "foot" }, h("button", { class: "btn ghost", value: "cancel" }, "Annulla"))));
    dlg.addEventListener("close", () => { resolve(null); dlg.remove(); });
    document.body.append(dlg); draw(); dlg.showModal();
  });
}
function viewImage(ref, caption = "") {
  const dlg = h("dialog", {}, h("button", { class: "btn sm dialog-close", type: "button", onclick: () => dlg.close() }, "Chiudi ×"), imgOf(ref, { style: "max-height:86dvh;width:auto;margin:auto" }), caption ? h("p", { class: "small", style: "padding:8px 16px;margin:0" }, caption) : null);
  dlg.addEventListener("close", () => dlg.remove()); document.body.append(dlg); dlg.showModal();
}

// ---------------------------------------------------------------- navigazione
function parseHash() {
  const p = new URLSearchParams(location.hash.slice(1));
  return { project: p.get("project"), s: p.get("s") || (p.get("project") ? "brief" : [...p.keys()][0] || "dashboard") };
}
async function route() {
  const { project: pid, s } = parseHash();
  if (s === "new") { section = "dashboard"; await render(); newProjectDialog(); return; }
  if (pid && (!project || project.id !== pid)) { await openProject(pid, s); return; }
  if (!pid && project) { await save(); project = null; }
  section = PROJECT_SECTIONS.has(s) && !project ? "dashboard" : s;
  await render();
}
function go(s) {
  const params = new URLSearchParams();
  if (project) { params.set("project", project.id); params.set("s", s); }
  else if (s !== "dashboard") params.set(s, "");
  const hash = params.toString().replace(/=$/, "");
  if (location.hash.slice(1) === hash) route(); else location.hash = hash;
}
addEventListener("hashchange", route);

async function openProject(id, s = "brief") {
  if (project && dirty) await save();
  setState("Apertura…");
  const p = await S.getProject(id);
  if (!p) { toast("Progetto non trovato", "err"); location.hash = ""; return; }
  p.data = { ...S.emptyData(), ...(p.data || {}) };
  // recupero di sicurezza: bozza locale più recente del salvataggio remoto
  try { const b = JSON.parse(localStorage.getItem("folio.backup." + id) || "null"); if (b && b.at > Date.parse(p.updated_at) + 5000 && JSON.stringify(b.data) !== JSON.stringify(p.data) && confirm("Esiste una bozza locale più recente non salvata. Recuperarla?")) { p.data = b.data; project = p; changed(); } } catch {}
  project = p; dirty = dirty && project === p;
  section = VIEWS[s] ? s : "brief";
  setState("Aperto · v" + (p.version || 1));
  await render();
}

function renderTabs() {
  $("#tabs").replaceChildren(...SECTIONS.map(([id, ico, label, color]) => {
    if (id === "|") return h("span", { class: "sep" });
    if (PROJECT_SECTIONS.has(id) && !project) return null;
    return h("button", { type: "button", role: "tab", "aria-selected": String(section === id), style: `--tab:${color}`, onclick: () => go(id) }, h("span", { class: "ico", "aria-hidden": "true" }, ico), label);
  }).filter(Boolean));
  const sw = $("#proj-switch");
  sw.replaceChildren();
  if (project) {
    const title = h("input", { value: project.title, "aria-label": "Titolo progetto", style: "width:auto;max-width:300px;font-weight:700;padding:7px 10px" });
    title.oninput = () => { project.title = title.value || "Senza titolo"; changed(); };
    const st = h("select", { "aria-label": "Stato progetto", style: "width:auto" }, STATUSES.map(([v, l]) => h("option", { value: v }, l)));
    st.value = project.status || "concept"; st.onchange = () => { project.status = st.value; changed(); };
    sw.append(title, st, btn("🤖 Copilot", toggleDock, "btn sm", "Mostra/nascondi AI Copilot"), btn("Chiudi progetto", async () => { await save(); location.hash = ""; }, "btn sm ghost"));
  }
}

async function render() {
  renderTabs();
  const view = $("#view");
  view.replaceChildren(h("div", { class: "skeleton", style: "height:200px" }));
  try {
    const fn = VIEWS[section] || VIEWS.dashboard;
    const out = await fn();
    view.replaceChildren(...[out].flat().filter(Boolean));
  } catch (e) { console.error(e); view.replaceChildren(h("div", { class: "notice err" }, "Errore: " + e.message), btn("Riprova", render, "btn sm")); }
}
const head = (title, sub, ...actions) => h("div", { class: "sec-head" }, h("div", {}, h("h2", {}, title), sub ? h("p", { class: "muted" }, sub) : null), h("div", { class: "row" }, actions));

// ================================================================ DASHBOARD
const VIEWS = {};
VIEWS.dashboard = async () => {
  const list = await S.listProjects();
  const active = list.filter((p) => !p.archived), archived = list.filter((p) => p.archived);
  const card = (p) => {
    const cov = h("div", { class: "pc-cover" }, h("span", { class: "tag sun" }, STATUSES.find((s) => s[0] === p.status)?.[1] || p.status));
    if (p.cover) { try { S.refUrl(JSON.parse(p.cover)).then((u) => u && (cov.style.backgroundImage = `url("${u}")`)); } catch {} }
    else cov.style.backgroundImage = `url("assets/styles/${({ "Cinematic 3D": "cinematic-3d", "European Comic": "european-comic", "American Comic": "american-comic", "Manga & Anime": "manga-anime", Watercolor: "watercolor", Caricature: "caricature", "Graphic Novel": "graphic-novel", "Vintage Pop": "vintage-pop" })[p.style] || "european-comic"}.webp")`;
    const c = h("article", { class: "proj-card", tabindex: 0, role: "button", "aria-label": "Apri " + p.title },
      cov, h("div", { class: "pc-body" }, h("h3", {}, p.title), h("span", { class: "small muted" }, `${({ custom: "Commessa cliente", original: "Strumstrip Original", internal: "Interno" })[p.kind] || p.kind} · v${p.version || 1} · ${date(p.updated_at)}`),
        h("div", { class: "mini-actions", style: "margin-top:6px" },
          btn("Apri", (e) => { e.stopPropagation(); location.hash = "project=" + p.id; }),
          btn("Duplica", async (e) => { e.stopPropagation(); const full = await S.getProject(p.id); const n = await S.createProject({ title: p.title + " (copia)", kind: full.kind, data: reIds(full.data) }); toast("Duplicato", "ok"); location.hash = "project=" + n.id; }),
          btn(p.archived ? "Ripristina" : "Archivia", async (e) => { e.stopPropagation(); await S.setProjectFields(p.id, { archived: !p.archived }); render(); }),
          p.archived ? btn("Elimina", async (e) => { e.stopPropagation(); if (confirm(`Eliminare definitivamente "${p.title}" e le sue versioni?`)) { await S.deleteProject(p.id); render(); } }, "icon-btn danger") : null)));
    c.onclick = () => { location.hash = "project=" + p.id; };
    c.onkeydown = (e) => { if (e.key === "Enter") c.click(); };
    return c;
  };
  return [head("Progetti", "La scrivania di Strumstrip: ogni progetto contiene storia, personaggi, tavole e consegna.", btn("+ Nuovo progetto", newProjectDialog, "btn ink"), btn("⬆ Importa JSON", importProject, "btn ghost")),
    h("div", { class: "proj-grid" }, h("button", { type: "button", class: "proj-card new", onclick: newProjectDialog }, "+ Nuovo progetto"), active.map(card)),
    archived.length ? h("details", { style: "margin-top:26px" }, h("summary", { style: "font-weight:700;cursor:pointer" }, `Archiviati (${archived.length})`), h("div", { class: "proj-grid", style: "margin-top:14px" }, archived.map(card))) : null,
    S.mode === "local" ? h("p", { class: "notice", style: "margin-top:20px" }, "Modalità locale: i progetti sono salvati in questo browser. Esportali da “Esporta e consegna” per backup o per trasferirli nel cloud dopo la migrazione.") : null];
};

function newProjectDialog() {
  const dlg = h("dialog", { class: "editor-dialog" });
  const f = h("form", { style: "padding:24px" }, h("h2", { style: "font-size:26px" }, "Nuovo progetto"),
    h("label", { for: "np-t" }, "Titolo"), h("input", { id: "np-t", required: true, maxlength: 200, placeholder: "Es. La nostra estate a Napoli" }),
    h("label", { for: "np-k" }, "Tipo"), h("select", { id: "np-k" }, h("option", { value: "custom" }, "Commessa cliente"), h("option", { value: "original" }, "Strumstrip Original"), h("option", { value: "internal" }, "Interno / sperimentale")),
    h("label", { for: "np-tpl" }, "Modello di partenza"), h("select", { id: "np-tpl" }, h("option", { value: "10" }, "Fumetto 10 pagine (STORY)"), h("option", { value: "4" }, "Mini storia 4 pagine"), h("option", { value: "1" }, "Vignetta singola"), h("option", { value: "20" }, "Edizione 20 pagine"), h("option", { value: "0" }, "Vuoto")),
    h("p", { class: "small muted" }, "Il modello crea le pagine della sceneggiatura con 4 vignette ciascuna (1 per la vignetta singola)."),
    h("div", { class: "foot" }, h("button", { type: "button", class: "btn ghost", onclick: () => dlg.close() }, "Annulla"), h("button", { class: "btn ink" }, "Crea")));
  f.onsubmit = async (e) => {
    e.preventDefault();
    const n = Number($("#np-tpl", dlg).value), data = S.emptyData();
    data.brief.target_pages = n || 10;
    data.script.pages = Array.from({ length: n }, (_, i) => ({ id: uid(), title: "Pagina " + (i + 1), notes: "", panels: Array.from({ length: n === 1 ? 1 : 4 }, () => ({ id: uid(), shot: "Campo medio", action: "", dialogues: [], notes: "", image: null, composition: "" })) }));
    try { const p = await S.createProject({ title: $("#np-t", dlg).value.trim() || "Nuovo progetto", kind: $("#np-k", dlg).value, data }); dlg.close(); location.hash = "project=" + p.id; }
    catch (err) { toast(err.message, "err"); }
  };
  dlg.append(f); dlg.addEventListener("close", () => dlg.remove()); document.body.append(dlg); dlg.showModal();
}
function importProject() {
  const i = h("input", { type: "file", accept: "application/json" });
  i.onchange = async () => {
    try {
      const j = JSON.parse(await i.files[0].text());
      if (j.format !== "strumstrip-folio-project" || !j.data) throw new Error("File non riconosciuto (atteso export di Studio Folio)");
      const p = await S.createProject({ title: (j.title || "Progetto importato") + " (importato)", kind: j.kind || "internal", data: j.data, status: j.status || "concept" });
      toast("Progetto importato", "ok"); location.hash = "project=" + p.id;
    } catch (e) { toast(e.message, "err"); }
  };
  i.click();
}

// ================================================================ COMMESSE
VIEWS.orders = async () => {
  if (S.mode === "local") return [head("Commesse", "Gli ordini dei clienti arrivano dal database Supabase."), h("p", { class: "notice" }, "In modalità locale le commesse non sono disponibili. Accedi con un account staff per vedere ordini e preventivi.")];
  const [orders, quotes, projects] = await Promise.all([db.select("orders", "select=id,customer_id,title,package,pages,completed_pages,price,status,delivery_date,project_brief,source_quote_id,created_at&order=created_at.desc&limit=200"), db.select("quotes", "select=id,title,status,price,created_at&status=eq.pending&order=created_at.desc&limit=50"), S.listProjects()]);
  const rows = orders.map((o) => {
    const p = projects.find((x) => x.order_id === o.id);
    return h("tr", {}, h("td", {}, h("strong", {}, o.title), h("div", { class: "small muted" }, `${o.package} · ${o.pages} pag. · ${money(o.price)}`)), h("td", {}, o.status), h("td", {}, `${o.completed_pages || 0}/${o.pages}`), h("td", {}, o.delivery_date ? date(o.delivery_date) : "—"),
      h("td", {}, p ? btn("Apri progetto", () => { location.hash = "project=" + p.id; }, "btn sm") : btn("Crea progetto", async () => {
        const b = o.project_brief || {}, data = S.emptyData();
        Object.assign(data.brief, { synopsis: b["Storia e dialoghi"] || "", genre: b["Genere"] || "", style: b["Stile"] || "", setting: b["Ambientazione"] || "", tone: b["Tono"] || "", target_pages: o.pages, characters_text: b["Descrizione personaggi"] || "", photos: [] });
        if (o.source_quote_id) { try { data.brief.photos = (await db.select("project_references", "select=file_path&quote_id=" + eq(o.source_quote_id))).map((x) => x.file_path); } catch {} }
        data.client = { order_id: o.id, customer_id: o.customer_id, package: o.package, pages: o.pages, title: o.title };
        data.script.pages = Array.from({ length: o.pages }, (_, i) => ({ id: uid(), title: "Pagina " + (i + 1), notes: "", panels: Array.from({ length: 4 }, () => ({ id: uid(), shot: "Campo medio", action: "", dialogues: [], notes: "", image: null, composition: "" })) }));
        const np = await S.createProject({ title: o.title, kind: "custom", order_id: o.id, data });
        location.hash = "project=" + np.id;
      }, "btn sm ink")));
  });
  return [head("Commesse", "Ordini dei clienti collegati ai progetti di produzione.", h("a", { class: "btn sm ghost", href: "admin.html#orders" }, "Gestione ordini (Admin)")),
    quotes.length ? h("p", { class: "notice" }, `${quotes.length} preventivi in attesa di valutazione. `, h("a", { href: "admin.html#quotes" }, "Valutali nell'Admin")) : null,
    h("div", { class: "table-wrap", style: "margin-top:14px" }, h("table", {}, h("thead", {}, h("tr", {}, ["Ordine", "Stato", "Tavole", "Consegna", ""].map((x) => h("th", {}, x)))), h("tbody", {}, rows.length ? rows : h("tr", {}, h("td", { colspan: 5 }, "Nessun ordine.")))))];
};

// ================================================================ BRIEF
VIEWS.brief = async () => {
  const b = D().brief, c = D().client || {};
  const photos = h("div", { class: "thumbs-row" });
  (b.photos || []).forEach((p) => S.refUrl({ bucket: "strumstrip-references", path: p }).then((u) => photos.append(h("a", { href: u, target: "_blank", rel: "noopener" }, h("img", { src: u, alt: "Foto cliente" })))).catch(() => photos.append(h("span", { class: "small muted" }, "Foto non accessibile: " + p.split("/").pop()))));
  return [head("Brief del progetto", "La base condivisa da tutte le sezioni e dall'AI Copilot."),
    c.order_id ? h("div", { class: "notice info", style: "margin-bottom:16px" }, `Commessa cliente · ordine ${String(c.order_id).slice(0, 8)} · ${c.package || ""} · ${c.pages || "?"} pagine `, h("a", { href: "admin.html#orders" }, "apri nell'Admin")) : null,
    h("div", { class: "form-grid" },
      fieldL("Logline (una frase)", input(b, "logline", { maxlength: 300 }), true),
      fieldL("Genere", input(b, "genre")), fieldL("Stile grafico", input(b, "style")),
      fieldL("Ambientazione", input(b, "setting")), fieldL("Tono", input(b, "tone")),
      fieldL("Pagine previste", input(b, "target_pages", { type: "number", min: 1, max: 200 })), fieldL("Pubblico / destinatario", input(b, "audience")),
      fieldL("Sinossi e storia", input(b, "synopsis", { area: true, style: "min-height:220px" }), true),
      fieldL("Personaggi (testo del cliente)", input(b, "characters_text", { area: true }), true),
      fieldL("Note di produzione", input(b, "notes", { area: true }), true)),
    b.photos?.length ? h("div", {}, h("h3", { style: "margin-top:18px" }, "Foto di riferimento del cliente"), photos, h("p", { class: "small muted" }, "Dati personali: usarle solo per questo progetto, non inserirle in servizi esterni senza consenso.")) : null];
};

// ================================================================ SCENEGGIATURA
function charOptions() { return [["", "— personaggio —"], ...D().characters.map((c) => [c.name, c.name || "Senza nome"]), ["Narratore", "Narratore"]]; }
function newPanel() { return { id: uid(), shot: "Campo medio", action: "", dialogues: [], notes: "", image: null, composition: "" }; }
function panelThumb(panel, onDone) {
  const t = h("button", { type: "button", class: "panel-thumb", title: "Scegli o sostituisci l'immagine della vignetta" }, panel.image ? imgOf(panel.image) : "＋ immagine");
  t.onclick = async () => { const r = await pickImage({ title: "Immagine della vignetta", category: "vignetta" }); if (r) { panel.image = r; changed(); onDone ? onDone() : t.replaceChildren(imgOf(r)); } };
  return t;
}
VIEWS.script = async () => {
  const pages = D().script.pages;
  const wrap = h("div", {});
  const draw = () => wrap.replaceChildren(...pages.map((pg, pi) => {
    const panels = h("div", {}, pg.panels.map((pn, ni) => {
      const dl = h("div", {}, (pn.dialogues || []).map((d, di) => {
        const w = words(d.text);
        const txt = input(d, "text", { placeholder: "Testo", "data-k": "text", maxlength: 600, onchange: () => { warn.textContent = words(d.text) > 25 ? "⚠ " + words(d.text) + " parole" : ""; } });
        const warn = h("span", { class: "small", style: "color:var(--warn)" }, w > 25 ? "⚠ " + w + " parole" : "");
        return h("div", { class: "dlg-line" }, select(d, "character", charOptions()), select(d, "type", DLG_TYPES), txt, h("div", { class: "row", style: "gap:4px" }, warn, btn("✕", () => { pn.dialogues.splice(di, 1); changed(); draw(); }, "icon-btn danger", "Elimina battuta")));
      }));
      return h("div", { class: "panel-row" },
        panelThumb(pn),
        h("div", {},
          h("div", { class: "row spread" }, h("strong", {}, `Vignetta ${ni + 1}`), h("div", { class: "mini-actions" },
            btn("↑", () => { if (move(pg.panels, ni, -1)) { changed(); draw(); } }, "icon-btn", "Sposta su"), btn("↓", () => { if (move(pg.panels, ni, 1)) { changed(); draw(); } }, "icon-btn", "Sposta giù"),
            btn("Duplica", () => { pg.panels.splice(ni + 1, 0, reIds(clone(pn))); changed(); draw(); }), btn("Elimina", () => { if (confirmDel("la vignetta")) { pg.panels.splice(ni, 1); changed(); draw(); } }, "icon-btn danger"))),
          h("div", { class: "form-grid" }, fieldL("Inquadratura", select(pn, "shot", SHOTS)), fieldL("Composizione", input(pn, "composition", { placeholder: "Es. personaggio a sinistra, spazio balloon in alto" })),
            fieldL("Azione / descrizione della scena", input(pn, "action", { area: true, style: "min-height:70px" }), true)),
          h("div", { style: "margin-top:6px" }, h("strong", { class: "small" }, "Dialoghi, didascalie e onomatopee"), dl, btn("+ battuta", () => { (pn.dialogues ||= []).push({ id: uid(), character: "", type: "balloon", text: "" }); changed(); draw(); }, "icon-btn")),
          fieldL("Note per il disegnatore", input(pn, "notes", { area: true, style: "min-height:50px" }))));
    }));
    return h("section", { class: "page-block" },
      h("header", {}, h("span", { class: "tag ink" }, "P. " + (pi + 1)), input(pg, "title", { "aria-label": "Titolo pagina" }),
        h("div", { class: "mini-actions" }, btn("↑", () => { if (move(pages, pi, -1)) { changed(); draw(); } }, "icon-btn", "Pagina su"), btn("↓", () => { if (move(pages, pi, 1)) { changed(); draw(); } }, "icon-btn", "Pagina giù"),
          btn("+ vignetta", () => { pg.panels.push(newPanel()); changed(); draw(); }), btn("Duplica pagina", () => { pages.splice(pi + 1, 0, { ...reIds(clone(pg)), title: pg.title + " (copia)", studio_page_id: null }); changed(); draw(); }),
          btn("Elimina", () => { if (confirmDel("la pagina " + (pi + 1))) { pages.splice(pi, 1); changed(); draw(); } }, "icon-btn danger"))),
      h("div", { style: "padding:0 14px" }, fieldL("Note di pagina (ritmo, cliffhanger, layout)", input(pg, "notes", { area: true, style: "min-height:50px" }))),
      panels);
  }));
  draw();
  const total = () => pages.reduce((a, p) => a + p.panels.length, 0);
  return [head("Sceneggiatura", `${pages.length} pagine · ${total()} vignette · obiettivo ${D().brief.target_pages || "?"} pagine`,
    btn("+ Pagina", () => { pages.push({ id: uid(), title: "Pagina " + (pages.length + 1), notes: "", panels: [newPanel()] }); changed(); draw(); }, "btn sm ink"),
    btn("Esporta testo", () => download(project.title + " - sceneggiatura.txt", scriptText()), "btn sm ghost")), wrap];
};
function scriptText() {
  return `${project.title.toUpperCase()}\n${D().brief.logline || ""}\n\n` + D().script.pages.map((pg, pi) => `=== PAGINA ${pi + 1} — ${pg.title} ===\n${pg.notes ? pg.notes + "\n" : ""}` + pg.panels.map((pn, ni) =>
    `\n[Vignetta ${ni + 1}] ${pn.shot}${pn.composition ? " · " + pn.composition : ""}\n${pn.action}\n` + (pn.dialogues || []).map((d) => `  ${d.type === "didascalia" ? "DIDASCALIA" : d.type === "onomatopea" ? "SFX" : (d.character || "?").toUpperCase() + (d.type !== "balloon" ? " (" + d.type + ")" : "")}: ${d.text}`).join("\n") + (pn.notes ? `\n  Note: ${pn.notes}` : "")).join("\n")).join("\n\n");
}

// ================================================================ STORYBOARD
VIEWS.storyboard = async () => {
  const pages = D().script.pages;
  const wrap = h("div", {});
  let drag = null;
  const draw = () => wrap.replaceChildren(...pages.map((pg, pi) => h("section", { class: "sb-page" },
    h("div", { class: "row spread" }, h("h3", { style: "font-size:20px;margin:0" }, `Pagina ${pi + 1} · ${pg.title}`), h("div", { class: "mini-actions" }, btn("+ vignetta", () => { pg.panels.push(newPanel()); changed(); draw(); }), btn("Apri in Creative Studio", () => openInCreative(pg, pi)))),
    h("div", { class: "sb-grid", style: "margin-top:10px" }, pg.panels.map((pn, ni) => {
      const card = h("div", { class: "sb-card", draggable: "true" },
        panelThumb(pn, draw), h("div", { class: "row spread" }, h("strong", { class: "small" }, `${pi + 1}.${ni + 1} · ${pn.shot}`), btn("✎", () => quickPanel(pn, draw), "icon-btn", "Modifica vignetta")),
        h("p", { class: "muted" }, (pn.action || "—").slice(0, 120)), (pn.dialogues || []).length ? h("p", { class: "small" }, "💬 " + pn.dialogues.length) : null);
      card.addEventListener("dragstart", () => { drag = { pi, ni }; card.classList.add("dragging"); });
      card.addEventListener("dragend", () => card.classList.remove("dragging"));
      card.addEventListener("dragover", (e) => { e.preventDefault(); card.classList.add("over"); });
      card.addEventListener("dragleave", () => card.classList.remove("over"));
      card.addEventListener("drop", (e) => { e.preventDefault(); card.classList.remove("over"); if (!drag) return; const [it] = pages[drag.pi].panels.splice(drag.ni, 1); pg.panels.splice(ni, 0, it); drag = null; changed(); draw(); });
      return card;
    })))));
  draw();
  return [head("Storyboard", "Trascina le vignette per riordinarle (anche tra pagine). Clic sull'immagine per sceglierla o sostituirla."), wrap];
};
function quickPanel(pn, after) {
  const dlg = h("dialog", { class: "editor-dialog" });
  dlg.append(h("form", { method: "dialog", style: "padding:22px" }, h("h2", { style: "font-size:24px" }, "Vignetta"),
    h("div", { class: "form-grid" }, fieldL("Inquadratura", select(pn, "shot", SHOTS)), fieldL("Composizione", input(pn, "composition")), fieldL("Azione", input(pn, "action", { area: true }), true), fieldL("Note", input(pn, "notes", { area: true }), true)),
    h("div", { class: "foot" }, pn.image ? btn("Rimuovi immagine", () => { pn.image = null; changed(); dlg.close(); }, "btn ghost") : null, h("button", { class: "btn ink" }, "Fatto"))));
  dlg.addEventListener("close", () => { dlg.remove(); after(); }); document.body.append(dlg); dlg.showModal();
}

// ================================================================ CHARACTER BIBLE
let openChar = null;
function newCharacter() { return { id: uid(), name: "Nuovo personaggio", role: "", age: "", appearance: "", outfit: "", personality: "", voice: "", marks: "", notes: "", palette: ["#0b1f3a", "#ffc83d"], main: null, expressions: [], poses: [], turnaround: { front: null, threequarter: null, side: null, back: null } }; }
VIEWS.bible = async () => {
  const chars = D().characters;
  if (openChar) { const c = chars.find((x) => x.id === openChar); if (c) return charEditor(c); openChar = null; }
  return [head("Character Bible", "Schede personaggio: aspetto, carattere, espressioni, pose e turnaround. Sono il riferimento per continuità, prompt e lettering.",
    btn("+ Personaggio", () => { const c = newCharacter(); chars.push(c); changed(); openChar = c.id; render(); }, "btn sm ink"),
    btn("PDF Character Bible", exportBiblePdf, "btn sm ghost")),
    chars.length ? h("div", { class: "bible-grid" }, chars.map((c) => {
      const img = h("div", { class: "cc-img" }, (c.name || "?")[0]);
      if (c.main) S.refUrl(c.main).then((u) => { if (u) { img.style.backgroundImage = `url("${u}")`; img.textContent = ""; } });
      const card = h("button", { type: "button", class: "char-card", onclick: () => { openChar = c.id; render(); } }, img, h("div", { class: "cc-body" }, h("strong", {}, c.name), h("div", { class: "small muted" }, c.role || "—"), h("div", { class: "swatches" }, (c.palette || []).map((col) => h("span", { style: `background:${col}` })))));
      return card;
    })) : h("div", { class: "notice" }, "Nessun personaggio. ", D().brief.characters_text ? h("span", {}, "Il brief contiene una descrizione del cliente: ", btn("crea le schede dal brief", importCharsFromBrief, "icon-btn")) : "Aggiungi il primo personaggio.")];
};
function importCharsFromBrief() {
  const lines = String(D().brief.characters_text || "").split(/\n(?=\d+\.)/).map((s) => s.trim()).filter(Boolean);
  for (const l of lines) { const c = newCharacter(); const m = l.match(/^\d+\.\s*([^—\n]+)(?:—\s*([^\n]+))?/); c.name = (m?.[1] || l.split(/[,\n]/)[0]).trim().slice(0, 80); c.role = (m?.[2] || "").trim(); c.appearance = (l.match(/Aspetto:\s*(.+)/)?.[1] || "").trim(); c.personality = (l.match(/Carattere:\s*(.+)/)?.[1] || "").trim(); if (!m && !c.appearance) c.appearance = l; D().characters.push(c); }
  changed(); render();
}
function slotEl(label, get, set, { remove } = {}) {
  const ref = get();
  const fig = h("figure", { class: "slot" }, ref ? imgOf(ref) : h("span", {}, "＋ " + label), h("figcaption", {}, label));
  const act = h("div", { class: "slot-act" },
    btn(ref ? "Sostituisci" : "Aggiungi", async () => { const r = await pickImage({ title: label, category: "personaggio" }); if (r) { set(r); changed(); render(); } }),
    ref ? btn("Apri", () => viewImage(ref, label)) : null,
    ref ? btn("Togli", () => { remove ? remove() : set(null); changed(); render(); }) : null);
  fig.append(act);
  if (!ref) { const sp = fig.querySelector("span"); sp.style.cursor = "pointer"; sp.onclick = () => act.firstChild.click(); }
  return fig;
}
function charEditor(c) {
  const chars = D().characters, idx = chars.indexOf(c);
  const pal = h("div", { class: "color-row" });
  const drawPal = () => pal.replaceChildren(...(c.palette || []).map((col, i) => { const inp = h("input", { type: "color", value: col, "aria-label": "Colore " + (i + 1) }); inp.oninput = () => { c.palette[i] = inp.value; changed(); }; inp.oncontextmenu = (e) => { e.preventDefault(); c.palette.splice(i, 1); changed(); drawPal(); }; return inp; }), btn("+", () => { (c.palette ||= []).push("#888888"); changed(); drawPal(); }, "icon-btn", "Aggiungi colore"), h("span", { class: "small muted" }, "clic destro su un colore per toglierlo"));
  drawPal();
  const listSlots = (key, label) => h("div", { class: "slot-grid" }, (c[key] || []).map((r, i) => slotEl(`${label} ${i + 1}`, () => r, (v) => { c[key][i] = v; }, { remove: () => c[key].splice(i, 1) })), slotEl("Nuova", () => null, (v) => { (c[key] ||= []).push(v); }));
  const T = c.turnaround ||= { front: null, threequarter: null, side: null, back: null };
  return [h("div", { class: "row", style: "margin-bottom:12px" }, btn("← Tutti i personaggi", () => { openChar = null; render(); }, "btn sm ghost"),
      btn("Duplica", () => { const n = reIds(clone(c)); n.name += " (copia)"; chars.splice(idx + 1, 0, n); changed(); openChar = n.id; render(); }, "btn sm ghost"),
      btn("↑", () => { if (move(chars, idx, -1)) changed(); }, "btn sm ghost", "Sposta prima"),
      btn("Elimina", () => { if (confirmDel(`il personaggio "${c.name}"`)) { chars.splice(idx, 1); openChar = null; changed(); render(); } }, "btn sm ghost")),
    h("div", { class: "char-editor" },
      h("div", {}, slotEl("Immagine principale", () => c.main, (v) => { c.main = v; }), h("h4", { style: "margin-top:16px" }, "Palette del personaggio"), pal,
        h("h4", { style: "margin-top:16px" }, "Turnaround"), h("div", { class: "slot-grid", style: "grid-template-columns:1fr 1fr" }, [["front", "Fronte"], ["threequarter", "3/4"], ["side", "Profilo"], ["back", "Retro"]].map(([k, l]) => slotEl(l, () => T[k], (v) => { T[k] = v; })))),
      h("div", {}, h("div", { class: "form-grid" },
        fieldL("Nome", input(c, "name", { maxlength: 80 })), fieldL("Ruolo", input(c, "role")), fieldL("Età apparente", input(c, "age")), fieldL("Voce / modo di parlare", input(c, "voice")),
        fieldL("Aspetto fisico (descrizione fissa per i prompt)", input(c, "appearance", { area: true }), true), fieldL("Abbigliamento", input(c, "outfit", { area: true, style: "min-height:70px" }), true),
        fieldL("Personalità e abitudini", input(c, "personality", { area: true, style: "min-height:70px" }), true), fieldL("Segni distintivi e regole di continuità", input(c, "marks", { area: true, style: "min-height:70px" }), true),
        fieldL("Note", input(c, "notes", { area: true, style: "min-height:60px" }), true)),
        h("h4", { style: "margin-top:18px" }, "Espressioni"), listSlots("expressions", "Espressione"),
        h("h4", { style: "margin-top:18px" }, "Pose"), listSlots("poses", "Posa")))];
}

// ================================================================ AMBIENTAZIONI
VIEWS.locations = async () => {
  const L = D().locations;
  return [head("Ambientazioni", "Luoghi, atmosfera, luce e palette per ogni scena.", btn("+ Ambientazione", () => { L.push({ id: uid(), name: "Nuovo luogo", description: "", mood: "", time: "", palette: [], images: [] }); changed(); render(); }, "btn sm ink")),
    L.length ? h("div", { class: "grid g2" }, L.map((l, i) => h("article", { class: "panel flat" },
      h("div", { class: "row spread" }, input(l, "name", { style: "font-weight:700;font-size:18px;width:auto;flex:1" }), h("div", { class: "mini-actions" }, btn("Duplica", () => { L.splice(i + 1, 0, { ...reIds(clone(l)), name: l.name + " (copia)" }); changed(); render(); }), btn("Elimina", () => { if (confirmDel("l'ambientazione")) { L.splice(i, 1); changed(); render(); } }, "icon-btn danger"))),
      h("div", { class: "form-grid" }, fieldL("Descrizione", input(l, "description", { area: true, style: "min-height:70px" }), true), fieldL("Atmosfera", input(l, "mood")), fieldL("Ora / luce", input(l, "time"))),
      h("div", { class: "slot-grid", style: "margin-top:10px" }, (l.images || []).map((r, j) => slotEl("Riferimento " + (j + 1), () => r, (v) => { l.images[j] = v; }, { remove: () => l.images.splice(j, 1) })), slotEl("Aggiungi", () => null, (v) => { (l.images ||= []).push(v); })))))
      : h("p", { class: "notice" }, "Nessuna ambientazione.")];
};

// ================================================================ IDENTITÀ VISIVA
VIEWS.identity = async () => {
  const I = D().identity;
  let styleNames = ["Cinematic 3D", "European Comic", "American Comic", "Manga & Anime", "Watercolor", "Caricature", "Graphic Novel", "Vintage Pop", "Noir", "Indie", "Franco-belga", "Cartone animato", "Realistico"];
  const pals = h("div", { class: "grid g2" });
  const drawP = () => pals.replaceChildren(...I.palettes.map((p, i) => h("div", { class: "panel flat" },
    h("div", { class: "row spread" }, input(p, "name", { style: "font-weight:700;width:auto;flex:1" }), h("div", { class: "mini-actions" }, btn("Duplica", () => { I.palettes.splice(i + 1, 0, { ...reIds(clone(p)), name: p.name + " (copia)" }); changed(); drawP(); }), btn("Elimina", () => { if (confirmDel("la palette")) { I.palettes.splice(i, 1); changed(); drawP(); } }, "icon-btn danger"))),
    h("div", { class: "color-row", style: "margin-top:10px" }, p.colors.map((col, j) => { const c = h("input", { type: "color", value: col }); c.oninput = () => { p.colors[j] = c.value; changed(); hex.textContent = p.colors.join("  "); }; c.oncontextmenu = (e) => { e.preventDefault(); p.colors.splice(j, 1); changed(); drawP(); }; return c; }), btn("+", () => { p.colors.push("#999999"); changed(); drawP(); }, "icon-btn")),
    h("p", { class: "small muted", style: "font-family:monospace" }, (() => { const x = h("span", {}, p.colors.join("  ")); return x; })()))));
  let hex = { set textContent(v) {} };
  drawP();
  return [head("Identità visiva", "Stile, linea, palette e font: il riferimento per tutte le tavole del progetto."),
    h("div", { class: "form-grid" }, fieldL("Stile grafico", select(I, "style", ["", ...styleNames])), fieldL("Linea e rendering", input(I, "line", { placeholder: "Es. linea chiara 2px, retino leggero, ombre piatte" })),
      fieldL("Font balloon", select(I, "lettering_font", ["Bangers", "Comic Neue", "Patrick Hand", "Caveat", "Bricolage Grotesque", "Inter"])), fieldL("Font didascalie", select(I, "caption_font", ["Caveat", "Patrick Hand", "Inter", "Georgia", "Bricolage Grotesque"])),
      fieldL("Regole di stile", input(I, "notes", { area: true, placeholder: "Cosa fare e cosa evitare, riferimenti, inquadrature ricorrenti…" }), true)),
    h("div", { class: "row spread", style: "margin:20px 0 10px" }, h("h3", { style: "margin:0" }, "Palette cromatiche"), btn("+ Palette", () => { I.palettes.push({ id: uid(), name: "Nuova palette", colors: ["#0b1f3a", "#ffffff"] }); changed(); drawP(); }, "btn sm")), pals,
    h("p", { class: "small muted" }, "Clic destro su un colore per toglierlo. Le palette sono disponibili in Creative Studio.")];
};

// ================================================================ CONTINUITÀ E VINCOLI
VIEWS.continuity = async () => {
  const C = D().continuity;
  const rules = h("div", {}, C.rules.map((r, i) => h("div", { class: "dlg-line", style: "grid-template-columns:160px 140px minmax(0,1fr) auto" }, select(r, "category", ["Personaggio", "Ambientazione", "Oggetti", "Stile", "Narrativa", "Vincolo cliente", "Stampa"]), select(r, "level", [["must", "Obbligatorio"], ["should", "Consigliato"]]), input(r, "text", { placeholder: "Es. Anna ha sempre l'orecchino a sinistra" }), btn("✕", () => { C.rules.splice(i, 1); changed(); render(); }, "icon-btn danger"))));
  const log = h("div", { class: "table-wrap" }, h("table", {}, h("thead", {}, h("tr", {}, ["Pag.", "Vign.", "Elemento", "Nota", "Risolto", ""].map((x) => h("th", {}, x)))),
    h("tbody", {}, C.log.map((l, i) => h("tr", {}, h("td", {}, input(l, "page", { type: "number", min: 1, style: "width:64px" })), h("td", {}, input(l, "panel", { type: "number", min: 1, style: "width:64px" })), h("td", {}, input(l, "item")), h("td", {}, input(l, "note")),
      h("td", {}, (() => { const c = h("input", { type: "checkbox", checked: !!l.resolved }); c.onchange = () => { l.resolved = c.checked; changed(); }; return c; })()), h("td", {}, btn("✕", () => { C.log.splice(i, 1); changed(); render(); }, "icon-btn danger")))))));
  return [head("Continuità e vincoli creativi", "Regole che ogni tavola deve rispettare e registro delle incongruenze trovate."),
    h("h3", {}, "Regole e vincoli"), rules, btn("+ regola", () => { C.rules.push({ id: uid(), category: "Personaggio", level: "must", text: "" }); changed(); render(); }, "btn sm", null),
    h("h3", { style: "margin-top:26px" }, "Registro di continuità"), log, btn("+ voce", () => { C.log.push({ id: uid(), page: 1, panel: 1, item: "", note: "", resolved: false }); changed(); render(); }, "btn sm"),
    h("p", { class: "small muted", style: "margin-top:14px" }, "L'AI Copilot (compito “Continuità”) confronta sceneggiatura, Character Bible e queste regole e segnala incongruenze.")];
};

// ================================================================ REFERENCE BOARD
VIEWS.references = async () => {
  const R = D().references;
  const add = async () => { const r = await pickImage({ title: "Aggiungi riferimento" }); if (r) { R.push({ id: uid(), image: r, note: "", tags: [], rot: (Math.random() * 6 - 3).toFixed(1) }); changed(); render(); } };
  return [head("Reference Board", "Moodboard del progetto: immagini, note a mano e tag.", btn("+ Riferimento", add, "btn sm ink")),
    R.length ? h("div", { class: "board" }, R.map((r, i) => h("div", { class: "pin", style: `--r:${r.rot || 0}deg` },
      h("button", { type: "button", style: "border:0;padding:0;background:none;cursor:zoom-in;width:100%", onclick: () => viewImage(r.image, r.note) }, imgOf(r.image)),
      input(r, "note", { area: true, placeholder: "nota…", "aria-label": "Nota" }),
      h("div", { class: "mini-actions" }, btn("Sostituisci", async () => { const n = await pickImage(); if (n) { r.image = n; changed(); render(); } }), btn("Duplica", () => { R.splice(i + 1, 0, { ...clone(r), id: uid() }); changed(); render(); }), btn("✕", () => { R.splice(i, 1); changed(); render(); }, "icon-btn danger"))))) : h("p", { class: "notice" }, "La board è vuota.")];
};

// ================================================================ ASSET LIBRARY
VIEWS.assets = async () => {
  assets = await S.listAssets();
  let cat = "", q = "", onlyProj = false;
  const grid = h("div", { class: "asset-grid" });
  const cats = () => [...new Set(assets.map((a) => a.category))].sort();
  const draw = () => grid.replaceChildren(...assets.filter((a) => (!cat || a.category === cat) && (!q || (a.name + " " + (a.tags || []).join(" ")).toLowerCase().includes(q)) && (!onlyProj || a.project_id === project?.id)).map((a) => {
    const im = imgOf(a.ref); im.onclick = () => viewImage(a.ref, a.name);
    return h("div", { class: "asset" }, im, h("div", { class: "a-body" }, h("strong", { title: a.name }, a.name), h("span", { class: "muted" }, a.category + (a.builtin ? " · sistema" : ""))),
      h("div", { class: "mini-actions" },
        !a.builtin ? btn("Rinomina", async () => { const n = prompt("Nuovo nome", a.name); if (!n) return; Object.assign(a, await S.updateAsset(a, { name: n.slice(0, 120) }) || { name: n }); a.name = n; draw(); }) : null,
        !a.builtin ? btn("Categoria", async () => { const n = prompt("Categoria (es. personaggio, ambientazione, vignetta, texture, layout, lettering)", a.category); if (!n) return; await S.updateAsset(a, { category: n.slice(0, 40) }); a.category = n; draw(); }) : null,
        btn("Duplica", async () => { try { const d = await S.duplicateAsset(a, { project_id: project?.id }); assets.unshift(d); draw(); toast("Duplicato", "ok"); } catch (e) { toast(e.message, "err"); } }),
        project ? btn("→ Board", () => { D().references.push({ id: uid(), image: { ...a.ref, asset_id: a.id }, note: a.name, rot: 0 }); changed(); toast("Aggiunto alla Reference Board", "ok"); }) : null,
        btn("Creative Studio", () => { sessionStorage.setItem("cs.importAsset", JSON.stringify({ ref: a.ref, name: a.name })); open(creativeUrl(), "_blank"); }),
        !a.builtin ? btn("✕", async () => { if (!confirmDel(`l'asset "${a.name}"`)) return; try { await S.deleteAsset(a); assets = assets.filter((x) => x !== a); draw(); } catch (e) { toast(e.message, "err"); } }, "icon-btn danger") : null));
  }));
  const file = h("input", { type: "file", accept: "image/*", multiple: true, hidden: true });
  const upload = async (files) => { for (const f of files) { try { toast("Caricamento " + f.name + "…"); assets.unshift(await S.uploadAsset(f, { category: cat || "reference", project_id: project?.id || null })); } catch (e) { toast(f.name + ": " + e.message, "err"); } } draw(); };
  file.onchange = () => upload([...file.files]);
  const dz = h("div", { class: "dropzone", tabindex: 0, role: "button", onclick: () => file.click() }, h("strong", {}, "Trascina qui le immagini o clicca per caricarle"), h("p", { class: "small muted", style: "margin:4px 0 0" }, S.mode === "cloud" ? "Archivio privato studio-assets su Supabase · max 25 MB" : "Modalità locale: salvate in questo browser"), file);
  dz.ondragover = (e) => { e.preventDefault(); dz.classList.add("over"); }; dz.ondragleave = () => dz.classList.remove("over"); dz.ondrop = (e) => { e.preventDefault(); dz.classList.remove("over"); upload([...e.dataTransfer.files].filter((f) => f.type.startsWith("image/"))); };
  const sel = h("select", { style: "width:auto" }, h("option", { value: "" }, "Tutte le categorie"), cats().map((c) => h("option", { value: c }, c))); sel.onchange = () => { cat = sel.value; draw(); };
  const s = h("input", { type: "search", placeholder: "Cerca asset…", style: "width:auto" }); s.oninput = () => { q = s.value.toLowerCase(); draw(); };
  const op = h("label", { class: "check", style: "margin:0" }, h("input", { type: "checkbox", onchange: (e) => { onlyProj = e.target.checked; draw(); } }), "Solo questo progetto");
  draw();
  return [head("Visual Asset Library", `${assets.length} asset · condivisi tra progetti, Creative Studio e Comic Layout.`), dz, h("div", { class: "toolbar" }, sel, s, project ? op : null), grid];
};

// ================================================================ CREATIVE LAB
// Banco di regia per la generazione di immagini con gli abbonamenti dello studio (Gemini / Google Flow, ChatGPT):
// Studio Folio prepara schede di riferimento e prompt coerenti, lo staff genera nell'app e reimporta l'immagine.
// Nessuna chiamata automatica: gli abbonamenti consumer non includono API. Il flusso automatico via API è un passo successivo.
const AI_TOOLS = [["gemini", "Gemini", "https://gemini.google.com/app"], ["chatgpt", "ChatGPT", "https://chatgpt.com/"], ["flow", "Google Flow (Veo)", "https://labs.google/fx/tools/flow"]];
const SOURCES = [["", "— origine immagine —"], ["gemini", "Gemini"], ["chatgpt", "ChatGPT"], ["flow", "Google Flow / Veo"], ["manuale", "Disegno dello studio"], ["altro", "Altro"]];
const RATIOS = [["3:4", "3:4 verticale"], ["4:3", "4:3 orizzontale"], ["1:1", "1:1 quadrato"], ["16:9", "16:9 panoramica"], ["9:16", "9:16 verticale alta"]];
function charSheetLine(c) { return [c.name, c.age && `age ${c.age}`, c.appearance, c.outfit && `wearing ${c.outfit}`, c.marks].filter(Boolean).join(", "); }
function panelChars(pg, pn) {
  const names = new Set((pn.dialogues || []).map((d) => d.character).filter(Boolean));
  for (const c of D().characters) if (c.name && `${pn.action} ${pn.notes}`.toLowerCase().includes(c.name.toLowerCase())) names.add(c.name);
  return D().characters.filter((c) => names.has(c.name));
}
function panelPrompt(pg, pn) {
  const I = D().identity, b = D().brief;
  const chars = panelChars(pg, pn);
  const loc = D().locations.find((l) => l.name && `${pn.action} ${pg.notes}`.toLowerCase().includes(l.name.toLowerCase()));
  const pal = I.palettes?.[0]?.colors?.join(", ");
  const withRefs = chars.filter((c) => c.main || (c.expressions || []).length);
  return [`Comic book panel, ${I.style || b.style || "European comic"} style${I.line ? ", " + I.line : ""}. Aspect ratio ${pn.ratio || "3:4"}.`,
    `Shot: ${pn.shot}${pn.composition ? ", " + pn.composition : ""}.`,
    `Scene: ${(pn.action || "(describe the scene)").trim().replace(/[.!?]+$/, "")}.`,
    chars.length ? `Characters (keep them identical to the reference sheets and to previous panels): ${chars.map(charSheetLine).join(" | ")}.` : "",
    withRefs.length ? `Use the attached reference sheet${withRefs.length > 1 ? "s" : ""} for ${withRefs.map((c) => c.name).join(", ")}: same face, hair, outfit and proportions.` : "",
    loc ? `Setting: ${loc.name}, ${loc.description}${loc.time ? ", " + loc.time : ""}${loc.mood ? ", mood " + loc.mood : ""}.` : b.setting ? `Setting: ${b.setting}.` : "",
    pal ? `Colour palette: ${pal}.` : "",
    "Leave clean empty space for speech balloons. No text, no letters, no speech balloons, no watermark, no signature."].filter(Boolean).join("\n");
}
// Prompt di sessione: si incolla una volta all'inizio della chat, insieme alle schede di riferimento
function sessionPrompt() {
  const I = D().identity, b = D().brief;
  return [`I am the art director of the comic "${project.title}". For the whole conversation, act as the illustrator of this comic.`,
    `Style: ${I.style || b.style || "European comic"}${I.line ? " — " + I.line : ""}. ${I.notes ? "Style rules: " + I.notes : ""}`.trim(),
    b.logline || b.synopsis ? `Story: ${(b.logline || b.synopsis).slice(0, 600)}` : "",
    D().characters.length ? "Main characters (attached reference sheets show how they must look):\n" + D().characters.map((c) => "- " + charSheetLine(c) + (c.personality ? `. Personality: ${c.personality}` : "")).join("\n") : "",
    I.palettes?.[0]?.colors?.length ? `Colour palette: ${I.palettes[0].colors.join(", ")}.` : "",
    "Rules for every image: one single comic panel per request, keep characters consistent with the references and previous panels, leave empty space for speech balloons, never draw text, letters, balloons, logos or watermarks.",
    "Reply to each panel description with the image only."].filter(Boolean).join("\n\n");
}
async function copyText(text, msg = "Copiato") { try { await navigator.clipboard.writeText(text); toast(msg, "ok"); return true; } catch { toast("Copia non riuscita: seleziona il testo e copialo a mano", "err"); return false; } }
async function copyAndOpen(text, url, name) { if (await copyText(text, `Prompt copiato: incollalo in ${name}`)) open(url, "_blank", "noopener"); }

// scheda di riferimento del personaggio: una sola immagine PNG con immagine principale, turnaround, espressioni, pose, palette e descrizione
async function characterSheet(c) {
  const W = 2000, H = 1400, cv = document.createElement("canvas"); cv.width = W; cv.height = H;
  const g = cv.getContext("2d");
  g.fillStyle = "#fffdf8"; g.fillRect(0, 0, W, H);
  g.fillStyle = "#0b1f3a"; g.fillRect(0, 0, W, 110);
  g.fillStyle = "#ffc83d"; g.font = "bold 56px Inter, sans-serif"; g.fillText(c.name || "Personaggio", 40, 74);
  const nameW = g.measureText(c.name || "Personaggio").width;
  g.fillStyle = "#ffffff"; g.font = "28px Inter, sans-serif"; g.fillText(`${project.title} · reference sheet${c.role ? " · " + c.role : ""}`, 70 + nameW, 72);
  const draw = async (ref, x, y, w, h, label) => {
    g.strokeStyle = "#0b1f3a"; g.lineWidth = 3; g.strokeRect(x, y, w, h);
    if (ref) { try { const img = await loadImage(await S.refUrl(ref)); const k = Math.min(w / img.width, h / img.height); g.drawImage(img, x + (w - img.width * k) / 2, y + (h - img.height * k) / 2, img.width * k, img.height * k); } catch {} }
    if (label) { g.fillStyle = "#0b1f3a"; g.font = "bold 22px Inter, sans-serif"; g.fillText(label, x + 8, y + h + 28); }
  };
  await draw(c.main, 40, 150, 620, 820, "Main");
  const T = c.turnaround || {};
  const turn = [["front", "Front"], ["threequarter", "3/4"], ["side", "Side"], ["back", "Back"]];
  for (const [i, [k, l]] of turn.entries()) await draw(T[k], 700 + i * 320, 150, 300, 400, l);
  // una riga di 4 riquadri: espressioni e pose (le prime 4)
  const extra = [...(c.expressions || []).map((r, i) => [r, "Expression " + (i + 1)]), ...(c.poses || []).map((r, i) => [r, "Pose " + (i + 1)])].slice(0, 4);
  for (const [i, [r, l]] of extra.entries()) await draw(r, 700 + i * 320, 610, 300, 340, l);
  (c.palette || []).slice(0, 10).forEach((col, i) => { g.fillStyle = col; g.fillRect(40 + i * 70, 1020, 60, 60); g.strokeStyle = "#0b1f3a"; g.strokeRect(40 + i * 70, 1020, 60, 60); });
  g.fillStyle = "#0b1f3a"; g.font = "26px Inter, sans-serif";
  const text = [c.appearance && "Look: " + c.appearance, c.outfit && "Outfit: " + c.outfit, c.marks && "Continuity: " + c.marks].filter(Boolean).join("   ");
  const words = text.split(/\s+/); let line = "", y = 1130;
  for (const w of words) { if (g.measureText(line + " " + w).width > W - 80 && line) { g.fillText(line, 40, y); y += 36; line = w; if (y > H - 30) break; } else line = (line + " " + w).trim(); }
  if (line && y <= H - 30) g.fillText(line, 40, y);
  return new Promise((ok) => cv.toBlob(ok, "image/png"));
}
async function downloadSheet(c) {
  if (!c.main && !(c.expressions || []).length && !Object.values(c.turnaround || {}).some(Boolean)) { toast(`Aggiungi almeno un'immagine a ${c.name} nella Character Bible.`, "err"); return; }
  toast("Preparo la scheda di " + c.name + "…");
  const blob = await characterSheet(c);
  download(`${project.title} - ${c.name} - scheda riferimento.png`, blob);
}
// importazione dell'immagine generata: file, trascinamento o incolla dagli appunti
async function attachGenerated(pn, file, source) {
  if (!file || !file.type?.startsWith("image/")) return toast("Serve un file immagine.", "err");
  try {
    toast("Caricamento immagine…");
    const a = await S.uploadAsset(new File([file], file.name || `vignetta-${Date.now()}.png`, { type: file.type }), { category: "vignetta", project_id: project.id });
    assets.unshift(a);
    pn.image = { ...a.ref, asset_id: a.id, name: a.name };
    pn.image_source = source || pn.image_source || (() => { try { return localStorage.getItem("folio.aitool") || "gemini"; } catch { return "gemini"; } })();
    changed(); render(); toast("Immagine inserita nella vignetta", "ok");
  } catch (e) { toast(e.message, "err"); }
}
async function pasteInto(pn, source) {
  try {
    const items = await navigator.clipboard.read();
    for (const it of items) { const type = it.types.find((t) => t.startsWith("image/")); if (type) return attachGenerated(pn, new File([await it.getType(type)], "incollata.png", { type }), source); }
    toast("Negli appunti non c'è un'immagine: in Gemini/ChatGPT usa “Copia immagine”.", "err");
  } catch { toast("Il browser non consente di leggere gli appunti: usa Ctrl+V sulla vignetta o trascina il file.", "err"); }
}
function labThumb(pn) {
  const t = panelThumb(pn);
  t.title = "Clic per scegliere · trascina qui un'immagine · oppure selezionala e premi Ctrl+V";
  t.addEventListener("dragover", (e) => { e.preventDefault(); t.style.outline = "3px dashed var(--teal)"; });
  t.addEventListener("dragleave", () => { t.style.outline = ""; });
  t.addEventListener("drop", (e) => { e.preventDefault(); t.style.outline = ""; const f = [...e.dataTransfer.files].find((x) => x.type.startsWith("image/")); if (f) attachGenerated(pn, f, pn.image_source); });
  t.addEventListener("paste", (e) => { const f = [...(e.clipboardData?.files || [])].find((x) => x.type.startsWith("image/")); if (f) { e.preventDefault(); attachGenerated(pn, f, pn.image_source); } });
  return t;
}
// trailer animato (extra a catalogo): sequenza di inquadrature per Veo / Google Flow
function trailerShots() {
  const pages = D().script.pages, I = D().identity, b = D().brief;
  const panels = pages.flatMap((pg, pi) => pg.panels.map((pn, ni) => ({ pg, pn, pi, ni }))).filter((x) => x.pn.action?.trim());
  const step = Math.max(1, Math.ceil(panels.length / 6));
  const picked = panels.filter((_, i) => i % step === 0).slice(0, 6);
  const moves = ["slow push-in", "gentle pan from left to right", "tracking shot", "low-angle crane up", "handheld close-up", "slow pull-back reveal"];
  return picked.map((x, i) => `Shot ${i + 1} (8 seconds), ${I.style || b.style || "comic"} animated style, consistent characters: ${panelChars(x.pg, x.pn).map((c) => c.name + " (" + (c.appearance || "") + ")").join("; ") || "see references"}. ${x.pn.action.trim().replace(/[.!?]+$/, "")}. Camera: ${moves[i % moves.length]}. No on-screen text.`);
}

VIEWS.lab = async () => {
  const pages = D().script.pages, chars = D().characters;
  const tool = (localStorage.getItem("folio.aitool") && AI_TOOLS.find((t) => t[0] === localStorage.getItem("folio.aitool"))) || AI_TOOLS[0];
  const toolSel = h("select", { style: "width:auto", "aria-label": "Strumento di generazione" }, AI_TOOLS.slice(0, 2).map(([v, l]) => h("option", { value: v }, l)));
  toolSel.value = tool[0] === "flow" ? "gemini" : tool[0];
  toolSel.onchange = () => { try { localStorage.setItem("folio.aitool", toolSel.value); } catch {} render(); };
  const T = AI_TOOLS.find((t) => t[0] === toolSel.value);
  const kit = h("section", { class: "panel flat", style: "margin-bottom:20px" },
    h("h3", { style: "margin-top:0" }, "1 · Prepara la sessione"),
    h("ol", { class: "small", style: "margin:0 0 12px;padding-left:20px;line-height:1.8" },
      h("li", {}, "Scarica le schede di riferimento dei personaggi (una immagine per personaggio)."),
      h("li", {}, `Apri una nuova chat in ${T[1]}, allega le schede e incolla il prompt di sessione.`),
      h("li", {}, "Poi, vignetta per vignetta: “Copia e apri”, incolla, genera, copia l'immagine e incollala qui (Ctrl+V sulla vignetta) o trascinala.")),
    h("div", { class: "row" }, h("label", { style: "margin:0" }, "Strumento"), toolSel,
      btn("Copia prompt di sessione", () => copyText(sessionPrompt(), "Prompt di sessione copiato"), "btn sm ink"),
      btn(`Apri ${T[1]}`, () => open(T[2], "_blank", "noopener"), "btn sm")),
    chars.length ? h("div", { class: "row", style: "margin-top:12px" }, h("strong", { class: "small" }, "Schede di riferimento:"), chars.map((c) => btn("⬇ " + c.name, () => downloadSheet(c), "btn sm ghost"))) : h("p", { class: "small muted" }, "Nessun personaggio nella Character Bible: aggiungili per avere schede di riferimento e personaggi coerenti."),
    h("p", { class: "notice", style: "margin:12px 0 0" }, "Privacy: non caricare foto o dati dei clienti nelle app Gemini/ChatGPT senza il loro consenso esplicito e senza aver disattivato l'uso dei dati per l'addestramento nelle impostazioni dell'app. Per gli Strumstrip Originals non ci sono dati personali."));
  const panelsUi = pages.map((pg, pi) => h("section", { class: "page-block" },
    h("header", {}, h("strong", {}, `Pagina ${pi + 1} · ${pg.title}`), h("span", { style: "margin-left:auto" }), btn("Copia tutti i prompt della pagina", () => copyText(pg.panels.map((pn, ni) => `--- Vignetta ${ni + 1} ---\n` + (D().lab.prompts.find((p) => p.panel_id === pn.id)?.text || panelPrompt(pg, pn))).join("\n\n"), "Prompt della pagina copiati"))),
    ...pg.panels.map((pn, ni) => {
      const saved = D().lab.prompts.find((p) => p.panel_id === pn.id);
      const ta = h("textarea", { style: "min-height:150px;font-family:ui-monospace,monospace;font-size:13px", "aria-label": `Prompt vignetta ${ni + 1}` }); ta.value = saved?.text || panelPrompt(pg, pn);
      const save = () => { const s = D().lab.prompts.find((p) => p.panel_id === pn.id); if (s) s.text = ta.value; else D().lab.prompts.push({ id: uid(), panel_id: pn.id, text: ta.value }); changed(); };
      ta.oninput = save;
      const ratio = select(pn, "ratio", RATIOS, { "aria-label": "Formato", style: "width:auto", onpick: () => { if (!saved) { ta.value = panelPrompt(pg, pn); } } });
      const src = select(pn, "image_source", SOURCES, { "aria-label": "Origine immagine", style: "width:auto" });
      const needs = panelChars(pg, pn).filter((c) => c.main || (c.expressions || []).length);
      return h("div", { class: "panel-row" }, labThumb(pn), h("div", {},
        h("div", { class: "row spread" }, h("strong", { class: "small" }, `Vignetta ${ni + 1} · ${pn.shot}`), h("div", { class: "row", style: "gap:6px" }, ratio, src)),
        needs.length ? h("p", { class: "small muted", style: "margin:4px 0" }, "Allega le schede di: " + needs.map((c) => c.name).join(", ")) : null,
        ta,
        h("div", { class: "mini-actions", style: "margin-top:6px" },
          btn(`Copia e apri ${T[1]}`, () => copyAndOpen(ta.value, T[2], T[1]), "icon-btn"),
          btn("Copia prompt", () => copyText(ta.value)),
          btn("Rigenera dai dati", () => { ta.value = panelPrompt(pg, pn); save(); }),
          btn("📋 Incolla immagine", () => pasteInto(pn, pn.image_source || toolSel.value)),
          btn("⬆ Da file o libreria", async () => { const r = await pickImage({ title: "Immagine generata per la vignetta " + (ni + 1), category: "vignetta" }); if (r) { pn.image = r; if (!pn.image_source) pn.image_source = toolSel.value; changed(); render(); } }),
          pn.image ? btn("Apri", () => viewImage(pn.image, `P${pi + 1} V${ni + 1}`)) : null)));
    })));
  const shots = trailerShots();
  const trailer = h("section", { class: "panel flat", style: "margin-top:24px" }, h("h3", { style: "margin-top:0" }, "Trailer animato · Veo / Google Flow"),
    h("p", { class: "small muted" }, "Sequenza di inquadrature da 8 secondi costruita dalle vignette principali. In Flow usa come immagine di partenza la vignetta corrispondente per mantenere i personaggi coerenti."),
    shots.length ? h("ol", { class: "small", style: "line-height:1.6;padding-left:20px" }, shots.map((s) => h("li", {}, s))) : h("p", { class: "small muted" }, "Scrivi le azioni delle vignette per ottenere le inquadrature."),
    shots.length ? h("div", { class: "row" }, btn("Copia sequenza", () => copyText(shots.join("\n\n"), "Sequenza trailer copiata"), "btn sm"), btn("Copia e apri Google Flow", () => copyAndOpen(shots.join("\n\n"), AI_TOOLS[2][2], "Google Flow"), "btn sm ghost")) : null);
  const done = pages.reduce((a, p) => a + p.panels.filter((n) => n.image).length, 0), total = pages.reduce((a, p) => a + p.panels.length, 0);
  return [head("Creative Lab", `Banco di regia per Gemini e ChatGPT · ${done}/${total} vignette con immagine`, h("a", { class: "btn sm ghost", href: "creative-cloud.html", target: "_blank", rel: "noopener" }, "Creative Lab Cloud (modulo esistente)")),
    kit, h("h3", {}, "2 · Genera le vignette"), ...panelsUi, trailer];
};

// ================================================================ COMIC LAYOUT
function creativeUrl(extra = {}) { const p = new URLSearchParams({ ...(project ? { project: project.id } : {}), ...(S.mode === "local" && !auth.user ? { local: "1" } : {}), ...extra }); return "creative-studio.html" + (p.size ? "?" + p : ""); }
async function openInCreative(pg, pi) {
  await save();
  open(creativeUrl(pg.studio_page_id ? { page: pg.studio_page_id } : { new: "1", script_page: pg.id, page_number: String(pi + 1) }), "_blank");
}
VIEWS.layout = async () => {
  const pages = await S.listPages(project.id);
  return [head("Comic Layout", "Le tavole del progetto, composte in Creative Studio (vignette, balloon, lettering) ed esportabili in PNG, JPG e PDF A4.",
      btn("+ Nuova tavola", () => open(creativeUrl({ new: "1", page_number: String(pages.length + 1) }), "_blank"), "btn sm ink"), btn("↻ Aggiorna", render, "btn sm ghost"),
      h("a", { class: "btn sm ghost", href: "comic-layout.html", target: "_blank", rel: "noopener" }, "Comic Layout classico")),
    pages.length ? h("div", { class: "layout-thumbs" }, pages.map((p) => h("div", { class: "lt" },
      p.thumbnail ? h("img", { src: p.thumbnail, alt: p.title }) : h("div", { class: "ph" }, "Nessuna anteprima"),
      h("strong", { class: "small" }, (p.page_number ? p.page_number + " · " : "") + p.title), h("span", { class: "small muted" }, p.format + " · " + date(p.updated_at)),
      h("div", { class: "mini-actions" }, btn("Apri", () => open(creativeUrl({ page: p.id }), "_blank")),
        btn("Duplica", async () => { const full = await S.getPage(p.id); await S.savePage({ ...full, _new: true, title: full.title + " (copia)" }); render(); }),
        btn("✕", async () => { if (confirm("Eliminare la tavola?")) { await S.deletePage(p.id); render(); } }, "icon-btn danger"))))) : h("p", { class: "notice" }, "Nessuna tavola ancora. Creane una o apri una pagina dallo Storyboard."),
    h("p", { class: "small muted", style: "margin-top:16px" }, "Dopo aver salvato in Creative Studio, premi “Aggiorna” per vedere le nuove anteprime.")];
};

// ================================================================ LETTERING
VIEWS.lettering = async () => {
  const L = D().lettering, I = D().identity;
  const rows = [];
  D().script.pages.forEach((pg, pi) => pg.panels.forEach((pn, ni) => (pn.dialogues || []).forEach((d) => rows.push({ pi, ni, d }))));
  const tooLong = rows.filter((r) => words(r.d.text) > 25).length;
  return [head("Lettering", `${rows.length} elementi di testo · font balloon ${I.lettering_font} · didascalie ${I.caption_font}`, btn("Esporta copione lettering", () => download(project.title + " - lettering.txt", rows.map((r) => `P${r.pi + 1} V${r.ni + 1} [${r.d.type}] ${r.d.character ? r.d.character + ": " : ""}${r.d.text}`).join("\n")), "btn sm ghost")),
    tooLong ? h("p", { class: "notice" }, `⚠ ${tooLong} battute superano 25 parole: rischiano di coprire il disegno.`) : null,
    rows.length ? h("div", { class: "table-wrap" }, h("table", {}, h("thead", {}, h("tr", {}, ["Pag.", "Vign.", "Tipo", "Personaggio", "Testo", "Parole", "Impaginato"].map((x) => h("th", {}, x)))),
      h("tbody", {}, rows.map((r) => h("tr", {}, h("td", {}, r.pi + 1), h("td", {}, r.ni + 1), h("td", {}, r.d.type), h("td", {}, r.d.character || "—"), h("td", { style: "min-width:260px" }, input(r.d, "text")), h("td", {}, words(r.d.text) > 25 ? h("span", { class: "tag warn" }, words(r.d.text)) : words(r.d.text)),
        h("td", {}, (() => { const c = h("input", { type: "checkbox", checked: !!L.checked[r.d.id] }); c.onchange = () => { L.checked[r.d.id] = c.checked; changed(); }; return c; })())))))) : h("p", { class: "notice" }, "Nessun dialogo: aggiungi le battute nella Sceneggiatura."),
    h("p", { class: "small muted", style: "margin-top:14px" }, "Correzione ortografica: AI Copilot → “Controllo errori”. I testi corretti qui si aggiornano anche nella sceneggiatura.")];
};

// ================================================================ AI COPILOT
const TASKS = [["revisione", "Revisione del progetto"], ["ideazione", "Ideazione della storia"], ["personaggi", "Sviluppo personaggi"], ["dialoghi", "Dialoghi"], ["sceneggiatura", "Sceneggiatura"], ["storyboard", "Storyboard"], ["prompt", "Prompt per immagini"], ["composizione", "Composizione delle scene"], ["continuita", "Continuità personaggi"], ["stile", "Coerenza dello stile"], ["editoriale", "Suggerimenti editoriali"], ["errori", "Controllo errori"], ["stampa", "Preparazione alla stampa"], ["libero", "Domanda libera"]];
function aiContext() {
  const d = D();
  const strip = (r) => (r && typeof r === "object" ? "[immagine]" : null);
  return {
    title: project.title, status: project.status, brief: { ...d.brief, photos: d.brief.photos?.length ? d.brief.photos.length + " foto (non inviate)" : 0 },
    identity: { ...d.identity }, characters: d.characters.map((c) => ({ name: c.name, role: c.role, age: c.age, appearance: c.appearance, outfit: c.outfit, personality: c.personality, voice: c.voice, marks: c.marks, palette: c.palette, has_main_image: !!c.main, expressions: c.expressions?.length || 0, poses: c.poses?.length || 0 })),
    locations: d.locations.map((l) => ({ name: l.name, description: l.description, mood: l.mood, time: l.time })),
    continuity: d.continuity, script: d.script.pages.map((p, i) => ({ page: i + 1, title: p.title, notes: p.notes, panels: p.panels.map((n, j) => ({ panel: j + 1, shot: n.shot, composition: n.composition, action: n.action, image: strip(n.image), dialogues: n.dialogues })) })),
  };
}
function mdToNodes(md) {
  // rendering Markdown minimale e sicuro (solo testo, niente HTML)
  return md.split("\n").map((line) => {
    const m = line.match(/^(#{1,3})\s+(.*)/);
    if (m) return h("h" + (m[1].length + 1), {}, m[2]);
    if (/^\s*[-*]\s+/.test(line)) return h("div", {}, "• " + line.replace(/^\s*[-*]\s+/, ""));
    return h("div", {}, line.replace(/\*\*(.+?)\*\*/g, "$1") || " ");
  });
}
function copilotUI(compact) {
  const hist = D().copilot.history;
  const log = h("div", { class: "copilot-log", "aria-live": "polite" });
  const drawLog = () => { log.replaceChildren(...hist.slice(-30).map((m) => {
    const el = h("div", { class: "msg " + (m.role === "user" ? "user" : m.error ? "err" : "ai") }, ...(m.role === "user" ? [h("div", { class: "small", style: "opacity:.7" }, TASKS.find((t) => t[0] === m.task)?.[1] || ""), m.content] : mdToNodes(m.content)));
    if (m.role === "assistant" && !m.error) el.append(h("div", { class: "msg-actions" }, btn("Copia", () => navigator.clipboard.writeText(m.content)), btn("→ Note del brief", () => { D().brief.notes = (D().brief.notes ? D().brief.notes + "\n\n" : "") + "AI Copilot (" + new Date().toLocaleDateString("it-IT") + "):\n" + m.content; changed(); toast("Aggiunto alle note del brief", "ok"); })));
    return el;
  })); log.scrollTop = log.scrollHeight; };
  const task = h("select", { "aria-label": "Compito" }, TASKS.map(([v, l]) => h("option", { value: v }, l)));
  const ta = h("textarea", { placeholder: "Chiedi all'AI Director… (il contesto del progetto aperto viene inviato automaticamente)", style: "min-height:90px" });
  const send = h("button", { class: "btn", type: "button" }, "Invia");
  send.onclick = async () => {
    const prompt = ta.value.trim() || ({ revisione: "Fai una revisione completa del progetto.", continuita: "Controlla la continuità.", errori: "Controlla gli errori nei dialoghi.", stampa: "Prepara la checklist di stampa." })[task.value];
    if (!prompt) return ta.focus();
    hist.push({ role: "user", task: task.value, content: prompt, at: Date.now() }); ta.value = ""; drawLog(); send.disabled = true; send.textContent = "L'AI Director sta pensando…";
    try {
      const r = await invoke("ai-director", { task: task.value, prompt, context: aiContext(), history: hist.filter((m) => !m.error).slice(-9, -1).map(({ role, content }) => ({ role, content })), project_id: S.mode === "cloud" ? project.id : null });
      hist.push({ role: "assistant", content: r.text + (r.truncated ? "\n\n(Risposta troncata)" : ""), model: r.model, at: Date.now() });
    } catch (e) {
      const msg = e.status === 404 ? "La funzione AI Director non è ancora distribuita su Supabase. Segui docs/SETUP.md → “AI Director”." : e.status === 503 ? e.message : e.status === 401 ? "Accedi con un account staff per usare l'AI (non disponibile in modalità locale senza account)." : "Errore AI: " + e.message;
      hist.push({ role: "assistant", content: msg, error: true, at: Date.now() });
    }
    if (hist.length > 60) hist.splice(0, hist.length - 60);
    changed(); drawLog(); send.disabled = false; send.textContent = "Invia";
  };
  ta.onkeydown = (e) => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) send.click(); };
  drawLog();
  return [h("h3", {}, "🤖 AI Copilot"), h("p", { class: "small", style: "margin:0;opacity:.8" }, "AI Director · contesto: " + project.title), task, log, ta, h("div", { class: "row spread" }, h("span", { class: "small", style: "opacity:.7" }, "Ctrl+Invio"), h("div", { class: "row" }, btn("Pulisci", () => { hist.length = 0; changed(); drawLog(); }, "btn sm ghost" + (compact ? "" : "")), send))];
}
function toggleDock() {
  const dock = $("#dock"), main = $("#main");
  if (!project) return;
  if (dock.hidden) { dock.replaceChildren(...copilotUI(true)); dock.hidden = false; main.classList.add("with-dock"); $$("#dock .btn.ghost").forEach((b) => { b.style.setProperty("--fg", "#fff"); b.style.borderColor = "#fff"; }); }
  else { dock.hidden = true; main.classList.remove("with-dock"); }
}
VIEWS.copilot = async () => {
  const box = h("div", { class: "copilot-dock", style: "position:static;height:70vh" }, ...copilotUI(false));
  return [head("AI Copilot", "Assistente alla direzione creativa: conosce brief, personaggi, ambientazioni, regole e sceneggiatura del progetto aperto. Le risposte sono suggerimenti: la decisione resta allo staff."),
    h("p", { class: "notice info" }, "Integrazione reale tramite la funzione sicura Supabase “ai-director” (chiave API solo lato server). Se non è ancora distribuita, il Copilot lo segnala invece di simulare risposte."), box];
};

// ================================================================ CONTROLLO QUALITÀ
function qcChecks() {
  const d = D(), pages = d.script.pages, panels = pages.flatMap((p) => p.panels);
  const dl = panels.flatMap((p) => p.dialogues || []);
  const known = new Set(d.characters.map((c) => c.name));
  const check = (ok, warn, label, detail) => ({ st: ok ? "ok" : warn ? "warn" : "err", label, detail });
  return [
    check(!!d.brief.synopsis && d.brief.synopsis.length > 50, false, "Brief e sinossi compilati", d.brief.synopsis ? d.brief.synopsis.length + " caratteri" : "Sinossi mancante"),
    check(pages.length >= (d.brief.target_pages || 1), pages.length > 0, "Numero di pagine", `${pages.length} / ${d.brief.target_pages || "?"} previste`),
    check(panels.every((p) => p.action?.trim()), panels.some((p) => p.action?.trim()), "Ogni vignetta ha una descrizione", `${panels.filter((p) => !p.action?.trim()).length} senza azione`),
    check(panels.every((p) => p.image), panels.some((p) => p.image), "Ogni vignetta ha un'immagine", `${panels.filter((p) => !p.image).length} vignette senza immagine`),
    check(d.characters.length > 0 && d.characters.every((c) => c.main && c.appearance), d.characters.length > 0, "Character Bible completa", `${d.characters.filter((c) => !c.main || !c.appearance).length} personaggi senza immagine o descrizione`),
    check(dl.every((x) => !x.character || known.has(x.character) || x.character === "Narratore"), false, "Battute assegnate a personaggi della Bible", `${dl.filter((x) => x.character && !known.has(x.character) && x.character !== "Narratore").length} battute con personaggio sconosciuto`),
    check(dl.every((x) => words(x.text) <= 25), false, "Battute entro 25 parole", `${dl.filter((x) => words(x.text) > 25).length} troppo lunghe`),
    check(dl.every((x) => x.text?.trim()), false, "Nessun balloon vuoto", `${dl.filter((x) => !x.text?.trim()).length} vuoti`),
    check(d.identity.style && d.identity.palettes?.length, !!d.identity.style, "Identità visiva definita", d.identity.style || "Stile non scelto"),
    check(d.continuity.log.every((l) => l.resolved), false, "Incongruenze di continuità risolte", `${d.continuity.log.filter((l) => !l.resolved).length} aperte`),
    check(dl.length === 0 || dl.every((x) => d.lettering.checked[x.id]), dl.some((x) => d.lettering.checked[x.id]), "Lettering impaginato", `${dl.filter((x) => d.lettering.checked[x.id]).length}/${dl.length}`),
  ];
}
const PRINT_CHECKS = ["Formato finale confermato (A4 210×297 mm o formato cliente)", "Abbondanza 3 mm su ogni lato per la stampa", "Testi e balloon entro il margine di sicurezza (5 mm)", "Risoluzione immagini ≥ 300 dpi alla dimensione di stampa", "Profilo colore verificato con la tipografia (CMYK se richiesto)", "Font incorporati o testi convertiti", "Numerazione pagine e copertina verificate", "Revisione finale del cliente approvata", "PDF finale caricato nel modulo Produzione e consegne"];
VIEWS.qc = async () => {
  const items = qcChecks(), M = D().qc.manual;
  const score = Math.round((items.filter((i) => i.st === "ok").length + PRINT_CHECKS.filter((c) => M[c]).length) / (items.length + PRINT_CHECKS.length) * 100);
  return [head("Controllo qualità", `Punteggio di prontezza: ${score}%`, btn("↻ Ricalcola", render, "btn sm ghost")),
    h("div", { class: "grid g2" },
      h("section", { class: "panel flat" }, h("h3", {}, "Verifiche automatiche"), items.map((i) => h("div", { class: "qc-item" }, h("span", { class: "st " + i.st }, i.st === "ok" ? "✓" : i.st === "warn" ? "!" : "✕"), h("div", {}, h("strong", {}, i.label), h("div", { class: "small muted" }, i.detail))))),
      h("section", { class: "panel flat" }, h("h3", {}, "Checklist di stampa e consegna"), PRINT_CHECKS.map((c) => h("label", { class: "check", style: "padding:8px 0;border-bottom:1px dashed var(--line);margin:0" }, (() => { const x = h("input", { type: "checkbox", checked: !!M[c] }); x.onchange = () => { M[c] = x.checked; changed(); }; return x; })(), c))))];
};

// ================================================================ ESPORTA E CONSEGNA
async function exportBiblePdf() {
  if (!window.jspdf) return toast("Libreria PDF non ancora caricata, riprova tra un istante.", "err");
  const pdf = new window.jspdf.jsPDF({ unit: "mm", format: "a4" });
  const W = 210; let y = 20;
  pdf.setFont("helvetica", "bold"); pdf.setFontSize(22); pdf.text(project.title, 15, y); y += 8;
  pdf.setFontSize(12); pdf.setFont("helvetica", "normal"); pdf.text("Character Bible · Strumstrip Studio Folio · " + new Date().toLocaleDateString("it-IT"), 15, y);
  for (const c of D().characters) {
    pdf.addPage(); y = 20;
    pdf.setFont("helvetica", "bold"); pdf.setFontSize(20); pdf.text(c.name || "Personaggio", 15, y); y += 7;
    pdf.setFont("helvetica", "normal"); pdf.setFontSize(11); pdf.text([c.role, c.age && "età " + c.age].filter(Boolean).join(" · "), 15, y); y += 6;
    if (c.main) { try { const u = await S.refUrl(c.main); const img = await loadImage(u); const k = Math.min(80 / img.width, 80 / img.height); pdf.addImage(toJpeg(img), "JPEG", W - 15 - img.width * k, 14, img.width * k, img.height * k); } catch {} }
    (c.palette || []).forEach((col, i) => { pdf.setFillColor(col); pdf.rect(15 + i * 9, y, 7, 7, "F"); }); y += 12;
    for (const [label, text] of [["Aspetto", c.appearance], ["Abbigliamento", c.outfit], ["Personalità", c.personality], ["Voce", c.voice], ["Segni distintivi e continuità", c.marks], ["Note", c.notes]]) {
      if (!text) continue;
      pdf.setFont("helvetica", "bold"); pdf.text(label, 15, y); y += 5; pdf.setFont("helvetica", "normal");
      const lines = pdf.splitTextToSize(text, 100); pdf.text(lines, 15, y); y += lines.length * 5 + 4;
    }
    const imgs = [...(c.expressions || []), ...(c.poses || []), ...Object.values(c.turnaround || {}).filter(Boolean)].slice(0, 8);
    let x = 15; y = Math.max(y, 100) + 4;
    for (const r of imgs) { try { const img = await loadImage(await S.refUrl(r)); const k = 40 / Math.max(img.width, img.height); if (x + img.width * k > W - 15) { x = 15; y += 44; } if (y > 250) break; pdf.addImage(toJpeg(img), "JPEG", x, y, img.width * k, img.height * k); x += img.width * k + 4; } catch {} }
  }
  pdf.save(project.title + " - Character Bible.pdf");
}
function loadImage(src) { return new Promise((ok, no) => { const i = new Image(); i.crossOrigin = "anonymous"; i.onload = () => ok(i); i.onerror = no; i.src = src; }); }
function toJpeg(img) { const c = document.createElement("canvas"); const k = Math.min(1, 1200 / Math.max(img.width, img.height)); c.width = img.width * k; c.height = img.height * k; const g = c.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height); return c.toDataURL("image/jpeg", .85); }
VIEWS.export = async () => [head("Esporta e consegna", "Backup, documenti di produzione e passaggio alla consegna al cliente."),
  h("div", { class: "grid g2" },
    h("section", { class: "panel flat" }, h("h3", {}, "Backup e trasferimento"), h("p", { class: "small muted" }, "File JSON completo del progetto (testi, struttura e riferimenti alle immagini). Reimportabile da “Progetti → Importa JSON”."),
      btn("Scarica progetto (.json)", () => download(project.title + ".strumstrip.json", JSON.stringify({ format: "strumstrip-folio-project", version: 21, exported_at: new Date().toISOString(), title: project.title, kind: project.kind, status: project.status, data: project.data }, null, 1), "application/json"), "btn sm ink")),
    h("section", { class: "panel flat" }, h("h3", {}, "Documenti di produzione"), h("div", { class: "row" },
      btn("Sceneggiatura (.txt)", () => download(project.title + " - sceneggiatura.txt", scriptText()), "btn sm"),
      btn("Character Bible (PDF)", exportBiblePdf, "btn sm"),
      btn("Copione lettering (.txt)", () => { section = "lettering"; render(); }, "btn sm ghost"))),
    h("section", { class: "panel flat" }, h("h3", {}, "Tavole finali"), h("p", { class: "small muted" }, "Le tavole si esportano da Creative Studio in PNG, JPG o PDF (singola tavola o tutte le tavole del progetto in un PDF A4)."),
      btn("Apri Creative Studio", () => open(creativeUrl({ export: "all" }), "_blank"), "btn sm")),
    h("section", { class: "panel flat" }, h("h3", {}, "Consegna al cliente"), h("p", { class: "small muted" }, "Il PDF finale si carica nel modulo Produzione (storage privato); il cliente lo scarica dall'Area clienti quando l'ordine è “Consegnato”."),
      h("div", { class: "row" }, h("a", { class: "btn sm", href: "production-cloud.html", target: "_blank", rel: "noopener" }, "Produzione e consegne"), h("a", { class: "btn sm ghost", href: "admin.html#orders" }, "Stato ordine (Admin)"))))];

// ================================================================ VERSIONI
VIEWS.versions = async () => {
  const v = await S.listVersions(project.id);
  return [head("Versioni", `Versione corrente v${project.version || 1}. Ogni salvataggio conserva la versione precedente (ultime 40).`),
    v.length ? h("div", { class: "table-wrap" }, h("table", {}, h("thead", {}, h("tr", {}, ["Versione", "Salvata", ""].map((x) => h("th", {}, x)))), h("tbody", {}, v.map((x) => h("tr", {}, h("td", {}, "v" + x.version), h("td", {}, new Date(x.saved_at).toLocaleString("it-IT")),
      h("td", {}, btn("Ripristina", async () => { if (!confirm(`Ripristinare la v${x.version}? Lo stato attuale resterà disponibile come versione.`)) return; const full = await S.getVersion(project.id, x.id); project.data = { ...S.emptyData(), ...full.data }; changed(); await save(); toast("Versione ripristinata", "ok"); render(); }, "btn sm"))))))) : h("p", { class: "notice" }, "Nessuna versione precedente.")];
};

// ================================================================ MODULI CLASSICI
VIEWS.classic = async () => [head("Moduli classici", "Gli strumenti delle versioni precedenti restano disponibili e collegati agli stessi dati Supabase."),
  h("div", { class: "grid g3" }, [["studio-one.html", "Folio Studio One", "Shell con login unico e 9 moduli (Dashboard ordini, Creative Lab, Visual Asset, Comic Layout, Produzione, Originals Publishing, Cover Design, AI Director, Creative Studio 20)"], ["creative-cloud.html", "Creative Lab Cloud", "Personaggi e storyboard su Supabase (comics, characters, panels) con trasferimento al Comic Layout"], ["production-cloud.html", "Produzione e consegne", "Anteprime protette e PDF finali nello storage privato"], ["comic-layout.html", "Comic Layout", "Impaginazione con preset, balloon e lettura a doppia pagina"], ["cover-studio.html", "Cover Design", "Copertine fronte/retro"], ["originals-studio.html", "Originals Publishing", "Catalogo editoriale e business studio locale"], ["visual-assets.html", "Visual Asset Manager", "Archivio illustrazioni locale"], ["creative-studio-20-0-1.html", "AI Director 20 · Creative Memory Engine", "Memoria creativa e prompt multi-motore"], ["ai-director.html", "AI Director (locale)", "Pianificazione in nove fasi"]].map(([href, t2, d]) => h("a", { class: "panel flat", href, target: "_blank", rel: "noopener", style: "text-decoration:none" }, h("h3", { style: "font-size:18px" }, t2), h("p", { class: "small muted", style: "margin:0" }, d))))];

// ================================================================ avvio
async function start() {
  await S.detectMode();
  $("#mode-tag").textContent = S.mode === "cloud" ? "☁ Cloud" : "💾 Locale";
  $("#mode-tag").className = "tag " + (S.mode === "cloud" ? "ok" : "warn");
  $("#to-admin").hidden = S.mode !== "cloud";
  assets = await S.listAssets().catch(() => S.BUILTIN_ASSETS);
  await route();
}
$("#logout").onclick = async () => { await save(); await auth.signOut(); location.hash = ""; location.reload(); };
$("#offline").onclick = async () => { $("#gate").hidden = true; $("#shell").hidden = false; await start(); };
requireStaff({ onReady: start });
