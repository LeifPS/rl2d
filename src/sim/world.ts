// Deterministische Simulation mit festem Zeitschritt. Kein DOM, damit sie später
// unverändert auf dem Server (Cloudflare Workers) laufen kann.

import { ARENA, arenaDistance, arenaNormal } from "./arena";
import { DEFAULT_TUNING, type Tuning } from "./tuning";

export const TICK_RATE = 120;
export const DT = 1 / TICK_RATE;

export interface Input {
  /** Richtung aus WASD, je -1..1 (y nach oben). */
  x: number;
  y: number;
  jump: boolean;
  boost: boolean;
  /** Luftrolle mit Q (+1, gegen den Uhrzeigersinn) und E (-1). Hat in der Luft Vorrang vor WASD. */
  roll?: number;
}

export const NO_INPUT: Input = { x: 0, y: 0, jump: false, boost: false };

// Maße des Autos (lokale Koordinaten, Nase zeigt nach +x, Dach nach +y)
export const CAR = {
  halfLength: 1.5,
  wheelX: 1.05,
  wheelY: -0.35,
  wheelRadius: 0.4,
  bodyBottom: -0.3,
  bodyTop: 0.55,
  /** Box für Ballkontakt (deckt Karosserie und Räder ab) */
  hitBottom: -0.75,
  hitTop: 0.55,
  hitCorner: 0.3,
} as const;

const RIDE_HEIGHT = -CAR.wheelY + CAR.wheelRadius; // Abstand Schwerpunkt zum Boden

export type Team = 0 | 1; // 0 = Orange (verteidigt links), 1 = Blau (verteidigt rechts)

export interface CarStats {
  goals: number;
  shots: number;
  saves: number;
  touches: number;
}

export interface Car {
  id: number;
  team: Team;
  stats: CarStats;
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** Drehwinkel in rad */
  a: number;
  /** Drehgeschwindigkeit in rad/s */
  w: number;
  /** Blickrichtung: 1 = Nase nach rechts (bei a = 0), -1 = gespiegelt */
  dir: 1 | -1;
  boost: number;
  grounded: boolean;
  groundNx: number;
  groundNy: number;
  groundIgnore: number;
  throttle: number;
  jumpHoldLeft: number;
  jumpDirX: number;
  jumpDirY: number;
  flipTimer: number;
  flipUsed: boolean;
  flipReset: boolean;
  flipping: number;
  flipSpin: number;
  boosting: boolean;
  touchingBall: boolean;
  restTimer: number;
  restNx: number;
  restNy: number;
  turnAnim: number;
  /** Läuft nach einer Landung auf dem Dach: Grafik klappt das Auto auf die Räder */
  landFlip: number;
  wheelSpin: number;
  prevJump: boolean;
  prevInX: number;
  prevInY: number;
}

export interface Ball {
  x: number;
  y: number;
  vx: number;
  vy: number;
  a: number;
  w: number;
  /** Ball hat in diesem Schritt den Boden berührt */
  onFloor: boolean;
}

export type SimEvent =
  | { type: "goal"; side: -1 | 1; team: Team; scorer: number; x: number; y: number; speed: number }
  | { type: "hit"; car: number; x: number; y: number; speed: number }
  | { type: "kickoff" }
  | { type: "overtime" }
  | { type: "end"; winner: Team | -1 }
  | { type: "jump"; x: number; y: number }
  | { type: "flip"; x: number; y: number; reset: boolean }
  | { type: "flipReset"; x: number; y: number }
  | { type: "turn"; x: number; y: number };

export type GameMode = "freeplay" | "1v1" | "2v2";

export interface MatchConfig {
  mode: GameMode;
  /** Spielzeit in Sekunden */
  duration: number;
}

export type Phase = "countdown" | "play" | "goal" | "ended";

export interface World {
  tick: number;
  config: MatchConfig;
  cars: Car[];
  ball: Ball;
  /** Tore von Orange (Index 0) und Blau (Index 1) */
  score: [number, number];
  phase: Phase;
  /** Restzeit der Phase (Countdown, Torjubel) */
  phaseTime: number;
  /** Restliche Spielzeit, in der Verlängerung die gespielte Zeit */
  clock: number;
  overtime: boolean;
  /** Zeit ist abgelaufen, Spiel endet, sobald der Ball den Boden berührt */
  timeUp: boolean;
  winner: Team | -1 | null;
  /** Wer den Ball zuletzt berührt hat (Auto-ID), -1 = niemand */
  lastTouch: number;
  lastShotSpeed: number;
  events: SimEvent[];
  tuning: Tuning;
  /** Ball ausgeblendet (z. B. im Tutorial): keine Ballphysik, keine Tore */
  ballParked?: boolean;
}

export const COUNTDOWN = 3;
export const GOAL_PAUSE = 3;

export function teamSize(mode: GameMode): number {
  return mode === "2v2" ? 2 : 1;
}

/** Anstoßpositionen: im 2v2 steht einer hinten, einer vorne. */
export function kickoffX(team: Team, slot: number, mode: GameMode): number {
  const side = team === 0 ? -1 : 1;
  // Abstände aus der Aufnahme: ca. 3,8 Autolängen vom Ball, im 2v2 der hintere ca. 7 Autolängen
  if (mode === "freeplay") return -12;
  if (mode === "2v2") return side * (slot === 0 ? 21 : 11.5);
  return side * 11.5;
}

