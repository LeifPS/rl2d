// Drei Auto-Stile, komplett im Code gezeichnet. Lokale Koordinaten: Nase zeigt nach +x,
// Dach nach +y, 1 Einheit ≈ 0,4 m. Die Hitbox ist für alle Stile gleich.

import { CAR } from "../sim/world";

export const CAR_STYLES = ["comic", "neon", "pixel"] as const;
export type CarStyle = (typeof CAR_STYLES)[number];

export const CAR_STYLE_NAMES: Record<CarStyle, string> = {
  comic: "Comic",
  neon: "Neon",
  pixel: "Pixel",
};

export interface CarDrawState {
  wheelSpin: number;
  boosting: boolean;
  flipReset: boolean;
  /** Vorzeichen der Spiegelung, damit Räder in Fahrtrichtung drehen */
  mirror: number;
  dpr: number;
  rand: () => number;
}

const WX = CAR.wheelX;
const WY = CAR.wheelY;
const WR = CAR.wheelRadius;

// ---------- Stil 1: Comic (Cel-Shading, dicke Konturen) ----------

function comicBodyPath(): Path2D {
  const p = new Path2D();
  p.moveTo(-1.48, -0.28);
  p.lineTo(-1.56, 0.18);
  p.quadraticCurveTo(-1.56, 0.36, -1.36, 0.38);
  p.lineTo(-0.82, 0.4);
  p.quadraticCurveTo(-0.62, 0.74, -0.3, 0.76);
  p.lineTo(0.18, 0.76);
  p.quadraticCurveTo(0.46, 0.74, 0.7, 0.42);
  p.lineTo(1.3, 0.3);
  p.quadraticCurveTo(1.62, 0.24, 1.58, -0.02);
  p.lineTo(1.5, -0.28);
  p.closePath();
  return p;
}

