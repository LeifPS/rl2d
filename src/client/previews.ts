// Vorschaubilder für Kosmetik-Teile (Garage, Shop, Boxen). Alles im Code gezeichnet.

import { ITEM_BY_ID, PIN_GLYPHS, RARITY_COLORS, type Item, type Loadout } from "../shared/cosmetics";
import { EXPLOSIONS, TEAM_COLORS, TRAILS, drawCarPreview, rainbow } from "./skins";

/** Canvases, die animiert werden (seltene Teile) */
const animated = new Set<{ canvas: HTMLCanvasElement; draw: (t: number) => void }>();
let running = false;

function loop(now: number): void {
  for (const a of animated) {
    if (!a.canvas.isConnected) {
      animated.delete(a);
      continue;
    }
    a.draw(now / 1000);
  }
  if (animated.size) requestAnimationFrame(loop);
  else running = false;
}

function animate(canvas: HTMLCanvasElement, draw: (t: number) => void): void {
  draw(performance.now() / 1000);
  animated.add({ canvas, draw });
  if (!running) {
    running = true;
    requestAnimationFrame(loop);
  }
}

function drawTrail(canvas: HTMLCanvasElement, id: string, time: number): void {
  const ctx = canvas.getContext("2d")!;
  const w = canvas.width;
  const h = canvas.height;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, w, h);
  const tr = TRAILS[id] ?? TRAILS["trail.feuer"];
  ctx.globalCompositeOperation = "lighter";
  for (let i = 0; i < 26; i++) {
    const k = i / 26;
    const cols = tr.colors(time, i);
    ctx.fillStyle = cols[i % cols.length];
    ctx.globalAlpha = 1 - k;
    const x = w * 0.85 - k * w * 0.75;
    const y = h / 2 + Math.sin(i * 1.7 + time * 6) * h * 0.08 * k + tr.gravity * k * 3;
    const r = (h * 0.16 * (1 - k * 0.6) * tr.size) / 0.45;
    ctx.beginPath();
    if (tr.shape === "square") ctx.rect(x - r, y - r, r * 2, r * 2);
    else if (tr.shape === "star") {
      for (let j = 0; j < 10; j++) {
        const rr = j % 2 ? r * 0.45 : r * 1.2;
        const a = (j * Math.PI) / 5 + time;
        if (j) ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
        else ctx.moveTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
      }
      ctx.closePath();
    } else if (tr.shape === "spark") {
      ctx.moveTo(x - r * 2.5, y);
      ctx.lineTo(x, y - r * 0.5);
      ctx.lineTo(x + r, y);
      ctx.closePath();
    } else ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = "source-over";
}

