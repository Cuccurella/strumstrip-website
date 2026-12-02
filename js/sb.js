// Strumstrip — client Supabase minimale (REST, Auth, Storage, Functions) senza dipendenze.
// Sessione: sessionStorage (dura finché la scheda è aperta), refresh automatico del token.
import { SUPABASE_URL as BASE, SUPABASE_KEY as KEY } from "./config.js";

const STORE = "strumstrip.session.v21";
let session = null;
const listeners = new Set();

function load() {
  try { session = JSON.parse(sessionStorage.getItem(STORE) || "null"); } catch { session = null; }
}
function persist() {
  try { session ? sessionStorage.setItem(STORE, JSON.stringify(session)) : sessionStorage.removeItem(STORE); } catch {}
  listeners.forEach((fn) => { try { fn(session); } catch {} });
}
load();

export class ApiError extends Error {
  constructor(message, status, details) { super(message); this.status = status; this.details = details; }
}

const MESSAGES = {
  "Invalid login credentials": "Email o password non corretti.",
  "Email not confirmed": "Conferma prima il tuo indirizzo email (controlla la posta).",
  "User already registered": "Esiste già un account con questa email.",
};

async function raw(path, { method = "GET", body, token, headers = {}, timeout = 25000, rawBody = false } = {}) {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), timeout);
  try {
    const res = await fetch(BASE + path, {
      method,
      headers: {
        apikey: KEY,
        ...(rawBody ? {} : { "Content-Type": "application/json" }),
        ...(token ? { Authorization: "Bearer " + token } : {}),
        ...headers,
      },
      body: body === undefined ? undefined : rawBody ? body : JSON.stringify(body),
      credentials: "omit",
      cache: "no-store",
      signal: ctl.signal,
    });
    const text = await res.text();
    let data = null;
    try { data = text ? JSON.parse(text) : null; } catch { data = text; }
    if (!res.ok) {
      const msg = (data && (data.error_description || data.msg || data.message || data.error)) || "HTTP " + res.status;
      throw new ApiError(MESSAGES[msg] || msg, res.status, data);
    }
    return data;
  } catch (e) {
    if (e.name === "AbortError") throw new ApiError("Il server non risponde. Riprova.", 0);
    if (e instanceof ApiError) throw e;
    throw new ApiError("Connessione non disponibile.", 0);
  } finally { clearTimeout(timer); }
}

function setSession(d) {
  if (!d?.access_token) throw new ApiError("Sessione non valida", 401);
  session = {
    access_token: d.access_token,
    refresh_token: d.refresh_token,
    expires_at: Date.now() + (d.expires_in || 3600) * 1000,
    user: { id: d.user.id, email: d.user.email },
    admin: null,
  };
  persist();
  return session;
}

let refreshing = null;
async function token() {
  if (!session) return null;
  if (session.expires_at - Date.now() > 60_000) return session.access_token;
  if (!refreshing) {
    refreshing = raw("/auth/v1/token?grant_type=refresh_token", { method: "POST", body: { refresh_token: session.refresh_token } })
      .then((d) => { const admin = session?.admin; setSession(d); session.admin = admin; persist(); })
      .catch(() => { session = null; persist(); })
      .finally(() => { refreshing = null; });
  }
  await refreshing;
  return session?.access_token ?? null;
}

export const auth = {
  get session() { return session; },
  get user() { return session?.user ?? null; },
  onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); },
  async signIn(email, password) {
    const d = await raw("/auth/v1/token?grant_type=password", { method: "POST", body: { email: email.trim(), password } });
    setSession(d);
    session.admin = await rpc("strumstrip_is_admin").then((v) => v === true).catch(() => false);
    persist();
    return session;
  },
  async signUp(email, password, fullName) {
    const redirect = new URL("area-clienti.html", location.href).href;
    return raw("/auth/v1/signup?redirect_to=" + encodeURIComponent(redirect), {
      method: "POST", body: { email: email.trim(), password, data: { full_name: fullName || "" } },
    });
  },
  async recover(email) {
    const redirect = new URL("account-recovery.html", location.href).href;
    return raw("/auth/v1/recover?redirect_to=" + encodeURIComponent(redirect), { method: "POST", body: { email: email.trim() } });
  },
  async signOut() {
    const t = session?.access_token;
    session = null; persist();
    if (t) await raw("/auth/v1/logout?scope=local", { method: "POST", token: t }).catch(() => {});
  },
  async isAdmin() {
    if (!session) return false;
    if (session.admin === null) { session.admin = await rpc("strumstrip_is_admin").then((v) => v === true).catch(() => false); persist(); }
    return session.admin;
  },
};

