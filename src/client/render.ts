import { ARENA, arenaOutline } from "../sim/arena";
import { type Car, type SimEvent, type World } from "../sim/world";
import { CAR_STYLES, drawCarStyle, type CarStyle } from "./cars";
import { DEFAULT_LOADOUT, type Loadout } from "../shared/cosmetics";
import { EXPLOSIONS, TEAM_COLORS, TRAILS, drawCarSkin } from "./skins";

export interface Pose {
  x: number;
  y: number;
  a: number;
}

export interface HudInfo {
  fps: number;
  showHelp: boolean;
  paused: boolean;
  modeLabel: string;
  /** Kein HUD (Kulisse im Menü) */
  hideHud?: boolean;
}

export interface RenderState {
  cars: Pose[];
  ball: Pose;
  /** Index des eigenen Autos (Kamera, HUD) */
  local: number;
  /** Ausgerüstete Kosmetik je Auto */
  loadouts?: Loadout[];
  /** Namen über den Autos ("" = keiner) */
  labels?: string[];
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  max: number;
  size: number;
  color: string;
  grow: number;
  gravity: number;
  shape?: "circle" | "square" | "star" | "spark";
}

interface Ring {
  x: number;
  y: number;
  life: number;
  max: number;
  radius: number;
  color: string;
}

interface Popup {
  text: string;
  sub: string;
  life: number;
  max: number;
  color: string;
}

const ORANGE = "#ff8a1f";
const BLUE = "#2f8dff";
const BACK = ARENA.halfWidth + ARENA.goalDepth;
const KMH = 2.4; // Anzeige wie in der Aufnahme: harte Schüsse 60 bis 80 km/h
const HUD_TOP = 64;
const HUD_BOTTOM = 70;
// Vorgezeichnete Szene: Weltbereich und Pixel pro Einheit
const LAYER = { x0: -BACK - 10, y1: ARENA.height + 10, w: (BACK + 10) * 2, h: ARENA.height + 18, k: 40 };

// Kleiner fester Zufallsgenerator, damit das Publikum immer gleich aussieht
function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function traceOutline(ctx: CanvasRenderingContext2D): void {
  for (const c of arenaOutline()) {
    if (c.t === "A") ctx.arc(c.cx, c.cy, c.r, c.a0, c.a1, false);
    else if (c.t === "M") ctx.moveTo(c.x, c.y);
    else ctx.lineTo(c.x, c.y);
  }
}

function loadStyle(): CarStyle {
  try {
    const v = localStorage.getItem("rl2d.carStyle");
    if (v && (CAR_STYLES as readonly string[]).includes(v)) return v as CarStyle;
  } catch {
    // ignorieren
  }
  return "comic";
}

export class Renderer {
  private ctx: CanvasRenderingContext2D;
  private staticLayer = document.createElement("canvas");
  private scale = 10;
  private ox = 0;
  private oy = 0;
  private w = 0;
  private h = 0;
  private dpr = 1;
  private particles: Particle[] = [];
  private rings: Ring[] = [];
  private popup: Popup | null = null;
  private shake = 0;
  private time = 0;
  private rand = rng(42);
  private lastDt = 0;
  private layerBuilt = false;
  private cam = { x: 0, y: 10, scale: 10, init: false };
  private zoomMode: "folgen" | "voll" = "folgen";
  carStyle: CarStyle = loadStyle();

  constructor(private canvas: HTMLCanvasElement) {
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas 2D nicht verfügbar");
    this.ctx = ctx;
  }

  resize(): void {
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.w = window.innerWidth;
    this.h = window.innerHeight;
    this.canvas.width = Math.round(this.w * this.dpr);
    this.canvas.height = Math.round(this.h * this.dpr);
    this.canvas.style.width = `${this.w}px`;
    this.canvas.style.height = `${this.h}px`;
    if (!this.layerBuilt) {
      this.buildLayer();
      this.layerBuilt = true;
    }
  }

  /** Statische Szene einmal in Weltkoordinaten vorzeichnen (feste Auflösung). */
  private buildLayer(): void {
    const saved = [this.w, this.h, this.dpr, this.scale, this.ox, this.oy] as const;
    this.staticLayer.width = Math.round(LAYER.w * LAYER.k);
    this.staticLayer.height = Math.round(LAYER.h * LAYER.k);
    this.w = this.staticLayer.width;
    this.h = this.staticLayer.height;
    this.dpr = 1;
    this.scale = LAYER.k;
    this.ox = -LAYER.x0 * LAYER.k;
    this.oy = LAYER.y1 * LAYER.k;
    this.drawStatic();
    [this.w, this.h, this.dpr, this.scale, this.ox, this.oy] = saved;
  }

