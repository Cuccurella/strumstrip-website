// Strumstrip — Configuratore fumetto personalizzato (v21)
// Compatibilità: il preventivo viene registrato in public.quotes con lo stesso formato
// già testato (customer_id, title, package, pages, price, status:'pending', project_brief),
// così Admin, Creative Lab e la conversione preventivo → ordine continuano a funzionare.
import { initSite, $, $$, h, t, onLang, money, applyLang, toast } from "./site.js";
import { getPricing, getStyles, quote } from "./catalog.js";
import { auth, db, storage, ApiError } from "./sb.js";

initSite();
const DRAFT = "strumstrip.configurator.draft.v21";
const MAX_PHOTOS = 8, MAX_MB = 10;
const [{ data: pricing, source: pricingSource }, { data: styles }] = await Promise.all([getPricing(), getStyles()]);
const params = new URLSearchParams(location.search);

let step = 0, photos = [], photoUrls = [], submitting = false, sent = false;
let state = {
  package: pricing.packages.find((p) => p.featured)?.code || pricing.packages[0].code,
  style: styles[0]?.name || "European Comic",
  extras: {},
  chars: [{ name: "", role: "", look: "", personality: "" }, { name: "", role: "", look: "", personality: "" }],
};

// ---------- bozza ----------
const FIELDS = ["genre", "occasion", "gift-date", "gift-for", "format", "title", "setting", "tone", "story", "ending", "dedication", "style-other"];
function saveDraft() {
  const d = { ...state, fields: Object.fromEntries(FIELDS.map((id) => [id, $("#" + id).value])) };
  try { localStorage.setItem(DRAFT, JSON.stringify(d)); } catch {}
}
function loadDraft() {
  try {
    const d = JSON.parse(localStorage.getItem(DRAFT) || "null");
    if (!d) return;
    if (pricing.packages.some((p) => p.code === d.package)) state.package = d.package;
    if (typeof d.style === "string") state.style = d.style;
    if (d.extras && typeof d.extras === "object") state.extras = d.extras;
    if (Array.isArray(d.chars) && d.chars.length) state.chars = d.chars.slice(0, 30);
    for (const [id, v] of Object.entries(d.fields || {})) if (FIELDS.includes(id) && typeof v === "string") $("#" + id).value = v;
  } catch {}
}
loadDraft();
// parametri dall'URL (da home, stili, Originals, vecchio sito) hanno la precedenza
if (params.get("package") && pricing.packages.some((p) => p.code === params.get("package"))) state.package = params.get("package");
if (params.get("style")) {
  const s = params.get("style");
  if (styles.some((x) => x.name === s)) { state.style = s; $("#style-other").value = ""; }
  else if ([...$("#style-other").options].some((o) => o.value === s)) $("#style-other").value = s;
}
if (params.get("genre") && [...$("#genre").options].some((o) => o.value === params.get("genre"))) $("#genre").value = params.get("genre");
if (params.get("occasion") && [...$("#occasion").options].some((o) => o.value === params.get("occasion"))) $("#occasion").value = params.get("occasion");
// data dell'occasione: non nel passato; avviso se troppo vicina (i tempi reali li conferma lo studio)
{ const today = new Date(); $("#gift-date").min = today.toISOString().slice(0, 10); }
function dateNote() {
  const v = $("#gift-date").value, el = $("#date-note");
  $("#b2b-hint").hidden = $("#occasion").value !== "Azienda";
  if (!v) { el.textContent = ""; return; }
  const days = Math.round((new Date(v) - new Date(new Date().toDateString())) / 864e5);
  el.textContent = days < 10 ? t("Data vicina: indicalo nella richiesta, lo studio ti conferma subito se è possibile (anche con l'extra Priorità).", "Close date: the studio will confirm right away if it's feasible (also with the Priority extra).") : t(`Mancano ${days} giorni: lo studio conferma i tempi prima del pagamento.`, `${days} days to go: the studio confirms timing before payment.`);
}
$("#gift-date").addEventListener("change", dateNote); $("#occasion").addEventListener("change", dateNote);
if (params.get("print") === "1") $("#format").value = "print";

