// Kosmetik im Code gezeichnet: Karosserien, Lackierungen, Reifen, Boost-Spuren, Torexplosionen.
// Lokale Koordinaten wie in der Simulation: Nase zeigt nach +x, Dach nach +y, 1 Einheit ≈ 1/3 Autolänge.
// Alle Karosserien haben dieselbe Hitbox (fair), nur das Aussehen ändert sich.

import { CAR } from "../sim/world";
import type { Loadout } from "../shared/cosmetics";

export const TEAM_COLORS = [
  { main: "#ff8a1f", dark: "#c95a08", light: "#ffc27a", glow: "#ffb347" },
  { main: "#2f8dff", dark: "#1557b8", light: "#9fd0ff", glow: "#6fb6ff" },
] as const;

export type TeamColors = (typeof TEAM_COLORS)[number];

const OUT = "#1b1026";
const WX = CAR.wheelX;
const WY = CAR.wheelY;
const WR = CAR.wheelRadius;

export interface SkinState {
  wheelSpin: number;
  boosting: boolean;
  flipReset: boolean;
  mirror: number;
  time: number;
  rand: () => number;
}

export function rainbow(t: number, offset = 0, l = 60): string {
  return `hsl(${((t * 120 + offset) % 360 + 360) % 360}, 95%, ${l}%)`;
}

// ---------- Karosserien ----------

interface BodyShape {
  /** Umriss als Punktliste, wird mit runden Ecken gezeichnet */
  pts: Array<[number, number]>;
  round: number;
  /** Fenster */
  win: Array<[number, number]>;
  /** Zusätzliche Teile (Spoiler, Finnen) */
  extra?: (ctx: CanvasRenderingContext2D, c: TeamColors, s: SkinState) => void;
  /** Leuchtlinien (Phantom) */
  glowLines?: boolean;
}