  /** Kamera folgt Auto und Ball und zoomt heraus, wenn beide weit auseinander sind. */
  private updateCamera(rs: RenderState, dt: number): void {
    const me = rs.cars[rs.local] ?? rs.ball;
    const availH = this.h - HUD_TOP - HUD_BOTTOM;
    const fullW = BACK * 2 + 3;
    const fullH = ARENA.height + 4;
    const minScale = Math.min(this.w / fullW, availH / fullH);
    const aspect = this.w / availH;
    const needW = Math.max(
      this.zoomMode === "voll" ? fullW : 46,
      Math.abs(me.x - rs.ball.x) + 26,
      (Math.abs(me.y - rs.ball.y) + 16) * aspect,
    );
    const targetScale = Math.max(minScale, this.w / needW);
    const tx = (me.x + rs.ball.x) / 2;
    const ty = (me.y + rs.ball.y) / 2;
    const k = this.cam.init ? Math.min(1, dt * 4) : 1;
    this.cam.scale += (targetScale - this.cam.scale) * k;
    this.cam.x += (tx - this.cam.x) * k;
    this.cam.y += (ty - this.cam.y) * k;
    this.cam.init = true;

    const s = this.cam.scale;
    const halfVW = this.w / 2 / s;
    const halfVH = availH / 2 / s;
    const minX = -BACK - 1.5;
    const maxX = BACK + 1.5;
    const minY = -3;
    const maxY = ARENA.height + 1.5;
    let cx = this.cam.x;
    let cy = this.cam.y;
    cx = halfVW * 2 >= maxX - minX ? (minX + maxX) / 2 : Math.min(maxX - halfVW, Math.max(minX + halfVW, cx));
    cy = halfVH * 2 >= maxY - minY ? (minY + maxY) / 2 : Math.min(maxY - halfVH, Math.max(minY + halfVH, cy));
    this.scale = s;
    this.ox = this.w / 2 - cx * s;
    this.oy = HUD_TOP + availH / 2 + cy * s;
  }

  setCarStyle(s: CarStyle): void {
    this.carStyle = s;
    try {
      localStorage.setItem("rl2d.carStyle", s);
    } catch {
      // ignorieren
    }
  }

  nextCarStyle(): void {
    const i = CAR_STYLES.indexOf(this.carStyle);
    this.carStyle = CAR_STYLES[(i + 1) % CAR_STYLES.length];
    try {
      localStorage.setItem("rl2d.carStyle", this.carStyle);
    } catch {
      // ignorieren
    }
  }

  toggleZoom(): string {
    this.zoomMode = this.zoomMode === "folgen" ? "voll" : "folgen";
    return this.zoomMode;
  }

  // ---------- Koordinaten ----------

  private sx(x: number): number {
    return this.ox + x * this.scale;
  }

  private sy(y: number): number {
    return this.oy - y * this.scale;
  }

  /** Weltkoordinaten (y nach oben) als Zeichenebene setzen. */
  private worldTransform(ctx: CanvasRenderingContext2D, shakeX = 0, shakeY = 0): void {
    ctx.setTransform(this.dpr * this.scale, 0, 0, -this.dpr * this.scale, this.dpr * (this.ox + shakeX), this.dpr * (this.oy + shakeY));
  }

  private screenTransform(ctx: CanvasRenderingContext2D): void {
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
  }

  private outlinePath(ctx: CanvasRenderingContext2D): void {
    ctx.beginPath();
    traceOutline(ctx);
    ctx.closePath();
  }

  // ---------- statischer Hintergrund ----------

  private drawStatic(): void {
    const ctx = this.staticLayer.getContext("2d");
    if (!ctx) return;
    const r = rng(7);
    const W = ARENA.halfWidth;
    const H = ARENA.height;

    this.screenTransform(ctx);
    const bg = ctx.createLinearGradient(0, 0, 0, this.h);
    bg.addColorStop(0, "#070a1c");
    bg.addColorStop(0.55, "#121a3f");
    bg.addColorStop(1, "#0a0f26");
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, this.w, this.h);

