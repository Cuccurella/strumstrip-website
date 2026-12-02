// Strumstrip — Creative Studio v21 (Fabric.js 5.3.0)
// Editor di tavole: canvas, immagini, livelli, testi, balloon, didascalie, onomatopee, vignette, template,
// zoom/pan, undo/redo, autosalvataggio, riapertura, esportazione PNG/JPG/PDF, collegamento ad Asset Library,
// Character Bible, Comic Layout (tavole del progetto) e immagini del Creative Lab.
import { $, $$, h, toast } from "./site.js";
import { auth } from "./sb.js";
import { requireStaff } from "./staff.js";
import * as S from "./studio-data.js";

const F = window.fabric;
const qs = new URLSearchParams(location.search);
const FORMATS = {
  A4: { w: 1240, h: 1754, mm: [210, 297], label: "A4 verticale (210×297 mm)" },
  A4L: { w: 1754, h: 1240, mm: [297, 210], label: "A4 orizzontale" },
  US: { w: 994, h: 1538, mm: [168.3, 260.4], label: "Comic book USA (6,625×10,25\")" },
  A5: { w: 874, h: 1240, mm: [148, 210], label: "A5 (148×210 mm)" },
  SQ: { w: 1600, h: 1600, mm: [200, 200], label: "Quadrato 20×20 cm" },
  IG: { w: 1080, h: 1350, mm: [180, 225], label: "Post social 4:5" },
};
const FONTS = ["Bangers", "Comic Neue", "Patrick Hand", "Permanent Marker", "Caveat", "Bricolage Grotesque", "Inter", "Georgia"];
const EXPORT_MULT = 2; // 150 ppi logici × 2 = 300 dpi

let canvas, pageRect, fmt = "A4";
let project = null, page = { _new: true, title: "Tavola", format: "A4" };
let hist = [], future = [], restoring = false, dirty = false, saveTimer = null;
let assets = [];
let clipboard = null;

// ============================================================ balloon (Textbox con forma disegnata)
F.Balloon = F.util.createClass(F.Textbox, {
  type: "balloon",
  initialize(text, options = {}) {
    this.callSuper("initialize", text, { fontFamily: "Comic Neue", fontWeight: "bold", fontSize: 30, textAlign: "center", width: 260, fill: "#0b1f3a", shape: "speech", tailX: -60, tailY: 90, balloonFill: "#ffffff", balloonStroke: "#0b1f3a", balloonStrokeWidth: 4, pad: 26, objectCaching: false, splitByGrapheme: false, ...options });
  },
  toObject(extra) { return F.util.object.extend(this.callSuper("toObject", ["shape", "tailX", "tailY", "balloonFill", "balloonStroke", "balloonStrokeWidth", "pad", "data", ...(extra || [])])); },
  _render(ctx) {
    const w = this.width, ht = this.height, p = this.pad, rx = w / 2 + p, ry = ht / 2 + p * .8;
    ctx.save();
    ctx.fillStyle = this.balloonFill; ctx.strokeStyle = this.balloonStroke; ctx.lineWidth = this.balloonStrokeWidth; ctx.lineJoin = "round";
    const s = this.shape;
    ctx.beginPath();
    if (s === "caption") { ctx.rect(-w / 2 - p * .6, -ht / 2 - p * .5, w + p * 1.2, ht + p); }
    else if (s === "shout") {
      const n = 18;
      for (let i = 0; i <= n * 2; i++) { const a = (i / (n * 2)) * Math.PI * 2, k = i % 2 ? 1.22 : .92; const x = Math.cos(a) * rx * k, y = Math.sin(a) * ry * k; i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); }
      ctx.closePath();
    } else if (s === "thought") {
      const n = 11;
      for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2; ctx.moveTo(Math.cos(a) * rx * .82 + rx * .32, Math.sin(a) * ry * .8); ctx.arc(Math.cos(a) * rx * .82, Math.sin(a) * ry * .8, Math.max(rx, ry) * .32, 0, Math.PI * 2); }
    } else { ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2); }
    if (s === "whisper") ctx.setLineDash([10, 8]);
    ctx.fill(); ctx.stroke(); ctx.setLineDash([]);
    // coda
    if (s !== "caption") {
      const tx = this.tailX, ty = this.tailY, ang = Math.atan2(ty, tx);
      const bx = Math.cos(ang) * rx * .8, by = Math.sin(ang) * ry * .8, nx = -Math.sin(ang) * 18, ny = Math.cos(ang) * 18;
      if (s === "thought") {
        for (let i = 1; i <= 3; i++) { const t = .35 + i * .2; ctx.beginPath(); ctx.arc(bx + (tx - bx) * t, by + (ty - by) * t, 12 - i * 3, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); }
      } else {
        ctx.beginPath(); ctx.moveTo(bx + nx, by + ny); ctx.lineTo(tx, ty); ctx.lineTo(bx - nx, by - ny); ctx.closePath(); ctx.fill(); ctx.stroke();
        ctx.beginPath(); ctx.ellipse(0, 0, rx - this.balloonStrokeWidth, ry - this.balloonStrokeWidth, 0, 0, Math.PI * 2); ctx.fillStyle = this.balloonFill; ctx.fill(); // copre l'attacco della coda
        if (s === "shout") { /* la stella copre già */ }
      }
    }
    ctx.restore();
    this.callSuper("_render", ctx);
  },
});
F.Balloon.fromObject = (o, cb) => cb(new F.Balloon(o.text, o));

// ============================================================ setup canvas
function initCanvas() {
  const stage = $("#stage");
  canvas = new F.Canvas("c", { width: stage.clientWidth, height: stage.clientHeight, preserveObjectStacking: true, backgroundColor: "transparent", selectionColor: "rgba(255,200,61,.15)", selectionBorderColor: "#0b1f3a", stopContextMenu: true, fireRightClick: false });
  F.Object.prototype.set({ transparentCorners: false, cornerColor: "#ffc83d", cornerStrokeColor: "#0b1f3a", borderColor: "#0b1f3a", cornerStyle: "circle", cornerSize: 12, borderScaleFactor: 2 });
  new ResizeObserver(() => { canvas.setDimensions({ width: stage.clientWidth, height: stage.clientHeight }); canvas.requestRenderAll(); }).observe(stage);
  makePage(fmt, "#ffffff");
  canvas.on("object:added", (e) => { if (e.target !== pageRect) touched(); });
  canvas.on("object:modified", touched);
  canvas.on("object:removed", (e) => { if (e.target !== pageRect) touched(); });
  canvas.on("text:changed", touched);
  canvas.on("selection:created", renderProps); canvas.on("selection:updated", renderProps); canvas.on("selection:cleared", renderProps);
  canvas.on("object:moving", () => renderPropsLight()); canvas.on("object:scaling", () => renderPropsLight()); canvas.on("object:rotating", () => renderPropsLight());
  // zoom con rotellina (Ctrl/⌘) e pan con rotellina / spazio+trascina / tasto centrale
  canvas.on("mouse:wheel", (opt) => {
    const e = opt.e; e.preventDefault(); e.stopPropagation();
    if (e.ctrlKey || e.metaKey) { let z = canvas.getZoom() * 0.999 ** e.deltaY; z = Math.min(6, Math.max(.08, z)); canvas.zoomToPoint({ x: e.offsetX, y: e.offsetY }, z); showZoom(); }
    else { const v = canvas.viewportTransform; v[4] -= e.deltaX; v[5] -= e.deltaY; canvas.requestRenderAll(); }
  });
  let panning = false, last = null, space = false;
  addEventListener("keydown", (e) => { if (e.code === "Space" && !isTyping(e)) { space = true; canvas.defaultCursor = "grab"; } });
  addEventListener("keyup", (e) => { if (e.code === "Space") { space = false; canvas.defaultCursor = "default"; } });
  canvas.on("mouse:down", (o) => { if (space || o.e.button === 1 || o.e.altKey) { panning = true; canvas.selection = false; last = pt(o.e); } });
  canvas.on("mouse:move", (o) => { if (!panning) return; const p = pt(o.e); const v = canvas.viewportTransform; v[4] += p.x - last.x; v[5] += p.y - last.y; last = p; canvas.requestRenderAll(); });
  canvas.on("mouse:up", () => { panning = false; canvas.selection = true; });
  canvas.on("mouse:dblclick", (o) => { if (o.target?.type === "image") cropDialog(o.target); });
  // pinch zoom su touch
  let pinch = null;
  stage.addEventListener("touchmove", (e) => { if (e.touches.length !== 2) return; const d = Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY); if (pinch) { const z = Math.min(6, Math.max(.08, canvas.getZoom() * d / pinch)); const r = stage.getBoundingClientRect(); canvas.zoomToPoint({ x: (e.touches[0].clientX + e.touches[1].clientX) / 2 - r.left, y: (e.touches[0].clientY + e.touches[1].clientY) / 2 - r.top }, z); showZoom(); } pinch = d; }, { passive: true });
  stage.addEventListener("touchend", () => { pinch = null; });
}
const pt = (e) => (e.touches ? { x: e.touches[0].clientX, y: e.touches[0].clientY } : { x: e.clientX, y: e.clientY });
const isTyping = (e) => /INPUT|TEXTAREA|SELECT/.test(e.target.tagName) || canvas?.getActiveObject()?.isEditing;