export function createCar(x: number, dir: 1 | -1, id = 0, team: Team = 0): Car {
  return {
    id,
    team,
    stats: { goals: 0, shots: 0, saves: 0, touches: 0 },
    x,
    y: RIDE_HEIGHT,
    vx: 0,
    vy: 0,
    a: 0,
    w: 0,
    dir,
    boost: 100,
    grounded: true,
    groundNx: 0,
    groundNy: 1,
    groundIgnore: 0,
    throttle: 0,
    jumpHoldLeft: 0,
    jumpDirX: 0,
    jumpDirY: 1,
    flipTimer: 0,
    flipUsed: false,
    flipReset: false,
    flipping: 0,
    flipSpin: 0,
    boosting: false,
    touchingBall: false,
    restTimer: 0,
    restNx: 0,
    restNy: 1,
    turnAnim: 0,
    landFlip: 0,
    wheelSpin: 0,
    prevJump: false,
    prevInX: 0,
    prevInY: 0,
  };
}

export function createBall(tuning: Tuning, x = 0, y = 8): Ball {
  return { x, y: Math.max(y, tuning.ballRadius), vx: 0, vy: 0, a: 0, w: 0, onFloor: false };
}

export function createWorld(
  tuning: Tuning = { ...DEFAULT_TUNING },
  config: MatchConfig = { mode: "freeplay", duration: 120 },
): World {
  const cars: Car[] = [];
  if (config.mode === "freeplay") cars.push(createCar(-18, 1, 0, 0));
  else {
    const n = teamSize(config.mode);
    for (const team of [0, 1] as Team[]) {
      for (let slot = 0; slot < n; slot++) {
        cars.push(createCar(kickoffX(team, slot, config.mode), team === 0 ? 1 : -1, cars.length, team));
      }
    }
  }
  const world: World = {
    tick: 0,
    config,
    cars,
    ball: createBall(tuning),
    score: [0, 0],
    phase: config.mode === "freeplay" ? "play" : "countdown",
    phaseTime: config.mode === "freeplay" ? 0 : COUNTDOWN,
    clock: config.duration,
    overtime: false,
    timeUp: false,
    winner: null,
    lastTouch: -1,
    lastShotSpeed: 0,
    events: [],
    tuning,
  };
  if (config.mode !== "freeplay") resetKickoff(world);
  return world;
}

/** Autos und Ball auf Anstoß stellen. */
export function resetKickoff(world: World): void {
  const slots: [number, number] = [0, 0];
  for (const car of world.cars) {
    const slot = slots[car.team]++;
    const fresh = createCar(kickoffX(car.team, slot, world.config.mode), car.team === 0 ? 1 : -1, car.id, car.team);
    fresh.stats = car.stats;
    fresh.boost = world.tuning.kickoffBoost;
    Object.assign(car, fresh);
  }
  world.ball = createBall(world.tuning, 0, 0); // Ball liegt beim Anstoß auf dem Boden
  world.lastTouch = -1;
  world.events.push({ type: "kickoff" });
}

export function resetWorld(world: World): void {
  const fresh = createWorld(world.tuning, world.config);
  Object.assign(world, fresh);
}

// ---------- kleine Helfer ----------

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function wrapAngle(a: number): number {
  while (a > Math.PI) a -= 2 * Math.PI;
  while (a < -Math.PI) a += 2 * Math.PI;
  return a;
}

function moveToward(v: number, target: number, amount: number): number {
  if (v < target) return Math.min(target, v + amount);
  return Math.max(target, v - amount);
}

/** Lokalen Punkt des Autos in Weltkoordinaten (relativ zum Schwerpunkt) drehen. */
function rot(a: number, lx: number, ly: number): { x: number; y: number } {
  const c = Math.cos(a);
  const s = Math.sin(a);
  return { x: lx * c - ly * s, y: lx * s + ly * c };
}

function carInertia(t: Tuning): number {
  const l = CAR.halfLength * 2;
  const h = CAR.hitTop - CAR.hitBottom;
  return (t.carMass * (l * l + h * h)) / 12;
}

// ---------- Auto ----------

interface WheelContact {
  d: number;
  nx: number;
  ny: number;
}

function wheelContacts(car: Car): WheelContact[] {
  // Wer schon fährt, bleibt auch in engen Kurven haften; beim Landen muss das Auto grob ausgerichtet sein.
  const minAlign = car.grounded ? -0.1 : 0.35;
  const out: WheelContact[] = [];
  const upX = -Math.sin(car.a);
  const upY = Math.cos(car.a);
  for (const sx of [-1, 1]) {
    const r = rot(car.a, sx * CAR.wheelX, CAR.wheelY);
    const px = car.x + r.x;
    const py = car.y + r.y;
    const d = arenaDistance(px, py);
    if (d < CAR.wheelRadius + 0.1) {
      const n = arenaNormal(px, py);
      if (n.x * upX + n.y * upY > minAlign) out.push({ d, nx: n.x, ny: n.y });
    }
  }
  return out;
}

