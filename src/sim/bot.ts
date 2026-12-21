// Bots: erzeugen aus dem Weltzustand dieselben Eingaben wie ein Spieler (WASD, Sprung, Boost).
// Läuft auf Client (Offline-Spiele) und Server (Online-Lücken füllen, Ersatz bei Verbindungsabbruch).

import { ARENA } from "./arena";
import { DT, NO_INPUT, type Car, type Input, type World } from "./world";

export type BotLevel = "einfach" | "mittel" | "schwer" | "profi";

export const BOT_LEVELS: BotLevel[] = ["einfach", "mittel", "schwer", "profi"];

export const BOT_LEVEL_NAMES: Record<BotLevel, string> = {
  einfach: "Einfach",
  mittel: "Mittel",
  schwer: "Schwer",
  profi: "Profi",
};

interface Skill {
  /** Reaktionszeit in Sekunden (Eingaben werden so lange verzögert) */
  reaction: number;
  /** Vorausschau auf die Ballbahn in Sekunden */
  lookahead: number;
  /** Zielfehler in Einheiten */
  aimError: number;
  boost: boolean;
  flips: boolean;
  aerials: boolean;
  /** Wie oft der Bot zurück ins Tor fährt, um zu verteidigen (0..1) */
  defense: number;
  /** Höchstgeschwindigkeit als Anteil */
  speed: number;
  /** Springt über den Ball, wenn er auf der falschen Seite liegt (statt ihn ins eigene Tor zu schieben) */
  hop: boolean;
}

const SKILLS: Record<BotLevel, Skill> = {
  einfach: { reaction: 0.35, lookahead: 0.2, aimError: 4, boost: false, flips: false, aerials: false, defense: 0.2, speed: 0.7, hop: false },
  mittel: { reaction: 0.2, lookahead: 0.45, aimError: 2.2, boost: true, flips: true, aerials: false, defense: 0.5, speed: 0.9, hop: false },
  schwer: { reaction: 0.1, lookahead: 0.7, aimError: 1, boost: true, flips: true, aerials: true, defense: 0.75, speed: 1, hop: true },
  profi: { reaction: 0.04, lookahead: 1, aimError: 0.3, boost: true, flips: true, aerials: true, defense: 0.95, speed: 1, hop: true },
};

export interface BotState {
  level: BotLevel;
  carId: number;
  seed: number;
  /** Verzögerte Eingaben (Reaktionszeit) */
  queue: Input[];
  jumpTimer: number;
  error: number;
  errorTimer: number;
  mode: "attack" | "defend";
}

export function createBot(level: BotLevel, carId: number, seed = carId * 7919 + 17): BotState {
  return { level, carId, seed, queue: [], jumpTimer: 0, error: 0, errorTimer: 0, mode: "attack" };
}

function rand(bot: BotState): number {
  bot.seed = (bot.seed * 1664525 + 1013904223) >>> 0;
  return bot.seed / 4294967296;
}

/** Ballposition nach t Sekunden (einfache Wurfparabel mit Boden). */
function predictBall(world: World, t: number): { x: number; y: number } {
  const b = world.ball;
  const g = world.tuning.ballGravity;
  const R = world.tuning.ballRadius;
  let x = b.x + b.vx * t;
  let y = b.y + b.vy * t - 0.5 * g * t * t;
  if (y < R) y = R;
  const lim = ARENA.halfWidth - R;
  if (x > lim) x = 2 * lim - x;
  if (x < -lim) x = -2 * lim - x;
  return { x, y };
}