const effectiveStyle = () => $("#style-other").value || state.style;
const pkg = () => pricing.packages.find((p) => p.code === state.package);

// ---------- STEP 1: formato, stile, extra ----------
function renderPackages() {
  $("#pkgs").replaceChildren(...pricing.packages.map((p) => h("label", { class: "choice" },
    h("input", { type: "radio", name: "pkg", value: p.code, checked: p.code === state.package, onchange: () => { state.package = p.code; update(); } }),
    h("span", { class: "face" },
      p.featured ? h("span", { class: "sticker feat" }, t("Consigliato", "Best pick")) : null,
      h("strong", { style: "margin:0" }, p.code), h("b", {}, money(p.price)),
      h("span", { class: "small muted" }, p.pages + (p.pages === 1 ? t(" vignetta", " panel") : t(" pagine", " pages")) + " · " + t(p.label_it, p.label_en))))));
}
function renderStyles() {
  $("#styles").replaceChildren(...styles.map((s) => h("label", { class: "choice" },
    h("input", { type: "radio", name: "style", value: s.name, checked: !$("#style-other").value && s.name === state.style, onchange: () => { state.style = s.name; $("#style-other").value = ""; update(); } }),
    h("span", { class: "face" }, h("img", { src: s.image_url, alt: "", loading: "lazy" }), h("strong", {}, t(s.name, s.name_en))))));
}
function renderExtras() {
  $("#extras").replaceChildren(...pricing.extras.map((ex) => {
    const id = "x-" + ex.id;
    const label = h("label", { for: id }, t(ex.label_it, ex.label_en), h("span", { class: "small muted" }, ex.percent ? "" : " · " + (ex.from ? t("da ", "from ") : "") + money(ex.price) + (ex.unit ? t(" cad.", " each") : "")));
    let control;
    if (ex.unit) {
      const inp = h("input", { id, type: "number", min: 0, max: ex.max ?? 30, step: 1, value: state.extras[ex.id] || 0, inputmode: "numeric" });
      const set = (v) => { inp.value = Math.max(0, Math.min(ex.max ?? 30, Math.floor(Number(v) || 0))); state.extras[ex.id] = Number(inp.value); update(); };
      inp.oninput = () => set(inp.value);
      control = h("span", { class: "stepper" }, h("button", { type: "button", "aria-label": "−", onclick: () => set(Number(inp.value) - 1) }, "−"), inp, h("button", { type: "button", "aria-label": "+", onclick: () => set(Number(inp.value) + 1) }, "+"));
    } else {
      control = h("input", { id, type: "checkbox", checked: !!state.extras[ex.id], style: "width:20px;height:20px;accent-color:var(--ink)", onchange: (e) => { state.extras[ex.id] = e.target.checked ? 1 : 0; update(); } });
    }
    return h("div", { class: "extra" }, label, control);
  }));
}
$("#style-other").onchange = () => { renderStyles(); update(); };