function stepCar(world: World, car: Car, input: Input): void {
  const t = world.tuning;
  const g = t.gravity;

  // Eingabe normalisieren
  let ix = clamp(input.x, -1, 1);
  let iy = clamp(input.y, -1, 1);
  const ilen = Math.hypot(ix, iy);
  if (ilen > 1) {
    ix /= ilen;
    iy /= ilen;
  }
  const hasInput = ilen > 0.1;
  const jumpPressed = input.jump && !car.prevJump;
  const inputChanged = ix !== car.prevInX || iy !== car.prevInY;

  if (car.groundIgnore > 0) car.groundIgnore -= DT;
  if (car.turnAnim > 0) car.turnAnim = Math.max(0, car.turnAnim - DT);
  if (car.landFlip > 0) car.landFlip = Math.max(0, car.landFlip - DT);

  const contacts = car.groundIgnore > 0 ? [] : wheelContacts(car);
  const wasGrounded = car.grounded;
  car.grounded = contacts.length > 0;
  car.boosting = false;

  const canBoost = input.boost && car.boost > 0;
  // Tangentialgeschwindigkeit, wenn das Auto nach der Bewegung an die Oberfläche angelegt werden soll
  let snapVt: number | null = null;

  if (car.grounded) {
    let nx = 0;
    let ny = 0;
    let dSum = 0;
    for (const c of contacts) {
      nx += c.nx;
      ny += c.ny;
      dSum += c.d;
    }
    const nl = Math.hypot(nx, ny);
    nx /= nl;
    ny /= nl;
    car.groundNx = nx;
    car.groundNy = ny;

    if (!wasGrounded) {
      car.flipReset = false;
      car.flipping = 0;
    }
    car.flipUsed = false;
    car.flipTimer = t.flipWindow;
    car.jumpHoldLeft = 0;

    // Fahrtrichtung entlang der Oberfläche
    let tx = car.dir * ny;
    let ty = car.dir * -nx;

    // Gas: WASD-Richtung auf die Oberfläche projiziert. Wird gehalten, solange
    // sich die Eingabe nicht ändert (sonst würde man in Kurven stehen bleiben).
    const raw = ix * tx + iy * ty;
    if (!hasInput) car.throttle = 0;
    else if (Math.abs(raw) > 0.3) car.throttle = Math.sign(raw);
    else if (inputChanged) car.throttle = 0;

    let vt = car.vx * tx + car.vy * ty;
    let vn = car.vx * nx + car.vy * ny;

    // Wenden: Gegenrichtung bei niedriger Geschwindigkeit dreht das Auto um.
    if (car.throttle < 0 && vt < t.turnaroundSpeed) {
      car.dir = car.dir === 1 ? -1 : 1;
      tx = -tx;
      ty = -ty;
      vt = -vt;
      car.throttle = 1;
      car.turnAnim = 0.15;
      world.events.push({ type: "turn", x: car.x, y: car.y });
    }

    if (car.throttle > 0) {
      if (vt < 0) vt += t.brakeDecel * DT;
      else if (vt < t.maxDriveSpeed) {
        const acc = t.throttleAccel * (1 - (0.85 * vt) / t.maxDriveSpeed);
        vt = Math.min(t.maxDriveSpeed, vt + acc * DT);
      }
    } else if (car.throttle < 0) {
      vt = moveToward(vt, 0, t.brakeDecel * DT);
    } else if (!canBoost) {
      vt = moveToward(vt, 0, t.coastDecel * DT);
    }

    if (canBoost) {
      vt += t.boostAccel * DT;
      car.boost = Math.max(0, car.boost - t.boostUsePerSec * DT);
      car.boosting = true;
    } else {
      car.boost = Math.min(100, car.boost + t.boostRechargePerSec * DT);
    }

    // Schwerkraft: Anteil entlang der Oberfläche bremst/beschleunigt,
    // Anteil von der Oberfläche weg muss die Haftung überwinden.
    const gt = -g * ty;
    const gn = -g * ny;
    vt += gt * DT;
    const stick = (car.throttle !== 0 || car.boosting ? t.stickThrottle : t.stickIdle) * g;
    vn += (gn - stick) * DT;
    if (vn < 0) vn = 0;

    vt = clamp(vt, -t.maxCarSpeed, t.maxCarSpeed);
    car.vx = tx * vt + nx * vn;
    car.vy = ty * vt + ny * vn;

    // Ausrichtung zur Oberfläche
    const upX = -Math.sin(car.a);
    const upY = Math.cos(car.a);
    const err = Math.atan2(upX * ny - upY * nx, upX * nx + upY * ny);
    car.w = err * 30;

    // Fahrhöhe halten
    const avgD = dSum / contacts.length;
    const heightErr = CAR.wheelRadius - avgD;
    car.x += nx * heightErr * 0.5;
    car.y += ny * heightErr * 0.5;

    car.wheelSpin += (vt / CAR.wheelRadius) * DT * car.dir;
    // Nur anlegen, solange die Haftung die Schwerkraft hält (sonst fällt man z. B. von der Decke)
    // An Wand und Decke braucht man genug Tempo, sonst löst sich das Auto.
    const steep = ny < 0.7;
    if (gn - stick > 0 || (steep && Math.abs(vt) < t.wallMinSpeed)) {
      if (steep && !jumpPressed) {
        car.vx += nx * 1.5;
        car.vy += ny * 1.5;
        car.groundIgnore = 0.2;
        car.grounded = false;
      }
    } else snapVt = vt;

    if (jumpPressed) {
      car.vx += nx * t.jumpImpulse;
      car.vy += ny * t.jumpImpulse;
      car.jumpHoldLeft = t.jumpHoldTime;
      car.jumpDirX = nx;
      car.jumpDirY = ny;
      car.grounded = false;
      car.groundIgnore = 0.1;
      car.flipTimer = t.flipWindow;
      snapVt = null;
      world.events.push({ type: "jump", x: car.x, y: car.y });
    }
  } else {
    // ---------- in der Luft ----------
    car.throttle = 0;
    if (car.flipTimer > 0) car.flipTimer -= DT;

    if (car.jumpHoldLeft > 0) {
      if (input.jump) {
        car.vx += car.jumpDirX * t.jumpHoldAccel * DT;
        car.vy += car.jumpDirY * t.jumpHoldAccel * DT;
        car.jumpHoldLeft -= DT;
      } else car.jumpHoldLeft = 0;
    }

    car.vy -= g * DT;

    // Schwung in der Luft mit WASD ändern, auch ohne Boost
    if (hasInput) {
      car.vx += ix * t.airAccel * DT;
      car.vy += iy * t.airAccel * DT;
    }

    if (canBoost) {
      const fx = car.dir * Math.cos(car.a);
      const fy = car.dir * Math.sin(car.a);
      car.vx += fx * t.boostAccel * DT;
      car.vy += fy * t.boostAccel * DT;
      car.boost = Math.max(0, car.boost - t.boostUsePerSec * DT);
      car.boosting = true;
    }

    // Auf dem Dach oder der Seite liegen bleiben: Sprung richtet das Auto auf.
    const resting = car.restTimer > 0.15;

    if (jumpPressed && resting) {
      car.vx += car.restNx * 6;
      car.vy += car.restNy * 6;
      const upX = -Math.sin(car.a);
      const upY = Math.cos(car.a);
      const err = Math.atan2(upX * car.restNy - upY * car.restNx, upX * car.restNx + upY * car.restNy);
      car.w = Math.sign(err || 1) * 9;
      car.restTimer = 0;
      car.flipTimer = t.flipWindow;
      world.events.push({ type: "jump", x: car.x, y: car.y });
    } else if (jumpPressed && car.flipping <= 0 && (car.flipReset || (!car.flipUsed && car.flipTimer > 0))) {
      const usedReset = car.flipReset && (car.flipUsed || car.flipTimer <= 0);
      if (usedReset) car.flipReset = false;
      else car.flipUsed = true;
      car.jumpHoldLeft = 0;

      if (hasInput) {
        // Sprung in WASD-Richtung, mit Drehung bei seitlichem Anteil
        if (Math.abs(ix) > 0.2 && car.vy < 0) car.vy = 0;
        car.vx += ix * t.flipImpulse;
        car.vy += iy * t.flipImpulse;
        car.flipSpin = Math.abs(ix) > 0.3 ? (-Math.sign(ix) * 2 * Math.PI) / t.flipDuration : 0;
        car.flipping = car.flipSpin !== 0 ? t.flipDuration : 0;
      } else {
        // Ohne Richtung: normaler Doppelsprung nach oben (Dachrichtung)
        car.vx += -Math.sin(car.a) * t.jumpImpulse;
        car.vy += Math.cos(car.a) * t.jumpImpulse;
      }
      world.events.push({ type: "flip", x: car.x, y: car.y, reset: usedReset });
    }

    if (car.flipping > 0) {
      car.w = car.flipSpin;
      car.flipping -= DT;
    } else if (input.roll) {
      // Luftrolle: dreht gleichmäßig, solange Q oder E gehalten wird
      const desired = clamp(input.roll, -1, 1) * t.airTurnRate;
      car.w += (desired - car.w) * Math.min(1, 14 * DT);
    } else if (hasInput) {
      // Luftsteuerung: Nase dreht sich zur WASD-Richtung
      const fx = car.dir * Math.cos(car.a);
      const fy = car.dir * Math.sin(car.a);
      const err = Math.atan2(fx * iy - fy * ix, fx * ix + fy * iy);
      const desired = clamp(err * t.airTurnResponse, -t.airTurnRate, t.airTurnRate);
      car.w += (desired - car.w) * Math.min(1, 14 * DT);
    } else {
      car.w *= 1 - Math.min(1, 2.5 * DT);
    }
    car.wheelSpin *= 1 - Math.min(1, 1.5 * DT);
  }

  // Geschwindigkeitsgrenze
  const sp = Math.hypot(car.vx, car.vy);
  if (sp > t.maxCarSpeed) {
    car.vx *= t.maxCarSpeed / sp;
    car.vy *= t.maxCarSpeed / sp;
  }

  const x0 = car.x;
  const y0 = car.y;
  car.x += car.vx * DT;
  car.y += car.vy * DT;
  car.a = wrapAngle(car.a + car.w * DT);

  if (snapVt !== null) {
    snapToSurface(car, snapVt);
    // Stehendes Auto darf durch das Anlegen nicht über eine Rundung kriechen
    if (Math.abs(snapVt) < 0.4 && car.throttle === 0 && !car.boosting) {
      const tx = Math.cos(car.a);
      const ty = Math.sin(car.a);
      const along = (car.x - x0) * tx + (car.y - y0) * ty;
      car.x -= tx * along;
      car.y -= ty * along;
    }
  }
  collideCarArena(world, car);
  if (!car.grounded && car.groundIgnore <= 0) tryLand(world, car);

  car.prevJump = input.jump;
  car.prevInX = ix;
  car.prevInY = iy;
}