function think(world: World, car: Car, bot: BotState): Input {
  const sk = SKILLS[bot.level];
  const R = world.tuning.ballRadius;
  const attackDir = car.team === 0 ? 1 : -1; // Richtung zum gegnerischen Tor
  const ownGoalX = -attackDir * ARENA.halfWidth;

  bot.errorTimer -= DT;
  if (bot.errorTimer <= 0) {
    bot.error = (rand(bot) * 2 - 1) * sk.aimError;
    bot.errorTimer = 0.6 + rand(bot) * 0.6;
  }

  const ball = world.ball;
  const dist = Math.hypot(ball.x - car.x, ball.y - car.y);
  const t = Math.min(sk.lookahead, dist / 30);
  const pb = predictBall(world, t);

  // Verteidigen, wenn der Ball zwischen Bot und eigenem Tor liegt und aufs Tor zufliegt
  const ballTowardOwn = ball.vx * -attackDir > 8;
  const ballBehind = (ball.x - car.x) * attackDir < -2;
  if (ballBehind && (ballTowardOwn || Math.abs(ball.x - ownGoalX) < 18) && rand(bot) < sk.defense * 0.2 + 0.01) bot.mode = "defend";
  if (!ballBehind) bot.mode = "attack";

  // Zielpunkt: hinter dem Ball (vom Gegnertor aus gesehen), damit man ihn nach vorne schiebt
  let tx: number;
  if (bot.mode === "defend") tx = ownGoalX + attackDir * 6;
  else tx = pb.x - attackDir * (R + 1.2) + bot.error;
  const ty = pb.y;

  const dx = tx - car.x;
  const input: Input = { x: 0, y: 0, jump: false, boost: false };

  if (car.grounded) {
    const ny = car.groundNy;
    if (ny > 0.7) {
      input.x = Math.abs(dx) > 0.6 ? Math.sign(dx) : 0;
    } else {
      // an Wand/Decke: in Richtung Ball weiterfahren (Projektion übernimmt das Spiel)
      input.x = Math.sign(dx) || 1;
      input.y = Math.sign(ty - car.y) || 0;
    }
    const speed = Math.abs(car.vx);
    const far = Math.abs(dx) > 10;
    if (sk.boost && far && speed < world.tuning.maxCarSpeed * 0.95 && car.dir * Math.sign(dx) > 0) input.boost = true;
    if (sk.speed < 1 && speed > world.tuning.maxDriveSpeed * sk.speed) input.x = 0;

    const above = ball.y - car.y;
    // Ball liegt auf der falschen Seite und ist im Weg: drüberspringen statt ihn Richtung eigenes Tor zu schieben
    const wrongSide = (ball.x - car.x) * attackDir < 0;
    const toBall = Math.sign(ball.x - car.x) || 1;
    const gap = Math.abs(ball.x - car.x) - (R + 1.5);
    const closing = (car.vx - ball.vx) * toBall;
    if (sk.hop && ny > 0.7 && wrongSide && bot.mode !== "defend" && above < 4.5 && bot.jumpTimer <= 0 && closing > 1.5 && gap / closing < 0.35) {
      input.jump = true;
      bot.jumpTimer = 0.9;
    }
    // Springen, wenn der Ball über einem ist
    // (gute Bots nur von der richtigen Seite, sonst gibt es Eigentore)
    const okSide = !sk.hop || !wrongSide || Math.abs(ball.x - car.x) < 1;
    if (okSide && Math.abs(ball.x - car.x) < 3.5 + Math.abs(car.vx) * 0.12 && above > 2 && above < 8 && bot.jumpTimer <= 0) {
      input.jump = true;
      bot.jumpTimer = 0.6;
    }
    // Flip-Schuss: Ball flach vor einem, von der richtigen Seite -> hochspringen und in den Ball flippen
    if (sk.flips && sk.hop && !wrongSide && ny > 0.7 && above < 3 && bot.jumpTimer <= 0 && closing > 4 && gap > 0 && gap / closing < 0.22) {
      input.jump = true;
      bot.jumpTimer = 0.5;
    }
    // Aerial: Ball hoch und grob über einem
    if (sk.aerials && okSide && above > 8 && Math.abs(ball.x - car.x) < 8 && car.boost > 30 && bot.jumpTimer <= 0) {
      input.jump = true;
      bot.jumpTimer = 1.2;
    }
  } else {
    // In der Luft: Nase zum Ball, bei Aerials boosten
    const hopping = sk.hop && bot.mode !== "defend" && (ball.x - car.x) * attackDir < 0 && Math.abs(ball.x - car.x) < 12;
    if (hopping) {
      // beim Drüberspringen Sprung halten und nicht in den Ball flippen
      if (car.jumpHoldLeft > 0) input.jump = true;
      input.x = -attackDir;
      bot.jumpTimer -= DT;
      return input;
    }
    const ax = pb.x - car.x;
    const ay = pb.y - car.y;
    const l = Math.hypot(ax, ay) || 1;
    input.x = ax / l;
    input.y = ay / l;
    if (sk.aerials && ay > 2 && car.boost > 0 && bot.jumpTimer > 0.3) input.boost = true;
    // Flip in den Ball, wenn nah dran
    if (sk.flips && dist < R + 2.6 && !car.flipUsed && car.flipTimer > 0) {
      input.jump = true;
      input.x = attackDir;
      input.y = 0;
    }
    // Sprung halten in der ersten Zeit
    if (bot.jumpTimer > 0.4 && !input.jump && car.jumpHoldLeft > 0) input.jump = true;
  }
  bot.jumpTimer -= DT;
  return input;
}

/** Eingabe für diesen Schritt, mit Reaktionsverzögerung. */
export function botInput(world: World, bot: BotState): Input {
  const car = world.cars.find((c) => c.id === bot.carId);
  if (!car || world.phase !== "play") return NO_INPUT;
  const sk = SKILLS[bot.level];
  bot.queue.push(think(world, car, bot));
  const delay = Math.max(1, Math.round(sk.reaction / DT));
  if (bot.queue.length > delay) return bot.queue.shift() ?? NO_INPUT;
  return NO_INPUT;
}