// ---------- STEP 2: personaggi ----------
function renderChars() {
  $("#chars").replaceChildren(...state.chars.map((c, i) => {
    const f = (key, it, en, ph, phEn, max = 300, area = false) => {
      const id = `c${i}-${key}`;
      const inp = h(area ? "textarea" : "input", { id, maxlength: max, placeholder: t(ph, phEn), style: area ? "min-height:70px" : "" });
      inp.value = c[key] || "";
      inp.oninput = () => { c[key] = inp.value; update(false); };
      return h("div", {}, h("label", { for: id }, t(it, en)), inp);
    };
    return h("div", { class: "char-card" },
      state.chars.length > 1 ? h("button", { type: "button", class: "btn sm ghost rm", onclick: () => { state.chars.splice(i, 1); state.extras.people = Math.max(0, state.chars.length - 2); renderExtras(); renderChars(); update(); } }, t("Rimuovi", "Remove")) : null,
      h("strong", {}, t("Personaggio ", "Character ") + (i + 1)),
      h("div", { class: "grid g2" }, f("name", "Nome", "Name", "Es. Anna", "E.g. Anna", 80), f("role", "Ruolo nella storia", "Role in the story", "Es. la protagonista, la nonna", "E.g. the hero, grandma", 120)),
      f("look", "Aspetto", "Appearance", "Capelli, occhiali, abiti, tratti distintivi…", "Hair, glasses, clothes, distinctive traits…", 600, true),
      f("personality", "Carattere e abitudini", "Personality and habits", "Sempre sorridente, ama il caffè…", "Always smiling, loves coffee…", 400));
  }));
  const included = 2;
  $("#char-note").textContent = t(`Il formato include ${included} personaggi principali; ogni personaggio in più si aggiunge come extra.`, `The format includes ${included} main characters; each additional one is added as an extra.`);
}
$("#add-char").onclick = () => {
  if (state.chars.length >= 30) return;
  state.chars.push({ name: "", role: "", look: "", personality: "" });
  const extraChars = Math.max(0, state.chars.length - 2);
  state.extras.people = extraChars; renderExtras();
  renderChars(); update();
  $(`#c${state.chars.length - 1}-name`).focus();
};

// ---------- foto ----------
function addFiles(list) {
  let skipped = 0;
  for (const f of list) {
    if (photos.length >= MAX_PHOTOS || !/^image\/(jpeg|png|webp)$/.test(f.type) || f.size > MAX_MB * 1048576) { skipped++; continue; }
    if (photos.some((p) => p.name === f.name && p.size === f.size)) continue;
    photos.push(f);
  }
  $("#photo-err").textContent = skipped ? t(`${skipped} file non aggiunti: controlla formato, dimensione (max ${MAX_MB} MB) e limite di ${MAX_PHOTOS} foto.`, `${skipped} files not added: check type, size (max ${MAX_MB} MB) and the ${MAX_PHOTOS}-photo limit.`) : "";
  renderThumbs(); update(false);
}
function renderThumbs() {
  photoUrls.forEach(URL.revokeObjectURL); photoUrls = [];
  $("#thumbs").replaceChildren(...photos.map((f, i) => {
    const url = URL.createObjectURL(f); photoUrls.push(url);
    return h("figure", {}, h("img", { src: url, alt: t("Foto ", "Photo ") + (i + 1) }), h("figcaption", {}, f.name),
      h("button", { type: "button", "aria-label": t("Rimuovi ", "Remove ") + f.name, onclick: () => { photos.splice(i, 1); renderThumbs(); update(false); } }, "×"));
  }));
}
const drop = $("#drop");
drop.onclick = () => $("#photos").click();
drop.onkeydown = (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); $("#photos").click(); } };
$("#photos").onchange = (e) => { addFiles(e.target.files); e.target.value = ""; };
for (const ev of ["dragenter", "dragover"]) drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.add("over"); });
for (const ev of ["dragleave", "drop"]) drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.remove("over"); });
drop.addEventListener("drop", (e) => addFiles(e.dataTransfer.files));

