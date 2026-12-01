// Strumstrip — Area clienti v21: ordini con avanzamento, preventivi, anteprime protette,
// richieste di revisione, consegne, acquisti Shop, notifiche e profilo.
// Le query filtrano per customer_id, ma l'isolamento reale dei dati è garantito dalle RLS su Supabase.
import { initSite, $, $$, h, t, onLang, money, date, applyLang, toast } from "./site.js";
import { auth, db, storage, eq, missingTable } from "./sb.js";

initSite();
const STAGES = [["brief", "Brief", "Brief"], ["storyboard", "Storyboard", "Storyboard"], ["illustration", "Illustrazioni", "Illustration"], ["revision", "Revisioni", "Revisions"], ["ready", "Pronto", "Ready"], ["delivered", "Consegnato", "Delivered"]];
const QSTATUS = { pending: ["In valutazione", "Under review", "warn"], accepted: ["Accettato · in produzione", "Accepted · in production", "ok"], rejected: ["Non accettato", "Declined", "err"], expired: ["Scaduto", "Expired", ""] };
let tab = new URLSearchParams(location.search).get("tab") || "orders";
let data = {};
const urls = [];

// ---------- login / registrazione ----------
let mode = "login";
function authView() {
  const signed = !!auth.user;
  $("#login-view").hidden = signed; $("#app-view").hidden = !signed;
  if (signed) { $("#me").textContent = auth.user.email; load(); }
}
function setMode(m) {
  mode = m;
  $("#m-login").className = "btn sm" + (m === "login" ? "" : " ghost"); $("#m-login").setAttribute("aria-selected", String(m === "login"));
  $("#m-reg").className = "btn sm" + (m === "register" ? "" : " ghost"); $("#m-reg").setAttribute("aria-selected", String(m === "register"));
  $("#name-row").hidden = $("#reg-consent").hidden = m !== "register";
  $("#auth-btn").textContent = m === "login" ? t("Accedi", "Sign in") : t("Crea il mio account", "Create my account");
  $("#pass").autocomplete = m === "login" ? "current-password" : "new-password";
  $("#auth-msg").textContent = "";
}
$("#m-login").onclick = () => setMode("login");
$("#m-reg").onclick = () => setMode("register");
if (new URLSearchParams(location.search).get("mode") === "register") setMode("register");
$("#auth-form").onsubmit = async (e) => {
  e.preventDefault();
  const msg = $("#auth-msg"); msg.className = "form-error"; msg.textContent = "";
  const email = $("#email").value.trim(), pass = $("#pass").value;
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) { msg.textContent = t("Email non valida.", "Invalid email."); return; }
  if (pass.length < 8) { msg.textContent = t("La password deve avere almeno 8 caratteri.", "Password must be at least 8 characters."); return; }
  if (mode === "register" && !$("#consent").checked) { msg.textContent = t("Conferma di aver letto l'informativa privacy.", "Please confirm you read the privacy notice."); return; }
  $("#auth-btn").disabled = true;
  try {
    if (mode === "register") {
      const r = await auth.signUp(email, pass, $("#name").value.trim());
      if (!r?.access_token) { msg.className = "form-ok"; msg.textContent = t("Account creato! Apri il link di conferma che ti abbiamo inviato via email, poi accedi.", "Account created! Open the confirmation link we emailed you, then sign in."); setMode("login"); return; }
    }
    await auth.signIn(email, pass);
    $("#pass").value = "";
    if (auth.session.admin) toast(t("Account staff: per lo studio usa Studio Folio.", "Staff account: use Studio Folio for the studio."));
  } catch (err) { msg.textContent = err.message; }
  finally { $("#auth-btn").disabled = false; }
};
$("#logout").onclick = async () => { await auth.signOut(); data = {}; };
auth.onChange(authView);

