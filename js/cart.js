// Carrello Shop (salvato nel browser). L'ordine viene registrato su Supabase solo al checkout,
// con stato "in attesa di pagamento": nessun addebito automatico finché il pagamento non è attivato.
const KEY = "strumstrip.cart.v1";
const listeners = new Set();
let items = [];
try { const v = JSON.parse(localStorage.getItem(KEY) || "[]"); if (Array.isArray(v)) items = v.filter((x) => x && Number.isInteger(x.issue) && typeof x.edition === "string").slice(0, 50); } catch {}

function save() {
  try { localStorage.setItem(KEY, JSON.stringify(items)); } catch {}
  listeners.forEach((fn) => fn(items));
}
export const cart = {
  get items() { return items.slice(); },
  get count() { return items.reduce((s, x) => s + x.qty, 0); },
  onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); },
  add(issue, edition, qty = 1) {
    const it = items.find((x) => x.issue === issue && x.edition === edition);
    if (it) it.qty = Math.min(20, it.qty + qty); else items.push({ issue, edition, qty });
    save();
  },
  setQty(issue, edition, qty) {
    const it = items.find((x) => x.issue === issue && x.edition === edition);
    if (!it) return;
    it.qty = Math.max(0, Math.min(20, Math.floor(qty)));
    if (!it.qty) items = items.filter((x) => x !== it);
    save();
  },
  remove(issue, edition) { items = items.filter((x) => !(x.issue === issue && x.edition === edition)); save(); },
  clear() { items = []; save(); },
};
addEventListener("storage", (e) => { if (e.key === KEY) { try { items = JSON.parse(e.newValue || "[]"); } catch { items = []; } listeners.forEach((fn) => fn(items)); } });