// ---------- riepilogo / prezzo ----------
function current() { return quote(pricing, { code: state.package, extras: state.extras, print: $("#format").value === "print" }); }
function charsText() {
  return state.chars.filter((c) => c.name || c.look || c.role || c.personality)
    .map((c, i) => `${i + 1}. ${c.name || t("Senza nome", "Unnamed")}${c.role ? " — " + c.role : ""}${c.look ? "\n   Aspetto: " + c.look : ""}${c.personality ? "\n   Carattere: " + c.personality : ""}`).join("\n") || "Da definire";
}
// Brief: stesse chiavi del configuratore precedente (lette da Admin e Creative Lab) + nuove chiavi testuali
function brief() {
  const q = current();
  return {
    "Pacchetto": `${q.pkg.code} — ${q.pkg.pages} pagine`,
    "Pagine totali": String(q.pages),
    "Genere": $("#genre").value,
    "Stile": effectiveStyle(),
    "Occasione": $("#occasion").value,
    "Data dell'occasione": $("#gift-date").value ? new Date($("#gift-date").value).toLocaleDateString("it-IT", { day: "numeric", month: "long", year: "numeric" }) : "Da definire",
    "Destinatari del regalo": $("#gift-for").value.trim() || "—",
    "Personaggi": String(state.chars.length),
    "Descrizione personaggi": charsText(),
    "Formato": $("#format").selectedOptions[0].textContent,
    "Extra selezionati": q.lines.slice(1).map((l) => l.label_it + (l.qty > 1 ? " × " + l.qty : "")).join(", ") || "Nessuno",
    "Titolo": $("#title").value.trim() || "Da definire",
    "Ambientazione": $("#setting").value.trim() || "Da definire",
    "Tono": $("#tone").value,
    "Storia e dialoghi": $("#story").value.trim() || "Da definire",
    "Finale": $("#ending").value.trim() || "—",
    "Dedica": $("#dedication").value.trim() || "—",
    "Foto di riferimento": photos.length ? `${photos.length} foto caricate nello storage privato` : "Nessuna",
    "Prezzo indicativo": money(q.total) + (q.from ? " (base, da confermare)" : ""),
    "Origine": "configuratore v21",
    extras: q.lines.slice(1).map((l) => ({ id: l.id, name: l.label_it, n: l.qty, price: l.amount, percent: l.percent || null })),
  };
}

function update(full = true) {
  const q = current();
  $("#total").textContent = (q.from ? t("da ", "from ") : "") + money(q.total);
  $("#total-note").textContent = q.print ? t("Stampa e spedizione quotate a parte.", "Printing and shipping quoted separately.") : t("IVA e condizioni finali confermate dallo studio.", "VAT and final terms confirmed by the studio.");
  $("#lines").replaceChildren(...q.lines.map((l) => h("li", {}, h("span", {}, t(l.label_it, l.label_en) + (l.qty > 1 ? " × " + l.qty : "")), h("strong", {}, l.percent ? "+" + l.percent + "%" : money(l.amount)))));
  $("#pricing-note").textContent = t(pricing.notes_it || "Prezzo di riferimento: 50 € per 10 pagine.", pricing.notes_en || "Reference price: €50 for 10 pages.") + (pricingSource === "static" ? "" : "");
  $("#m-pkg").textContent = q.pkg.code;
  $("#m-pages").textContent = q.pages + t(" pag.", " pp.");
  const st = styles.find((s) => s.name === effectiveStyle());
  $("#mock").style.backgroundImage = st ? `url("${st.image_url}")` : "url('assets/brand/sketch-strummy-studio.webp')";
  $("#m-title").firstChild.textContent = $("#title").value.trim() || t("La tua storia", "Your story");
  $("#m-sub").textContent = effectiveStyle() + " · " + $("#genre").value;
  $("#story-n").textContent = $("#story").value.length;
  if (step === 3) renderRecap();
  saveDraft();
}
function renderRecap() {
  const b = brief();
  $("#recap").replaceChildren(...Object.entries(b).filter(([k]) => !["extras", "Origine"].includes(k)).flatMap(([k, v]) => [h("dt", {}, k), h("dd", {}, v)]));
}

