// Arena-Geometrie als Abstandsfeld (SDF). Wände sind feste Körper; der Abstand eines Punktes
// zur nächsten Wand ist das Minimum der exakten Abstände zu allen Körpern. Das ist außerhalb
// der Körper (also im Spielraum) exakt, auch an Ecken und an der Torlatte.

export const ARENA = {
  halfWidth: 29.5, // Feld von x = -29,5 bis +29,5 (≈ 20 Autolängen wie in der Aufnahme)
  height: 31.5, // Boden y = 0, Decke y = 31,5 (≈ 10,5 Autolängen)
  cornerRadius: 5, // alle vier Ecken der Arena
  goalBottom: 9.5, // Tor sitzt mittig in der Seitenwand
  goalTop: 21,
  goalDepth: 8,
  goalCornerRadius: 3,
} as const;

const BIG = 1000;

function sdBox(px: number, py: number, x0: number, y0: number, x1: number, y1: number): number {
  const cx = (x0 + x1) / 2;
  const cy = (y0 + y1) / 2;
  const qx = Math.abs(px - cx) - (x1 - x0) / 2;
  const qy = Math.abs(py - cy) - (y1 - y0) / 2;
  const ox = Math.max(qx, 0);
  const oy = Math.max(qy, 0);
  return Math.hypot(ox, oy) + Math.min(Math.max(qx, qy), 0);
}

function distSeg(u: number, v: number, x0: number, y0: number, x1: number, y1: number): number {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const k = Math.max(0, Math.min(1, ((u - x0) * dx + (v - y0) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(u - x0 - k * dx, v - y0 - k * dy);
}

// Ausgefüllte runde Ecke: Quadrat minus Viertelkreis um (cx, cy). (sx, sy) zeigt vom
// Kreismittelpunkt zur Ecke. Exakter Abstand, damit es keine unsichtbaren Kanten gibt.
function sdCorner(px: number, py: number, cx: number, cy: number, sx: number, sy: number, r: number): number {
  const u = (px - cx) * sx;
  const v = (py - cy) * sy;
  const len = Math.hypot(u, v);
  if (u >= 0 && v >= 0 && u <= r && v <= r && len >= r) return -Math.min(r - u, r - v, len - r);
  const arc = u >= 0 && v >= 0 ? Math.abs(len - r) : Math.min(Math.hypot(u - r, v), Math.hypot(u, v - r));
  return Math.min(arc, distSeg(u, v, 0, r, r, r), distSeg(u, v, r, 0, r, r));
}

const { halfWidth: W, height: H, cornerRadius: R, goalBottom: G0, goalTop: G1, goalDepth: GD, goalCornerRadius: GR } = ARENA;
const BACK = W + GD;

/** Abstand zur nächsten Wand. Positiv im Spielraum, negativ in einer Wand. */
export function arenaDistance(x: number, y: number): number {
  let d = sdBox(x, y, -BIG, -BIG, BIG, 0); // Boden
  d = Math.min(d, sdBox(x, y, -BIG, H, BIG, BIG)); // Decke
  // Seitenwände unter und über dem Tor (bilden auch Torboden und Tordach)
  d = Math.min(d, sdBox(x, y, -BIG, -BIG, -W, G0));
  d = Math.min(d, sdBox(x, y, -BIG, G1, -W, BIG));
  d = Math.min(d, sdBox(x, y, W, -BIG, BIG, G0));
  d = Math.min(d, sdBox(x, y, W, G1, BIG, BIG));
  // Rückwände der Tore
  d = Math.min(d, sdBox(x, y, -BIG, -BIG, -BACK, BIG));
  d = Math.min(d, sdBox(x, y, BACK, -BIG, BIG, BIG));
  // runde Ecken der Arena
  d = Math.min(d, sdCorner(x, y, -W + R, H - R, -1, 1, R));
  d = Math.min(d, sdCorner(x, y, W - R, H - R, 1, 1, R));
  d = Math.min(d, sdCorner(x, y, -W + R, R, -1, -1, R));
  d = Math.min(d, sdCorner(x, y, W - R, R, 1, -1, R));
  // runde Ecken hinten im Tor
  d = Math.min(d, sdCorner(x, y, -BACK + GR, G1 - GR, -1, 1, GR));
  d = Math.min(d, sdCorner(x, y, -BACK + GR, G0 + GR, -1, -1, GR));
  d = Math.min(d, sdCorner(x, y, BACK - GR, G1 - GR, 1, 1, GR));
  d = Math.min(d, sdCorner(x, y, BACK - GR, G0 + GR, 1, -1, GR));
  return d;
}

const EPS = 0.005;

/** Normale der nächsten Wand, zeigt in den Spielraum. */
export function arenaNormal(x: number, y: number): { x: number; y: number } {
  const dx = arenaDistance(x + EPS, y) - arenaDistance(x - EPS, y);
  const dy = arenaDistance(x, y + EPS) - arenaDistance(x, y - EPS);
  const len = Math.hypot(dx, dy);
  if (len < 1e-9) return { x: 0, y: 1 };
  return { x: dx / len, y: dy / len };
}

/** Umriss des Spielraums für die Grafik, gegen den Uhrzeigersinn (y nach oben). */
export type OutlineCmd =
  | { t: "M" | "L"; x: number; y: number }
  | { t: "A"; cx: number; cy: number; r: number; a0: number; a1: number };

export function arenaOutline(): OutlineCmd[] {
  const P = Math.PI;
  return [
    { t: "M", x: -W + R, y: 0 },
    { t: "L", x: W - R, y: 0 },
    { t: "A", cx: W - R, cy: R, r: R, a0: -P / 2, a1: 0 },
    { t: "L", x: W, y: G0 },
    { t: "L", x: BACK - GR, y: G0 },
    { t: "A", cx: BACK - GR, cy: G0 + GR, r: GR, a0: -P / 2, a1: 0 },
    { t: "L", x: BACK, y: G1 - GR },
    { t: "A", cx: BACK - GR, cy: G1 - GR, r: GR, a0: 0, a1: P / 2 },
    { t: "L", x: W, y: G1 },
    { t: "L", x: W, y: H - R },
    { t: "A", cx: W - R, cy: H - R, r: R, a0: 0, a1: P / 2 },
    { t: "L", x: -W + R, y: H },
    { t: "A", cx: -W + R, cy: H - R, r: R, a0: P / 2, a1: P },
    { t: "L", x: -W, y: G1 },
    { t: "L", x: -BACK + GR, y: G1 },
    { t: "A", cx: -BACK + GR, cy: G1 - GR, r: GR, a0: P / 2, a1: P },
    { t: "L", x: -BACK, y: G0 + GR },
    { t: "A", cx: -BACK + GR, cy: G0 + GR, r: GR, a0: P, a1: (3 * P) / 2 },
    { t: "L", x: -W, y: G0 },
    { t: "L", x: -W, y: R },
    { t: "A", cx: -W + R, cy: R, r: R, a0: P, a1: (3 * P) / 2 },
  ];
}