// ---------- dati ----------
async function safe(p, fallback = []) { try { return await p; } catch (e) { if (missingTable(e)) return fallback; throw e; } }
async function load() {
  const uid = eq(auth.user.id);
  $("#panel").replaceChildren(h("div", { class: "skeleton", style: "height:180px" }));
  try {
    const [orders, quotes, shop, notes, profile] = await Promise.all([
      db.select("orders", `select=id,title,package,pages,completed_pages,price,status,delivery_date,created_at&customer_id=${uid}&order=created_at.desc&limit=100`),
      db.select("quotes", `select=id,title,package,pages,price,status,created_at&customer_id=${uid}&order=created_at.desc&limit=100`),
      safe(db.select("shop_orders", `select=id,items,total,status,created_at&customer_id=${uid}&order=created_at.desc&limit=50`)),
      safe(db.select("notifications", `select=id,title,body,link,read,created_at&user_id=${uid}&order=created_at.desc&limit=50`)),
      safe(db.select("profiles", `select=id,full_name&id=${uid}`)),
    ]);
    data = { orders, quotes, shop, notes, profile: profile[0] || null };
    if (data.profile?.full_name) $("#hello").textContent = t("Ciao ", "Hi ") + data.profile.full_name.split(" ")[0] + "!";
    const unread = notes.filter((n) => !n.read).length;
    const nb = $('[data-tab="notifications"]'); nb.querySelector(".badge")?.remove(); if (unread) nb.append(h("span", { class: "badge" }, unread));
    render();
  } catch (e) {
    if (e.status === 401) { await auth.signOut(); return; }
    $("#panel").replaceChildren(h("p", { class: "notice err" }, t("Impossibile caricare i dati: ", "Could not load your data: ") + e.message), h("button", { class: "btn sm", onclick: load }, t("Riprova", "Retry")));
  }
}

// ---------- viste ----------
const empty = (it, en, cta) => h("div", { class: "empty-state" }, h("div", { class: "balloon sun" }, t(it, en)), cta);
function render() {
  $$("#tabs button").forEach((b) => b.setAttribute("aria-selected", String(b.dataset.tab === tab)));
  urls.splice(0).forEach(URL.revokeObjectURL);
  const v = { orders: viewOrders, quotes: viewQuotes, shop: viewShop, notifications: viewNotes, profile: viewProfile }[tab] || viewOrders;
  $("#panel").replaceChildren(...[v()].flat());
}
$$("#tabs button").forEach((b) => b.onclick = () => { tab = b.dataset.tab; history.replaceState(null, "", "?tab=" + tab); render(); });

function viewOrders() {
  if (!data.orders.length) return empty("Nessun ordine ancora: quando lo studio accetta un preventivo, lo trovi qui.", "No orders yet: when the studio accepts a quote, it appears here.", h("a", { class: "btn", href: "configuratore.html" }, t("Crea il tuo fumetto", "Create your comic")));
  return data.orders.map((o) => {
    const idx = STAGES.findIndex((s) => s[0] === o.status);
    const pct = o.pages ? Math.round(Math.min(100, (o.completed_pages || 0) / o.pages * 100)) : 0;
    const box = h("article", { class: "panel order" },
      h("div", { class: "order-head" },
        h("div", {}, h("h3", {}, o.title || t("Fumetto", "Comic")), h("div", { class: "small muted" }, `${o.package} · ${o.pages} ${t("pagine", "pages")} · ${money(o.price)} · ${t("ordinato il", "ordered")} ${date(o.created_at)}`)),
        h("span", { class: "tag " + (o.status === "delivered" ? "ok" : "sun") }, idx >= 0 ? t(STAGES[idx][1], STAGES[idx][2]) : o.status)),
      h("div", { class: "track", role: "list", "aria-label": t("Avanzamento", "Progress") }, STAGES.map((s, i) => h("div", { role: "listitem", class: i < idx ? "past" : i === idx ? "now" : "", "aria-current": i === idx ? "step" : false }, t(s[1], s[2])))),
      h("div", { class: "row spread small" }, h("span", {}, t("Tavole completate", "Pages completed") + `: ${o.completed_pages || 0} / ${o.pages}`), h("span", {}, o.delivery_date ? t("Consegna prevista: ", "Expected delivery: ") + date(o.delivery_date) : t("Data di consegna da definire", "Delivery date to be set"))),
      h("div", { class: "bar", style: "margin-top:6px" }, h("span", { style: `width:${pct}%` })));
    const more = h("div", { class: "sub" }, h("button", { class: "btn sm ghost", type: "button", onclick: () => orderDetail(o, more) }, t("Anteprime, revisioni e consegna ▾", "Previews, revisions and delivery ▾")));
    box.append(more);
    return box;
  });
}