const LAND_POINTS: Array<[number, number, number]> = [
  [-CAR.wheelX, CAR.wheelY, CAR.wheelRadius],
  [CAR.wheelX, CAR.wheelY, CAR.wheelRadius],
  [-CAR.halfLength, 0.1, 0.2],
  [CAR.halfLength, 0.1, 0.2],
  [-0.6, CAR.bodyTop, 0.1],
  [0.4, CAR.bodyTop, 0.1],
];

/**
 * Sobald das Auto in der Luft eine Fläche berührt, landet es immer auf den Rädern,
 * egal wie es gedreht ist (nie auf dem Dach oder der Seite).
 */
function tryLand(world: World, car: Car): void {
  const t = world.tuning;
  let gap = Infinity;
  for (const [lx, ly, r] of LAND_POINTS) {
    const o = rot(car.a, lx, ly);
    gap = Math.min(gap, arenaDistance(car.x + o.x, car.y + o.y) - r);
  }
  if (gap > 0.08) return;

  const dc = arenaDistance(car.x, car.y);
  const n = arenaNormal(car.x, car.y);
  const vn = car.vx * n.x + car.vy * n.y;
  // Hält die Fläche das Auto (Boden, Wand)? An der Decke nur, wenn man hineinfliegt.
  const holds = n.y >= -t.stickIdle;
  if (holds ? vn > 3 : vn > -1) return;

  const targetA = Math.atan2(-n.x, n.y);
  const tx = Math.cos(targetA);
  const ty = Math.sin(targetA);
  const vt = car.vx * tx + car.vy * ty;
  // Langsam an Wand oder Decke: nicht anhaften, sondern abprallen/herunterfallen
  if (n.y < 0.7 && Math.abs(vt) < t.wallMinSpeed) return;
  const fx = car.dir * Math.cos(car.a);
  const fy = car.dir * Math.sin(car.a);
  // Fahrtrichtung: nach Bewegung, sonst nach der Nase
  const ref = Math.abs(vt) > 3 ? vt : fx * tx + fy * ty;
  const upDot = -Math.sin(car.a) * n.x + Math.cos(car.a) * n.y;

  car.a = targetA;
  car.dir = ref >= 0 ? 1 : -1;
  car.w = 0;
  car.flipping = 0;
  if (upDot < 0) car.landFlip = 0.12;
  if (vn < 0) {
    car.vx -= vn * n.x;
    car.vy -= vn * n.y;
  }
  car.x += n.x * (RIDE_HEIGHT - dc);
  car.y += n.y * (RIDE_HEIGHT - dc);
  car.grounded = true;
  car.restTimer = 0;
}