const BODIES: Record<string, BodyShape> = {
  "body.funke": {
    pts: [[-1.5, -0.28], [1.5, -0.28], [1.58, 0.02], [1.3, 0.3], [0.68, 0.4], [0.32, 0.76], [-0.55, 0.78], [-0.9, 0.42], [-1.36, 0.38], [-1.56, 0.2]],
    round: 0.12,
    win: [[0.5, 0.42], [0.25, 0.68], [-0.15, 0.68], [-0.15, 0.42]],
  },
  "body.keil": {
    pts: [[-1.5, -0.28], [1.62, -0.28], [1.62, -0.08], [0.45, 0.34], [-0.05, 0.62], [-1.15, 0.6], [-1.52, 0.42]],
    round: 0.08,
    win: [[0.3, 0.36], [-0.05, 0.55], [-0.55, 0.55], [-0.55, 0.36]],
  },
  "body.brummer": {
    pts: [[-1.56, -0.3], [1.56, -0.3], [1.6, 0.25], [0.95, 0.32], [0.78, 0.9], [-0.7, 0.92], [-0.78, 0.4], [-1.58, 0.4]],
    round: 0.1,
    win: [[0.7, 0.4], [0.6, 0.8], [0.0, 0.8], [0.0, 0.4]],
    extra(ctx) {
      // Rammbügel vorne
      ctx.fillStyle = "#5c6170";
      ctx.strokeStyle = OUT;
      ctx.lineWidth = 0.05;
      ctx.beginPath();
      ctx.rect(1.5, -0.25, 0.16, 0.42);
      ctx.fill();
      ctx.stroke();
    },
  },
  "body.flunder": {
    pts: [[-1.6, -0.26], [1.66, -0.26], [1.66, -0.12], [0.85, 0.08], [0.25, 0.4], [-0.65, 0.42], [-1.4, 0.2], [-1.62, 0.14]],
    round: 0.1,
    win: [[0.6, 0.12], [0.2, 0.34], [-0.4, 0.34], [-0.3, 0.12]],
  },
  "body.kugelblitz": {
    pts: [[-1.45, -0.28], [1.45, -0.28], [1.55, 0.02], [1.3, 0.42], [0.7, 0.78], [0, 0.88], [-0.7, 0.78], [-1.3, 0.42], [-1.55, 0.02]],
    round: 0.25,
    win: [[0.95, 0.38], [0.55, 0.7], [-0.1, 0.76], [-0.1, 0.38]],
  },
  "body.hornisse": {
    pts: [[-1.5, -0.28], [1.52, -0.28], [1.6, 0.0], [1.25, 0.24], [0.6, 0.34], [0.25, 0.66], [-0.6, 0.68], [-0.95, 0.36], [-1.5, 0.32]],
    round: 0.1,
    win: [[0.45, 0.36], [0.2, 0.6], [-0.2, 0.6], [-0.2, 0.36]],
    extra(ctx, c) {
      // großer Heckflügel
      ctx.strokeStyle = OUT;
      ctx.lineWidth = 0.06;
      ctx.fillStyle = "#2a2140";
      ctx.beginPath();
      ctx.rect(-1.35, 0.3, 0.08, 0.38);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = c.dark;
      ctx.beginPath();
      ctx.moveTo(-1.7, 0.66);
      ctx.lineTo(-1.0, 0.7);
      ctx.lineTo(-1.0, 0.82);
      ctx.lineTo(-1.72, 0.82);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    },
  },
  "body.donnerkeil": {
    pts: [[-1.55, -0.28], [1.66, -0.28], [1.7, -0.14], [0.9, 0.1], [0.5, 0.46], [-0.4, 0.52], [-1.0, 0.36], [-1.62, 0.5], [-1.62, 0.1]],
    round: 0.06,
    win: [[0.55, 0.16], [0.35, 0.42], [-0.3, 0.44], [-0.2, 0.16]],
    extra(ctx, c) {
      // Seitenfinne
      ctx.fillStyle = c.light;
      ctx.strokeStyle = OUT;
      ctx.lineWidth = 0.05;
      ctx.beginPath();
      ctx.moveTo(-0.2, -0.05);
      ctx.lineTo(0.6, -0.12);
      ctx.lineTo(0.1, 0.08);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    },
  },
  "body.phantom": {
    pts: [[-1.6, -0.26], [1.66, -0.26], [1.68, -0.08], [1.0, 0.12], [0.45, 0.5], [-0.5, 0.54], [-1.1, 0.34], [-1.66, 0.3]],
    round: 0.14,
    win: [[0.75, 0.15], [0.4, 0.44], [-0.35, 0.46], [-0.3, 0.15]],
    glowLines: true,
  },
};

function roundedPath(pts: Array<[number, number]>, r: number): Path2D {
  const p = new Path2D();
  const n = pts.length;
  const mid = (i: number): [number, number] => {
    const a = pts[i % n];
    const b = pts[(i + 1) % n];
    return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  };
  const m0 = mid(n - 1);
  p.moveTo(m0[0], m0[1]);
  for (let i = 0; i < n; i++) {
    const c = pts[i];
    const m = mid(i);
    p.arcTo(c[0], c[1], m[0], m[1], r);
  }
  p.closePath();
  return p;
}

const pathCache = new Map<string, { body: Path2D; win: Path2D }>();
function bodyPaths(id: string): { body: Path2D; win: Path2D; shape: BodyShape } {
  const shape = BODIES[id] ?? BODIES["body.funke"];
  let c = pathCache.get(id);
  if (!c) {
    c = { body: roundedPath(shape.pts, shape.round), win: roundedPath(shape.win, 0.05) };
    pathCache.set(id, c);
  }
  return { ...c, shape };
}

// ---------- Lackierungen ----------