async function orderDetail(o, host) {
  host.replaceChildren(h("div", { class: "skeleton", style: "height:90px" }));
  try {
    const [comics, revisions] = await Promise.all([
      db.select("comics", `select=id&order_id=${eq(o.id)}`),
      safe(db.select("revisions", `select=id,page_number,request,status,created_at&order_id=${eq(o.id)}&order=created_at.desc`)),
    ]);
    const panels = comics.length ? await db.select("panels", `select=id,page_number,panel_number,scene,image_path&published=eq.true&comic_id=${eq(comics[0].id)}&order=page_number.asc,panel_number.asc&limit=200`) : [];
    const deliveries = o.status === "delivered" ? await db.select("deliveries", `select=id,file_path,delivered_at&published=eq.true&order_id=${eq(o.id)}`) : [];
    const grid = h("div", { class: "previews" });
    for (const p of panels) {
      const fig = h("figure", {}, h("div", { class: "skeleton", style: "aspect-ratio:3/4" }), h("figcaption", {}, `${t("Pagina", "Page")} ${p.page_number} · ${t("vignetta", "panel")} ${p.panel_number}`));
      grid.append(fig);
      if (p.image_path) storage.blob("strumstrip-private", p.image_path).then((b) => { const u = URL.createObjectURL(b); urls.push(u); fig.firstChild.replaceWith(h("img", { src: u, alt: p.scene || "", loading: "lazy" })); }).catch(() => fig.firstChild.replaceWith(h("p", { class: "small muted" }, t("Immagine non disponibile", "Image unavailable"))));
      else fig.firstChild.replaceWith(h("p", { class: "small muted", style: "aspect-ratio:3/4;display:grid;place-items:center;border:2px dashed var(--line);border-radius:8px" }, p.scene || t("In lavorazione", "In progress")));
    }
    const form = h("form", { class: "grid", style: "grid-template-columns:120px 1fr auto;align-items:end;gap:10px" },
      h("div", {}, h("label", { for: "rp-" + o.id }, t("Pagina", "Page")), h("input", { id: "rp-" + o.id, type: "number", min: 1, max: o.pages, value: 1, required: true })),
      h("div", {}, h("label", { for: "rr-" + o.id }, t("Cosa vuoi modificare?", "What would you like to change?")), h("input", { id: "rr-" + o.id, maxlength: 1000, required: true })),
      h("button", { class: "btn sm" }, t("Invia", "Send")));
    form.onsubmit = async (e) => {
      e.preventDefault();
      const page = Number($("#rp-" + o.id).value), request = $("#rr-" + o.id).value.trim();
      if (!request || page < 1 || page > o.pages) return toast(t("Controlla pagina e richiesta.", "Check page and request."), "err");
      try { await db.insert("revisions", { order_id: o.id, customer_id: auth.user.id, page_number: page, request, status: "open" }); toast(t("Richiesta di revisione inviata.", "Revision request sent."), "ok"); orderDetail(o, host); }
      catch (err) { toast(err.message, "err"); }
    };
    host.replaceChildren(
      h("h4", {}, t("Anteprime protette", "Protected previews")),
      panels.length ? grid : h("p", { class: "small muted" }, t("Le anteprime compariranno qui quando lo studio le pubblica.", "Previews will appear here once the studio publishes them.")),
      h("h4", { style: "margin-top:18px" }, t("Richieste di revisione", "Revision requests")),
      revisions.length ? h("ul", { class: "small" }, revisions.map((r) => h("li", {}, `${t("Pag.", "P.")} ${r.page_number}: ${r.request} — `, h("span", { class: "tag " + (r.status === "open" ? "warn" : "ok") }, r.status === "open" ? t("aperta", "open") : t("chiusa", "closed"))))) : h("p", { class: "small muted" }, t("Nessuna richiesta.", "No requests.")),
      o.status === "delivered" ? null : form,
      h("h4", { style: "margin-top:18px" }, t("Consegna", "Delivery")),
      deliveries.length ? h("div", { class: "row" }, deliveries.map((d) => h("button", { class: "btn ink sm", type: "button", onclick: async () => {
        try { const b = await storage.blob("strumstrip-private", d.file_path); const u = URL.createObjectURL(b); const a = h("a", { href: u, download: d.file_path.split("/").pop() }); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 4000); }
        catch (err) { toast(err.message, "err"); }
      } }, "⬇ " + d.file_path.split("/").pop()))) : h("p", { class: "small muted" }, o.status === "delivered" ? t("File in preparazione.", "File being prepared.") : t("Il file finale sarà scaricabile qui a ordine consegnato.", "The final file will be downloadable here once delivered.")));
  } catch (e) { host.replaceChildren(h("p", { class: "notice err" }, e.message)); }
}