    // Flutlicht
    for (const fx of [0.12, 0.38, 0.62, 0.88]) {
      const g = ctx.createRadialGradient(this.w * fx, 0, 0, this.w * fx, 0, this.h * 0.55);
      g.addColorStop(0, "rgba(160,190,255,0.20)");
      g.addColorStop(1, "rgba(160,190,255,0)");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, this.w, this.h);
    }

    // Tribünen mit Publikum (hinter der Arena)
    const top = this.sy(H + 10);
    const bottom = this.sy(-1);
    const rows = 26;
    for (let i = 0; i < rows; i++) {
      const y0 = top + ((bottom - top) * i) / rows;
      const y1 = top + ((bottom - top) * (i + 1)) / rows;
      ctx.fillStyle = i % 2 ? "rgba(40,52,105,0.55)" : "rgba(32,42,90,0.55)";
      ctx.fillRect(0, y0, this.w, y1 - y0);
      const step = Math.max(5, this.scale * 0.55);
      for (let x = r() * step; x < this.w; x += step * (0.7 + r() * 0.6)) {
        if (r() < 0.18) continue;
        const hue = r();
        ctx.fillStyle =
          hue < 0.3 ? "rgba(255,138,31,0.45)" : hue < 0.6 ? "rgba(47,141,255,0.45)" : `rgba(${150 + r() * 80},${150 + r() * 80},${170 + r() * 80},0.3)`;
        const s = step * 0.32;
        ctx.beginPath();
        ctx.arc(x, y0 + (y1 - y0) * 0.45, s, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    // Werbebanden
    ctx.fillStyle = "rgba(255,138,31,0.18)";
    ctx.fillRect(0, this.sy(H + 1.2), this.w / 2, this.scale * 0.9);
    ctx.fillStyle = "rgba(47,141,255,0.18)";
    ctx.fillRect(this.w / 2, this.sy(H + 1.2), this.w / 2, this.scale * 0.9);
    ctx.fillStyle = "rgba(255,255,255,0.35)";
    ctx.font = `800 ${Math.round(this.scale * 0.7)}px system-ui, sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    for (let i = -4; i <= 4; i++) ctx.fillText("RL2D  •  SAISON 1", this.w / 2 + i * this.scale * 13, this.sy(H + 0.75));

    // Spielraum: Glasfläche
    this.worldTransform(ctx);
    this.outlinePath(ctx);
    const glass = ctx.createLinearGradient(0, 0, 0, H);
    glass.addColorStop(0, "rgba(26,38,84,0.82)");
    glass.addColorStop(1, "rgba(16,24,56,0.72)");
    ctx.fillStyle = glass;
    ctx.fill();

    // Wände (alles außerhalb des Spielraums innerhalb des Stadions)
    ctx.save();
    ctx.beginPath();
    ctx.rect(-BACK - 1.2, -3, (BACK + 1.2) * 2, H + 4.2);
    traceOutline(ctx);
    ctx.closePath();
    const wall = ctx.createLinearGradient(-BACK, 0, BACK, 0);
    wall.addColorStop(0, "#3a2416");
    wall.addColorStop(0.3, "#1b2142");
    wall.addColorStop(0.7, "#1b2142");
    wall.addColorStop(1, "#16294a");
    ctx.fillStyle = wall;
    ctx.fill("evenodd");
    ctx.restore();

    // Rasen unter der Bodenlinie
    ctx.save();
    ctx.beginPath();
    ctx.rect(-BACK, -3, BACK * 2, 3);
    ctx.clip();
    for (let i = -BACK; i < BACK; i += 2) {
      ctx.fillStyle = Math.round(i / 2) % 2 ? "#2f9e3c" : "#38b246";
      ctx.fillRect(i, -3, 2, 3);
    }
    const shade = ctx.createLinearGradient(0, 0, 0, -3);
    shade.addColorStop(0, "rgba(0,0,0,0)");
    shade.addColorStop(1, "rgba(0,0,0,0.45)");
    ctx.fillStyle = shade;
    ctx.fillRect(-BACK, -3, BACK * 2, 3);
    ctx.restore();

    // Netze in den Toren
    const G0 = ARENA.goalBottom;
    const G1 = ARENA.goalTop;
    const GH = G1 - G0;
    for (const side of [-1, 1]) {
      ctx.save();
      ctx.beginPath();
      const x0 = side < 0 ? -BACK : W;
      ctx.rect(x0, G0, ARENA.goalDepth, GH);
      ctx.clip();
      this.outlinePath(ctx);
      ctx.clip();
      ctx.fillStyle = side < 0 ? "rgba(255,138,31,0.16)" : "rgba(47,141,255,0.16)";
      ctx.fillRect(x0, G0, ARENA.goalDepth, GH);
      ctx.strokeStyle = side < 0 ? "rgba(255,180,110,0.35)" : "rgba(130,190,255,0.35)";
      ctx.lineWidth = 0.06;
      for (let k = -14; k < 22; k++) {
        ctx.beginPath();
        ctx.moveTo(x0 + k * 0.8, G0);
        ctx.lineTo(x0 + k * 0.8 + GH, G1);
        ctx.moveTo(x0 + k * 0.8, G0);
        ctx.lineTo(x0 + k * 0.8 - GH, G1);
        ctx.stroke();
      }
      ctx.restore();
    }

    // Spielfeld-Markierungen am Boden
    ctx.strokeStyle = "rgba(255,255,255,0.55)";
    ctx.lineWidth = 0.08;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(0, -0.6);
    ctx.stroke();

    // Leuchtende Kante
    const edge = ctx.createLinearGradient(-BACK, 0, BACK, 0);
    edge.addColorStop(0, ORANGE);
    edge.addColorStop(0.42, "#ffe2c4");
    edge.addColorStop(0.58, "#cfe4ff");
    edge.addColorStop(1, BLUE);
    this.outlinePath(ctx);
    ctx.strokeStyle = edge;
    ctx.shadowColor = "rgba(180,210,255,0.8)";
    ctx.shadowBlur = 14 * this.dpr;
    ctx.lineWidth = 0.22;
    ctx.stroke();
    ctx.shadowBlur = 0;

    // Torrahmen: Latte, unterer Rand und Torlinie
    for (const side of [-1, 1]) {
      ctx.strokeStyle = side < 0 ? ORANGE : BLUE;
      ctx.lineWidth = 0.35;
      ctx.shadowColor = side < 0 ? ORANGE : BLUE;
      ctx.shadowBlur = 20 * this.dpr;
      for (const gy of [G0, G1]) {
        ctx.beginPath();
        ctx.moveTo(side * W, gy);
        ctx.lineTo(side * (W + ARENA.goalDepth - ARENA.goalCornerRadius), gy);
        ctx.stroke();
      }
      ctx.globalAlpha = 0.35;
      ctx.lineWidth = 0.12;
      ctx.beginPath();
      ctx.moveTo(side * W, G0);
      ctx.lineTo(side * W, G1);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
    ctx.shadowBlur = 0;
  }

  // ---------- Ereignisse aus der Simulation ----------

  handleEvents(events: SimEvent[], world: World): void {
    for (const e of events) {
      if (e.type === "hit") {
        const strength = Math.min(1, e.speed / 80);
        this.rings.push({ x: e.x, y: e.y, life: 0.35, max: 0.35, radius: 1 + strength * 3, color: "rgba(255,255,255,0.9)" });
        for (let i = 0; i < 6 + strength * 14; i++) this.spark(e.x, e.y, "#fff3c4", 8 + strength * 20);
        if (strength > 0.6) this.shake = Math.max(this.shake, strength * 5);
      } else if (e.type === "goal") {
        const color = e.side > 0 ? ORANGE : BLUE; // Farbe des Teams, das getroffen hat
        const scorerIdx = world.cars.findIndex((c) => c.id === e.scorer);
        const ex = EXPLOSIONS[scorerIdx >= 0 ? this.loadoutOf(scorerIdx).explosion : "explosion.standard"] ?? EXPLOSIONS["explosion.standard"];
        const tc = TEAM_COLORS[e.team];
        for (let i = 0; i < ex.count; i++) {
          const ang = this.rand() * Math.PI * 2;
          const sp = ex.speed * (0.3 + this.rand() * 0.7);
          const life = ex.life * (0.5 + this.rand() * 0.5);
          const r = ex.implode ? 14 : 0;
          this.particles.push({
            x: e.x + Math.cos(ang) * r,
            y: e.y + Math.sin(ang) * r,
            vx: ex.implode ? -Math.cos(ang) * sp * 0.5 : Math.cos(ang) * sp,
            vy: ex.implode ? -Math.sin(ang) * sp * 0.5 : Math.sin(ang) * sp,
            life,
            max: life,
            size: 0.25 + this.rand() * 0.3,
            color: ex.colors(tc, i, this.time),
            grow: -0.1,
            gravity: ex.gravity,
            shape: ex.shape,
          });
        }
        for (let k = 0; k < Math.max(1, ex.rings); k++) {
          this.rings.push({ x: e.x, y: e.y, life: 0.7 + k * 0.15, max: 0.7 + k * 0.15, radius: 8 + k * 5, color: k % 2 ? tc.light : color });
        }
        this.shake = 12;
        this.popup = {
          text: "TOR!",
          sub: `${Math.round(e.speed * KMH)} km/h`,
          life: 1.8,
          max: 1.8,
          color,
        };
      } else if (e.type === "flipReset") {
        this.rings.push({ x: e.x, y: e.y, life: 0.5, max: 0.5, radius: 3, color: "#c77dff" });
      } else if (e.type === "jump" || e.type === "flip") {
        for (let i = 0; i < 6; i++) {
          this.particles.push({
            x: e.x + (this.rand() - 0.5) * 2,
            y: e.y - 0.6,
            vx: (this.rand() - 0.5) * 4,
            vy: -this.rand() * 2,
            life: 0.4,
            max: 0.4,
            size: 0.35,
            color: e.type === "flip" && e.reset ? "#c77dff" : "rgba(220,230,255,0.8)",
            grow: 2,
            gravity: 0,
          });
        }
      }
    }
    void world;
  }

  private spark(x: number, y: number, color: string, speed: number, life = 0.45): void {
    const ang = this.rand() * Math.PI * 2;
    const sp = speed * (0.3 + this.rand() * 0.7);
    this.particles.push({ x, y, vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp, life, max: life, size: 0.18 + this.rand() * 0.2, color, grow: -0.2, gravity: 10 });
  }

  private emitBoost(car: Pose, dir: number, trailId: string): void {
    const tr = TRAILS[trailId] ?? TRAILS["trail.feuer"];
    const cols = tr.colors(this.time, Math.floor(this.time * 20));
    const c = Math.cos(car.a);
    const s = Math.sin(car.a);
    const lx = -1.55 * dir;
    const ly = 0.05;
    const px = car.x + lx * c - ly * s;
    const py = car.y + lx * s + ly * c;
    const fx = dir * c;
    const fy = dir * s;
    for (let i = 0; i < 3; i++) {
      const sp = 10 + this.rand() * 8;
      this.particles.push({
        x: px,
        y: py,
        vx: -fx * sp + (this.rand() - 0.5) * 3,
        vy: -fy * sp + (this.rand() - 0.5) * 3,
        life: tr.life,
        max: tr.life,
        size: tr.size + this.rand() * 0.25,
        color: cols[i % cols.length],
        grow: -tr.size / tr.life,
        gravity: tr.gravity,
        shape: tr.shape,
      });
    }
  }

  // ---------- Bild zeichnen ----------

  private loadouts: Loadout[] = [];

  private loadoutOf(i: number): Loadout {
    return this.loadouts[i] ?? DEFAULT_LOADOUT;
  }

  draw(world: World, rs: RenderState, dt: number, info: HudInfo): void {
    this.loadouts = rs.loadouts ?? [];
    this.time += dt;
    this.lastDt = dt;
    const ctx = this.ctx;
    this.updateCamera(rs, dt || 1 / 60);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = "#0a0f26";
    ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
    const d = this.dpr;
    ctx.drawImage(this.staticLayer, this.sx(LAYER.x0) * d, this.sy(LAYER.y1) * d, LAYER.w * this.scale * d, LAYER.h * this.scale * d);

    this.shake = Math.max(0, this.shake - dt * 30);
    const shx = (this.rand() - 0.5) * this.shake;
    const shy = (this.rand() - 0.5) * this.shake;
    this.worldTransform(ctx, shx, shy);

    world.cars.forEach((c, i) => {
      if (c.boosting && rs.cars[i]) this.emitBoost(rs.cars[i], c.dir, this.loadoutOf(i).trail);
    });

    // Partikel aktualisieren
    for (const p of this.particles) {
      p.life -= dt;
      p.vy -= p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.size = Math.max(0.01, p.size + p.grow * dt);
    }
    this.particles = this.particles.filter((p) => p.life > 0);
    for (const r of this.rings) r.life -= dt;
    this.rings = this.rings.filter((r) => r.life > 0);

    const ballVisible = world.phase !== "goal" && !world.ballParked;

    // Schatten
    if (ballVisible) this.drawShadow(rs.ball.x, rs.ball.y, world.tuning.ballRadius);
    for (const p of rs.cars) this.drawShadow(p.x, p.y, 1.6);

    // Partikel hinter den Objekten
    ctx.globalCompositeOperation = "lighter";
    for (const p of this.particles) {
      ctx.globalAlpha = Math.max(0, p.life / p.max);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      if (p.shape === "square") ctx.rect(p.x - p.size * 0.7, p.y - p.size * 0.7, p.size * 1.4, p.size * 1.4);
      else if (p.shape === "star") {
        for (let k = 0; k < 10; k++) {
          const r = k % 2 ? p.size * 0.45 : p.size * 1.2;
          const a = (k * Math.PI) / 5 + p.life * 3;
          if (k) ctx.lineTo(p.x + Math.cos(a) * r, p.y + Math.sin(a) * r);
          else ctx.moveTo(p.x + Math.cos(a) * r, p.y + Math.sin(a) * r);
        }
        ctx.closePath();
      } else if (p.shape === "spark") {
        const len = Math.hypot(p.vx, p.vy) || 1;
        ctx.moveTo(p.x - (p.vx / len) * p.size * 2.5, p.y - (p.vy / len) * p.size * 2.5);
        ctx.lineTo(p.x + (-p.vy / len) * p.size * 0.4, p.y + (p.vx / len) * p.size * 0.4);
        ctx.lineTo(p.x + (p.vx / len) * p.size * 0.6, p.y + (p.vy / len) * p.size * 0.6);
        ctx.closePath();
      } else ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = "source-over";

    if (ballVisible) this.drawBall(rs.ball, world.tuning.ballRadius);
    // eigenes Auto zuletzt (liegt oben)
    world.cars.forEach((c, i) => {
      if (i !== rs.local && rs.cars[i]) this.drawCar(c, rs.cars[i], this.loadoutOf(i));
    });
    if (rs.cars[rs.local]) this.drawCar(world.cars[rs.local], rs.cars[rs.local], this.loadoutOf(rs.local));

    for (const r of this.rings) {
      const k = 1 - r.life / r.max;
      ctx.globalAlpha = 1 - k;
      ctx.strokeStyle = r.color;
      ctx.lineWidth = 0.25 * (1 - k) + 0.05;
      ctx.beginPath();
      ctx.arc(r.x, r.y, r.radius * (0.3 + k), 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;

    this.screenTransform(ctx);
    // Namen über den Autos
    if (rs.labels) {
      ctx.textAlign = "center";
      ctx.textBaseline = "bottom";
      ctx.font = "700 13px system-ui, sans-serif";
      rs.cars.forEach((p, i) => {
        const label = rs.labels![i];
        if (!label) return;
        const x = this.sx(p.x);
        const y = this.sy(p.y + 1.6);
        const w = ctx.measureText(label).width + 12;
        ctx.fillStyle = "rgba(10,14,34,0.6)";
        this.roundRect(x - w / 2, y - 20, w, 18, 6);
        ctx.fill();
        ctx.fillStyle = world.cars[i]?.team === 1 ? "#9fd0ff" : "#ffc27a";
        ctx.fillText(label, x, y - 3);
      });
    }
    if (!info.hideHud && world.cars[rs.local]) this.drawHud(world, info, rs.local);
  }

  private drawShadow(x: number, y: number, size: number): void {
    const ctx = this.ctx;
    const h = Math.max(0, y);
    const k = Math.max(0, 1 - h / 20);
    if (k <= 0) return;
    ctx.fillStyle = `rgba(0,0,0,${0.35 * k})`;
    ctx.beginPath();
    ctx.ellipse(x, 0.02, size * (0.6 + 0.4 * k), 0.25, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  private drawBall(b: Pose, R: number): void {
    const ctx = this.ctx;
    ctx.save();
    ctx.translate(b.x, b.y);

    ctx.shadowColor = "rgba(255,255,255,0.35)";
    ctx.shadowBlur = 12 * this.dpr;
    const g = ctx.createRadialGradient(-R * 0.35, R * 0.35, R * 0.1, 0, 0, R);
    g.addColorStop(0, "#ffffff");
    g.addColorStop(0.7, "#eef0f5");
    g.addColorStop(1, "#b8bfcc");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, R, 0, Math.PI * 2);
    ctx.fill();
    ctx.shadowBlur = 0;

    ctx.clip();
    ctx.rotate(b.a);
    const pent = (cx: number, cy: number, r: number, rotA: number) => {
      ctx.beginPath();
      for (let i = 0; i < 5; i++) {
        const a = rotA + (i * 2 * Math.PI) / 5;
        const px = cx + Math.cos(a) * r;
        const py = cy + Math.sin(a) * r;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
    };
    ctx.fillStyle = "#1c1f2a";
    pent(0, 0, R * 0.32, Math.PI / 2);
    ctx.strokeStyle = "#2a2e3b";
    ctx.lineWidth = R * 0.045;
    for (let i = 0; i < 5; i++) {
      const a = Math.PI / 2 + (i * 2 * Math.PI) / 5;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * R * 0.32, Math.sin(a) * R * 0.32);
      ctx.lineTo(Math.cos(a) * R * 0.62, Math.sin(a) * R * 0.62);
      ctx.stroke();
      const b2 = a + Math.PI / 5;
      pent(Math.cos(b2) * R * 0.98, Math.sin(b2) * R * 0.98, R * 0.3, b2 + Math.PI);
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * R * 0.62, Math.sin(a) * R * 0.62);
      ctx.lineTo(Math.cos(a + 0.35) * R * 0.75, Math.sin(a + 0.35) * R * 0.75);
      ctx.moveTo(Math.cos(a) * R * 0.62, Math.sin(a) * R * 0.62);
      ctx.lineTo(Math.cos(a - 0.35) * R * 0.75, Math.sin(a - 0.35) * R * 0.75);
      ctx.stroke();
    }
    ctx.rotate(-b.a);
    // Licht von oben links
    const shade = ctx.createRadialGradient(-R * 0.4, R * 0.45, 0, 0, 0, R * 1.05);
    shade.addColorStop(0, "rgba(255,255,255,0.35)");
    shade.addColorStop(0.6, "rgba(255,255,255,0)");
    shade.addColorStop(1, "rgba(20,30,60,0.35)");
    ctx.fillStyle = shade;
    ctx.fillRect(-R, -R, R * 2, R * 2);
    ctx.restore();

    ctx.strokeStyle = "rgba(30,35,50,0.6)";
    ctx.lineWidth = 0.06;
    ctx.beginPath();
    ctx.arc(b.x, b.y, R, 0, Math.PI * 2);
    ctx.stroke();
  }

  private drawCar(car: Car, p: Pose, loadout: Loadout): void {
    const ctx = this.ctx;
    let sx: number = car.dir;
    if (car.turnAnim > 0) {
      const k = 1 - car.turnAnim / 0.15;
      sx = car.dir * (2 * k - 1);
      if (Math.abs(sx) < 0.08) sx = 0.08 * car.dir;
    }

    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(p.a);
    // Nach Landung auf dem Dach klappt das Auto kurz auf die Räder
    const sy = car.landFlip > 0 ? Math.max(0.08, Math.abs(1 - (2 * car.landFlip) / 0.12)) * (car.landFlip > 0.06 ? -1 : 1) : 1;
    ctx.scale(sx, sy);
    if (this.carStyle === "comic") {
      // Comic-Stil mit Kosmetik (Karosserie, Lackierung, Reifen in Teamfarbe)
      drawCarSkin(ctx, loadout, car.team, {
        wheelSpin: car.wheelSpin,
        boosting: car.boosting,
        flipReset: car.flipReset,
        mirror: Math.sign(sx),
        time: this.time,
        rand: this.rand,
      });
    } else {
      // Andere Stile vorerst ohne Kosmetik, Team Blau per Farbton
      if (car.team === 1) ctx.filter = "hue-rotate(190deg) saturate(1.2)";
      drawCarStyle(ctx, this.carStyle, {
        wheelSpin: car.wheelSpin,
        boosting: car.boosting,
        flipReset: car.flipReset,
        mirror: Math.sign(sx),
        dpr: this.dpr,
        rand: this.rand,
      });
      ctx.filter = "none";
    }
    ctx.restore();
  }

  // ---------- HUD ----------

  private roundRect(x: number, y: number, w: number, h: number, r: number): void {
    const ctx = this.ctx;
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  private drawHud(world: World, info: HudInfo, local: number): void {
    const ctx = this.ctx;
    const car = world.cars[local];
    const cx = this.w / 2;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";

    // Anzeigetafel
    const bw = 76;
    const bh = 46;
    const y = 12;
    this.roundRect(cx - bw * 1.5 - 70, y, bw, bh, 10);
    ctx.fillStyle = ORANGE;
    ctx.fill();
    this.roundRect(cx - 70, y, 140, bh, 10);
    ctx.fillStyle = "rgba(15,18,35,0.92)";
    ctx.fill();
    this.roundRect(cx + 70 + bw * 0.5, y, bw, bh, 10);
    ctx.fillStyle = BLUE;
    ctx.fill();
    ctx.fillStyle = "#fff";
    ctx.font = "800 30px system-ui, sans-serif";
    ctx.fillText(String(world.score[0]), cx - bw - 70, y + bh / 2 + 1);
    ctx.fillText(String(world.score[1]), cx + 70 + bw, y + bh / 2 + 1);
    if (world.config.mode === "freeplay") {
      ctx.font = "800 17px system-ui, sans-serif";
      ctx.fillText("FREIES SPIEL", cx, y + bh / 2 + 1);
    } else {
      ctx.font = "800 26px system-ui, sans-serif";
      const secs = world.overtime ? world.clock : Math.ceil(world.clock);
      const m = Math.floor(secs / 60);
      const sec = Math.floor(secs % 60);
      ctx.fillStyle = !world.overtime && world.clock <= 10 ? "#ff5d5d" : "#fff";
      ctx.fillText(`${world.overtime ? "+" : ""}${m}:${String(sec).padStart(2, "0")}`, cx, y + bh / 2 + 1);
      ctx.fillStyle = "#fff";
    }
    ctx.font = "700 12px system-ui, sans-serif";
    ctx.fillStyle = "rgba(255,255,255,0.75)";
    ctx.fillText(info.modeLabel, cx, y + bh + 14);
    ctx.fillStyle = "#fff";
    // Countdown, Verlängerung, Spielende
    let big = "";
    let bigSub = "";
    if (world.phase === "countdown") big = String(Math.ceil(world.phaseTime));
        if (world.timeUp && world.phase === "play" && !world.overtime) bigSub = "Zeit abgelaufen – Ende, sobald der Ball den Boden berührt";
    if (world.overtime && world.clock < 2) big = "VERLÄNGERUNG";
    if (world.phase === "ended") {
      big = world.winner === -1 ? "UNENTSCHIEDEN" : world.winner === car.team ? "SIEG!" : "NIEDERLAGE";
      bigSub = "";
    }
    if (big) {
      ctx.font = "900 64px system-ui, sans-serif";
      ctx.lineWidth = 8;
      ctx.strokeStyle = "rgba(0,0,0,0.5)";
      ctx.strokeText(big, cx, this.h * 0.3);
      ctx.fillText(big, cx, this.h * 0.3);
    }
    if (bigSub) {
      ctx.font = "700 16px system-ui, sans-serif";
      ctx.fillText(bigSub, cx, this.h * 0.3 + 48);
    }

    // Boost-Anzeige
    const bx = this.w - 70;
    const by = this.h - 62;
    const rad = 44;
    ctx.lineWidth = 10;
    ctx.strokeStyle = "rgba(255,255,255,0.12)";
    ctx.beginPath();
    ctx.arc(bx, by, rad, Math.PI * 0.75, Math.PI * 2.25);
    ctx.stroke();
    const k = car.boost / 100;
    const bgc = ctx.createLinearGradient(bx - rad, 0, bx + rad, 0);
    bgc.addColorStop(0, "#ff5e1a");
    bgc.addColorStop(1, "#ffd04d");
    ctx.strokeStyle = bgc;
    ctx.lineCap = "round";
    if (k > 0.005) {
      ctx.beginPath();
      ctx.arc(bx, by, rad, Math.PI * 0.75, Math.PI * (0.75 + 1.5 * k));
      ctx.stroke();
    }
    ctx.lineCap = "butt";
    ctx.fillStyle = "#fff";
    ctx.font = "800 28px system-ui, sans-serif";
    ctx.fillText(String(Math.floor(car.boost)), bx, by);
    ctx.font = "700 11px system-ui, sans-serif";
    ctx.fillStyle = "rgba(255,255,255,0.7)";
    ctx.fillText("BOOST", bx, by + 24);

    // Sprung / Flip / Reset
    const chips: Array<[string, boolean, string]> = [
      ["BODEN", car.grounded, "#3ddc84"],
      ["FLIP", !car.grounded && ((!car.flipUsed && car.flipTimer > 0) || car.flipReset), "#3ddc84"],
      ["RESET", car.flipReset, "#c77dff"],
    ];
    let x = 18;
    ctx.font = "800 12px system-ui, sans-serif";
    for (const [label, on, col] of chips) {
      const w = ctx.measureText(label).width + 22;
      this.roundRect(x, this.h - 56, w, 26, 8);
      ctx.fillStyle = on ? col : "rgba(255,255,255,0.08)";
      ctx.fill();
      ctx.fillStyle = on ? "#0b0f1f" : "rgba(255,255,255,0.45)";
      ctx.fillText(label, x + w / 2, this.h - 42);
      x += w + 8;
    }
    // Flip-Zeitfenster als Balken
    if (!car.grounded && !car.flipUsed && car.flipTimer > 0) {
      const fw = 150;
      ctx.fillStyle = "rgba(255,255,255,0.12)";
      ctx.fillRect(18, this.h - 66, fw, 5);
      ctx.fillStyle = "#3ddc84";
      ctx.fillRect(18, this.h - 66, fw * (car.flipTimer / world.tuning.flipWindow), 5);
    }

    // Geschwindigkeit
    ctx.textAlign = "left";
    ctx.fillStyle = "rgba(255,255,255,0.8)";
    ctx.font = "700 13px system-ui, sans-serif";
    const sp = Math.hypot(car.vx, car.vy) * KMH;
    ctx.fillText(`Auto ${Math.round(sp)} km/h   ·   letzter Schuss ${Math.round(world.lastShotSpeed * KMH)} km/h`, 18, this.h - 82);

    ctx.textAlign = "center";
    ctx.fillStyle = "rgba(255,255,255,0.85)";
    ctx.font = "700 13px system-ui, sans-serif";


    ctx.textAlign = "right";
    ctx.fillStyle = "rgba(255,255,255,0.35)";
    ctx.font = "600 11px system-ui, sans-serif";
    ctx.fillText(`${Math.round(info.fps)} FPS`, this.w - 12, 12);

    // Hilfe
    ctx.textAlign = "center";
    if (info.showHelp) {
      ctx.fillStyle = "rgba(255,255,255,0.6)";
      ctx.font = "600 13px system-ui, sans-serif";
      ctx.fillText(
        "WASD fahren / neigen  ·  Leertaste / rechte Maus springen (2× = Flip)  ·  Shift / linke Maus Boost  ·  Q / E rollen  ·  1–8 Schnellchat  ·  T Pins  ·  Z Zoom  ·  Esc Menü  ·  H Hilfe aus",
        cx,
        this.h - 12,
      );
    }

    if (info.paused) {
      ctx.fillStyle = "rgba(5,8,20,0.6)";
      ctx.fillRect(0, 0, this.w, this.h);
      ctx.fillStyle = "#fff";
      ctx.font = "900 48px system-ui, sans-serif";
      ctx.fillText("PAUSE", cx, this.h / 2);
      ctx.font = "600 16px system-ui, sans-serif";
      ctx.fillText("Esc zum Weiterspielen", cx, this.h / 2 + 40);
    }

    // Tor-Einblendung
    if (this.popup) {
      const pu = this.popup;
      pu.life -= this.lastDt;
      const t = 1 - pu.life / pu.max;
      const s = t < 0.15 ? 0.6 + (t / 0.15) * 0.5 : 1.1 - Math.min(0.1, (t - 0.15) * 0.3);
      ctx.save();
      ctx.globalAlpha = Math.min(1, pu.life * 2);
      ctx.translate(cx, this.h * 0.42);
      ctx.scale(s, s);
      ctx.font = "900 110px system-ui, sans-serif";
      ctx.lineWidth = 10;
      ctx.strokeStyle = "rgba(0,0,0,0.5)";
      ctx.strokeText(pu.text, 0, 0);
      ctx.fillStyle = pu.color;
      ctx.shadowColor = pu.color;
      ctx.shadowBlur = 30;
      ctx.fillText(pu.text, 0, 0);
      ctx.shadowBlur = 0;
      ctx.font = "800 28px system-ui, sans-serif";
      ctx.fillStyle = "#fff";
      ctx.fillText(pu.sub, 0, 70);
      ctx.restore();
      if (pu.life <= 0) this.popup = null;
    }
  }
}
