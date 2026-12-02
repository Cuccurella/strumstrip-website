// Strumstrip — livello dati condiviso tra Studio Folio e Creative Studio.
// Modalità "cloud": Supabase (studio_projects, studio_pages, studio_assets, bucket studio-assets) con versionamento lato DB.
// Modalità "locale": IndexedDB del browser, usata automaticamente se la migrazione v21 non è ancora applicata
// o se lo staff lavora senza connessione. In entrambe le modalità ogni salvataggio è reale e riapribile.
import { db, storage, eq, missingTable, auth } from "./sb.js";

// ---------- IndexedDB minimale ----------
const DBN = "strumstrip-studio", VER = 1;
function idb() {
  return new Promise((ok, no) => {
    const r = indexedDB.open(DBN, VER);
    r.onupgradeneeded = () => { for (const s of ["projects", "pages", "assets", "blobs", "versions"]) if (!r.result.objectStoreNames.contains(s)) r.result.createObjectStore(s, { keyPath: "id" }); };
    r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error);
  });
}
async function tx(store, mode, fn) {
  const d = await idb();
  return new Promise((ok, no) => { const t = d.transaction(store, mode); const s = t.objectStore(store); const res = fn(s); t.oncomplete = () => ok(res?.result ?? res); t.onerror = () => no(t.error); });
}
const local = {
  all: (store) => tx(store, "readonly", (s) => s.getAll()),
  get: (store, id) => tx(store, "readonly", (s) => s.get(id)),
  put: (store, v) => tx(store, "readwrite", (s) => s.put(v)),
  del: (store, id) => tx(store, "readwrite", (s) => s.delete(id)),
};
const uid = () => crypto.randomUUID();
const now = () => new Date().toISOString();

// ---------- modalità ----------
export let mode = "cloud";
export async function detectMode() {
  if (!auth.user) return (mode = "local");
  try { await db.select("studio_projects", "select=id&limit=1"); mode = "cloud"; }
  catch (e) { mode = missingTable(e) || e.status === 0 ? "local" : "cloud"; }
  return mode;
}

// ---------- struttura progetto ----------
export function emptyData() {
  return {
    brief: { logline: "", synopsis: "", genre: "", style: "", setting: "", tone: "", target_pages: 10, audience: "", characters_text: "", photos: [] },
    client: {},
    script: { pages: [{ id: uid(), title: "Pagina 1", notes: "", panels: [{ id: uid(), shot: "Campo medio", action: "", dialogues: [], notes: "", image: null, composition: "" }] }] },
    characters: [], locations: [],
    identity: { style: "", line: "", lettering_font: "Bangers", caption_font: "Caveat", palettes: [{ id: uid(), name: "Palette principale", colors: ["#0b1f3a", "#ffc83d", "#d7263d", "#fbf4e6", "#0f8b8d"] }] },
    continuity: { rules: [], log: [] },
    references: [],
    lab: { prompts: [] },
    lettering: { checked: {} },
    copilot: { history: [] },
    qc: { manual: {} },
  };
}
export const newId = uid;

// ---------- progetti ----------
export async function listProjects() {
  if (mode === "cloud") return db.select("studio_projects", "select=id,title,kind,status,order_id,issue,version,archived,updated_at,data->brief->>style,data->brief->>genre,data->>cover&order=updated_at.desc&limit=500");
  return (await local.all("projects")).sort((a, b) => b.updated_at.localeCompare(a.updated_at)).map(({ data, ...p }) => ({ ...p, style: data?.brief?.style, genre: data?.brief?.genre, cover: data?.cover }));
}
export async function getProject(id) {
  if (mode === "cloud") return (await db.select("studio_projects", "select=*&id=" + eq(id)))[0] || null;
  return (await local.get("projects", id)) || null;
}
export async function createProject({ title, kind = "custom", order_id = null, issue = null, data = null, status = "concept" }) {
  const d = { ...emptyData(), ...(data || {}) };
  if (mode === "cloud") return (await db.insert("studio_projects", { title, kind, order_id, issue, status, data: d }))[0];
  const p = { id: uid(), title, kind, order_id, issue, status, data: d, version: 1, archived: false, created_at: now(), updated_at: now() };
  await local.put("projects", p); return p;
}
export async function saveProject(p, fields = ["data", "title", "status"]) {
  const patch = Object.fromEntries(fields.map((f) => [f, p[f]]));
  if (mode === "cloud") { const r = await db.update("studio_projects", "id=" + eq(p.id), patch); return r[0]; }
  const old = await local.get("projects", p.id);
  if (old && JSON.stringify(old.data) !== JSON.stringify(p.data)) {
    await local.put("versions", { id: p.id + ":" + old.version, project_id: p.id, version: old.version, data: old.data, saved_at: old.updated_at });
  }
  const next = { ...old, ...patch, version: (old?.version || 1) + (old && JSON.stringify(old.data) !== JSON.stringify(p.data) ? 1 : 0), updated_at: now() };
  await local.put("projects", next); return next;
}
export async function setProjectFields(id, patch) {
  if (mode === "cloud") return (await db.update("studio_projects", "id=" + eq(id), patch))[0];
  const p = await local.get("projects", id); Object.assign(p, patch, { updated_at: now() }); await local.put("projects", p); return p;
}
export async function deleteProject(id) {
  if (mode === "cloud") return db.remove("studio_projects", "id=" + eq(id));
  return local.del("projects", id);
}
export async function listVersions(id) {
  if (mode === "cloud") return db.select("studio_project_versions", "select=id,version,saved_at&project_id=" + eq(id) + "&order=version.desc&limit=40");
  return (await local.all("versions")).filter((v) => v.project_id === id).sort((a, b) => b.version - a.version).map(({ data, ...v }) => v);
}
export async function getVersion(projectId, versionId) {
  if (mode === "cloud") return (await db.select("studio_project_versions", "select=data,version&id=" + eq(versionId)))[0];
  return local.get("versions", versionId);
}