function drawComic(ctx: CanvasRenderingContext2D, s: CarDrawState): void {
  const body = comicBodyPath();
  const OUT = "#1b1026";

  // Schatten-Seite unten, Grundfarbe, harter Glanzstreifen oben
  ctx.fillStyle = "#ff8a1f";
  ctx.fill(body);
  ctx.save();
  ctx.clip(body);
  ctx.fillStyle = "#d9620a";
  ctx.fillRect(-2, -0.4, 4, 0.36);
  ctx.fillStyle = "#ffc078";
  ctx.beginPath();
  ctx.moveTo(-1.5, 0.3);
  ctx.lineTo(1.4, 0.18);
  ctx.lineTo(1.4, 0.26);
  ctx.lineTo(-1.5, 0.42);
  ctx.closePath();
  ctx.fill();
  // Rennstreifen
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(-1.6, 0.0, 3.3, 0.09);
  ctx.restore();

  // Fenster mit Comic-Glanz
  const win = new Path2D();
  win.moveTo(-0.66, 0.44);
  win.quadraticCurveTo(-0.5, 0.68, -0.26, 0.68);
  win.lineTo(0.14, 0.68);
  win.quadraticCurveTo(0.36, 0.66, 0.54, 0.44);
  win.closePath();
  ctx.fillStyle = "#4fb3ff";
  ctx.fill(win);
  ctx.save();
  ctx.clip(win);
  ctx.fillStyle = "#c9ecff";
  ctx.beginPath();
  ctx.moveTo(-0.2, 0.7);
  ctx.lineTo(0.0, 0.7);
  ctx.lineTo(-0.25, 0.4);
  ctx.lineTo(-0.45, 0.4);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
  ctx.lineWidth = 0.07;
  ctx.strokeStyle = OUT;
  ctx.lineJoin = "round";
  ctx.stroke(win);
  ctx.beginPath();
  ctx.moveTo(-0.06, 0.44);
  ctx.lineTo(-0.06, 0.68);
  ctx.stroke();

  // Spoiler
  ctx.fillStyle = "#2a2140";
  ctx.beginPath();
  ctx.roundRect(-1.72, 0.52, 0.56, 0.12, 0.05);
  ctx.fill();
  ctx.stroke();
  ctx.fillRect(-1.46, 0.36, 0.08, 0.18);

  // Kontur
  ctx.lineWidth = 0.09;
  ctx.stroke(body);

  // Scheinwerfer
  ctx.fillStyle = "#fff6b0";
  ctx.beginPath();
  ctx.ellipse(1.42, 0.14, 0.1, 0.07, -0.3, 0, Math.PI * 2);
  ctx.fill();
  ctx.lineWidth = 0.04;
  ctx.stroke();

  // Radkästen und Räder
  for (const wx of [-WX, WX]) {
    ctx.fillStyle = OUT;
    ctx.beginPath();
    ctx.arc(wx, WY, WR + 0.1, 0, Math.PI);
    ctx.fill();
  }
  for (const wx of [-WX, WX]) {
    ctx.save();
    ctx.translate(wx, WY);
    ctx.fillStyle = "#26222f";
    ctx.beginPath();
    ctx.arc(0, 0, WR, 0, Math.PI * 2);
    ctx.fill();
    ctx.lineWidth = 0.07;
    ctx.strokeStyle = s.flipReset ? "#c77dff" : OUT;
    ctx.stroke();
    ctx.rotate(-s.wheelSpin * s.mirror);
    ctx.fillStyle = "#f2f2f2";
    ctx.beginPath();
    ctx.arc(0, 0, WR * 0.52, 0, Math.PI * 2);
    ctx.fill();
    ctx.lineWidth = 0.05;
    ctx.strokeStyle = OUT;
    ctx.stroke();
    ctx.fillStyle = "#ff8a1f";
    for (let i = 0; i < 3; i++) {
      const a = (i * 2 * Math.PI) / 3;
      ctx.beginPath();
      ctx.arc(Math.cos(a) * WR * 0.28, Math.sin(a) * WR * 0.28, 0.05, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  if (s.boosting) {
    const fl = 0.55 + s.rand() * 0.35;
    ctx.fillStyle = "#ffe14d";
    ctx.strokeStyle = OUT;
    ctx.lineWidth = 0.06;
    ctx.beginPath();
    ctx.moveTo(-1.54, 0.24);
    ctx.lineTo(-1.6 - fl * 0.5, 0.3);
    ctx.lineTo(-1.6 - fl, 0.08);
    ctx.lineTo(-1.6 - fl * 0.5, -0.12);
    ctx.lineTo(-1.54, -0.06);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }
}

// ---------- Stil 2: Neon (dunkler Körper, leuchtende Linien) ----------

function drawNeon(ctx: CanvasRenderingContext2D, s: CarDrawState): void {
  const glow = s.flipReset ? "#d08bff" : "#ff8a1f";
  const body = new Path2D();
  body.moveTo(-1.52, -0.26);
  body.lineTo(-1.6, 0.16);
  body.lineTo(-1.2, 0.34);
  body.lineTo(-0.55, 0.38);
  body.lineTo(-0.2, 0.64);
  body.lineTo(0.3, 0.62);
  body.lineTo(0.8, 0.3);
  body.lineTo(1.6, 0.12);
  body.lineTo(1.58, -0.08);
  body.lineTo(1.4, -0.26);
  body.closePath();

  const g = ctx.createLinearGradient(0, 0.64, 0, -0.3);
  g.addColorStop(0, "#2a2f45");
  g.addColorStop(1, "#0b0d16");
  ctx.fillStyle = g;
  ctx.fill(body);

  ctx.save();
  ctx.shadowColor = glow;
  ctx.shadowBlur = 14 * s.dpr;
  ctx.strokeStyle = glow;
  ctx.lineWidth = 0.06;
  ctx.lineJoin = "miter";
  ctx.stroke(body);
  // Seitenlinie und Kanzel
  ctx.beginPath();
  ctx.moveTo(-1.45, 0.02);
  ctx.lineTo(-0.3, 0.12);
  ctx.lineTo(1.45, 0.02);
  ctx.stroke();
  ctx.strokeStyle = "#5ee7ff";
  ctx.shadowColor = "#5ee7ff";
  ctx.lineWidth = 0.045;
  ctx.beginPath();
  ctx.moveTo(-0.45, 0.4);
  ctx.lineTo(-0.16, 0.58);
  ctx.lineTo(0.26, 0.56);
  ctx.lineTo(0.62, 0.34);
  ctx.closePath();
  ctx.stroke();
  ctx.fillStyle = "rgba(94,231,255,0.16)";
  ctx.fill();
  // Scheinwerfer-Strich
  ctx.strokeStyle = "#ffffff";
  ctx.shadowColor = "#ffffff";
  ctx.beginPath();
  ctx.moveTo(1.2, 0.14);
  ctx.lineTo(1.52, 0.08);
  ctx.stroke();
  ctx.restore();

  for (const wx of [-WX, WX]) {
    ctx.save();
    ctx.translate(wx, WY);
    ctx.fillStyle = "#07080d";
    ctx.beginPath();
    ctx.arc(0, 0, WR, 0, Math.PI * 2);
    ctx.fill();
    ctx.shadowColor = glow;
    ctx.shadowBlur = 12 * s.dpr;
    ctx.strokeStyle = glow;
    ctx.lineWidth = 0.06;
    ctx.beginPath();
    ctx.arc(0, 0, WR * 0.78, 0, Math.PI * 2);
    ctx.stroke();
    ctx.rotate(-s.wheelSpin * s.mirror);
    ctx.lineWidth = 0.04;
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * WR * 0.2, Math.sin(a) * WR * 0.2);
      ctx.lineTo(Math.cos(a) * WR * 0.62, Math.sin(a) * WR * 0.62);
      ctx.stroke();
    }
    ctx.restore();
  }

  if (s.boosting) {
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    for (const yy of [0.18, -0.06]) {
      const fl = 0.6 + s.rand() * 0.5;
      const fg = ctx.createLinearGradient(-1.6, 0, -1.6 - fl, 0);
      fg.addColorStop(0, "rgba(220,250,255,1)");
      fg.addColorStop(0.4, "rgba(94,231,255,0.8)");
      fg.addColorStop(1, "rgba(94,231,255,0)");
      ctx.fillStyle = fg;
      ctx.beginPath();
      ctx.moveTo(-1.58, yy + 0.07);
      ctx.lineTo(-1.6 - fl, yy);
      ctx.lineTo(-1.58, yy - 0.07);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }
}

// ---------- Stil 3: Pixel-Art ----------

const PIXEL = 0.1; // Einheiten pro Pixel
const PALETTE: Record<string, string> = {
  k: "#1a1020",
  o: "#ff8a1f",
  h: "#ffc27a",
  d: "#b4500a",
  w: "#3f7fe0",
  l: "#bfe0ff",
  g: "#3a3f4f",
  s: "#c9ced8",
  y: "#fff3a0",
  r: "#e0404a",
};

// 32 × 10 Pixel, oben = y 0,7, links = Heck
const BODY_ROWS = [
  "kkkkkkk.........................",
  ".kdddk.....kkkkkkkk.............",
  "..kk......khhhhhhhhk............",
  "..kk.....khlwwwkwwwwk...........",
  "..kk....khlwwwwkwwwwwk..........",
  "kkkkkkkkohhhhhhhhhhhhhkkkkk.....",
  "rhhoooooooooooooooooooooohhhkkk.",
  "koooooooooooooooooooooooooooooyk",
  "kdddddddddddddddddddddddddddddok",
  ".kkkkkkkkkkkkkkkkkkkkkkkkkkkkkk.",
];

const WHEEL_ROWS = [
  "..kkkk..",
  ".kggggk.",
  "kggssggk",
  "kgsoksgk",
  "kgskosgk",
  "kggssggk",
  ".kggggk.",
  "..kkkk..",
];

function spriteCanvas(rows: string[]): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = rows[0].length;
  c.height = rows.length;
  const g = c.getContext("2d");
  if (g) {
    rows.forEach((row, y) => {
      for (let x = 0; x < row.length; x++) {
        const col = PALETTE[row[x]];
        if (!col) continue;
        g.fillStyle = col;
        g.fillRect(x, y, 1, 1);
      }
    });
  }
  return c;
}

let bodySprite: HTMLCanvasElement | null = null;
let wheelSprite: HTMLCanvasElement | null = null;

function drawPixel(ctx: CanvasRenderingContext2D, s: CarDrawState): void {
  bodySprite ??= spriteCanvas(BODY_ROWS);
  wheelSprite ??= spriteCanvas(WHEEL_ROWS);
  const smooth = ctx.imageSmoothingEnabled;
  ctx.imageSmoothingEnabled = false;

  // Zeichenebene hat y nach oben: für das Bild kurz umdrehen
  ctx.save();
  ctx.scale(1, -1);
  ctx.drawImage(bodySprite, -1.6, -0.7, 32 * PIXEL, 10 * PIXEL);
  ctx.restore();

  for (const wx of [-WX, WX]) {
    ctx.save();
    ctx.translate(wx, WY);
    // Drehung in 45°-Schritten, wie bei echter Pixel-Art
    const step = Math.PI / 4;
    ctx.rotate(Math.round((-s.wheelSpin * s.mirror) / step) * step);
    ctx.scale(1, -1);
    ctx.drawImage(wheelSprite, -0.4, -0.4, 0.8, 0.8);
    ctx.restore();
  }

  if (s.flipReset) {
    ctx.fillStyle = "#c77dff";
    for (const wx of [-WX, WX]) ctx.fillRect(wx - 0.4, WY - 0.5, 0.8, 0.1);
  }

  if (s.boosting) {
    const len = 3 + Math.floor(s.rand() * 4);
    for (let i = 0; i < len; i++) {
      ctx.fillStyle = i < 2 ? "#fff3a0" : i < 4 ? "#ffb347" : "#ff5e1a";
      const y = Math.floor((s.rand() - 0.5) * 3) * PIXEL;
      ctx.fillRect(-1.7 - i * PIXEL * 1.5, 0.0 + y, PIXEL * 1.5, PIXEL * 1.5);
    }
  }
  ctx.imageSmoothingEnabled = smooth;
}

export function drawCarStyle(ctx: CanvasRenderingContext2D, style: CarStyle, s: CarDrawState): void {
  if (style === "neon") drawNeon(ctx, s);
  else if (style === "pixel") drawPixel(ctx, s);
  else drawComic(ctx, s);
}