function drawWrap(ctx: CanvasRenderingContext2D, id: string, c: TeamColors, s: SkinState): void {
  // Grundton: Schattenseite unten, Glanz oben
  ctx.fillStyle = c.main;
  ctx.fillRect(-2, -0.5, 4, 1.6);
  switch (id) {
    case "wrap.streifen":
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(-2, 0.05, 4, 0.1);
      ctx.fillRect(-2, 0.2, 4, 0.05);
      break;
    case "wrap.karo": {
      const sz = 0.18;
      for (let x = -2; x < 2; x += sz) {
        for (let y = -0.5; y < 1.1; y += sz) {
          if ((Math.round(x / sz) + Math.round(y / sz)) % 2 === 0) {
            ctx.fillStyle = "#151515";
            ctx.fillRect(x, y, sz, sz);
          }
        }
      }
      ctx.globalAlpha = 0.55;
      ctx.fillStyle = c.main;
      ctx.fillRect(-2, -0.5, 4, 1.6);
      ctx.globalAlpha = 1;
      break;
    }
    case "wrap.flammen": {
      ctx.fillStyle = "#ffd23f";
      ctx.beginPath();
      ctx.moveTo(1.7, -0.3);
      for (let i = 0; i <= 8; i++) {
        const x = 1.6 - i * 0.32;
        ctx.quadraticCurveTo(x + 0.1, 0.25 + (i % 2) * 0.12, x - 0.16, i % 2 ? 0.05 : 0.15);
      }
      ctx.lineTo(-1.8, -0.3);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = "#ff4d1a";
      ctx.fillRect(-2, -0.5, 4, 0.32);
      break;
    }
    case "wrap.tarn": {
      const blobs: Array<[number, number, number, string]> = [
        [-1.1, 0.1, 0.3, c.dark], [-0.3, 0.45, 0.28, "#3f4a2b"], [0.5, 0.0, 0.32, c.dark],
        [1.2, 0.3, 0.25, "#3f4a2b"], [-0.6, -0.15, 0.22, "#6b5b3a"], [0.15, 0.5, 0.2, "#6b5b3a"],
      ];
      for (const [x, y, r, col] of blobs) {
        ctx.fillStyle = col;
        ctx.beginPath();
        ctx.ellipse(x, y, r * 1.4, r, 0.4, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }
    case "wrap.blitze": {
      ctx.fillStyle = "#ffe14d";
      ctx.strokeStyle = OUT;
      ctx.lineWidth = 0.03;
      for (const ox of [-0.8, 0.5]) {
        ctx.beginPath();
        ctx.moveTo(ox + 0.25, 0.6);
        ctx.lineTo(ox - 0.05, 0.12);
        ctx.lineTo(ox + 0.12, 0.12);
        ctx.lineTo(ox - 0.15, -0.3);
        ctx.lineTo(ox + 0.32, 0.22);
        ctx.lineTo(ox + 0.14, 0.22);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
      break;
    }
    case "wrap.sterne": {
      ctx.fillStyle = "#14123a";
      ctx.fillRect(-2, -0.5, 4, 1.6);
      ctx.fillStyle = c.main;
      ctx.fillRect(-2, -0.5, 4, 0.22);
      for (let i = 0; i < 14; i++) {
        const x = -1.6 + ((i * 0.733) % 3.2);
        const y = -0.2 + ((i * 0.417) % 0.95);
        const tw = 0.5 + 0.5 * Math.sin(s.time * 4 + i * 1.7);
        ctx.fillStyle = `rgba(255,255,255,${0.35 + tw * 0.65})`;
        ctx.beginPath();
        ctx.arc(x, y, 0.025 + tw * 0.03, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }
    case "wrap.regenbogen": {
      for (let i = 0; i < 12; i++) {
        ctx.fillStyle = rainbow(s.time, i * 30);
        ctx.beginPath();
        ctx.moveTo(-2 + i * 0.36, -0.5);
        ctx.lineTo(-1.5 + i * 0.36, -0.5);
        ctx.lineTo(-1.1 + i * 0.36, 1.1);
        ctx.lineTo(-1.6 + i * 0.36, 1.1);
        ctx.closePath();
        ctx.fill();
      }
      ctx.globalAlpha = 0.3;
      ctx.fillStyle = c.main;
      ctx.fillRect(-2, -0.5, 4, 1.6);
      ctx.globalAlpha = 1;
      break;
    }
    default:
      break;
  }
  // Schattierung (Cel-Shading)
  ctx.fillStyle = "rgba(20,10,40,0.25)";
  ctx.fillRect(-2, -0.5, 4, 0.36);
  ctx.fillStyle = "rgba(255,255,255,0.22)";
  ctx.beginPath();
  ctx.moveTo(-1.5, 0.32);
  ctx.lineTo(1.2, 0.26);
  ctx.lineTo(1.2, 0.18);
  ctx.lineTo(-1.5, 0.24);
  ctx.closePath();
  ctx.fill();
}

// ---------- Reifen ----------

function drawWheel(ctx: CanvasRenderingContext2D, id: string, c: TeamColors, s: SkinState): void {
  const spin = -s.wheelSpin * s.mirror;
  const tread = id === "tires.gelaende";
  ctx.fillStyle = "#26222f";
  ctx.beginPath();
  ctx.arc(0, 0, WR, 0, Math.PI * 2);
  ctx.fill();
  if (tread) {
    ctx.save();
    ctx.rotate(spin);
    ctx.fillStyle = "#26222f";
    for (let i = 0; i < 10; i++) {
      ctx.rotate((Math.PI * 2) / 10);
      ctx.fillRect(WR - 0.04, -0.05, 0.1, 0.1);
    }
    ctx.restore();
  }
  ctx.lineWidth = 0.07;
  ctx.strokeStyle = s.flipReset ? "#c77dff" : OUT;
  ctx.beginPath();
  ctx.arc(0, 0, WR, 0, Math.PI * 2);
  ctx.stroke();

  ctx.save();
  ctx.rotate(spin);
  const hubR = WR * 0.56;
  switch (id) {
    case "tires.speichen":
      ctx.fillStyle = "#d9dde6";
      ctx.beginPath();
      ctx.arc(0, 0, hubR, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#4b4f5c";
      ctx.lineWidth = 0.03;
      for (let i = 0; i < 8; i++) {
        const a = (i * Math.PI) / 4;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(Math.cos(a) * hubR, Math.sin(a) * hubR);
        ctx.stroke();
      }
      break;
    case "tires.gold": {
      const g = ctx.createRadialGradient(-0.05, -0.05, 0.02, 0, 0, hubR);
      g.addColorStop(0, "#fff3b0");
      g.addColorStop(1, "#c99a1a");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(0, 0, hubR, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#8a6508";
      for (let i = 0; i < 5; i++) {
        const a = (i * 2 * Math.PI) / 5;
        ctx.beginPath();
        ctx.arc(Math.cos(a) * hubR * 0.55, Math.sin(a) * hubR * 0.55, 0.035, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }
    case "tires.turbine":
      ctx.fillStyle = "#b8c0cf";
      for (let i = 0; i < 6; i++) {
        ctx.rotate(Math.PI / 3);
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.quadraticCurveTo(hubR * 0.7, hubR * 0.1, hubR, hubR * 0.45);
        ctx.lineTo(hubR * 0.3, hubR * 0.25);
        ctx.closePath();
        ctx.fill();
      }
      ctx.fillStyle = c.main;
      ctx.beginPath();
      ctx.arc(0, 0, 0.06, 0, Math.PI * 2);
      ctx.fill();
      break;
    case "tires.neon": {
      const pulse = 0.6 + 0.4 * Math.sin(s.time * 6);
      ctx.strokeStyle = c.glow;
      ctx.shadowColor = c.glow;
      ctx.shadowBlur = 8 * pulse;
      ctx.lineWidth = 0.07;
      ctx.beginPath();
      ctx.arc(0, 0, hubR, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, 0, hubR * 0.45, 0, Math.PI * 2);
      ctx.stroke();
      ctx.shadowBlur = 0;
      break;
    }
    case "tires.plasma":
      for (let i = 0; i < 3; i++) {
        ctx.strokeStyle = rainbow(s.time, i * 120, 65);
        ctx.lineWidth = 0.06;
        ctx.beginPath();
        ctx.arc(0, 0, hubR * (0.4 + i * 0.25), i, i + Math.PI * 1.3);
        ctx.stroke();
      }
      break;
    default:
      ctx.fillStyle = "#f2f2f2";
      ctx.beginPath();
      ctx.arc(0, 0, hubR * 0.92, 0, Math.PI * 2);
      ctx.fill();
      ctx.lineWidth = 0.05;
      ctx.strokeStyle = OUT;
      ctx.stroke();
      ctx.fillStyle = c.main;
      for (let i = 0; i < 3; i++) {
        const a = (i * 2 * Math.PI) / 3;
        ctx.beginPath();
        ctx.arc(Math.cos(a) * WR * 0.26, Math.sin(a) * WR * 0.26, 0.05, 0, Math.PI * 2);
        ctx.fill();
      }
  }
  ctx.restore();
}

// ---------- Auto zeichnen ----------

export function drawCarSkin(ctx: CanvasRenderingContext2D, loadout: Loadout, team: 0 | 1, s: SkinState): void {
  const c = TEAM_COLORS[team];
  const { body, win, shape } = bodyPaths(loadout.body);

  // Radkästen
  ctx.fillStyle = OUT;
  for (const wx of [-WX, WX]) {
    ctx.beginPath();
    ctx.arc(wx, WY, WR + 0.1, 0, Math.PI);
    ctx.fill();
  }

  shape.extra?.(ctx, c, s);

  ctx.save();
  ctx.clip(body);
  drawWrap(ctx, loadout.wrap, c, s);
  ctx.restore();

  // Fenster
  ctx.fillStyle = "#4fb3ff";
  ctx.fill(win);
  ctx.save();
  ctx.clip(win);
  ctx.fillStyle = "#c9ecff";
  ctx.beginPath();
  ctx.moveTo(-1, 1);
  ctx.lineTo(-0.7, 1);
  ctx.lineTo(0.2, -0.2);
  ctx.lineTo(-0.1, -0.2);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
  ctx.lineWidth = 0.05;
  ctx.strokeStyle = OUT;
  ctx.stroke(win);

  // Kontur
  ctx.lineWidth = 0.09;
  ctx.lineJoin = "round";
  ctx.strokeStyle = OUT;
  ctx.stroke(body);

  if (shape.glowLines) {
    ctx.save();
    ctx.strokeStyle = rainbow(s.time, 0, 70);
    ctx.shadowColor = ctx.strokeStyle;
    ctx.shadowBlur = 10;
    ctx.lineWidth = 0.04;
    ctx.beginPath();
    ctx.moveTo(-1.45, 0.02);
    ctx.lineTo(1.5, -0.04);
    ctx.stroke();
    ctx.restore();
  }

  // Scheinwerfer, Rücklicht
  ctx.fillStyle = "#fff6b0";
  ctx.beginPath();
  ctx.ellipse(1.5, 0.0, 0.07, 0.1, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#e0404a";
  ctx.fillRect(-1.58, 0.0, 0.08, 0.14);

  for (const wx of [-WX, WX]) {
    ctx.save();
    ctx.translate(wx, WY);
    drawWheel(ctx, loadout.tires, c, s);
    ctx.restore();
  }

  // Düsenflamme beim Boosten (Farbe passend zur Boost-Spur)
  if (s.boosting) {
    const tr = TRAILS[loadout.trail] ?? TRAILS["trail.feuer"];
    const fl = 0.55 + s.rand() * 0.35;
    ctx.fillStyle = tr.colors(s.time, 0)[0];
    ctx.strokeStyle = OUT;
    ctx.lineWidth = 0.05;
    ctx.beginPath();
    ctx.moveTo(-1.54, 0.22);
    ctx.lineTo(-1.6 - fl * 0.5, 0.28);
    ctx.lineTo(-1.6 - fl, 0.08);
    ctx.lineTo(-1.6 - fl * 0.5, -0.1);
    ctx.lineTo(-1.54, -0.04);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }
}

// ---------- Boost-Spuren ----------

export interface TrailStyle {
  /** Farben für die Partikel (je nach Zeit, für Animationen) */
  colors: (time: number, i: number) => string[];
  size: number;
  life: number;
  gravity: number;
  shape: "circle" | "square" | "star" | "spark";
}

export const TRAILS: Record<string, TrailStyle> = {
  "trail.feuer": { colors: () => ["#fff6c2", "#ffb347", "#ff5e1a"], size: 0.45, life: 0.28, gravity: 0, shape: "circle" },
  "trail.rauch": { colors: () => ["#e6e8ee", "#b9bdc8", "#8a8f9c"], size: 0.5, life: 0.5, gravity: -2, shape: "circle" },
  "trail.eis": { colors: () => ["#ffffff", "#bfefff", "#6fd3ff"], size: 0.4, life: 0.35, gravity: 4, shape: "square" },
  "trail.gift": { colors: () => ["#eaffb0", "#8cff3a", "#2fbf2f"], size: 0.45, life: 0.35, gravity: -1, shape: "circle" },
  "trail.sterne": { colors: () => ["#fff7a8", "#ffd23f", "#ffffff"], size: 0.35, life: 0.5, gravity: 0, shape: "star" },
  "trail.pixel": { colors: () => ["#ff4fd8", "#3dd6ff", "#a6ff4f"], size: 0.3, life: 0.4, gravity: 0, shape: "square" },
  "trail.blitz": {
    colors: (t) => [Math.sin(t * 30) > 0 ? "#ffffff" : "#bfe6ff", "#7fc8ff", "#3d7bff"],
    size: 0.3,
    life: 0.25,
    gravity: 0,
    shape: "spark",
  },
  "trail.regenbogen": {
    colors: (t, i) => [rainbow(t, i * 40), rainbow(t, i * 40 + 60), rainbow(t, i * 40 + 120)],
    size: 0.45,
    life: 0.45,
    gravity: 0,
    shape: "circle",
  },
};

// ---------- Torexplosionen ----------

export interface ExplosionStyle {
  count: number;
  speed: number;
  life: number;
  colors: (team: TeamColors, i: number, time: number) => string;
  shape: "circle" | "square" | "star" | "spark";
  gravity: number;
  rings: number;
  /** Teilchen fliegen nach innen (Schwarzes Loch) */
  implode?: boolean;
}

export const EXPLOSIONS: Record<string, ExplosionStyle> = {
  "explosion.standard": { count: 90, speed: 40, life: 1.2, colors: (c, i) => (i % 3 ? c.main : "#ffffff"), shape: "circle", gravity: 10, rings: 1 },
  "explosion.konfetti": {
    count: 140,
    speed: 30,
    life: 2,
    colors: (_c, i) => ["#ff4d6d", "#ffd23f", "#3dd6ff", "#a6ff4f", "#c77dff"][i % 5],
    shape: "square",
    gravity: 14,
    rings: 0,
  },
  "explosion.schockwelle": { count: 50, speed: 55, life: 0.8, colors: (c) => c.light, shape: "spark", gravity: 0, rings: 4 },
  "explosion.feuerwerk": {
    count: 160,
    speed: 35,
    life: 1.6,
    colors: (_c, i) => ["#ffd23f", "#ff4d6d", "#ffffff", "#ff9f1c"][i % 4],
    shape: "star",
    gravity: 8,
    rings: 2,
  },
  "explosion.loch": { count: 120, speed: 30, life: 1.4, colors: (_c, i) => (i % 2 ? "#7b2cff" : "#1a0f3a"), shape: "circle", gravity: 0, rings: 3, implode: true },
  "explosion.supernova": { count: 200, speed: 60, life: 1.8, colors: (_c, i, t) => rainbow(t, i * 7, 65), shape: "star", gravity: 4, rings: 5 },
};

// ---------- Vorschaubilder für Menüs ----------

/** Zeichnet ein Auto mittig in eine Canvas (für Garage/Shop). */
export function drawCarPreview(canvas: HTMLCanvasElement, loadout: Loadout, team: 0 | 1, time: number): void {
  const ctx = canvas.getContext("2d")!;
  const w = canvas.width;
  const h = canvas.height;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, w, h);
  const k = Math.min(w / 4.2, h / 2.2);
  ctx.setTransform(k, 0, 0, -k, w / 2, h * 0.62);
  let seed = 7;
  drawCarSkin(ctx, loadout, team, {
    wheelSpin: time * 3,
    boosting: false,
    flipReset: false,
    mirror: 1,
    time,
    rand: () => ((seed = (seed * 16807) % 2147483647) / 2147483647),
  });
}