// ---------- navigazione passi ----------
function validate(s) {
  $("#err").textContent = "";
  if (s === 1) {
    if (!state.chars.some((c) => c.name.trim())) { $("#err").textContent = t("Indica almeno il nome di un personaggio.", "Enter at least one character name."); $("#c0-name")?.focus(); return false; }
    if (photos.length && !$("#photo-consent").checked) { $("#err").textContent = t("Conferma di avere il diritto di condividere le foto.", "Please confirm you have the right to share the photos."); $("#photo-consent").focus(); return false; }
  }
  if (s === 2 && $("#story").value.trim().length < 30) { $("#err").textContent = t("Racconta la storia in almeno qualche frase (min. 30 caratteri).", "Describe the story in at least a few sentences (min. 30 characters)."); $("#story").focus(); return false; }
  return true;
}
function go(n) {
  if (sent) return;
  if (n > step) for (let s = step; s < n; s++) if (!validate(s)) { show(s); return; }
  show(n);
}
function show(n) {
  step = n;
  $$(".stage").forEach((s) => s.hidden = Number(s.dataset.stage) !== n);
  $$("#steps button").forEach((b, i) => { b.classList.toggle("done", i < n); if (i === n) b.setAttribute("aria-current", "step"); else b.removeAttribute("aria-current"); });
  $("#back").style.visibility = n === 0 ? "hidden" : "visible";
  $("#next").hidden = n === 3;
  if (n === 3) renderRecap();
  const top = $("#steps").getBoundingClientRect().top + scrollY - 90;
  if (scrollY > top) scrollTo({ top, behavior: "smooth" });
}
$("#next").onclick = () => go(step + 1);
$("#back").onclick = () => show(Math.max(0, step - 1));
$$("#steps button").forEach((b) => b.onclick = () => go(Number(b.dataset.step)));
$("#form").addEventListener("input", (e) => { if (FIELDS.includes(e.target.id)) update(); });
$("#form").addEventListener("change", (e) => { if (FIELDS.includes(e.target.id)) update(); });
$("#form").onsubmit = (e) => e.preventDefault();

// ---------- autenticazione inline ----------
let mode = "login";
function renderAuth() {
  const u = auth.user;
  $("#signed").hidden = !u; $("#unsigned").hidden = !!u;
  if (u) $("#who").textContent = u.email;
  $("#reg-name-row").hidden = mode !== "register";
  $("#tab-login").setAttribute("aria-selected", String(mode === "login"));
  $("#tab-reg").setAttribute("aria-selected", String(mode === "register"));
  $("#auth-go").textContent = mode === "login" ? t("Accedi", "Sign in") : t("Crea account", "Create account");
  $("#a-pass").autocomplete = mode === "login" ? "current-password" : "new-password";
}
$("#tab-login").onclick = () => { mode = "login"; renderAuth(); };
$("#tab-reg").onclick = () => { mode = "register"; renderAuth(); };
$("#logout").onclick = async () => { await auth.signOut(); renderAuth(); };
$("#auth-go").onclick = async () => {
  const email = $("#a-email").value.trim(), pass = $("#a-pass").value;
  $("#auth-err").textContent = "";
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) { $("#auth-err").textContent = t("Email non valida.", "Invalid email."); return; }
  if (pass.length < 8) { $("#auth-err").textContent = t("La password deve avere almeno 8 caratteri.", "Password must be at least 8 characters."); return; }
  const b = $("#auth-go"); b.disabled = true;
  try {
    if (mode === "register") {
      const r = await auth.signUp(email, pass, $("#a-name").value.trim());
      if (r?.access_token) { await auth.signIn(email, pass); }
      else { $("#auth-err").className = "form-ok"; $("#auth-err").textContent = t("Account creato! Conferma l'email dal link ricevuto, poi accedi qui: la bozza resta salvata.", "Account created! Confirm your email from the link you received, then sign in here: your draft is saved."); mode = "login"; renderAuth(); return; }
    } else await auth.signIn(email, pass);
    $("#a-pass").value = "";
    if (auth.session?.admin) toast(t("Stai usando un account amministratore: per un ordine cliente usa un account cliente.", "You're signed in as admin: use a customer account for customer orders."), "err");
    renderAuth();
  } catch (e) { $("#auth-err").className = "form-error"; $("#auth-err").textContent = e.message; }
  finally { b.disabled = false; }
};
auth.onChange(renderAuth);