function viewQuotes() {
  if (!data.quotes.length) return empty("Nessun preventivo. Configura il tuo primo fumetto!", "No quotes yet. Configure your first comic!", h("a", { class: "btn", href: "configuratore.html" }, t("Configura", "Configure")));
  return h("div", { class: "table-wrap" }, h("table", {},
    h("thead", {}, h("tr", {}, [t("Data", "Date"), t("Titolo", "Title"), t("Formato", "Format"), t("Pagine", "Pages"), t("Prezzo indicativo", "Estimated price"), t("Stato", "Status"), t("Riferimento", "Reference")].map((x) => h("th", {}, x)))),
    h("tbody", {}, data.quotes.map((q) => { const s = QSTATUS[q.status] || [q.status, q.status, ""]; return h("tr", {}, h("td", {}, date(q.created_at)), h("td", {}, q.title), h("td", {}, q.package), h("td", {}, q.pages), h("td", {}, money(q.price)), h("td", {}, h("span", { class: "tag " + s[2] }, t(s[0], s[1]))), h("td", { class: "small muted" }, String(q.id).slice(0, 8))); }))));
}

function viewShop() {
  if (!data.shop.length) return empty("Nessun acquisto dallo Shop.", "No Shop purchases yet.", h("a", { class: "btn", href: "negozio.html" }, t("Vai allo Shop", "Go to the Shop")));
  const S = { awaiting_payment: [t("In attesa di pagamento", "Awaiting payment"), "warn"], paid: [t("Pagato", "Paid"), "ok"], fulfilled: [t("Evaso", "Fulfilled"), "ok"], cancelled: [t("Annullato", "Cancelled"), "err"] };
  return data.shop.map((o) => h("article", { class: "panel order" },
    h("div", { class: "order-head" }, h("h3", {}, t("Ordine Shop del ", "Shop order of ") + date(o.created_at)), h("span", { class: "tag " + (S[o.status]?.[1] || "") }, S[o.status]?.[0] || o.status)),
    h("ul", { class: "small" }, (o.items || []).map((i) => h("li", {}, `${i.title} · ${i.edition_label} × ${i.qty} — ${money(i.unit_price * i.qty)}`))),
    h("strong", {}, t("Totale: ", "Total: ") + money(o.total)),
    o.status === "awaiting_payment" ? h("p", { class: "notice", style: "margin-top:10px" }, t("Lo studio ti invierà le istruzioni di pagamento. Il pagamento online sarà attivato prossimamente.", "The studio will send you payment instructions. Online payment will be activated soon.")) : null));
}

function viewNotes() {
  if (!data.notes.length) return empty("Nessuna notifica.", "No notifications.");
  return data.notes.map((n) => {
    const el = h("article", { class: "panel flat order", style: n.read ? "opacity:.7" : "" }, h("div", { class: "order-head" }, h("strong", {}, n.title), h("span", { class: "small muted" }, date(n.created_at))), n.body ? h("p", { style: "margin:6px 0 0" }, n.body) : null, n.link ? h("a", { class: "link-arrow small", href: n.link }, t("Apri", "Open")) : null);
    if (!n.read) db.update("notifications", "id=" + eq(n.id), { read: true }).then(() => { n.read = true; }).catch(() => {});
    return el;
  });
}

function viewProfile() {
  const form = h("form", { class: "panel", style: "max-width:560px" },
    h("label", { for: "pf-name" }, t("Nome e cognome", "Full name")), h("input", { id: "pf-name", maxlength: 120, value: data.profile?.full_name || "" }),
    h("label", {}, "Email"), h("input", { value: auth.user.email, disabled: true }),
    h("button", { class: "btn ink", style: "margin-top:16px" }, t("Salva", "Save")),
    h("p", { class: "small muted", style: "margin-top:16px" }, t("Per cambiare password usa ", "To change your password use "), h("a", { href: "account-recovery.html" }, t("il recupero password", "password recovery")), ". ", t("Per esportare o cancellare i tuoi dati scrivi dalla pagina ", "To export or delete your data write from the "), h("a", { href: "contatti.html" }, t("Contatti", "Contact")), t(" (diritti GDPR).", " page (GDPR rights).")));
  form.onsubmit = async (e) => {
    e.preventDefault();
    try { const r = await db.upsert("profiles", { id: auth.user.id, full_name: $("#pf-name").value.trim() }, "id"); data.profile = r[0]; toast(t("Profilo aggiornato.", "Profile updated."), "ok"); }
    catch (err) { toast(err.message, "err"); }
  };
  return form;
}

onLang(() => { setMode(mode); if (auth.user && data.orders) render(); });
setMode(mode);
authView();
