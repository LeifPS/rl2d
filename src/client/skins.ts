// Kosmetik im Code gezeichnet: Karosserien, Lackierungen, Reifen, Boost-Spuren, Torexplosionen.
// Lokale Koordinaten wie in der Simulation: Nase zeigt nach +x, Dach nach +y, 1 Einheit ≈ 1/3 Autolänge.
// Alle Karosserien haben dieselbe Hitbox (fair), nur das Aussehen ändert sich.

import { CAR } from "../sim/world";
import { ITEMS, ITEM_BY_ID, type ItemParams, type Loadout } from "../shared/cosmetics";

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

/** Karosserie aus Parametern bauen (Dachhöhe, Fronthaube, Heck, Kabinenlage, Scheibenneigung). */
function makeBody(p: ItemParams): BodyShape {
  const roof = p.roof ?? 0.7;
  const fr = p.front ?? 0.3;
  const re = p.rear ?? 0.36;
  const cf = p.cabF ?? 0.45;
  const cr = p.cabR ?? -0.7;
  const rk = p.rake ?? 0.3;
  const pts: Array<[number, number]> = [
    [-1.55, -0.28], [1.6, -0.28], [1.66, Math.min(fr - 0.1, 0.0)], [1.3, fr], [cf + rk, fr + 0.04],
    [cf, roof], [cr, roof], [cr - rk * 0.5, re + 0.04], [-1.42, re], [-1.6, re - 0.14],
  ];
  const wy0 = Math.max(fr, re) + 0.06;
  const wy1 = roof - 0.08;
  const t = (wy0 - (fr + 0.04)) / Math.max(0.01, roof - (fr + 0.04));
  const wxF = cf + rk - rk * Math.min(1, Math.max(0, t)) - 0.06;
  const mid = cr + (cf - cr) * 0.35;
  const win: Array<[number, number]> = [[wxF, wy0], [cf - 0.04, wy1], [mid, wy1], [mid, wy0]];
  const extra = p.extra;
  const rb = !!p.rainbow;
  return {
    pts,
    round: p.round ?? 0.1,
    win,
    glowLines: rb,
    extra: extra
      ? (ctx, c) => {
          ctx.strokeStyle = OUT;
          ctx.lineWidth = 0.05;
          const wing = (x: number, y: number, w: number) => {
            ctx.fillStyle = "#2a2140";
            ctx.beginPath();
            ctx.rect(x + w * 0.4, re - 0.05, 0.07, y - re + 0.05);
            ctx.fill();
            ctx.stroke();
            ctx.fillStyle = c.dark;
            ctx.beginPath();
            ctx.moveTo(x - 0.05, y);
            ctx.lineTo(x + w, y + 0.04);
            ctx.lineTo(x + w, y + 0.14);
            ctx.lineTo(x - 0.1, y + 0.14);
            ctx.closePath();
            ctx.fill();
            ctx.stroke();
          };
          if (extra === "lippe") {
            ctx.fillStyle = c.dark;
            ctx.beginPath();
            ctx.moveTo(-1.55, re - 0.02);
            ctx.lineTo(-1.25, re - 0.02);
            ctx.lineTo(-1.62, re + 0.14);
            ctx.closePath();
            ctx.fill();
            ctx.stroke();
          } else if (extra === "fluegel") wing(-1.7, re + 0.3, 0.6);
          else if (extra === "doppelfluegel") {
            wing(-1.72, re + 0.34, 0.62);
            wing(-1.62, re + 0.16, 0.45);
          } else if (extra === "hutze") {
            ctx.fillStyle = c.dark;
            ctx.beginPath();
            ctx.moveTo(0.75, fr - 0.02);
            ctx.lineTo(0.95, fr + 0.16);
            ctx.lineTo(1.15, fr + 0.16);
            ctx.lineTo(1.2, fr - 0.02);
            ctx.closePath();
            ctx.fill();
            ctx.stroke();
          } else if (extra === "buegel") {
            ctx.fillStyle = "#5c6170";
            ctx.beginPath();
            ctx.rect(1.52, -0.25, 0.16, fr + 0.1);
            ctx.fill();
            ctx.stroke();
          } else if (extra === "finne") {
            ctx.fillStyle = c.light;
            ctx.beginPath();
            ctx.moveTo(cr + 0.1, roof - 0.02);
            ctx.lineTo(cr - 0.5, roof + 0.25);
            ctx.lineTo(cr - 0.45, re);
            ctx.closePath();
            ctx.fill();
            ctx.stroke();
          }
        }
      : undefined,
  };
}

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
  let shape = BODIES[id];
  if (!shape) {
    const p = ITEM_BY_ID[id]?.p;
    shape = p && p.roof !== undefined ? (BODIES[id] = makeBody(p)) : BODIES["body.funke"];
  }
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
    default: {
      const p = ITEM_BY_ID[id]?.p;
      if (p?.pat) drawPattern(ctx, p, c, s);
      break;
    }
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