function drawExplosion(canvas: HTMLCanvasElement, id: string, team: 0 | 1, time: number): void {
  const ctx = canvas.getContext("2d")!;
  const w = canvas.width;
  const h = canvas.height;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, w, h);
  const ex = EXPLOSIONS[id] ?? EXPLOSIONS["explosion.standard"];
  const tc = TEAM_COLORS[team];
  const phase = (time * 0.7) % 1;
  let seed = 11;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  ctx.globalCompositeOperation = "lighter";
  const n = Math.min(70, ex.count);
  for (let i = 0; i < n; i++) {
    const a = rnd() * Math.PI * 2;
    const sp = 0.3 + rnd() * 0.7;
    let d = (ex.implode ? 1 - phase : phase) * sp * h * 0.55;
    if (ex.implode) d += 4;
    const x = w / 2 + Math.cos(a) * d * 1.6;
    const y = h / 2 + Math.sin(a) * d + ex.gravity * phase * phase * 2;
    ctx.globalAlpha = 1 - phase * 0.8;
    ctx.fillStyle = ex.colors(tc, i, time);
    const r = 2 + rnd() * 2.5;
    if (ex.shape === "square") ctx.fillRect(x - r, y - r, r * 2, r * 2);
    else {
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.globalAlpha = 1;
  for (let k = 0; k < ex.rings; k++) {
    ctx.strokeStyle = k % 2 ? tc.light : tc.main;
    ctx.globalAlpha = 1 - phase;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(w / 2, h / 2, (phase * (0.6 + k * 0.2) * w) / 2, (phase * (0.6 + k * 0.2) * h) / 2, 0, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = "source-over";
}

function drawTitle(canvas: HTMLCanvasElement, item: Item, time: number): void {
  const ctx = canvas.getContext("2d")!;
  const w = canvas.width;
  const h = canvas.height;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, w, h);
  ctx.font = `900 ${Math.round(h * 0.26)}px system-ui, sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = item.rarity === "exotisch" ? rainbow(time) : RARITY_COLORS[item.rarity];
  ctx.fillText(item.name.toUpperCase(), w / 2, h / 2, w * 0.92);
}

const BANNER_COLORS: Record<string, string[]> = {
  "banner.nacht": ["#1b2140", "#2d3870"],
  "banner.abend": ["#ff7e5f", "#feb47b"],
  "banner.wald": ["#1e5631", "#4c9a2a"],
  "banner.ozean": ["#0f4c75", "#3282b8"],
  "banner.lava": ["#3a0a00", "#ff4500", "#ffb347"],
  "banner.galaxie": ["#1a0f3a", "#5b2a86", "#2b1f6e"],
  "banner.polarlicht": ["#0b1d3a", "#1de9b6", "#7c4dff", "#00e5ff"],
};

function drawBanner(canvas: HTMLCanvasElement, id: string, time: number): void {
  const ctx = canvas.getContext("2d")!;
  const w = canvas.width;
  const h = canvas.height;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, w, h);
  const ip = ITEM_BY_ID[id]?.p;
  const cols = ip?.rainbow
    ? [0, 60, 120, 180, 240, 300].map((o) => rainbow(time, o, 55))
    : BANNER_COLORS[id] ?? ip?.cols ?? BANNER_COLORS["banner.nacht"];
  const shift = cols.length > 2 && (ip ? ip.anim : true) ? (time * 0.15) % 1 : 0;
  const g = ctx.createLinearGradient(-shift * w, 0, w * 2 - shift * w, 0);
  const all = [...cols, ...cols];
  all.forEach((c, i) => g.addColorStop(i / (all.length - 1), c));
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.roundRect(4, h * 0.25, w - 8, h * 0.5, 8);
  ctx.fill();
  if (id === "banner.galaxie") {
    for (let i = 0; i < 18; i++) {
      ctx.fillStyle = `rgba(255,255,255,${0.4 + 0.6 * Math.abs(Math.sin(time * 2 + i))})`;
      ctx.fillRect(8 + ((i * 37) % (w - 16)), h * 0.28 + ((i * 13) % (h * 0.44)), 1.5, 1.5);
    }
  }
}

const FRAME_COLORS: Record<string, string> = {
  "frame.schlicht": "#9aa3b2",
  "frame.doppelt": "#ffffff",
  "frame.zahnrad": "#3d8bff",
  "frame.lorbeer": "#3ddc84",
  "frame.krone": "#facc15",
};

function drawFrame(canvas: HTMLCanvasElement, id: string, time: number): void {
  const ctx = canvas.getContext("2d")!;
  const w = canvas.width;
  const h = canvas.height;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, w, h);
  const r = h * 0.3;
  const cx = w / 2;
  const cy = h * 0.55;
  ctx.fillStyle = "#2a3670";
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.lineWidth = 4;
  const fp = ITEM_BY_ID[id]?.p;
  if (fp?.frame) {
    const c0 = fp.rainbow ? rainbow(time) : fp.cols?.[0] ?? "#9aa3b2";
    const c1 = fp.rainbow ? rainbow(time, 120) : fp.cols?.[1] ?? c0;
    if (fp.frame === "leuchten") {
      ctx.shadowColor = c0;
      ctx.shadowBlur = fp.anim ? 8 + 6 * Math.sin(time * 4) : 10;
    }
    if (fp.frame === "gestrichelt") ctx.setLineDash([5, 4]);
    ctx.strokeStyle = c0;
    ctx.beginPath();
    ctx.arc(cx, cy, r + 3, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    if (fp.frame === "doppelt" || fp.cols?.[1] || fp.rainbow) {
      ctx.strokeStyle = c1;
      ctx.beginPath();
      ctx.arc(cx, cy, r + 8, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.shadowBlur = 0;
    if (fp.icon) {
      ctx.font = `${Math.round(h * 0.26)}px system-ui, "Apple Color Emoji", "Segoe UI Emoji"`;
      ctx.textAlign = "center";
      ctx.fillText(fp.icon, cx, cy - r - 2);
    }
    return;
  }
  ctx.strokeStyle = id === "frame.prisma" ? rainbow(time) : FRAME_COLORS[id] ?? "#9aa3b2";
  if (id === "frame.zahnrad") ctx.setLineDash([5, 4]);
  ctx.beginPath();
  ctx.arc(cx, cy, r + 3, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);
  if (id === "frame.doppelt" || id === "frame.lorbeer") {
    ctx.strokeStyle = id === "frame.lorbeer" ? "#a855f7" : "#9aa3b2";
    ctx.beginPath();
    ctx.arc(cx, cy, r + 8, 0, Math.PI * 2);
    ctx.stroke();
  }
  if (id === "frame.krone") {
    ctx.font = `${Math.round(h * 0.28)}px system-ui`;
    ctx.textAlign = "center";
    ctx.fillText("👑", cx, cy - r - 2);
  }
}

function drawPin(canvas: HTMLCanvasElement, id: string): void {
  const ctx = canvas.getContext("2d")!;
  const w = canvas.width;
  const h = canvas.height;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, w, h);
  ctx.font = `${Math.round(h * 0.62)}px system-ui, "Apple Color Emoji", "Segoe UI Emoji"`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(PIN_GLYPHS[id] ?? "⚽", w / 2, h / 2 + 2);
}

/** Erzeugt eine Vorschau-Canvas für ein Teil. Seltene Teile werden animiert. */
export function itemPreview(itemId: string, base: Loadout, team: 0 | 1 = 0): HTMLCanvasElement {
  const item = ITEM_BY_ID[itemId];
  const canvas = document.createElement("canvas");
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = Math.round(116 * dpr);
  canvas.height = Math.round(66 * dpr);
  if (!item) return canvas;
  const anim =
    item.rarity === "legendaer" || item.rarity === "exotisch" || !!item.p?.anim || item.cat === "trail" || item.cat === "explosion";
  const draw = (t: number) => {
    switch (item.cat) {
      case "body":
      case "wrap":
      case "tires":
        drawCarPreview(canvas, { ...base, [item.cat]: item.id }, team, anim ? t : 0);
        break;
      case "trail":
        drawTrail(canvas, item.id, t);
        break;
      case "explosion":
        drawExplosion(canvas, item.id, team, t);
        break;
      case "title":
        drawTitle(canvas, item, t);
        break;
      case "banner":
        drawBanner(canvas, item.id, t);
        break;
      case "frame":
        drawFrame(canvas, item.id, t);
        break;
      case "pin":
        drawPin(canvas, item.id);
        break;
    }
  };
  if (anim) animate(canvas, draw);
  else draw(0);
  return canvas;
}

/** Große Auto-Vorschau (Garage, Hauptmenü), dreht die Räder langsam. */
export function carShowcase(getLoadout: () => Loadout, team: 0 | 1 = 0): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.className = "garage-preview";
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = Math.round(520 * dpr);
  canvas.height = Math.round(220 * dpr);
  animate(canvas, (t) => drawCarPreview(canvas, getLoadout(), team, t));
  return canvas;
}

/** CSS für Namenshintergrund (Spielerkarte). Alte Teile haben eigene Klassen. */
export function bannerAttrs(id: string): { class: string; style?: string } {
  const p = ITEM_BY_ID[id]?.p;
  if (!p) return { class: `banner-${id.split(".")[1] ?? "nacht"}` };
  if (p.rainbow) return { class: "banner-rainbow" };
  const cols = p.cols ?? ["#1b2140", "#2d3870"];
  if (p.anim)
    return { class: "banner-anim", style: `background-image:linear-gradient(90deg, ${[...cols, cols[0]].join(", ")})` };
  return { class: "", style: `background:linear-gradient(90deg, ${cols.join(", ")})` };
}

/** CSS für Avatar-Rahmen. */
export function frameAttrs(id: string): { class: string; style?: string; "data-icon"?: string } {
  const p = ITEM_BY_ID[id]?.p;
  if (!p) return { class: `frame-${id.split(".")[1] ?? "schlicht"}` };
  const c0 = p.cols?.[0] ?? "#9aa3b2";
  const c1 = p.cols?.[1] ?? c0;
  const icon = p.icon ? { "data-icon": p.icon } : {};
  if (p.rainbow) return { class: "frame-prisma", ...icon };
  let style = "";
  if (p.frame === "einfach") style = `box-shadow:0 0 0 3px ${c0}`;
  else if (p.frame === "doppelt") style = `box-shadow:0 0 0 2px ${c0}, 0 0 0 5px ${c1}`;
  else if (p.frame === "gestrichelt") style = `outline:3px dashed ${c0};outline-offset:2px`;
  else style = `box-shadow:0 0 0 3px ${c0}, 0 0 0 5px ${c1}, 0 0 14px ${c0}`;
  return { class: p.anim ? "frame-pulse" : "", style, ...icon };
}