// ---------- REST ----------
export async function rest(path, { method = "GET", body, prefer } = {}) {
  const t = await token();
  return raw("/rest/v1/" + path, {
    method, body, token: t,
    headers: prefer ? { Prefer: prefer } : method !== "GET" ? { Prefer: "return=representation" } : {},
  });
}
export const db = {
  select: (table, query = "") => rest(table + (query ? "?" + query : "")),
  insert: (table, row) => rest(table, { method: "POST", body: row }),
  upsert: (table, row, onConflict) => rest(table + (onConflict ? "?on_conflict=" + onConflict : ""), { method: "POST", body: row, prefer: "resolution=merge-duplicates,return=representation" }),
  update: (table, filter, patch) => rest(table + "?" + filter, { method: "PATCH", body: patch }),
  remove: (table, filter) => rest(table + "?" + filter, { method: "DELETE", prefer: "return=minimal" }),
};
export async function rpc(fn, args = {}) {
  const t = await token();
  return raw("/rest/v1/rpc/" + fn, { method: "POST", body: args, token: t });
}
export const eq = (v) => "eq." + encodeURIComponent(v);

// ---------- Storage ----------
export const storage = {
  async upload(bucket, path, file, { upsert = false } = {}) {
    const t = await token();
    const safe = path.split("/").map(encodeURIComponent).join("/");
    await raw(`/storage/v1/object/${bucket}/${safe}`, {
      method: "POST", body: file, token: t, rawBody: true, timeout: 120000,
      headers: { "Content-Type": file.type || "application/octet-stream", "x-upsert": String(upsert), "cache-control": "3600" },
    });
    return path;
  },
  publicUrl: (bucket, path) => `${BASE}/storage/v1/object/public/${bucket}/${path.split("/").map(encodeURIComponent).join("/")}`,
  async signedUrl(bucket, path, expiresIn = 600) {
    const t = await token();
    const safe = path.split("/").map(encodeURIComponent).join("/");
    const d = await raw(`/storage/v1/object/sign/${bucket}/${safe}`, { method: "POST", body: { expiresIn }, token: t });
    return BASE + "/storage/v1" + d.signedURL;
  },
  // download autenticato (rispetta le policy RLS dello storage privato)
  async blob(bucket, path) {
    const t = await token();
    if (!t) throw new ApiError("Sessione scaduta", 401);
    if (path.split("/").some((p) => !p || p === "." || p === "..")) throw new ApiError("Percorso non valido", 400);
    const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), 60000);
    try {
      const r = await fetch(`${BASE}/storage/v1/object/authenticated/${bucket}/${path.split("/").map(encodeURIComponent).join("/")}`, { headers: { apikey: KEY, Authorization: "Bearer " + t }, cache: "no-store", credentials: "omit", signal: ctl.signal });
      if (!r.ok) throw new ApiError("File non disponibile (HTTP " + r.status + ")", r.status);
      return await r.blob();
    } finally { clearTimeout(timer); }
  },
  async remove(bucket, paths) {
    const t = await token();
    return raw(`/storage/v1/object/${bucket}`, { method: "DELETE", body: { prefixes: paths }, token: t });
  },
};

// ---------- Edge Functions ----------
export async function invoke(name, body, { timeout = 180000 } = {}) {
  const t = await token();
  if (!t) throw new ApiError("Accedi per usare questa funzione.", 401);
  return raw("/functions/v1/" + name, { method: "POST", body, token: t, timeout });
}

// Errore "tabella non ancora creata" → permette il fallback ai dati statici
export const missingTable = (e) => e instanceof ApiError && (e.status === 404 || e.details?.code === "PGRST205" || e.details?.code === "42P01");