/**
 * Beide Räder auf die Oberfläche legen: Winkel und Position folgen der Fahrbahn,
 * auch in engen Kurven (Torecken, Viertelröhren). Die Geschwindigkeit bleibt erhalten.
 */
function snapToSurface(car: Car, vt: number): void {
  const reach = CAR.wheelRadius + 0.5;
  const pts: Array<{ x: number; y: number }> = [];
  const along: number[] = [];
  const ax = Math.cos(car.a);
  const ay = Math.sin(car.a);
  for (const sx of [-1, 1]) {
    const r = rot(car.a, sx * CAR.wheelX, CAR.wheelY);
    const px = car.x + r.x;
    const py = car.y + r.y;
    const d = arenaDistance(px, py);
    if (d > reach) return;
    const n = arenaNormal(px, py);
    along.push(n.x * ax + n.y * ay);
    pts.push({ x: px + n.x * (CAR.wheelRadius - d), y: py + n.y * (CAR.wheelRadius - d) });
  }
  // Über eine Kante (z. B. Torrand) nicht herumziehen: dort hebt das Auto ab
  if (along[1] - along[0] > 0.25) return;
  const [back, front] = pts;
  const newA = Math.atan2(front.y - back.y, front.x - back.x);
  const dA = wrapAngle(newA - car.a);
  if (Math.abs(dA) > 0.6) return; // zu große Änderung in einem Schritt: lieber nicht anlegen
  const upX = -Math.sin(newA);
  const upY = Math.cos(newA);
  car.x = (back.x + front.x) / 2 - upX * CAR.wheelY;
  car.y = (back.y + front.y) / 2 - upY * CAR.wheelY;
  car.a = newA;
  car.w = dA / DT;
  const tx = car.dir * Math.cos(newA);
  const ty = car.dir * Math.sin(newA);
  car.vx = tx * vt;
  car.vy = ty * vt;
}