// ---------- tavole (Creative Studio) ----------
export async function listPages(projectId) {
  if (mode === "cloud") return db.select("studio_pages", "select=id,project_id,title,page_number,format,thumbnail,updated_at" + (projectId ? "&project_id=" + eq(projectId) : "&project_id=is.null") + "&order=page_number.asc.nullslast,updated_at.desc&limit=300");
  return (await local.all("pages")).filter((p) => (p.project_id || null) === (projectId || null)).sort((a, b) => (a.page_number ?? 999) - (b.page_number ?? 999)).map(({ canvas, ...p }) => p);
}
export async function getPage(id) {
  if (mode === "cloud") return (await db.select("studio_pages", "select=*&id=" + eq(id)))[0] || null;
  return (await local.get("pages", id)) || null;
}
export async function savePage(pg) {
  const row = { project_id: pg.project_id || null, title: pg.title || "Tavola", page_number: pg.page_number ?? null, format: pg.format || "A4", canvas: pg.canvas, thumbnail: pg.thumbnail || null };
  if (mode === "cloud") {
    if (pg.id && !pg._new) return (await db.update("studio_pages", "id=" + eq(pg.id), row))[0];
    return (await db.insert("studio_pages", row))[0];
  }
  const v = { ...row, id: pg.id && !pg._new ? pg.id : uid(), created_at: pg.created_at || now(), updated_at: now() };
  await local.put("pages", v); return v;
}
export async function deletePage(id) { return mode === "cloud" ? db.remove("studio_pages", "id=" + eq(id)) : local.del("pages", id); }

// ---------- asset ----------
// Riferimento immagine: { url } per asset statici del sito · { bucket, path } per storage cloud · { blob: id } per IndexedDB
export const BUILTIN_ASSETS = [
  ["library/city-rooftop-silhouette.webp", "Tetti al tramonto", "ambientazione"], ["library/florence-view.webp", "Firenze dall'alto", "ambientazione"], ["library/sunny-street.webp", "Strada assolata", "ambientazione"],
  ["library/height-chart.webp", "Tabella altezze", "riferimento"], ["library/panel-grid-layout.webp", "Griglia vignette", "layout"], ["library/balloon-exclamation.webp", "Balloon esclamativo", "lettering"],
  ["library/eyes-closeup-panels.webp", "Primi piani occhi", "personaggio"], ["library/city-sunset.webp", "Città al tramonto", "ambientazione"], ["library/hero-sunset-silhouette.webp", "Eroe al tramonto", "scena"],
  ["library/boy-turnaround-expressions.webp", "Turnaround ed espressioni", "personaggio"], ["library/florence-panorama.webp", "Panorama di Firenze", "ambientazione"], ["library/neon-tower-scifi.webp", "Torre neon sci-fi", "ambientazione"],
  ["library/couple-closeup.webp", "Coppia primo piano", "personaggio"], ["library/city-sunset-wide.webp", "Skyline panoramico", "ambientazione"], ["library/robot-portrait.webp", "Robot", "personaggio"],
  ["library/girl-portrait-redhead.webp", "Ragazza rossa", "personaggio"], ["library/boy-portrait.webp", "Ragazzo", "personaggio"], ["library/storyboard-sketch.webp", "Schizzo storyboard", "riferimento"], ["library/boy-profile.webp", "Profilo ragazzo", "personaggio"],
  ["brand/sketch-strummy-character-design.webp", "Sketch & Strummy model sheet", "brand"], ["brand/sketch-strummy-studio.webp", "Sketch & Strummy nello studio", "brand"], ["brand/strumstrip-logo.png", "Logo Strumstrip", "brand"],
  ["styles/cinematic-3d.webp", "Stile Cinematic 3D", "stile"], ["styles/european-comic.webp", "Stile European Comic", "stile"], ["styles/american-comic.webp", "Stile American Comic", "stile"], ["styles/manga-anime.webp", "Stile Manga & Anime", "stile"],
  ["styles/watercolor.webp", "Stile Watercolor", "stile"], ["styles/caricature.webp", "Stile Caricature", "stile"], ["styles/graphic-novel.webp", "Stile Graphic Novel", "stile"], ["styles/vintage-pop.webp", "Stile Vintage Pop", "stile"],
].map(([f, name, category]) => ({ id: "builtin:" + f, name, category, tags: [], ref: { url: "assets/" + f }, builtin: true }));