// ---------- invio ----------
const safeName = (n) => n.normalize("NFD").replace(/[^\w.-]+/g, "_").slice(-60);
$("#submit").onclick = async () => {
  if (submitting || sent) return;
  $("#submit-err").textContent = "";
  for (const s of [0, 1, 2]) if (!validate(s)) { show(s); return; }
  if (!$("#terms").checked) { $("#submit-err").textContent = t("Accetta condizioni di vendita e informativa privacy.", "Please accept the terms of sale and privacy notice."); $("#terms").focus(); return; }
  if (!auth.user) { $("#submit-err").textContent = t("Accedi o registrati per inviare la richiesta.", "Sign in or register to send the request."); $("#a-email").focus(); return; }
  if (await auth.isAdmin()) { $("#submit-err").textContent = t("Usa un account cliente, non amministratore.", "Use a customer account, not an admin one."); return; }
  submitting = true; $("#submit").disabled = true;
  const status = (m) => $("#submit-status").textContent = m;
  const q = current(), b = brief();
  let attempted = false;
  try {
    // 1. preventivo (stesso formato già testato)
    status(t("Registrazione della richiesta…", "Saving your request…"));
    if (photos.length) b["Foto di riferimento"] = `${photos.length} foto (archivio privato strumstrip-references)`;
    attempted = true;
    const rows = await db.insert("quotes", {
      customer_id: auth.user.id,
      title: $("#title").value.trim() || "Nuovo fumetto",
      package: q.pkg.code,
      pages: q.pages,
      price: q.total,
      status: "pending",
      project_brief: b,
    });
    if (!Array.isArray(rows) || rows.length !== 1 || !rows[0].id) throw new ApiError(t("Registrazione non confermata", "Not confirmed"), 0);
    const quoteId = rows[0].id;
    // 2. foto di riferimento: sistema esistente (bucket strumstrip-references + tabella project_references, cartella {cliente}/{preventivo}/)
    let failed = 0;
    for (const [i, f] of photos.entries()) {
      status(t(`Caricamento foto ${i + 1} di ${photos.length}…`, `Uploading photo ${i + 1} of ${photos.length}…`));
      try {
        const path = `${auth.user.id}/${quoteId}/${String(i + 1).padStart(2, "0")}-${safeName(f.name)}`;
        await storage.upload("strumstrip-references", path, f);
        await db.insert("project_references", { customer_id: auth.user.id, quote_id: quoteId, category: "other", file_path: path, original_name: f.name.slice(0, 200) });
      } catch { failed++; }
    }
    if (failed) toast(t(`${failed} foto non caricate: puoi inviarle allo studio dalla pagina Contatti indicando il riferimento.`, `${failed} photos not uploaded: send them via the Contact page quoting the reference.`), "err");
    sent = true;
    try { localStorage.removeItem(DRAFT); } catch {}
    $("#ref").textContent = rows[0].id;
    $$(".stage").forEach((s) => s.hidden = true);
    $("#nav-actions").hidden = true; $("#done").hidden = false; applyLang($("#done"));
    $("#done").scrollIntoView({ behavior: "smooth", block: "center" });
  } catch (e) {
        $("#submit-err").textContent = attempted
      ? t("Invio non confermato: controlla i preventivi nell'area clienti prima di riprovare, per evitare duplicati. ", "Not confirmed: check your quotes in your area before retrying, to avoid duplicates. ") + e.message
      : e.message;
    status("");
  } finally { submitting = false; $("#submit").disabled = sent; }
};
$("#new").onclick = () => { location.href = "configuratore.html"; };

// scheda testuale scaricabile (funzione preservata dal configuratore precedente)
$("#download").onclick = () => {
  const b = brief();
  const text = "STRUMSTRIP — SCHEDA PROGETTO\n\n" + Object.entries(b).filter(([k]) => k !== "extras").map(([k, v]) => k + ": " + v).join("\n\n") + "\n\nRichiesta non ancora inviata.";
  const a = h("a", { href: URL.createObjectURL(new Blob([text], { type: "text/plain;charset=utf-8" })), download: "strumstrip-progetto.txt" });
  document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
};

// ---------- avvio ----------
function renderAll() { renderPackages(); renderStyles(); renderExtras(); renderChars(); renderAuth(); update(); }
renderAll(); show(0); dateNote();
onLang(renderAll);
