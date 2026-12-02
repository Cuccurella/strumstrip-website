// Generatore delle copertine vettoriali della Graphic Collection (recuperato da universi.html, invariato nel disegno).
const ns = "http://www.w3.org/2000/svg";
const paths = { planet: "M35 220 Q150 110 265 220 Q150 300 35 220Z M12 250 Q150 160 288 250", mountain: "M0 300 L90 115 150 220 205 100 300 300Z", hero: "M150 105 L195 145 185 210 235 320 150 280 65 320 115 210 105 145Z M130 150 L170 150 150 185Z", fighter: "M150 110 L180 145 167 190 220 250 190 265 150 215 110 300 80 285 125 190 115 145Z", sea: "M0 230 Q75 190 150 230 T300 230 V330 H0Z M95 200 L150 95 150 200Z", coffee: "M85 150 H205 V220 Q205 265 145 265 Q85 265 85 220Z M205 165 Q260 165 235 215 H205 M120 130 Q100 100 130 75 M165 130 Q145 100 175 75", city: "M0 300 V195 H45 V145 H90 V230 H130 V90 H175 V160 H220 V120 H265 V205 H300 V300Z", rocket: "M150 90 Q210 150 180 230 H120 Q90 150 150 90Z M120 200 L85 260 125 245 M180 200 L215 260 175 245 M135 245 L150 300 165 245", detective: "M80 160 H220 L190 140 175 100 H125 L110 140Z M110 170 H190 L210 235 260 310 H40 L90 235Z", abstract: "M30 120 Q180 70 210 200 T80 320 Q20 240 30 120Z M170 100 L280 310 70 270Z", lighthouse: "M120 300 L135 140 H165 L180 300Z M120 140 H180 V110 H120Z M110 110 L150 70 190 110Z M180 125 L300 85 V170Z", dragon: "M65 240 Q5 100 140 185 Q180 65 220 150 L275 165 225 190 Q250 300 150 300 Q80 300 65 240Z M75 200 L30 100 150 180", ship: "M30 260 H270 L220 310 H85Z M150 80 V255 M145 90 L60 240 H145Z M155 130 L235 240 H155Z", house: "M40 305 V180 L150 75 260 180 V305Z M120 305 V235 H180 V305 M80 190 H115 V230 H80Z M185 190 H220 V230 H185Z", flower: "M150 200 C10 120 90 60 150 150 C200 30 300 100 180 200 C310 260 200 330 150 230 C100 350 0 270 150 200Z" };
export const SHAPES = Object.keys(paths);
const el = (tag, attrs = {}, text) => { const e = document.createElementNS(ns, tag); for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v); if (text) e.textContent = text; return e; };

export function graphicCover(o, cls = "cover") {
  const { bg = "#051a2d", accent = "#fea24f", shape = "abstract" } = o.graphic || {};
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(bg.slice(i, i + 2), 16) || 0);
  const light = (r * 299 + g * 587 + b * 114) / 1000 > 150;
  const ink = light ? "#051a2d" : "#fff";
  const s = el("svg", { viewBox: "0 0 300 450", class: cls, role: "img", "aria-label": "Copertina grafica " + o.title });
  s.append(el("rect", { width: 300, height: 450, fill: bg }), el("circle", { cx: 200, cy: 205, r: 102, fill: accent, opacity: .8 }));
  for (let j = 0; j < 12; j++) s.append(el("path", { d: "M0 " + (120 + j * 14) + " L300 " + (30 + j * 18), stroke: ink, "stroke-width": .5, opacity: .13 }));
  s.append(el("path", { d: paths[shape] || paths.abstract, fill: ink, stroke: bg, "stroke-width": 3, "stroke-linejoin": "round" }));
  s.append(el("text", { x: 18, y: 28, fill: ink, "font-size": 11, "font-weight": 700, "letter-spacing": 2 }, "STRUMSTRIP / " + String(o.graphic?.number ?? o.issue).padStart(2, "0")));
  const lines = []; let line = "";
  for (const w of o.title.split(" ")) { if ((line + " " + w).trim().length > 17 && line) { lines.push(line); line = w; } else line = (line + " " + w).trim(); }
  if (line) lines.push(line);
  s.append(el("rect", { x: 0, y: 330, width: 300, height: 120, fill: bg }));
  lines.forEach((l, j) => s.append(el("text", { x: 18, y: 359 + j * 28, fill: ink, "font-size": 25, "font-weight": 800, "font-family": o.style === "Graphic Novel" || o.style === "Watercolor" ? "Georgia" : "system-ui" }, l)));
  s.append(el("text", { x: 18, y: 437, fill: ink, "font-size": 10, "letter-spacing": 1 }, String(o.style || "").toUpperCase()));
  return s;
}