export async function listAssets() {
  let own = [];
  try {
    if (mode === "cloud") own = (await db.select("studio_assets", "select=*&order=created_at.desc&limit=1000")).map((a) => ({ ...a, ref: a.storage_path ? { bucket: "studio-assets", path: a.storage_path } : { url: a.public_url } }));
    else own = (await local.all("assets")).sort((a, b) => b.created_at.localeCompare(a.created_at));
  } catch (e) { if (!missingTable(e)) throw e; }
  return [...own, ...BUILTIN_ASSETS];
}
async function downscale(file, max = 2400) {
  if (!/^image\/(png|jpeg|webp)$/.test(file.type)) return file;
  const bmp = await createImageBitmap(file);
  const k = Math.min(1, max / Math.max(bmp.width, bmp.height));
  if (k === 1 && file.size < 4e6) return Object.assign(file, { _w: bmp.width, _h: bmp.height });
  const c = new OffscreenCanvas(Math.round(bmp.width * k), Math.round(bmp.height * k));
  c.getContext("2d").drawImage(bmp, 0, 0, c.width, c.height);
  const b = await c.convertToBlob({ type: file.type === "image/png" ? "image/png" : "image/webp", quality: .9 });
  return Object.assign(new File([b], file.name.replace(/\.\w+$/, file.type === "image/png" ? ".png" : ".webp"), { type: b.type }), { _w: c.width, _h: c.height });
}
export async function uploadAsset(file, { name, category = "reference", tags = [], project_id = null } = {}) {
  if (file.size > 25 * 1048576) throw new Error("File troppo grande (max 25 MB).");
  const f = await downscale(file);
  if (mode === "cloud") {
    const path = `${project_id || "shared"}/${Date.now()}-${f.name.normalize("NFD").replace(/[^\w.-]+/g, "_").slice(-70)}`;
    await storage.upload("studio-assets", path, f);
    const [a] = await db.insert("studio_assets", { name: name || f.name, category, tags, project_id, storage_path: path, width: f._w || null, height: f._h || null });
    return { ...a, ref: { bucket: "studio-assets", path } };
  }
  const id = uid();
  await local.put("blobs", { id, blob: f });
  const a = { id, name: name || f.name, category, tags, project_id, ref: { blob: id }, width: f._w || null, height: f._h || null, created_at: now() };
  await local.put("assets", a); return a;
}
export async function updateAsset(a, patch) {
  if (a.builtin) throw new Error("Gli asset di sistema non sono modificabili: duplicali.");
  if (mode === "cloud") return (await db.update("studio_assets", "id=" + eq(a.id), patch))[0];
  const v = { ...(await local.get("assets", a.id)), ...patch }; await local.put("assets", v); return v;
}
export async function deleteAsset(a) {
  if (a.builtin) throw new Error("Gli asset di sistema non si eliminano.");
  if (mode === "cloud") { await db.remove("studio_assets", "id=" + eq(a.id)); if (a.storage_path) await storage.remove("studio-assets", [a.storage_path]).catch(() => {}); return; }
  await local.del("assets", a.id); await local.del("blobs", a.ref.blob);
}
export async function duplicateAsset(a, patch = {}) {
  const blob = await refBlob(a.ref);
  return uploadAsset(new File([blob], (a.name || "asset") + ".png", { type: blob.type || "image/png" }), { name: (patch.name || a.name + " (copia)"), category: a.category, tags: a.tags || [], project_id: patch.project_id ?? a.project_id ?? null });
}

const urlCache = new Map();
export async function refUrl(ref) {
  if (!ref) return null;
  if (ref.url) return ref.url;
  const key = JSON.stringify(ref);
  const hit = urlCache.get(key);
  if (hit && hit.exp > Date.now()) return hit.url;
  let url;
  if (ref.blob) { const r = await local.get("blobs", ref.blob); if (!r) return null; url = URL.createObjectURL(r.blob); urlCache.set(key, { url, exp: Infinity }); return url; }
  if (ref.bucket) { const b = await storage.blob(ref.bucket, ref.path); url = URL.createObjectURL(b); urlCache.set(key, { url, exp: Infinity }); return url; }
  return null;
}
export async function refBlob(ref) {
  if (ref.blob) return (await local.get("blobs", ref.blob)).blob;
  if (ref.bucket) return storage.blob(ref.bucket, ref.path);
  return (await fetch(ref.url)).blob();
}
export function setImg(img, ref) {
  img.removeAttribute("src");
  refUrl(ref).then((u) => { if (u) img.src = u; else img.alt = "Immagine non disponibile"; }).catch(() => { img.alt = "Immagine non disponibile"; });
  return img;
}