const HULL_POINTS: Array<[number, number, number]> = [
  // x, y, Radius
  [-CAR.halfLength + 0.1, CAR.bodyBottom + 0.1, 0.1],
  [CAR.halfLength - 0.1, CAR.bodyBottom + 0.1, 0.1],
  [-CAR.halfLength + 0.1, CAR.bodyTop, 0.1],
  [CAR.halfLength - 0.4, CAR.bodyTop, 0.1],
  [0, CAR.bodyTop, 0.1],
];

function collideCarArena(world: World, car: Car): void {
  const t = world.tuning;
  const m = t.carMass;
  const I = carInertia(t);
  let resting = false;

  const points: Array<[number, number, number, boolean]> = HULL_POINTS.map(([x, y, r]) => [x, y, r, false]);
  points.push([-CAR.wheelX, CAR.wheelY, CAR.wheelRadius, true]);
  points.push([CAR.wheelX, CAR.wheelY, CAR.wheelRadius, true]);

  for (const [lx, ly, r, isWheel] of points) {
    const off = rot(car.a, lx, ly);
    const px = car.x + off.x;
    const py = car.y + off.y;
    const d = arenaDistance(px, py);
    if (d >= r) continue;
    const n = arenaNormal(px, py);
    const pen = r - d;

    // Beim Fahren regelt die Fahrlogik den Kontakt; untere Karosseriepunkte würden
    // in engen Kurven sonst hängen bleiben. Nur gegen tiefes Einsinken korrigieren.
    if (car.grounded && (isWheel || ly < 0)) {
      if (pen > 0.05) {
        car.x += n.x * (pen - 0.05);
        car.y += n.y * (pen - 0.05);
      }
      continue;
    }

    car.x += n.x * pen;
    car.y += n.y * pen;

    const vpx = car.vx - car.w * off.y;
    const vpy = car.vy + car.w * off.x;
    const vpn = vpx * n.x + vpy * n.y;
    if (vpn < 0) {
      const rn = off.x * n.y - off.y * n.x;
      // Beim Fahren nur abstützen, nicht abprallen (sonst springt man in Kurven ab)
      const e = !car.grounded && Math.abs(vpn) > 3 ? 0.2 : 0;
      const j = (-(1 + e) * vpn) / (1 / m + (rn * rn) / I);
      car.vx += (j * n.x) / m;
      car.vy += (j * n.y) / m;
      car.w += (rn * j) / I;

      // Reibung
      const tx = -n.y;
      const ty = n.x;
      const vpt = vpx * tx + vpy * ty;
      const rt = off.x * ty - off.y * tx;
      let jt = -vpt / (1 / m + (rt * rt) / I);
      const maxF = car.grounded ? 0 : 0.4 * j;
      jt = clamp(jt, -maxF, maxF);
      car.vx += (jt * tx) / m;
      car.vy += (jt * ty) / m;
      car.w += (rt * jt) / I;
    }

    if (!isWheel || !car.grounded) {
      resting = true;
      car.restNx = n.x;
      car.restNy = n.y;
    }
  }

  if (resting && !car.grounded && Math.hypot(car.vx, car.vy) < 3) car.restTimer += DT;
  else car.restTimer = 0;

  // Automatisch aufrichten, wenn man lange auf dem Dach liegt
  if (car.restTimer > 1.2) {
    car.vy += 5;
    car.w = 8 * (Math.sin(car.a) > 0 ? -1 : 1);
    car.restTimer = 0;
  }
}

// ---------- Ball ----------

function stepBall(world: World, ball: Ball): void {
  const t = world.tuning;
  const R = t.ballRadius;
  ball.vy -= t.ballGravity * DT;
  const drag = 1 - t.ballDrag * DT;
  ball.vx *= drag;
  ball.vy *= drag;
  const sp = Math.hypot(ball.vx, ball.vy);
  if (sp > t.ballMaxSpeed) {
    ball.vx *= t.ballMaxSpeed / sp;
    ball.vy *= t.ballMaxSpeed / sp;
  }
  ball.x += ball.vx * DT;
  ball.y += ball.vy * DT;
  ball.a += ball.w * DT;
  ball.onFloor = false;

  // zwei Durchgänge, damit Ecken (Latte) sauber aufgelöst werden
  for (let k = 0; k < 2; k++) {
    const d = arenaDistance(ball.x, ball.y);
    if (d >= R) break;
    const n = arenaNormal(ball.x, ball.y);
    if (n.y > 0.9 && ball.y < R + 0.2) ball.onFloor = true;
    ball.x += n.x * (R - d);
    ball.y += n.y * (R - d);
    const vn = ball.vx * n.x + ball.vy * n.y;
    if (vn < 0) {
      const e = vn < -2 ? t.ballRestitution : 0;
      ball.vx -= (1 + e) * vn * n.x;
      ball.vy -= (1 + e) * vn * n.y;

      // Rollreibung / Drall: Kontaktpunkt-Geschwindigkeit angleichen
      const tx = -n.y;
      const ty = n.x;
      const vt = ball.vx * tx + ball.vy * ty;
      const slip = vt - ball.w * R;
      const s = slip * t.ballFriction * 0.5;
      ball.vx -= s * tx * 0.4;
      ball.vy -= s * ty * 0.4;
      ball.w += (s * 0.6) / R;
    }
  }
}

