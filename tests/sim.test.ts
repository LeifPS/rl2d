import { describe, expect, it } from "vitest";
import { ARENA, arenaDistance } from "../src/sim/arena";
import { DT, NO_INPUT, createWorld, step, type Input, type World } from "../src/sim/world";

function run(world: World, input: Input, seconds: number, each?: (w: World) => void): void {
  const n = Math.round(seconds / DT);
  for (let i = 0; i < n; i++) {
    step(world, [input]);
    each?.(world);
  }
}

const RIGHT: Input = { x: 1, y: 0, jump: false, boost: false };

describe("Arena", () => {
  it("misst Abstände zu Boden, Decke und Torlatte", () => {
    expect(arenaDistance(0, 5)).toBeCloseTo(5);
    expect(arenaDistance(0, ARENA.height - 2)).toBeCloseTo(2);
    // Torlatte (Ecke bei x = halfWidth, y = goalTop): Abstand ist rund
    const d = arenaDistance(ARENA.halfWidth - 3, ARENA.goalTop - 4);
    expect(d).toBeCloseTo(5, 1);
    // Tor liegt mittig in der Wand
    expect(arenaDistance(ARENA.halfWidth + 3, (ARENA.goalTop + ARENA.goalBottom) / 2)).toBeGreaterThan(2);
    expect(arenaDistance(ARENA.halfWidth + 3, 2)).toBeLessThan(0);
  });
});

describe("Auto", () => {
  it("steht ruhig auf dem Boden", () => {
    const w = createWorld();
    run(w, NO_INPUT, 1);
    expect(w.cars[0].grounded).toBe(true);
    expect(Math.abs(w.cars[0].vx)).toBeLessThan(0.01);
    expect(w.cars[0].y).toBeCloseTo(0.75, 1);
  });

  it("beschleunigt auf Höchstgeschwindigkeit ohne Boost", () => {
    const w = createWorld();
    w.ball.x = 1000; // Ball aus dem Weg
    w.cars[0].x = -24;
    run(w, RIGHT, 1.3);
    expect(w.cars[0].vx).toBeGreaterThan(w.tuning.maxDriveSpeed * 0.85);
    expect(w.cars[0].vx).toBeLessThanOrEqual(w.tuning.maxDriveSpeed + 0.01);
  });

  it("wendet bei Gegenrichtung im Stand", () => {
    const w = createWorld();
    run(w, { x: -1, y: 0, jump: false, boost: false }, 0.5);
    expect(w.cars[0].dir).toBe(-1);
    expect(w.cars[0].vx).toBeLessThan(0);
  });

  it("springt und landet wieder", () => {
    const w = createWorld();
    let maxY = 0;
    step(w, [{ ...NO_INPUT, jump: true }]);
    run(w, { ...NO_INPUT, jump: true }, 0.25, (x) => (maxY = Math.max(maxY, x.cars[0].y)));
    run(w, NO_INPUT, 2, (x) => (maxY = Math.max(maxY, x.cars[0].y)));
    expect(maxY).toBeGreaterThan(3);
    expect(w.cars[0].grounded).toBe(true);
  });

  it("Flip in WASD-Richtung gibt seitlichen Schwung", () => {
    const w = createWorld();
    step(w, [{ ...NO_INPUT, jump: true }]);
    run(w, NO_INPUT, 0.2);
    const vx0 = w.cars[0].vx;
    step(w, [{ x: 1, y: 0, jump: true, boost: false }]);
    expect(w.cars[0].vx - vx0).toBeGreaterThan(w.tuning.flipImpulse * 0.9);
    expect(w.cars[0].flipUsed).toBe(true);
  });

  it("kein zweiter Flip nach Ablauf des Zeitfensters", () => {
    const w = createWorld();
    step(w, [{ ...NO_INPUT, jump: true }]);
    run(w, NO_INPUT, 0.05);
    w.cars[0].vy = 40; // hoch in die Luft
    run(w, NO_INPUT, 1.4);
    const vx0 = w.cars[0].vx;
    step(w, [{ x: 1, y: 0, jump: true, boost: false }]);
    expect(Math.abs(w.cars[0].vx - vx0)).toBeLessThan(1);
  });

  it("Boost verbraucht und lädt am Boden wieder auf", () => {
    const w = createWorld();
    w.ball.x = 1000;
    run(w, { ...NO_INPUT, boost: true }, 1);
    expect(w.cars[0].boost).toBeLessThan(70);
    run(w, NO_INPUT, 2);
    expect(w.cars[0].boost).toBeGreaterThan(99);
  });

  it("fährt mit Grip die Seitenwand hoch", () => {
    const w = createWorld();
    w.ball.x = -1000;
    w.cars[0].x = 20;
    let maxY = 0;
    run(w, RIGHT, 2.5, (x) => (maxY = Math.max(maxY, x.cars[0].y)));
    expect(maxY).toBeGreaterThan(4);
  });

  it("löst sich ohne Gas von der Wand und landet unten auf den Rädern", () => {
    const w = createWorld();
    w.ball.x = -1000;
    w.cars[0].x = 10;
    let onWall = false;
    for (let i = 0; i < 2.5 / DT && !onWall; i++) {
      step(w, [RIGHT]);
      onWall = w.cars[0].grounded && w.cars[0].y > 4;
    }
    expect(onWall).toBe(true);
    run(w, NO_INPUT, 4);
    expect(w.cars[0].grounded).toBe(true);
    // landet unten oder (mit viel Schwung) im Tor, aber nicht mehr an der Wand
    expect(Math.abs(w.cars[0].groundNy)).toBeGreaterThan(0.9);
    expect(Math.cos(w.cars[0].a)).toBeGreaterThan(0.95);
  });

  it("fällt ohne Gas von der Decke", () => {
    const w = createWorld();
    w.ball.x = 1000;
    w.cars[0].x = 0;
    w.cars[0].y = ARENA.height - 0.75;
    w.cars[0].a = Math.PI;
    run(w, NO_INPUT, 1.5);
    expect(w.cars[0].y).toBeLessThan(ARENA.height - 3);
  });

  it("bleibt nie in der Wand stecken (Zufallseingaben)", () => {
    const w = createWorld();
    let seed = 7;
    const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
    let input: Input = NO_INPUT;
    for (let i = 0; i < 120 * 60; i++) {
      if (i % 30 === 0) {
        input = {
          x: Math.round(rnd() * 2 - 1),
          y: Math.round(rnd() * 2 - 1),
          jump: rnd() < 0.3,
          boost: rnd() < 0.4,
        };
      }
      step(w, [input]);
      expect(Number.isFinite(w.cars[0].x + w.cars[0].y + w.ball.x + w.ball.y)).toBe(true);
      expect(arenaDistance(w.cars[0].x, w.cars[0].y)).toBeGreaterThan(-0.2);
      expect(arenaDistance(w.ball.x, w.ball.y)).toBeGreaterThan(w.tuning.ballRadius * 0.5);
    }
  });
});