/** Muster für erzeugte Lackierungen. Fläche: x -2..2, y -0.5..1.1 */
function drawPattern(ctx: CanvasRenderingContext2D, p: ItemParams, c: TeamColors, s: SkinState): void {
  const t = p.anim ? s.time : 0;
  const ac = (i = 0) => (p.rainbow ? rainbow(s.time, i * 47) : p.cols?.[i % Math.max(1, p.cols.length)] ?? "#ffffff");
  const off = p.anim ? (t * 0.6) % 1 : 0;
  ctx.fillStyle = ac(0);
  ctx.strokeStyle = ac(0);
  switch (p.pat) {
    case "zweifarbig":
      ctx.fillRect(-2, -0.5, 4, 0.55);
      break;
    case "doppelstreifen":
      ctx.fillRect(-2, 0.0, 4, 0.08);
      ctx.fillRect(-2, 0.14, 4, 0.08);
      ctx.fillRect(-0.15, -0.5, 0.1, 1.6);
      break;
    case "punkte":
      for (let x = -2; x < 2.2; x += 0.28)
        for (let y = -0.4, r = 0; y < 1.1; y += 0.24, r++) {
          ctx.beginPath();
          ctx.arc(x + (r % 2) * 0.14, y, 0.06, 0, Math.PI * 2);
          ctx.fill();
        }
      break;
    case "diagonal":
      for (let x = -3 + off * 0.5; x < 2.5; x += 0.5) {
        if (p.anim) ctx.fillStyle = ac(Math.round(x * 2));
        ctx.beginPath();
        ctx.moveTo(x, -0.5);
        ctx.lineTo(x + 0.2, -0.5);
        ctx.lineTo(x + 0.9, 1.1);
        ctx.lineTo(x + 0.7, 1.1);
        ctx.closePath();
        ctx.fill();
      }
      break;
    case "zickzack":
      ctx.lineWidth = 0.08;
      for (const y0 of [-0.1, 0.25]) {
        ctx.beginPath();
        for (let i = 0; i <= 20; i++) ctx.lineTo(-2 + i * 0.2, y0 + (i % 2) * 0.16);
        ctx.stroke();
      }
      break;
    case "winkel":
      ctx.lineWidth = 0.1;
      for (let x = -2; x < 2.4; x += 0.42) {
        ctx.beginPath();
        ctx.moveTo(x, -0.5);
        ctx.lineTo(x + 0.25, 0.2);
        ctx.lineTo(x, 0.9);
        ctx.stroke();
      }
      break;
    case "wellen":
      ctx.lineWidth = 0.09;
      for (let k = 0; k < 4; k++) {
        if (p.anim) ctx.strokeStyle = ac(k);
        ctx.beginPath();
        for (let x = -2; x <= 2; x += 0.05) ctx.lineTo(x, -0.3 + k * 0.28 + Math.sin(x * 4 + t * 3 + k) * 0.07);
        ctx.stroke();
      }
      break;
    case "kreise":
      ctx.lineWidth = 0.07;
      for (let r = 0.12; r < 0.7; r += 0.18) {
        ctx.beginPath();
        ctx.arc(0.1, 0.2, r, 0, Math.PI * 2);
        ctx.stroke();
      }
      break;
    case "waben": {
      ctx.lineWidth = 0.035;
      const R = 0.15;
      for (let row = 0, y = -0.5; y < 1.2; y += R * 1.5, row++)
        for (let x = -2 + (row % 2) * R * 0.87; x < 2.2; x += R * 1.74) {
          if (p.rainbow) ctx.strokeStyle = rainbow(s.time, x * 60 + y * 90);
          ctx.beginPath();
          for (let k = 0; k < 6; k++) ctx.lineTo(x + Math.cos((k * Math.PI) / 3 + Math.PI / 6) * R, y + Math.sin((k * Math.PI) / 3 + Math.PI / 6) * R);
          ctx.closePath();
          ctx.stroke();
        }
      break;
    }
    case "carbon":
      ctx.globalAlpha = 0.85;
      for (let x = -2; x < 2; x += 0.12)
        for (let y = -0.5; y < 1.1; y += 0.12) {
          ctx.fillStyle = (Math.round(x / 0.12) + Math.round(y / 0.12)) % 2 ? "#15151c" : "#2a2a36";
          ctx.fillRect(x, y, 0.12, 0.12);
        }
      ctx.globalAlpha = 1;
      ctx.fillStyle = ac(0);
      ctx.fillRect(-2, 0.08, 4, 0.06);
      break;
    case "tiger":
      for (let x = -1.9; x < 2; x += 0.34) {
        ctx.beginPath();
        ctx.moveTo(x, 1.1);
        ctx.quadraticCurveTo(x + 0.12, 0.5, x - 0.02, 0.15);
        ctx.quadraticCurveTo(x + 0.2, 0.5, x + 0.12, 1.1);
        ctx.fill();
        ctx.beginPath();
        ctx.moveTo(x + 0.17, -0.5);
        ctx.quadraticCurveTo(x + 0.08, -0.15, x + 0.2, 0.05);
        ctx.quadraticCurveTo(x + 0.24, -0.2, x + 0.3, -0.5);
        ctx.fill();
      }
      break;
    case "splitter": {
      const tri: Array<[number, number, number, number, number, number]> = [
        [-1.6, -0.5, -0.9, 0.6, -0.5, -0.1], [-0.4, 1.1, 0.2, 0.0, 0.5, 0.9], [0.6, -0.5, 1.2, 0.5, 1.5, -0.2],
        [-1.2, 1.1, -0.7, 0.4, -0.3, 1.1], [1.0, 1.1, 1.4, 0.3, 1.8, 0.9], [-0.2, -0.5, 0.3, 0.2, 0.0, -0.5],
      ];
      tri.forEach((q, i) => {
        if (p.rainbow) ctx.fillStyle = rainbow(s.time, i * 60);
        ctx.beginPath();
        ctx.moveTo(q[0], q[1]);
        ctx.lineTo(q[2], q[3]);
        ctx.lineTo(q[4], q[5]);
        ctx.closePath();
        ctx.fill();
      });
      break;
    }
    case "schuppen": {
      ctx.lineWidth = 0.035;
      for (let row = 0, y = 1.1; y > -0.6; y -= 0.14, row++)
        for (let x = -2 + (row % 2) * 0.12; x < 2.2; x += 0.24) {
          if (p.rainbow) ctx.strokeStyle = rainbow(s.time, x * 50 + row * 30);
          ctx.beginPath();
          ctx.arc(x, y, 0.12, Math.PI, 0, true);
          ctx.stroke();
        }
      break;
    }
    case "pixel": {
      const sz = 0.16;
      for (let x = -2; x < 2; x += sz)
        for (let y = -0.5; y < 1.1; y += sz) {
          const hsh = Math.sin(Math.round(x / sz) * 12.9898 + Math.round(y / sz) * 78.233 + Math.floor(t * 4)) * 43758.5453;
          const v = hsh - Math.floor(hsh);
          if (v < 0.38) {
            ctx.fillStyle = v < 0.12 && p.cols && p.cols[1] ? p.cols[1] : ac(0);
            ctx.fillRect(x, y, sz, sz);
          }
        }
      break;
    }
  }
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
    default: {
      const p = ITEM_BY_ID[id]?.p;
      if (p?.hub) {
        drawHub(ctx, p, c, s, hubR);
        break;
      }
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
  }
  ctx.restore();
}

