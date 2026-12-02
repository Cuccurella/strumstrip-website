// Strumstrip — shell condivisa del sito pubblico: header, footer, lingua IT/EN,
// animazioni di ingresso, notifiche toast, utilità comuni.
import { auth } from "./sb.js";
import { CONTACT_EMAIL, VERSION } from "./config.js";

export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];
export const h = (tag, attrs = {}, ...kids) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === false || v == null) continue;
    if (k === "class") e.className = v;
    else if (k === "text") e.textContent = v;
    else if (k.startsWith("on")) e.addEventListener(k.slice(2), v);
    else if (k === "dataset") Object.assign(e.dataset, v);
    else e.setAttribute(k, v === true ? "" : v);
  }
  for (const k of kids.flat()) if (k != null && k !== false) e.append(k.nodeType ? k : document.createTextNode(String(k)));
  return e;
};

// ---------- Lingua ----------
const LANG_KEY = "strumstrip.lang";
export let lang = (() => {
  try { const q = new URLSearchParams(location.search).get("lang"); if (q === "en" || q === "it") return q; return localStorage.getItem(LANG_KEY) || "it"; }
  catch { return "it"; }
})();
export const t = (it, en) => (lang === "en" && en ? en : it);
const langListeners = new Set();
export const onLang = (fn) => langListeners.add(fn);

export function applyLang(root = document) {
  document.documentElement.lang = lang;
  for (const el of $$("[data-en]", root)) {
    if (el.dataset.it === undefined) el.dataset.it = el.innerHTML;
    el.innerHTML = lang === "en" ? el.dataset.en : el.dataset.it;
  }
  for (const el of $$("[data-en-placeholder]", root)) {
    if (el.dataset.itPlaceholder === undefined) el.dataset.itPlaceholder = el.placeholder;
    el.placeholder = lang === "en" ? el.dataset.enPlaceholder : el.dataset.itPlaceholder;
  }
  for (const el of $$("[data-en-aria]", root)) {
    if (el.dataset.itAria === undefined) el.dataset.itAria = el.getAttribute("aria-label") || "";
    el.setAttribute("aria-label", lang === "en" ? el.dataset.enAria : el.dataset.itAria);
  }
  for (const b of $$(".lang")) b.textContent = lang === "en" ? "IT" : "EN";
}
export function setLang(l) {
  lang = l;
  try { localStorage.setItem(LANG_KEY, l); } catch {}
  applyLang();
  langListeners.forEach((fn) => fn(l));
}

// ---------- Formati ----------
export const money = (n, cur = "EUR") => { const v = Number(n) || 0; const d = Number.isInteger(v) ? 0 : 2; return new Intl.NumberFormat(lang === "en" ? "en-IE" : "it-IT", { style: "currency", currency: cur, minimumFractionDigits: d, maximumFractionDigits: 2 }).format(v); };
export const date = (d) => d ? new Intl.DateTimeFormat(lang === "en" ? "en-GB" : "it-IT", { dateStyle: "medium" }).format(new Date(d)) : "—";

// ---------- Toast ----------
export function toast(msg, kind = "") {
  let host = $(".toast-host");
  if (!host) { host = h("div", { class: "toast-host", role: "status", "aria-live": "polite" }); document.body.append(host); }
  const el = h("div", { class: "toast " + kind, text: msg });
  host.append(el);
  setTimeout(() => el.remove(), kind === "err" ? 7000 : 4200);
}

// ---------- Header / footer ----------
const NAV = [
  ["index.html#regali", "Idee regalo", "Gift ideas"],
  ["aziende.html", "Aziende", "Business"],
  ["originals.html", "Originals", "Originals"],
  ["stili.html", "Stili", "Styles"],
  ["negozio.html", "Shop", "Shop"],
  ["biblioteca.html", "Biblioteca", "Library"],
];