function hitCurve(t: Tuning, rel: number): number {
  // 0..12 Einheiten/s: volle Stärke, danach linear abnehmend bis 115
  if (rel <= 12) return t.hitBoostLow;
  if (rel >= 115) return t.hitBoostHigh;
  const k = (rel - 12) / (115 - 12);
  return t.hitBoostLow + (t.hitBoostHigh - t.hitBoostLow) * k;
}

function collideCarBall(world: World, car: Car, ball: Ball): void {
  const t = world.tuning;
  const R = t.ballRadius;
  const dx = ball.x - car.x;
  const dy = ball.y - car.y;
  const c = Math.cos(car.a);
  const s = Math.sin(car.a);
  // Ball in lokalen Koordinaten des Autos (nicht gespiegelt, Box ist symmetrisch)
  const lx = dx * c + dy * s;
  const ly = -dx * s + dy * c;

  const cr = CAR.hitCorner;
  const hx = CAR.halfLength - cr;
  const cyMid = (CAR.hitTop + CAR.hitBottom) / 2;
  const hy = (CAR.hitTop - CAR.hitBottom) / 2 - cr;
  const qx = clamp(lx, -hx, hx);
  const qy = clamp(ly, cyMid - hy, cyMid + hy);
  let nlx = lx - qx;
  let nly = ly - qy;
  let dist = Math.hypot(nlx, nly);
  if (dist >= R + cr + 0.08) {
    car.touchingBall = false;
    return;
  }
  if (dist < 1e-6) {
    nlx = 0;
    nly = 1;
    dist = 0;
  } else {
    nlx /= dist;
    nly /= dist;
  }

  // Kontaktpunkt und Normale in Weltkoordinaten
  const nx = nlx * c - nly * s;
  const ny = nlx * s + nly * c;
  const cpl = rot(car.a, qx + nlx * cr, qy + nly * cr);
  const pen = R + cr - dist;

  const mb = t.ballMass;
  const mc = t.carMass;
  const I = carInertia(t);

  const relX = ball.vx - car.vx;
  const relY = ball.vy - car.vy;
  const relSpeed = Math.hypot(relX, relY);

  const vcx = car.vx - car.w * cpl.y;
  const vcy = car.vy + car.w * cpl.x;
  const vrn = (ball.vx - vcx) * nx + (ball.vy - vcy) * ny;

  const firstTouch = !car.touchingBall;
  car.touchingBall = true;
  world.lastTouch = car.id;

  if (vrn < 0 && pen > -0.02) {
    const rn = cpl.x * ny - cpl.y * nx;
    const K = 1 / mb + 1 / mc + (rn * rn) / I;
    const j = (-(1 + t.hitRestitution) * vrn) / K;
    ball.vx += (j * nx) / mb;
    ball.vy += (j * ny) / mb;
    car.vx -= (j * nx) / mc;
    car.vy -= (j * ny) / mc;
    if (!car.grounded) car.w -= (rn * j) / I;

    // Drall auf den Ball aus der Tangentialbewegung
    const tvx = -ny;
    const tvy = nx;
    const vt = (ball.vx - vcx) * tvx + (ball.vy - vcy) * tvy;
    ball.w += (-vt * 0.15) / R;
  }

  // Leicht klebrig: Ball wird zum Auto gezogen und gleicht sich dessen Bewegung an,
  // damit man ihn tragen und in der Luft dribbeln kann
  if (vrn < 4) {
    ball.vx -= nx * t.ballStickPull * DT;
    ball.vy -= ny * t.ballStickPull * DT;
    const k = Math.min(1, t.ballStickFriction * 20 * DT);
    const tvx = -ny;
    const tvy = nx;
    const vt = (ball.vx - vcx) * tvx + (ball.vy - vcy) * tvy;
    ball.vx -= tvx * vt * k;
    ball.vy -= tvy * vt * k;
  }

  // Extra-Schuss bei neuem Kontakt: macht Schüsse kräftig und berechenbar
  if (firstTouch) {
    let ex = dx;
    let ey = dy * t.hitVerticalScale;
    const el = Math.hypot(ex, ey) || 1;
    ex /= el;
    ey /= el;
    const k = hitCurve(t, relSpeed) * Math.min(relSpeed, 115);
    ball.vx += ex * k;
    ball.vy += ey * k;
    const shot = Math.hypot(ball.vx, ball.vy);
    world.lastShotSpeed = shot;
    car.stats.touches++;
    // Schuss: Ball fliegt danach schnell Richtung gegnerisches Tor
    const towardGoal = car.team === 0 ? ball.vx : -ball.vx;
    if (towardGoal > 15) car.stats.shots++;
    // Rettung: Ball war unterwegs ins eigene Tor und wird weggespielt
    const ownGoalX = car.team === 0 ? -ARENA.halfWidth : ARENA.halfWidth;
    if (Math.abs(ball.x - ownGoalX) < 14 && towardGoal > 0 && relSpeed > 15) car.stats.saves++;
    world.events.push({ type: "hit", car: car.id, x: car.x + cpl.x, y: car.y + cpl.y, speed: shot });
  }

  // Trennen: der leichte Ball bewegt sich mehr
  const share = mc / (mb + mc);
  if (pen > 0) {
    ball.x += nx * pen * share;
    ball.y += ny * pen * share;
    car.x -= nx * pen * (1 - share);
    car.y -= ny * pen * (1 - share);
  }

  // Flip Reset: Ball berührt die Unterseite (Räder) in der Luft
  if (!car.grounded && pen > -0.02 && nly < -0.7 && !car.flipReset) {
    car.flipReset = true;
    world.events.push({ type: "flipReset", x: car.x, y: car.y });
  }
}