function drawHub(ctx: CanvasRenderingContext2D, p: ItemParams, c: TeamColors, s: SkinState, R: number): void {
  const color = p.rainbow ? rainbow(s.time, 0, 65) : p.cols?.[0] ?? "#c0c7d4";
  if (p.glow) {
    ctx.shadowColor = color;
    ctx.shadowBlur = 8 * (0.6 + 0.4 * Math.sin(s.time * 6));
  }
  ctx.fillStyle = color;
  ctx.strokeStyle = color;
  switch (p.hub) {
    case "fuenf":
      ctx.lineWidth = 0.07;
      for (let i = 0; i < 5; i++) {
        const a = (i * 2 * Math.PI) / 5;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(Math.cos(a) * R, Math.sin(a) * R);
        ctx.stroke();
      }
      ctx.lineWidth = 0.04;
      ctx.beginPath();
      ctx.arc(0, 0, R, 0, Math.PI * 2);
      ctx.stroke();
      break;
    case "scheibe":
      ctx.beginPath();
      ctx.arc(0, 0, R, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "rgba(0,0,0,0.35)";
      ctx.beginPath();
      ctx.arc(0, 0, R * 0.35, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "rgba(255,255,255,0.5)";
      ctx.fillRect(-R * 0.1, R * 0.55, R * 0.2, R * 0.3);
      break;
    case "stern":
      ctx.beginPath();
      for (let j = 0; j < 12; j++) {
        const rr = j % 2 ? R * 0.4 : R;
        const a = (j * Math.PI) / 6;
        ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
      }
      ctx.closePath();
      ctx.fill();
      break;
    case "kreuz":
      ctx.fillRect(-R, -R * 0.18, R * 2, R * 0.36);
      ctx.fillRect(-R * 0.18, -R, R * 0.36, R * 2);
      ctx.lineWidth = 0.035;
      ctx.beginPath();
      ctx.arc(0, 0, R, 0, Math.PI * 2);
      ctx.stroke();
      break;
    case "ringe":
      ctx.lineWidth = 0.05;
      for (const k of [1, 0.66, 0.33]) {
        ctx.beginPath();
        ctx.arc(0, 0, R * k, 0, Math.PI * 2);
        ctx.stroke();
      }
      break;
    case "schaufel":
      for (let i = 0; i < 4; i++) {
        ctx.rotate(Math.PI / 2);
        if (p.rainbow) ctx.fillStyle = rainbow(s.time, i * 90, 65);
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.quadraticCurveTo(R * 0.9, 0, R, R * 0.7);
        ctx.lineTo(R * 0.2, R * 0.3);
        ctx.closePath();
        ctx.fill();
      }
      break;
  }
  ctx.shadowBlur = 0;
  ctx.fillStyle = c.main;
  ctx.beginPath();
  ctx.arc(0, 0, 0.045, 0, Math.PI * 2);
  ctx.fill();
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

// Erzeugte Spuren und Explosionen aus dem Katalog übernehmen
for (const item of ITEMS) {
  const p = item.p;
  if (!p) continue;
  if (item.cat === "trail" && !TRAILS[item.id]) {
    const cols = p.cols ?? ["#ffffff"];
    const pulse = !!p.anim;
    TRAILS[item.id] = {
      colors: p.rainbow
        ? (t, i) => [rainbow(t, i * 40), rainbow(t, i * 40 + 90), rainbow(t, i * 40 + 180)]
        : pulse
          ? (t, i) => {
              const k = Math.floor(t * 8 + i) % cols.length;
              return [cols[k], cols[(k + 1) % cols.length], cols[(k + 2) % cols.length]];
            }
          : () => cols,
      size: p.size ?? 0.4,
      life: p.life ?? 0.35,
      gravity: p.gravity ?? 0,
      shape: p.shape ?? "circle",
    };
  }
  if (item.cat === "explosion" && !EXPLOSIONS[item.id]) {
    const cols = p.cols ?? ["#ffffff"];
    EXPLOSIONS[item.id] = {
      count: p.count ?? 100,
      speed: p.speed ?? 40,
      life: p.life ?? 1.4,
      colors: p.rainbow ? (_c, i, t) => rainbow(t, i * 9, 62) : (_c, i) => cols[i % cols.length],
      shape: p.shape ?? "circle",
      gravity: p.gravity ?? 8,
      rings: p.rings ?? 1,
      implode: p.implode,
    };
  }
}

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