describe("Landen und Luftsteuerung", () => {
  it("landet auf dem Dach fallend trotzdem auf den Rädern", () => {
    const w = createWorld();
    w.ball.x = 1000;
    w.cars[0].grounded = false;
    w.cars[0].y = 4;
    w.cars[0].a = Math.PI;
    run(w, NO_INPUT, 1.5);
    expect(w.cars[0].grounded).toBe(true);
    expect(Math.cos(w.cars[0].a)).toBeGreaterThan(0.95);
    expect(w.cars[0].y).toBeCloseTo(0.75, 1);
  });

  it("ändert in der Luft mit WASD den Schwung ohne Boost", () => {
    const a = createWorld();
    const b = createWorld();
    for (const w of [a, b]) {
      w.ball.x = 1000;
      step(w, [{ ...NO_INPUT, jump: true }]);
    }
    run(a, { ...NO_INPUT, jump: true }, 0.5);
    run(b, { x: -1, y: 0, jump: true, boost: false }, 0.5);
    expect(a.cars[0].x - b.cars[0].x).toBeGreaterThan(0.5);
  });
});

describe("Ball", () => {
  it("prallt kaum ab: Ball fliegt etwa mit Autogeschwindigkeit weg", () => {
    const w = createWorld();
    w.ball.x = 0;
    w.ball.y = w.tuning.ballRadius;
    run(w, { ...RIGHT, boost: true }, 2);
    expect(w.lastShotSpeed).toBeGreaterThan(10);
    expect(w.lastShotSpeed).toBeLessThan(w.tuning.maxCarSpeed * 1.4);
  });

  it("bleibt auf dem Dach des Autos liegen (Dribbeln)", () => {
    const w = createWorld();
    w.cars[0].x = 0;
    w.ball.x = 0;
    w.ball.y = 0.75 + 0.55 + w.tuning.ballRadius + 0.5;
    run(w, NO_INPUT, 2);
    expect(Math.abs(w.ball.x - w.cars[0].x)).toBeLessThan(1.5);
    expect(w.ball.y).toBeGreaterThan(2.5);
  });

  it("zählt ein Tor", () => {
    const w = createWorld();
    w.ball.x = ARENA.halfWidth - 1;
    w.ball.y = 13;
    w.ball.vx = 30;
    w.cars[0].x = -1000;
    let goal = false;
    run(w, NO_INPUT, 1, (x) => (goal ||= x.events.some((e) => e.type === "goal")));
    expect(goal).toBe(true);
    expect(w.score[0]).toBe(1);
  });

  it("Flip Reset: Räder am Ball geben den Flip zurück", () => {
    const w = createWorld();
    w.cars[0].grounded = false;
    w.cars[0].x = 0;
    w.cars[0].y = 15;
    w.cars[0].flipUsed = true;
    w.cars[0].groundIgnore = 1;
    w.ball.x = 0;
    w.ball.y = 15 - 0.75 - w.tuning.ballRadius + 0.05;
    step(w, [NO_INPUT]);
    expect(w.cars[0].flipReset).toBe(true);
  });
});