// ---------- Weltschritt ----------

/**
 * Ein Simulationsschritt. inputs[i] gehört zu world.cars[i]; fehlende Eingaben zählen als keine.
 */
export function step(world: World, inputs: Input[]): void {
  world.events.length = 0;
  world.tick++;
  const free = world.config.mode === "freeplay";

  if (world.phase === "ended") return;

  if (world.phase === "countdown") {
    world.phaseTime -= DT;
    if (world.phaseTime <= 0) world.phase = "play";
    return; // Autos stehen während des Countdowns
  }

  for (let i = 0; i < world.cars.length; i++) stepCar(world, world.cars[i], inputs[i] ?? NO_INPUT);

  if (world.phase === "goal") {
    world.phaseTime -= DT;
    if (world.phaseTime <= 0) afterGoal(world);
    return;
  }

  if (world.ballParked) return;
  stepBall(world, world.ball);
  const bv0 = Math.hypot(world.ball.vx, world.ball.vy);
  let touching = 0;
  for (const car of world.cars) {
    collideCarBall(world, car, world.ball);
    if (car.touchingBall) touching++;
  }
  // Ball zwischen zwei Autos eingeklemmt (z. B. Anstoß): nicht wie aus einer Zange nach oben schießen.
  // In der Aufnahme springt der Ball beim Anstoß nur etwa eine Autolänge hoch.
  if (touching >= 2) {
    const b = world.ball;
    const v = Math.hypot(b.vx, b.vy);
    const cap = Math.max(bv0, world.tuning.pinchMaxSpeed);
    if (v > cap) {
      b.vx *= cap / v;
      b.vy *= cap / v;
    }
    if (b.vy > world.tuning.pinchMaxSpeed * 0.6) b.vy = world.tuning.pinchMaxSpeed * 0.6;
  }

  // Uhr
  if (!free) {
    if (world.overtime) world.clock += DT;
    else if (!world.timeUp) {
      world.clock -= DT;
      if (world.clock <= 0) {
        world.clock = 0;
        world.timeUp = true;
      }
    }
  }

  const b = world.ball;
  const R = world.tuning.ballRadius;
  if (Math.abs(b.x) > ARENA.halfWidth + R) {
    const side: -1 | 1 = b.x < 0 ? -1 : 1;
    const team: Team = side > 0 ? 0 : 1; // Ball im rechten Tor = Tor für Orange
    world.score[team]++;
    const scorerCar = world.cars.find((c) => c.id === world.lastTouch);
    if (scorerCar && scorerCar.team === team) scorerCar.stats.goals++;
    world.events.push({
      type: "goal",
      side,
      team,
      scorer: scorerCar && scorerCar.team === team ? scorerCar.id : -1,
      x: b.x,
      y: b.y,
      speed: Math.hypot(b.vx, b.vy),
    });
    world.phase = "goal";
    world.phaseTime = free ? 2 : GOAL_PAUSE;
    return;
  }

  // Zeit abgelaufen: Ende, sobald der Ball den Boden berührt
  if (world.timeUp && b.onFloor) finishOrOvertime(world);
}

function afterGoal(world: World): void {
  if (world.config.mode === "freeplay") {
    world.phase = "play";
    world.ball = createBall(world.tuning, 0, 12);
    return;
  }
  if (world.overtime || world.timeUp) {
    finishOrOvertime(world);
    return;
  }
  resetKickoff(world);
  world.phase = "countdown";
  world.phaseTime = COUNTDOWN;
}

function finishOrOvertime(world: World): void {
  const [o, bl] = world.score;
  if (o === bl) {
    world.overtime = true;
    world.timeUp = false;
    world.clock = 0;
    resetKickoff(world);
    world.phase = "countdown";
    world.phaseTime = COUNTDOWN;
    world.events.push({ type: "overtime" });
    return;
  }
  world.phase = "ended";
  world.winner = o > bl ? 0 : 1;
  world.events.push({ type: "end", winner: world.winner });
}

/** Ball zurücksetzen (Free Play, Taste B): fällt vor das Auto. */
export function dropBallNearCar(world: World, carIndex = 0): void {
  const car = world.cars[carIndex];
  const x = clamp(car.x + car.dir * 10, -ARENA.halfWidth + 4, ARENA.halfWidth - 4);
  world.ball = createBall(world.tuning, x, 14);
  if (world.phase === "goal") world.phase = "play";
}