function makePage(key, color) {
  fmt = key; const f = FORMATS[key];
  if (pageRect) canvas.remove(pageRect);
  pageRect = new F.Rect({ left: 0, top: 0, width: f.w, height: f.h, fill: color || "#ffffff", selectable: false, evented: false, hoverCursor: "default", shadow: new F.Shadow({ color: "rgba(0,0,0,.45)", blur: 30, offsetX: 0, offsetY: 10 }), excludeFromExport: false, data: { role: "page" } });
  canvas.add(pageRect); pageRect.sendToBack();
  $("#format").value = key;
  fit();
}
function fit() {
  const f = FORMATS[fmt], st = $("#stage");
  const z = Math.min((st.clientWidth - 60) / f.w, (st.clientHeight - 60) / f.h);
  canvas.setViewportTransform([z, 0, 0, z, (st.clientWidth - f.w * z) / 2, (st.clientHeight - f.h * z) / 2]);
  showZoom();
}
function showZoom() { $("#zoom-val").textContent = Math.round(canvas.getZoom() * 100) + "%"; }
function center() { const f = FORMATS[fmt]; return { x: f.w / 2, y: f.h / 2 }; }
const objects = () => canvas.getObjects().filter((o) => o !== pageRect);
let counter = 0;
const nameOf = (o) => o.data?.name || ({ balloon: "Balloon", textbox: "Testo", "i-text": "Testo", image: "Immagine", rect: o.data?.role === "frame" ? "Vignetta" : "Forma", circle: "Cerchio", line: "Linea", group: "Gruppo" })[o.type] || o.type;
function named(o, base) { o.data = { ...(o.data || {}), name: o.data?.name || `${base} ${++counter}` }; return o; }

// ============================================================ storico e salvataggio
const SERIAL = ["data", "selectable", "evented", "lockMovementX", "lockMovementY", "lockRotation", "lockScalingX", "lockScalingY", "hasControls", "excludeFromExport", "shape", "tailX", "tailY", "balloonFill", "balloonStroke", "balloonStrokeWidth", "pad"];
function snapshot() {
  const json = canvas.toDatalessJSON(SERIAL);
  json.objects = json.objects.filter((o) => o.data?.role !== "page");
  for (const o of json.objects) if (o.type === "image" && o.data?.ref) o.src = ""; // le immagini si ricaricano dal riferimento all'asset
  return { version: 1, format: fmt, background: pageRect.fill, objects: json.objects };
}
function touched() {
  if (restoring) return;
  hist.push(JSON.stringify(snapshot())); if (hist.length > 80) hist.shift(); future = [];
  updateUndo(); dirty = true; setState("Modifiche non salvate…", "dirty");
  clearTimeout(saveTimer); saveTimer = setTimeout(save, 2500);
  renderLayersSoon();
}
function updateUndo() { $("#undo").disabled = hist.length < 2; $("#redo").disabled = !future.length; }
async function restore(state) {
  restoring = true;
  try {
    const s = typeof state === "string" ? JSON.parse(state) : state;
    canvas.discardActiveObject();
    objects().forEach((o) => canvas.remove(o));
    makePageColor(s.format || "A4", s.background || "#ffffff");
    const objs = await withSources(s.objects || []);
    await new Promise((ok) => F.util.enlivenObjects(objs, (list) => { list.forEach((o) => canvas.add(o)); ok(); }, "fabric"));
    // ricostruisce i clipPath delle immagini in vignetta
    for (const o of objects()) if (o.type === "image" && o.data?.frameId) { const fr = objects().find((x) => x.data?.id === o.data.frameId); if (fr) o.clipPath = frameClip(fr); }
    canvas.renderAll();
  } finally { restoring = false; renderLayers(); renderProps(); }
}
// le immagini salvate hanno solo il riferimento all'asset: si risolve l'URL prima di ricostruirle
const BLANK = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=";
async function withSources(list) {
  return Promise.all(list.map(async (o) => {
    if (o.type !== "image") return o;
    let src = o.src;
    if (o.data?.ref) { try { src = (await S.refUrl(o.data.ref)) || BLANK; } catch { src = BLANK; } }
    return { ...o, src: src || BLANK, crossOrigin: "anonymous" };
  }));
}
function makePageColor(key, color) { if (key !== fmt || !pageRect) makePage(key, color); else pageRect.set("fill", color); }
function undo() { if (hist.length < 2) return; future.push(hist.pop()); restore(hist[hist.length - 1]).catch((e) => toast(e.message, "err")).finally(() => { dirty = true; scheduleSave(); updateUndo(); }); }
function redo() { if (!future.length) return; const s = future.pop(); hist.push(s); restore(s).catch((e) => toast(e.message, "err")).finally(() => { dirty = true; scheduleSave(); updateUndo(); }); }
function scheduleSave() { clearTimeout(saveTimer); saveTimer = setTimeout(save, 2500); setState("Modifiche non salvate…", "dirty"); }
function setState(t, cls = "") { const el = $("#save-state"); el.textContent = t; el.className = "save-state " + cls; }