function header() {
  const here = location.pathname.split("/").pop() || "index.html";
  const nav = h("nav", { class: "nav", id: "site-nav", "aria-label": "Principale" },
    NAV.map(([href, it, en]) => h("a", { href, "data-en": en, "aria-current": here === href.split("#")[0] && !href.includes("#") ? "page" : false }, it)),
    h("a", { href: "area-clienti.html", id: "nav-account", "data-en": "My account", "aria-current": here === "area-clienti.html" ? "page" : false }, "Area clienti"),
    h("button", { class: "lang", type: "button", "aria-label": "Cambia lingua / Change language", onclick: () => setLang(lang === "en" ? "it" : "en") }, "EN"),
    h("a", { class: "btn sm", href: "configuratore.html", "data-en": "Create your comic" }, "Crea il tuo fumetto"),
  );
  const menu = h("button", { class: "menu-btn", type: "button", "aria-controls": "site-nav", "aria-expanded": "false", "aria-label": "Menu" }, h("span"), h("span"), h("span"));
  menu.onclick = () => { const open = document.body.classList.toggle("menu-open"); menu.setAttribute("aria-expanded", String(open)); };
  nav.addEventListener("click", (e) => { if (e.target.closest("a")) document.body.classList.remove("menu-open"); });
  return h("header", { class: "site-header" },
    h("div", { class: "wrap" },
      h("a", { class: "brand", href: "index.html" }, h("span", { class: "brand-mark", "aria-hidden": "true" }, "S"), h("span", {}, "Strum", h("b", {}, "strip"))),
      menu, nav));
}

function footer() {
  const col = (title, en, links) => h("div", {}, h("h2", { "data-en": en, style: "font-size:13px;letter-spacing:.14em;text-transform:uppercase;color:var(--sun);font-family:var(--f-body);margin:0 0 .8em" }, title), h("ul", {}, links.map(([href, it, en2]) => h("li", {}, h("a", { href, "data-en": en2 }, it)))));
  return h("footer", { class: "site-footer" },
    h("div", { class: "wrap" },
      h("div", { class: "footer-grid" },
        h("div", {},
          h("a", { class: "brand", href: "index.html", style: "color:#fff" }, h("span", { class: "brand-mark" }, "S"), "Strumstrip"),
          h("p", { class: "small", style: "margin-top:14px;max-width:34ch;opacity:.8", "data-en": "Custom comics, graphic novels and illustrated stories. Created with Sketch & Strummy." }, "Fumetti personalizzati, graphic novel e storie illustrate. Creati con Sketch & Strummy."),
          CONTACT_EMAIL ? h("p", { class: "small" }, h("a", { href: "mailto:" + CONTACT_EMAIL }, CONTACT_EMAIL)) : null),
        col("Crea", "Create", [["configuratore.html", "Configuratore", "Configurator"], ["index.html#regali", "Idee regalo", "Gift ideas"], ["aziende.html", "Per le aziende", "For business"], ["stili.html", "Gli 8 stili", "The 8 styles"], ["portfolio.html", "Portfolio", "Portfolio"], ["negozio.html#prezzi", "Prezzi", "Pricing"]]),
        col("Leggi", "Read", [["originals.html", "Strumstrip Originals", "Strumstrip Originals"], ["biblioteca.html", "Digital Library", "Digital Library"], ["negozio.html", "Shop", "Shop"]]),
        col("Aiuto", "Help", [["faq.html", "FAQ", "FAQ"], ["contatti.html", "Contatti", "Contact"], ["area-clienti.html", "Area clienti", "My account"], ["privacy.html", "Privacy", "Privacy"], ["condizioni.html", "Condizioni di vendita", "Terms of sale"]]),
      ),
      h("div", { class: "footer-base" },
        h("span", {}, "© " + new Date().getFullYear() + " Strumstrip · Creative Story Studio"),
        h("span", {}, h("a", { href: "folio.html" }, "Studio"), " · v" + VERSION))));
}

// ---------- Animazioni ----------
export function reveal(root = document) {
  const els = $$(".reveal:not(.in)", root);
  if (!("IntersectionObserver" in window)) { els.forEach((e) => e.classList.add("in")); return; }
  const io = new IntersectionObserver((entries) => {
    for (const en of entries) if (en.isIntersecting) { en.target.classList.add("in"); io.unobserve(en.target); }
  }, { rootMargin: "0px 0px -8% 0px", threshold: .08 });
  els.forEach((e) => io.observe(e));
}

export function initSite({ chrome = true } = {}) {
  document.body.classList.add("page-enter");
  if (chrome) {
    if (!$(".skip")) document.body.prepend(h("a", { class: "skip", href: "#main", "data-en": "Skip to content" }, "Vai al contenuto"));
    $(".skip").after(header());
    document.body.append(footer());
    const hdr = $(".site-header");
    addEventListener("scroll", () => hdr.classList.toggle("scrolled", scrollY > 8), { passive: true });
    const acc = $("#nav-account");
    const upd = () => { if (auth.user) { acc.dataset.it = "Il mio account"; acc.dataset.en = "My account"; } applyLang(acc.parentElement); };
    auth.onChange(upd); upd();
  }
  applyLang();
  reveal();
}

// Escape per testi inseriti in HTML (dove serve innerHTML)
export const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