function thumbnail() {
  const f = FORMATS[fmt], vt = canvas.viewportTransform.slice();
  canvas.setViewportTransform([1, 0, 0, 1, 0, 0]);
  const url = canvas.toDataURL({ left: 0, top: 0, width: f.w, height: f.h, format: "jpeg", quality: .7, multiplier: 360 / f.w });
  canvas.setViewportTransform(vt);
  return url;
}
let saving = false;
async function save() {
  if (saving) return; saving = true; clearTimeout(saveTimer);
  setState("Salvataggio…");
  try {
    const data = snapshot();
    try { localStorage.setItem("cs.backup." + (page.id || "new"), JSON.stringify({ at: Date.now(), data, title: $("#page-title").value })); } catch {}
    const saved = await S.savePage({ ...page, title: $("#page-title").value.trim() || "Tavola", format: fmt, canvas: data, thumbnail: thumbnail(), project_id: project?.id || null });
    const wasNew = page._new;
    page = { ...page, ...saved, _new: false };
    dirty = false; setState("Salvato " + new Date().toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit" }));
    if (wasNew) {
      const u = new URL(location.href); u.searchParams.delete("new"); u.searchParams.set("page", page.id); window.history.replaceState(null, "", u);
      // collega la tavola alla pagina della sceneggiatura
      if (project && qs.get("script_page")) { const sp = project.data.script.pages.find((p) => p.id === qs.get("script_page")); if (sp) { sp.studio_page_id = page.id; await S.saveProject(project, ["data"]).catch(() => {}); } }
    }
  } catch (e) { setState("Errore: " + e.message, "err"); dirty = true; saveTimer = setTimeout(save, 10000); }
  finally { saving = false; }
}
addEventListener("beforeunload", (e) => { if (dirty) { e.preventDefault(); e.returnValue = ""; } });

// ============================================================ creazione oggetti
function add(o, { select = true, at } = {}) {
  const c = at || center();
  if (o.left == null || at) o.set({ left: c.x, top: c.y, originX: "center", originY: "center" });
  canvas.add(o); if (select) canvas.setActiveObject(o); canvas.requestRenderAll();
  return o;
}
function addKind(kind, at) {
  const I = project?.data?.identity || {};
  const font = I.lettering_font && FONTS.includes(I.lettering_font) ? I.lettering_font : "Comic Neue";
  switch (kind) {
    case "text": return add(named(new F.Textbox("Testo", { fontFamily: "Bricolage Grotesque", fontSize: 48, fill: "#0b1f3a", width: 420, textAlign: "left" }), "Testo"), { at });
    case "speech": case "thought": case "shout": case "whisper":
      return add(named(new F.Balloon(kind === "shout" ? "AIUTO!" : kind === "thought" ? "Chissà…" : "Ciao!", { shape: kind, fontFamily: kind === "shout" ? "Bangers" : font, fontSize: kind === "shout" ? 40 : 30 }), kind === "thought" ? "Pensiero" : kind === "shout" ? "Urlo" : "Balloon"), { at });
    case "caption": return add(named(new F.Balloon("Intanto, a Napoli…", { shape: "caption", fontFamily: I.caption_font && FONTS.includes(I.caption_font) ? I.caption_font : "Patrick Hand", fontWeight: "normal", textAlign: "left", balloonFill: "#ffe08a", fontSize: 30, width: 360, pad: 22 }), "Didascalia"), { at });
    case "sfx": return add(named(new F.IText("BOOM!", { fontFamily: "Bangers", fontSize: 140, fill: "#ffc83d", stroke: "#0b1f3a", strokeWidth: 6, paintFirst: "stroke", skewX: -12, angle: -8, shadow: new F.Shadow({ color: "#d7263d", offsetX: 8, offsetY: 8, blur: 0 }) }), "Onomatopea"), { at });
    case "frame": return add(frame(0, 0, 520, 360));
    case "rect": return add(named(new F.Rect({ width: 300, height: 200, fill: "#ffc83d", stroke: "#0b1f3a", strokeWidth: 4, rx: 12, ry: 12 }), "Forma"), { at });
    case "circle": return add(named(new F.Circle({ radius: 120, fill: "#d7263d", stroke: "#0b1f3a", strokeWidth: 4 }), "Cerchio"), { at });
    case "line": return add(named(new F.Line([0, 0, 400, 0], { stroke: "#0b1f3a", strokeWidth: 8, strokeLineCap: "round" }), "Linea"), { at });
  }
}
function frame(left, top, width, height, n) {
  const fr = new F.Rect({ left, top, width, height, fill: "rgba(0,0,0,0)", stroke: "#0b1f3a", strokeWidth: 8, strokeUniform: true, rx: 4, ry: 4, data: { role: "frame", id: "fr-" + Math.random().toString(36).slice(2, 9) } });
  if (n) { fr.data.name = "Vignetta " + n; return fr; }
  return named(fr, "Vignetta");
}
function frameClip(fr) {
  const r = fr.getBoundingRect(true, true);
  return new F.Rect({ left: r.left + fr.strokeWidth / 2, top: r.top + fr.strokeWidth / 2, width: r.width - fr.strokeWidth, height: r.height - fr.strokeWidth, absolutePositioned: true });
}

// immagini: caricate come asset (riferimento persistente)
async function addImageRef(ref, { name, at, intoFrame } = {}) {
  const url = await S.refUrl(ref);
  if (!url) throw new Error("Immagine non disponibile");
  return new Promise((ok, no) => F.Image.fromURL(url, (img) => {
    if (!img || !img.width) return no(new Error("Immagine non valida"));
    img.data = { ref: { ...ref }, name: name || "Immagine " + (++counter) };
    const f = FORMATS[fmt];
    if (intoFrame) {
      const r = intoFrame.getBoundingRect(true, true), k = Math.max(r.width / img.width, r.height / img.height);
      img.set({ scaleX: k, scaleY: k, left: r.left + r.width / 2, top: r.top + r.height / 2, originX: "center", originY: "center" });
      img.clipPath = frameClip(intoFrame); img.data.frameId = intoFrame.data.id;
      canvas.add(img); img.moveTo(canvas.getObjects().indexOf(intoFrame)); canvas.setActiveObject(img);
    } else {
      const k = Math.min(1, (f.w * .7) / img.width, (f.h * .7) / img.height);
      img.set({ scaleX: k, scaleY: k });
      add(img, { at });
    }
    canvas.requestRenderAll(); ok(img);
  }, { crossOrigin: "anonymous" }));
}
async function importFiles(files, at) {
  for (const f of files) {
    if (!f.type.startsWith("image/")) continue;
    try { setState("Caricamento " + f.name + "…"); const a = await S.uploadAsset(f, { category: "tavola", project_id: project?.id || null }); assets.unshift(a); const fr = frameAt(at); await addImageRef(a.ref, { name: a.name, at, intoFrame: fr }); }
    catch (e) { toast(f.name + ": " + e.message, "err"); }
  }
  setState(""); renderLeft();
}
function frameAt(p) { if (!p) return null; return objects().filter((o) => o.data?.role === "frame").reverse().find((fr) => fr.containsPoint(new F.Point(p.x, p.y), null, true)) || null; }

// ============================================================ template di pagina
const TEMPLATES = {
  "1": [[0, 0, 1, 1]],
  "2h": [[0, 0, 1, .5], [0, .5, 1, .5]],
  "2v": [[0, 0, .5, 1], [.5, 0, .5, 1]],
  "3": [[0, 0, 1, 1 / 3], [0, 1 / 3, 1, 1 / 3], [0, 2 / 3, 1, 1 / 3]],
  "4": [[0, 0, .5, .5], [.5, 0, .5, .5], [0, .5, .5, .5], [.5, .5, .5, .5]],
  "hero": [[0, 0, 1, .55], [0, .55, .5, .45], [.5, .55, .5, .45]],
  "5": [[0, 0, .6, .35], [.6, 0, .4, .35], [0, .35, 1, .3], [0, .65, .4, .35], [.4, .65, .6, .35]],
  "6": [[0, 0, .5, 1 / 3], [.5, 0, .5, 1 / 3], [0, 1 / 3, .5, 1 / 3], [.5, 1 / 3, .5, 1 / 3], [0, 2 / 3, .5, 1 / 3], [.5, 2 / 3, .5, 1 / 3]],
  "manga": [[0, 0, 1, .3], [0, .3, .35, .4], [.35, .3, .65, .4], [0, .7, .65, .3], [.65, .7, .35, .3]],
};
function templateFor(n) { return ({ 1: "1", 2: "2h", 3: "3", 4: "4", 5: "5", 6: "6" })[n] || "6"; }
function applyTemplate(key, { replace = true } = {}) {
  if (replace && objects().some((o) => o.data?.role === "frame") && !confirm("Sostituire le vignette esistenti con il nuovo template? Immagini e testi restano.")) return [];
  restoring = true;
  if (replace) objects().filter((o) => o.data?.role === "frame").forEach((o) => canvas.remove(o));
  const f = FORMATS[fmt], m = Math.round(f.w * .05), g = Math.round(f.w * .022);
  const W = f.w - m * 2, H = f.h - m * 2;
  const frames = TEMPLATES[key].map(([x, y, w, hh], i) => frame(m + x * W + (x > 0 ? g / 2 : 0), m + y * H + (y > 0 ? g / 2 : 0), w * W - (x > 0 ? g / 2 : 0) - (x + w < .999 ? g / 2 : 0), hh * H - (y > 0 ? g / 2 : 0) - (y + hh < .999 ? g / 2 : 0), i + 1));
  frames.forEach((fr) => canvas.add(fr));
  restoring = false; touched(); canvas.requestRenderAll();
  return frames;
}

// pagina generata dalla sceneggiatura di Studio Folio
async function buildFromScript(sp) {
  const frames = applyTemplate(templateFor(sp.panels.length), { replace: false });
  restoring = true;
  for (const [i, pn] of sp.panels.entries()) {
    const fr = frames[i]; if (!fr) break;
    if (pn.image) { try { await addImageRef(pn.image, { name: `Vignetta ${i + 1} · immagine`, intoFrame: fr }); } catch {} }
    const r = fr.getBoundingRect(true, true);
    (pn.dialogues || []).forEach((d, j) => {
      const kind = d.type === "didascalia" ? "caption" : d.type === "onomatopea" ? "sfx" : d.type === "pensiero" ? "thought" : d.type === "urlo" ? "shout" : d.type === "sussurro" ? "whisper" : "speech";
      const at = { x: r.left + r.width * (j % 2 ? .7 : .32), y: r.top + 70 + j * 120 };
      const o = addKind(kind, at);
      if (o) { o.set({ text: d.text || "…" }); if (o.type === "balloon") o.set({ width: Math.min(r.width * .55, 340) }); o.data.name = `${i + 1}.${j + 1} ${d.character || d.type}`; }
    });
  }
  restoring = false; canvas.discardActiveObject(); touched();
}

// ============================================================ pannello sinistro
let leftTab = "templates";
let layerTimer;
function renderLayersSoon() { clearTimeout(layerTimer); layerTimer = setTimeout(() => { if (leftTab === "layers") renderLeft(); }, 120); }
function renderLayers() { if (leftTab === "layers") renderLeft(); }
async function renderLeft() {
  $$("#left-tabs button").forEach((b) => b.setAttribute("aria-selected", String(b.dataset.tab === leftTab)));
  const body = $("#left-body");
  if (leftTab === "templates") {
    body.replaceChildren(...[h("p", { class: "small muted", style: "margin:0" }, "Layout di pagina: crea vignette con margini e gutter di stampa. Le vignette sono modificabili."),
      h("div", { class: "tpl-grid" }, Object.entries(TEMPLATES).map(([k, cells]) => { const b = h("button", { class: "tpl", type: "button", title: "Template " + k, style: "position:relative;display:block" }); cells.forEach(([x, y, w, hh]) => b.append(h("i", { style: `position:absolute;left:${6 + x * 82}%;top:${4 + y * 88}%;width:${w * 82 - 3}%;height:${hh * 88 - 2}%` }))); b.onclick = () => applyTemplate(k); return b; })),
      h("label", {}, "Sfondo della pagina"), (() => { const c = h("input", { type: "color", value: pageRect.fill, style: "width:100%;height:36px" }); c.oninput = () => { pageRect.set("fill", c.value); canvas.requestRenderAll(); }; c.onchange = touched; return c; })(),
      project ? h("div", {}, h("label", {}, "Palette del progetto"), h("div", { class: "btn-row" }, (project.data.identity?.palettes || []).flatMap((p) => p.colors).slice(0, 16).map((col) => { const b = h("button", { type: "button", style: `background:${col};width:28px;height:28px;padding:0`, title: col }); b.onclick = () => applyColor(col); return b; }))) : null].filter(Boolean));
  } else if (leftTab === "assets") {
    let q = "";
    const grid = h("div", { class: "thumb-grid" });
    const draw = () => grid.replaceChildren(...assets.filter((a) => !q || (a.name + " " + a.category).toLowerCase().includes(q)).slice(0, 200).map((a) => {
      const b = h("button", { type: "button", draggable: "true", title: a.name }, S.setImg(h("img", { alt: "", loading: "lazy" }), a.ref), h("span", {}, a.name));
      b.onclick = () => { const fr = canvas.getActiveObject()?.data?.role === "frame" ? canvas.getActiveObject() : null; addImageRef(a.ref, { name: a.name, intoFrame: fr }).catch((e) => toast(e.message, "err")); };
      b.ondragstart = (e) => e.dataTransfer.setData("application/x-strumstrip-asset", JSON.stringify({ ref: a.ref, name: a.name }));
      return b;
    }));
    const s = h("input", { type: "search", placeholder: "Cerca asset…" }); s.oninput = () => { q = s.value.toLowerCase(); draw(); };
    draw();
    body.replaceChildren(s, h("p", { class: "small muted", style: "margin:0" }, "Clic per inserire (dentro la vignetta selezionata, se presente) o trascina sulla tavola."), grid);
  } else if (leftTab === "bible") {
    if (!project) { body.replaceChildren(h("p", { class: "notice" }, "Apri il Creative Studio da un progetto di Studio Folio per usare la Character Bible.")); return; }
    body.replaceChildren(...(project.data.characters.length ? project.data.characters.map((c) => {
      const imgs = [c.main, ...(c.expressions || []), ...(c.poses || []), ...Object.values(c.turnaround || {})].filter(Boolean);
      return h("div", { class: "panel flat", style: "padding:10px" }, h("strong", {}, c.name), h("div", { class: "small muted" }, c.role || ""),
        h("div", { class: "thumb-grid", style: "margin-top:6px" }, imgs.map((r, i) => { const b = h("button", { type: "button", title: c.name }, S.setImg(h("img", { alt: "" }), r)); b.onclick = () => addImageRef(r, { name: `${c.name} ${i + 1}`, intoFrame: canvas.getActiveObject()?.data?.role === "frame" ? canvas.getActiveObject() : null }).catch((e) => toast(e.message, "err")); return b; })),
        h("div", { class: "btn-row" }, h("button", { type: "button", onclick: () => { const o = addKind("speech"); o.set({ text: `${c.name}: …` }); o.data.name = "Balloon " + c.name; canvas.requestRenderAll(); } }, "+ Balloon"), (c.palette || []).map((col) => h("button", { type: "button", style: `background:${col};width:24px;padding:0`, title: col, onclick: () => applyColor(col) }))));
    }) : [h("p", { class: "notice" }, "La Character Bible del progetto è vuota.")]));
  } else if (leftTab === "pages") {
    const pages = await S.listPages(project?.id || null).catch(() => []);
    const sp = project?.data?.script?.pages || [];
    body.replaceChildren(h("div", { class: "btn-row" }, h("button", { type: "button", onclick: () => navigatePage({ new: "1", page_number: String(pages.length + 1) }) }, "+ Nuova tavola")),
      ...pages.map((p) => h("button", { type: "button", class: "layer" + (p.id === page.id ? " sel" : ""), style: "grid-template-columns:48px 1fr;text-align:left", onclick: () => p.id !== page.id && navigatePage({ page: p.id }) }, p.thumbnail ? h("img", { src: p.thumbnail, alt: "", style: "width:48px;border:1px solid var(--line)" }) : h("span", {}, "▦"), h("span", {}, (p.page_number ? p.page_number + " · " : "") + p.title))),
      sp.length ? h("div", { class: "grp" }, h("strong", { class: "small" }, "Dalla sceneggiatura"), ...sp.map((s, i) => h("div", { class: "layer", style: "cursor:default" }, h("span", {}, `P${i + 1} · ${s.title} (${s.panels.length} vign.)`), h("div", { class: "la" }, s.studio_page_id ? h("button", { title: "Apri tavola", onclick: () => navigatePage({ page: s.studio_page_id }) }, "↗") : h("button", { title: "Crea tavola da questa pagina", onclick: () => navigatePage({ new: "1", script_page: s.id, page_number: String(i + 1) }) }, "+"))))) : null);
  } else if (leftTab === "layers") {
    const active = canvas.getActiveObjects();
    body.replaceChildren(h("p", { class: "small muted", style: "margin:0" }, "Dall'alto (primo piano) al basso."), ...objects().slice().reverse().map((o) => {
      const row = h("div", { class: "layer" + (active.includes(o) ? " sel" : ""), role: "button", tabindex: 0 }, h("span", {}, (o.visible === false ? "🚫 " : "") + (o.lockMovementX ? "🔒 " : "") + nameOf(o)),
        h("div", { class: "la" },
          h("button", { title: "Su", onclick: (e) => { e.stopPropagation(); o.bringForward(); touched(); canvas.requestRenderAll(); } }, "▲"),
          h("button", { title: "Giù", onclick: (e) => { e.stopPropagation(); if (canvas.getObjects().indexOf(o) > 1) o.sendBackwards(); touched(); } }, "▼"),
          h("button", { title: "Visibile", onclick: (e) => { e.stopPropagation(); o.visible = o.visible === false; touched(); canvas.requestRenderAll(); } }, "👁"),
          h("button", { title: "Blocca", onclick: (e) => { e.stopPropagation(); lock(o, !o.lockMovementX); } }, o.lockMovementX ? "🔓" : "🔒")));
      row.onclick = () => { if (o.visible !== false && o.selectable !== false) { canvas.setActiveObject(o); canvas.requestRenderAll(); renderLeft(); } };
      row.ondblclick = () => { const n = prompt("Nome del livello", nameOf(o)); if (n) { o.data = { ...(o.data || {}), name: n.slice(0, 60) }; touched(); } };
      return row;
    }));
  }
}
function lock(o, v) { o.set({ lockMovementX: v, lockMovementY: v, lockRotation: v, lockScalingX: v, lockScalingY: v, hasControls: !v }); touched(); canvas.requestRenderAll(); renderLeft(); }
function applyColor(col) { const o = canvas.getActiveObject(); if (!o) return toast("Seleziona un elemento"); if (o.type === "balloon") o.set("balloonFill", col); else if (o.type === "line") o.set("stroke", col); else o.set("fill", col); canvas.requestRenderAll(); touched(); renderProps(); }
$$("#left-tabs button").forEach((b) => b.onclick = () => { leftTab = b.dataset.tab; renderLeft(); });

// ============================================================ pannello proprietà
function num(label, get, set, attrs = {}) { const i = h("input", { type: "number", value: Math.round(get() * 100) / 100, ...attrs }); i.onchange = () => { set(Number(i.value)); canvas.requestRenderAll(); touched(); }; return h("div", {}, h("label", {}, label), i); }
function range(label, get, set, min, max, step = 1) { const i = h("input", { type: "range", min, max, step, value: get() }); i.oninput = () => { set(Number(i.value)); canvas.requestRenderAll(); }; i.onchange = touched; return h("div", {}, h("label", {}, label), i); }
function color(label, get, set) { const i = h("input", { type: "color", value: toHex(get()) }); i.oninput = () => { set(i.value); canvas.requestRenderAll(); }; i.onchange = touched; return h("div", {}, h("label", {}, label), i); }
function toHex(c) { if (!c || typeof c !== "string") return "#000000"; if (c.startsWith("#") && c.length === 7) return c; try { return "#" + new F.Color(c).toHex(); } catch { return "#000000"; } }
const B = (label, fn, title) => h("button", { type: "button", onclick: fn, title: title || label }, label);
function renderPropsLight() { const o = canvas.getActiveObject(); if (!o) return; const x = $("#p-x"), y = $("#p-y"); if (x) x.value = Math.round(o.left); if (y) y.value = Math.round(o.top); }
function renderProps() {
  const o = canvas.getActiveObject(), box = $("#props");
  if (leftTab === "layers") renderLeft();
  if (!o) {
    box.replaceChildren(h("h3", {}, "Tavola"), h("p", { class: "small muted" }, `${FORMATS[fmt].label} · ${objects().length} elementi`),
      h("div", { class: "btn-row" }, B("Adatta vista", fit), B("Seleziona tutto", () => { canvas.discardActiveObject(); const sel = new F.ActiveSelection(objects().filter((x) => x.selectable !== false), { canvas }); canvas.setActiveObject(sel); canvas.requestRenderAll(); })),
      h("div", { class: "grp" }, h("h3", {}, "Scorciatoie"), h("p", { class: "small", style: "line-height:1.8" }, "Ctrl+Z / Ctrl+Y annulla/ripeti · Ctrl+D duplica · Ctrl+C / Ctrl+V copia/incolla · Canc elimina · frecce sposta (Maiusc ×10) · Ctrl+rotellina zoom · Spazio+trascina o Alt+trascina pan · doppio clic su immagine: ritaglio · trascina file o asset sulla tavola")));
    return;
  }
  const multi = o.type === "activeSelection";
  const parts = [h("h3", {}, multi ? `${o.size()} elementi` : nameOf(o))];
  if (!multi) parts.push(h("div", { class: "two" }, h("div", {}, h("label", {}, "X"), h("input", { id: "p-x", type: "number", value: Math.round(o.left), onchange: (e) => { o.set("left", Number(e.target.value)); o.setCoords(); canvas.requestRenderAll(); touched(); } })), h("div", {}, h("label", {}, "Y"), h("input", { id: "p-y", type: "number", value: Math.round(o.top), onchange: (e) => { o.set("top", Number(e.target.value)); o.setCoords(); canvas.requestRenderAll(); touched(); } }))),
    h("div", { class: "two" }, num("Larghezza", () => o.getScaledWidth(), (v) => o.scaleToWidth(Math.max(4, v))), num("Altezza", () => o.getScaledHeight(), (v) => o.scaleToHeight(Math.max(4, v)))));
  parts.push(range("Rotazione " + Math.round(o.angle || 0) + "°", () => o.angle || 0, (v) => { o.rotate(v); }, -180, 180), range("Opacità", () => o.opacity ?? 1, (v) => o.set("opacity", v), 0, 1, .01));
  // testo
  if (/text|balloon/.test(o.type)) {
    const ta = h("textarea", { style: "min-height:70px" }); ta.value = o.text; ta.oninput = () => { o.set("text", ta.value); canvas.requestRenderAll(); }; ta.onchange = touched;
    const ff = h("select", {}, FONTS.map((f) => h("option", { style: `font-family:'${f}'` }, f))); ff.value = o.fontFamily; ff.onchange = async () => { await document.fonts.load(`32px "${ff.value}"`).catch(() => {}); o.set("fontFamily", ff.value); o.initDimensions?.(); canvas.requestRenderAll(); touched(); };
    parts.push(h("div", { class: "grp" }, h("h3", {}, "Testo"), ta, h("label", {}, "Font"), ff, h("div", { class: "two" }, num("Dimensione", () => o.fontSize, (v) => o.set("fontSize", Math.max(6, v))), num("Interlinea", () => o.lineHeight, (v) => o.set("lineHeight", Math.max(.6, v)), { step: .05 })),
      color("Colore testo", () => o.fill, (v) => o.set("fill", v)),
      h("div", { class: "btn-row" }, B("G", () => { o.set("fontWeight", o.fontWeight === "bold" ? "normal" : "bold"); canvas.requestRenderAll(); touched(); }, "Grassetto"), B("C", () => { o.set("fontStyle", o.fontStyle === "italic" ? "normal" : "italic"); canvas.requestRenderAll(); touched(); }, "Corsivo"), B("⟸", () => { o.set("textAlign", "left"); canvas.requestRenderAll(); touched(); }, "Allinea a sinistra"), B("≡", () => { o.set("textAlign", "center"); canvas.requestRenderAll(); touched(); }, "Centra"), B("⟹", () => { o.set("textAlign", "right"); canvas.requestRenderAll(); touched(); }, "Allinea a destra"), B("AA", () => { o.set("text", o.text.toUpperCase()); canvas.requestRenderAll(); touched(); }, "Maiuscolo")),
      o.type === "i-text" ? h("div", {}, color("Contorno", () => o.stroke || "#0b1f3a", (v) => o.set("stroke", v)), range("Spessore contorno", () => o.strokeWidth || 0, (v) => o.set("strokeWidth", v), 0, 20), range("Inclinazione", () => o.skewX || 0, (v) => o.set("skewX", v), -40, 40)) : null));
  }
  if (o.type === "balloon") {
    const shape = h("select", {}, [["speech", "Balloon"], ["thought", "Pensiero"], ["shout", "Urlo"], ["whisper", "Sussurro"], ["caption", "Didascalia"]].map(([v, l]) => h("option", { value: v }, l))); shape.value = o.shape; shape.onchange = () => { o.set("shape", shape.value); canvas.requestRenderAll(); touched(); };
    parts.push(h("div", { class: "grp" }, h("h3", {}, "Balloon"), h("label", {}, "Forma"), shape, color("Riempimento", () => o.balloonFill, (v) => o.set("balloonFill", v)), color("Bordo", () => o.balloonStroke, (v) => o.set("balloonStroke", v)),
      range("Spessore bordo", () => o.balloonStrokeWidth, (v) => o.set("balloonStrokeWidth", v), 0, 14), range("Margine interno", () => o.pad, (v) => o.set("pad", v), 6, 60),
      o.shape !== "caption" ? h("div", { class: "two" }, range("Coda X", () => o.tailX, (v) => o.set("tailX", v), -300, 300), range("Coda Y", () => o.tailY, (v) => o.set("tailY", v), -300, 300)) : null,
      h("div", { class: "btn-row" }, B("Coda ↙", () => { o.set({ tailX: -70, tailY: 100 }); canvas.requestRenderAll(); touched(); }), B("Coda ↘", () => { o.set({ tailX: 70, tailY: 100 }); canvas.requestRenderAll(); touched(); }), B("Coda ↖", () => { o.set({ tailX: -70, tailY: -100 }); canvas.requestRenderAll(); touched(); }), B("Coda ↗", () => { o.set({ tailX: 70, tailY: -100 }); canvas.requestRenderAll(); touched(); }))));
  }
  if (/rect|circle|triangle|polygon|path/.test(o.type) || o.data?.role === "frame") {
    parts.push(h("div", { class: "grp" }, h("h3", {}, o.data?.role === "frame" ? "Vignetta" : "Forma"),
      o.data?.role === "frame" ? null : color("Riempimento", () => o.fill, (v) => o.set("fill", v)),
      color("Bordo", () => o.stroke || "#0b1f3a", (v) => o.set("stroke", v)), range("Spessore bordo", () => o.strokeWidth || 0, (v) => o.set("strokeWidth", v), 0, 30),
      o.type === "rect" ? range("Angoli arrotondati", () => o.rx || 0, (v) => o.set({ rx: v, ry: v }), 0, 80) : null,
      o.data?.role === "frame" ? h("div", { class: "btn-row" }, B("Inserisci immagine…", () => { leftTab = "assets"; renderLeft(); toast("Scegli un asset: verrà inserito nella vignetta selezionata."); }), B("Sfondo colore", () => { o.set("fill", o.fill && o.fill !== "rgba(0,0,0,0)" ? "rgba(0,0,0,0)" : "#fffdf6"); canvas.requestRenderAll(); touched(); })) : null));
  }
  if (o.type === "line") parts.push(h("div", { class: "grp" }, color("Colore", () => o.stroke, (v) => o.set("stroke", v)), range("Spessore", () => o.strokeWidth, (v) => o.set("strokeWidth", v), 1, 40)));
  if (o.type === "image") {
    const fl = (name) => (o.filters || []).find((f) => f && f.type === name);
    const setF = (name, make, on) => { o.filters = (o.filters || []).filter((f) => f.type !== name); if (on) o.filters.push(make()); o.applyFilters(); canvas.requestRenderAll(); touched(); };
    const tog = (label, name, make) => { const c = h("input", { type: "checkbox", checked: !!fl(name) }); c.onchange = () => setF(name, make, c.checked); return h("label", { class: "check", style: "margin:4px 0" }, c, label); };
    const sl = (label, name, key, min, max, step, make) => range(label, () => fl(name)?.[key] ?? 0, (v) => { o.filters = (o.filters || []).filter((f) => f.type !== name); if (v) o.filters.push(make(v)); o.applyFilters(); }, min, max, step);
    parts.push(h("div", { class: "grp" }, h("h3", {}, "Immagine"),
      h("div", { class: "btn-row" }, B("Ritaglia…", () => cropDialog(o)), B("Sostituisci…", () => { leftTab = "assets"; renderLeft(); replaceTarget = o; toast("Scegli il nuovo asset dal pannello Asset."); }), B("Rifletti ↔", () => { o.set("flipX", !o.flipX); canvas.requestRenderAll(); touched(); }), B("Rifletti ↕", () => { o.set("flipY", !o.flipY); canvas.requestRenderAll(); touched(); }), o.clipPath ? B("Togli dalla vignetta", () => { o.clipPath = null; delete o.data.frameId; canvas.requestRenderAll(); touched(); }) : B("Adatta alla vignetta sotto", () => fitIntoFrameUnder(o))),
      h("h3", { style: "margin-top:10px" }, "Filtri"), tog("Bianco e nero", "Grayscale", () => new F.Image.filters.Grayscale()), tog("Seppia", "Sepia", () => new F.Image.filters.Sepia()), tog("Inverti", "Invert", () => new F.Image.filters.Invert()),
      sl("Luminosità", "Brightness", "brightness", -.6, .6, .02, (v) => new F.Image.filters.Brightness({ brightness: v })), sl("Contrasto", "Contrast", "contrast", -.6, .6, .02, (v) => new F.Image.filters.Contrast({ contrast: v })),
      sl("Saturazione", "Saturation", "saturation", -1, 1, .02, (v) => new F.Image.filters.Saturation({ saturation: v })), sl("Sfocatura", "Blur", "blur", 0, .5, .01, (v) => new F.Image.filters.Blur({ blur: v })),
      B("Rimuovi filtri", () => { o.filters = []; o.applyFilters(); canvas.requestRenderAll(); touched(); renderProps(); })));
  }
  // allineamento e ordine
  const al = (fn) => () => { const f = FORMATS[fmt]; const r = o.getBoundingRect(true, true); fn(r, f); o.setCoords(); canvas.requestRenderAll(); touched(); renderPropsLight(); };
  parts.push(h("div", { class: "grp" }, h("h3", {}, "Allinea alla pagina"), h("div", { class: "btn-row" },
    B("⇤", al((r) => o.set("left", o.left - r.left)), "Sinistra"), B("↔", al((r, f) => o.set("left", o.left + (f.w - r.width) / 2 - r.left)), "Centro orizzontale"), B("⇥", al((r, f) => o.set("left", o.left + f.w - r.width - r.left)), "Destra"),
    B("⤒", al((r) => o.set("top", o.top - r.top)), "In alto"), B("↕", al((r, f) => o.set("top", o.top + (f.h - r.height) / 2 - r.top)), "Centro verticale"), B("⤓", al((r, f) => o.set("top", o.top + f.h - r.height - r.top)), "In basso")),
    h("h3", { style: "margin-top:10px" }, "Livello"), h("div", { class: "btn-row" }, B("In primo piano", () => { o.bringToFront(); touched(); }), B("Avanti", () => { o.bringForward(); touched(); }), B("Indietro", () => { if (canvas.getObjects().indexOf(o) > 1) o.sendBackwards(); touched(); }), B("In fondo", () => { o.sendToBack(); pageRect.sendToBack(); touched(); })),
    h("div", { class: "btn-row", style: "margin-top:10px" }, B("Duplica", duplicate), B(o.lockMovementX ? "Sblocca" : "Blocca", () => lock(o, !o.lockMovementX)), multi ? B("Raggruppa", () => { o.toGroup(); canvas.requestRenderAll(); touched(); renderProps(); }) : null, o.type === "group" ? B("Separa", () => { o.toActiveSelection(); canvas.requestRenderAll(); touched(); renderProps(); }) : null, h("button", { type: "button", onclick: removeSel, style: "background:#fbe0de" }, "Elimina"))));
  box.replaceChildren(...parts.filter(Boolean));
}
let replaceTarget = null;
function fitIntoFrameUnder(img) {
  const c = img.getCenterPoint(); const fr = frameAt(c);
  if (!fr) return toast("Sposta l'immagine sopra una vignetta.", "err");
  const r = fr.getBoundingRect(true, true), k = Math.max(r.width / img.width, r.height / img.height);
  img.set({ scaleX: k, scaleY: k, left: r.left + r.width / 2, top: r.top + r.height / 2, originX: "center", originY: "center", angle: 0 });
  img.clipPath = frameClip(fr); img.data = { ...img.data, frameId: fr.data.id };
  img.moveTo(canvas.getObjects().indexOf(fr)); img.setCoords(); canvas.requestRenderAll(); touched(); renderProps();
}
function cropDialog(img) {
  const el = img.getElement(), W = el.naturalWidth || el.width, H = el.naturalHeight || el.height;
  const st = { l: (img.cropX || 0) / W * 100, t: (img.cropY || 0) / H * 100, r: (1 - ((img.cropX || 0) + img.width) / W) * 100, b: (1 - ((img.cropY || 0) + img.height) / H) * 100 };
  const dlg = h("dialog", { class: "editor-dialog" });
  const apply = () => { const cx = W * st.l / 100, cy = H * st.t / 100; const w = Math.max(10, W * (1 - (st.l + st.r) / 100)), hh = Math.max(10, H * (1 - (st.t + st.b) / 100)); img.set({ cropX: cx, cropY: cy, width: w, height: hh }); img.setCoords(); canvas.requestRenderAll(); };
  const sl = (k, label) => { const i = h("input", { type: "range", min: 0, max: 90, step: .5, value: st[k] }); i.oninput = () => { st[k] = Number(i.value); if (st.l + st.r > 95) st[k === "l" ? "r" : "l"] = 95 - st[k]; if (st.t + st.b > 95) st[k === "t" ? "b" : "t"] = 95 - st[k]; apply(); }; return h("div", {}, h("label", {}, label), i); };
  dlg.append(h("form", { method: "dialog", style: "padding:22px" }, h("h2", { style: "font-size:24px" }, "Ritaglia immagine"), h("p", { class: "small muted" }, "Il ritaglio non distrugge l'originale: puoi riportare i cursori a zero."),
    h("div", { class: "two" }, sl("l", "Sinistra %"), sl("r", "Destra %"), sl("t", "Alto %"), sl("b", "Basso %")),
    h("div", { class: "foot" }, h("button", { class: "btn ghost", value: "reset", onclick: () => { st.l = st.t = st.r = st.b = 0; apply(); } }, "Ripristina"), h("button", { class: "btn ink", value: "ok" }, "Fatto"))));
  dlg.addEventListener("close", () => { dlg.remove(); touched(); renderProps(); }); document.body.append(dlg); dlg.showModal();
}
function duplicate() {
  const o = canvas.getActiveObject(); if (!o) return;
  o.clone((c) => { canvas.discardActiveObject(); c.set({ left: c.left + 30, top: c.top + 30, evented: true }); if (c.type === "activeSelection") { c.canvas = canvas; c.forEachObject((x) => { canvas.add(x); }); c.setCoords(); } else { c.data = { ...(o.data || {}), name: nameOf(o) + " copia", id: o.data?.role === "frame" ? "fr-" + Math.random().toString(36).slice(2, 9) : o.data?.id }; canvas.add(c); } canvas.setActiveObject(c); canvas.requestRenderAll(); touched(); }, SERIAL);
}
function removeSel() { const a = canvas.getActiveObjects(); if (!a.length) return; canvas.discardActiveObject(); a.forEach((o) => canvas.remove(o)); canvas.requestRenderAll(); }

// ============================================================ esportazione
function renderPage(mult = EXPORT_MULT, type = "png") {
  const f = FORMATS[fmt], vt = canvas.viewportTransform.slice(), act = canvas.getActiveObject();
  canvas.discardActiveObject(); pageRect.shadow = null;
  canvas.setViewportTransform([1, 0, 0, 1, 0, 0]);
  const url = canvas.toDataURL({ left: 0, top: 0, width: f.w, height: f.h, format: type === "jpg" ? "jpeg" : "png", quality: .92, multiplier: mult });
  canvas.setViewportTransform(vt); pageRect.shadow = new F.Shadow({ color: "rgba(0,0,0,.45)", blur: 30, offsetX: 0, offsetY: 10 });
  if (act) canvas.setActiveObject(act); canvas.requestRenderAll();
  return url;
}
const fileBase = () => ($("#page-title").value.trim() || "tavola").replace(/[^\w\-àèéìòù ]+/gi, "").trim().replace(/\s+/g, "-");
function dl(name, href) { const a = h("a", { href, download: name }); document.body.append(a); a.click(); a.remove(); }
async function exportAllPdf() {
  if (!project) return toast("Apri il Creative Studio da un progetto per esportare tutte le tavole.", "err");
  if (dirty) await save();
  const list = await S.listPages(project.id);
  if (!list.length) return toast("Nessuna tavola salvata nel progetto.", "err");
  toast(`Esportazione di ${list.length} tavole…`);
  let pdf = null;
  const off = document.createElement("canvas");
  for (const meta of list) {
    const pg = await S.getPage(meta.id); const s = pg.canvas || {}; const f = FORMATS[s.format || pg.format || "A4"] || FORMATS.A4;
    const sc = new F.StaticCanvas(off, { width: f.w, height: f.h, backgroundColor: s.background || "#fff" });
    const objs = await withSources(s.objects || []);
    await new Promise((ok) => F.util.enlivenObjects(objs, (list) => { list.forEach((o) => sc.add(o)); ok(); }, "fabric"));
    for (const o of sc.getObjects()) if (o.type === "image" && o.data?.frameId) { const fr = sc.getObjects().find((x) => x.data?.id === o.data.frameId); if (fr) o.clipPath = frameClip(fr); }
    sc.renderAll();
    const img = sc.toDataURL({ format: "jpeg", quality: .92, multiplier: EXPORT_MULT });
    const orient = f.mm[0] > f.mm[1] ? "landscape" : "portrait";
    if (!pdf) pdf = new window.jspdf.jsPDF({ unit: "mm", format: f.mm, orientation: orient }); else pdf.addPage(f.mm, orient);
    pdf.addImage(img, "JPEG", 0, 0, f.mm[0], f.mm[1]);
    sc.dispose();
  }
  pdf.save(project.title.replace(/[^\w\- ]+/g, "") + " - tavole.pdf");
}
async function doExport(kind) {
  $("#export-menu").hidden = true; $("#export-btn").setAttribute("aria-expanded", "false");
  try {
    if (kind === "png") dl(fileBase() + ".png", renderPage(EXPORT_MULT, "png"));
    else if (kind === "jpg") dl(fileBase() + ".jpg", renderPage(EXPORT_MULT, "jpg"));
    else if (kind === "pdf") { const f = FORMATS[fmt]; const pdf = new window.jspdf.jsPDF({ unit: "mm", format: f.mm, orientation: f.mm[0] > f.mm[1] ? "landscape" : "portrait" }); pdf.addImage(renderPage(EXPORT_MULT, "jpg"), "JPEG", 0, 0, f.mm[0], f.mm[1]); pdf.save(fileBase() + ".pdf"); }
    else if (kind === "pdf-all") await exportAllPdf();
    else if (kind === "json") dl(fileBase() + ".tavola.json", URL.createObjectURL(new Blob([JSON.stringify({ format: "strumstrip-creative-page", title: $("#page-title").value, canvas: snapshot() })], { type: "application/json" })));
    else if (kind === "import") { const i = h("input", { type: "file", accept: "application/json" }); i.onchange = async () => { try { const j = JSON.parse(await i.files[0].text()); if (j.format !== "strumstrip-creative-page") throw new Error("File non riconosciuto"); $("#page-title").value = j.title || "Tavola importata"; await restore(j.canvas); touched(); } catch (e) { toast(e.message, "err"); } }; i.click(); }
  } catch (e) { toast("Esportazione non riuscita: " + e.message, "err"); }
}

// ============================================================ navigazione tra tavole
async function navigatePage(params) { if (dirty) await save(); const u = new URL(location.href); u.search = new URLSearchParams({ ...(project ? { project: project.id } : {}), ...params }).toString(); location.href = u.href; }

// ============================================================ eventi UI
function bindUI() {
  $("#format").replaceChildren(...Object.entries(FORMATS).map(([k, f]) => h("option", { value: k }, f.label)));
  $("#format").onchange = () => { const v = $("#format").value; if (!confirm("Cambiare formato? Gli elementi restano dove sono: potrebbe servire riposizionarli.")) { $("#format").value = fmt; return; } makePage(v, pageRect.fill); touched(); };
  $("#undo").onclick = undo; $("#redo").onclick = redo;
  $("#zoom-in").onclick = () => { canvas.zoomToPoint({ x: canvas.width / 2, y: canvas.height / 2 }, Math.min(6, canvas.getZoom() * 1.2)); showZoom(); };
  $("#zoom-out").onclick = () => { canvas.zoomToPoint({ x: canvas.width / 2, y: canvas.height / 2 }, Math.max(.08, canvas.getZoom() / 1.2)); showZoom(); };
  $("#zoom-val").onclick = fit;
  $("#save").onclick = save;
  $("#page-title").oninput = () => { dirty = true; scheduleSave(); };
  $("#export-btn").onclick = () => { const m = $("#export-menu"); m.hidden = !m.hidden; $("#export-btn").setAttribute("aria-expanded", String(!m.hidden)); };
  $$("#export-menu button").forEach((b) => b.onclick = () => doExport(b.dataset.exp));
  addEventListener("click", (e) => { if (!e.target.closest(".menu-wrap")) $("#export-menu").hidden = true; });
  $$(".cs-tools [data-add]").forEach((b) => b.onclick = () => addKind(b.dataset.add));
  $(".cs-tools [data-tool=select]").onclick = () => canvas.discardActiveObject().requestRenderAll();
  $("#img-file").onchange = (e) => { importFiles([...e.target.files]); e.target.value = ""; };
  $("#toggle-left").onclick = () => { document.body.classList.toggle("show-left"); document.body.classList.remove("show-right"); };
  $("#toggle-right").onclick = () => { document.body.classList.toggle("show-right"); document.body.classList.remove("show-left"); };
  $("#back").href = project ? "folio.html#project=" + project.id + "&s=layout" : "folio.html";
  // drag & drop di file e asset
  const stage = $("#stage");
  stage.addEventListener("dragover", (e) => { e.preventDefault(); $("#drop-hint").hidden = false; });
  stage.addEventListener("dragleave", (e) => { if (e.target === stage || !stage.contains(e.relatedTarget)) $("#drop-hint").hidden = true; });
  stage.addEventListener("drop", async (e) => {
    e.preventDefault(); $("#drop-hint").hidden = true;
    const r = stage.getBoundingClientRect(); const p = F.util.transformPoint(new F.Point(e.clientX - r.left, e.clientY - r.top), F.util.invertTransform(canvas.viewportTransform));
    const a = e.dataTransfer.getData("application/x-strumstrip-asset");
    if (a) { const { ref, name } = JSON.parse(a); addImageRef(ref, { name, at: p, intoFrame: frameAt(p) }).catch((x) => toast(x.message, "err")); }
    else importFiles([...e.dataTransfer.files], p);
  });
  // tastiera
  addEventListener("keydown", (e) => {
    if (isTyping(e)) return;
    const k = e.key.toLowerCase(), mod = e.ctrlKey || e.metaKey, o = canvas.getActiveObject();
    if (mod && k === "z") { e.preventDefault(); e.shiftKey ? redo() : undo(); }
    else if (mod && k === "y") { e.preventDefault(); redo(); }
    else if (mod && k === "s") { e.preventDefault(); save(); }
    else if (mod && k === "d") { e.preventDefault(); duplicate(); }
    else if (mod && k === "c" && o) { o.clone((c) => { clipboard = c; }, SERIAL); }
    else if (mod && k === "v" && clipboard) { e.preventDefault(); clipboard.clone((c) => { canvas.discardActiveObject(); c.set({ left: c.left + 30, top: c.top + 30 }); if (c.type === "activeSelection") { c.canvas = canvas; c.forEachObject((x) => canvas.add(x)); c.setCoords(); } else canvas.add(c); clipboard.set({ left: clipboard.left + 30, top: clipboard.top + 30 }); canvas.setActiveObject(c); canvas.requestRenderAll(); }, SERIAL); }
    else if ((k === "delete" || k === "backspace") && o) { e.preventDefault(); removeSel(); }
    else if (k.startsWith("arrow") && o) { e.preventDefault(); const d = e.shiftKey ? 10 : 1; if (k === "arrowleft") o.left -= d; if (k === "arrowright") o.left += d; if (k === "arrowup") o.top -= d; if (k === "arrowdown") o.top += d; o.setCoords(); canvas.requestRenderAll(); clearTimeout(o._nudge); o._nudge = setTimeout(touched, 300); }
    else if (k === "t" && !mod) addKind("text");
    else if (mod && (k === "=" || k === "+")) { e.preventDefault(); $("#zoom-in").click(); }
    else if (mod && k === "-") { e.preventDefault(); $("#zoom-out").click(); }
    else if (mod && k === "0") { e.preventDefault(); fit(); }
  });
}
// "Sostituisci immagine": il prossimo asset scelto rimpiazza l'immagine selezionata mantenendo dimensioni e posizione
const _addImageRef = addImageRef;
async function addOrReplace(ref, opts) {
  if (replaceTarget && canvas.getObjects().includes(replaceTarget)) {
    const t = replaceTarget; replaceTarget = null;
    const url = await S.refUrl(ref); const w = t.getScaledWidth();
    await new Promise((ok) => t.setSrc(url, ok, { crossOrigin: "anonymous" }));
    t.set({ cropX: 0, cropY: 0 }); t.scaleToWidth(w); t.data = { ...t.data, ref: { ...ref }, name: opts?.name || t.data.name };
    canvas.requestRenderAll(); touched(); return t;
  }
  return _addImageRef(ref, opts);
}

// ============================================================ avvio
async function start() {
  await S.detectMode();
  if (qs.get("project")) { project = await S.getProject(qs.get("project")).catch(() => null); if (project) project.data = { ...S.emptyData(), ...(project.data || {}) }; }
  assets = await S.listAssets().catch(() => S.BUILTIN_ASSETS);
  initCanvas(); bindUI();
  await Promise.all(FONTS.slice(0, 5).map((f) => document.fonts.load(`32px "${f}"`).catch(() => {})));
  if (qs.get("page")) {
    const pg = await S.getPage(qs.get("page")).catch(() => null);
    if (pg) { page = { ...pg, _new: false }; $("#page-title").value = pg.title; await restore(pg.canvas || {}); }
    else toast("Tavola non trovata: ne apro una nuova.", "err");
  } else {
    page = { _new: true, title: "Tavola", format: "A4", page_number: Number(qs.get("page_number")) || null };
    const sp = project?.data?.script?.pages?.find((p) => p.id === qs.get("script_page"));
    $("#page-title").value = sp ? sp.title : (project ? project.title + " · tavola " + (page.page_number || "") : "Nuova tavola");
    if (sp) await buildFromScript(sp);
  }
  // asset inviato da Studio Folio
  const pending = sessionStorage.getItem("cs.importAsset");
  if (pending) { sessionStorage.removeItem("cs.importAsset"); try { const { ref, name } = JSON.parse(pending); await addImageRef(ref, { name }); } catch {} }
  hist = [JSON.stringify(snapshot())]; future = []; updateUndo();
  setState(page._new ? "Nuova tavola (non ancora salvata)" : "Aperta");
  renderLeft(); renderProps(); fit();
  if (qs.get("export") === "all") exportAllPdf();
}
// le funzioni di inserimento usano addOrReplace per supportare "Sostituisci…"
addImageRef = addOrReplace; // eslint-disable-line no-func-assign
$("#offline").onclick = async () => { $("#gate").hidden = true; $("#shell").hidden = false; await start(); };
$("#logout")?.addEventListener("click", () => auth.signOut());
if (qs.get("local") === "1" && !auth.user) { $("#gate").hidden = true; $("#shell").hidden = false; start(); }
else requireStaff({ onReady: start });
