import { describe, expect, it } from "vitest";
import { botInput, createBot, type BotLevel } from "../src/sim/bot";
import { DT, createWorld, step, type World } from "../src/sim/world";

function playMatch(levels: BotLevel[], mode: "1v1" | "2v2", maxSeconds = 400, seed = 0): World {
  const w = createWorld(undefined, { mode, duration: 120 });
  const bots = w.cars.map((c, i) => createBot(levels[i], c.id, seed * 31 + c.id * 7919 + 17));
  for (let i = 0; i < maxSeconds / DT && w.phase !== "ended"; i++) {
    step(w, bots.map((b) => botInput(w, b)));
  }
  return w;
}

describe("Match", () => {
  it("startet mit Countdown und Anstoßpositionen im 2v2 (einer hinten, einer vorne)", () => {
    const w = createWorld(undefined, { mode: "2v2", duration: 120 });
    expect(w.phase).toBe("countdown");
    expect(w.cars.length).toBe(4);
    const orange = w.cars.filter((c) => c.team === 0).map((c) => c.x).sort((a, b) => a - b);
    expect(orange[0]).toBeLessThan(orange[1]);
    expect(orange[1]).toBeLessThan(0);
  });

  it("endet nach Ablauf erst, wenn der Ball den Boden berührt", () => {
    const w = createWorld(undefined, { mode: "1v1", duration: 1 });
    w.phase = "play";
    w.ball.y = 15;
    w.cars.forEach((c) => (c.x = c.team === 0 ? -25 : 25));
    for (let i = 0; i < 1.2 / DT; i++) step(w, []);
    expect(w.timeUp).toBe(true);
    expect(w.phase).toBe("play");
    for (let i = 0; i < 3 / DT && w.phase === "play"; i++) step(w, []);
    // 0:0 -> Verlängerung mit Golden Goal
    expect(w.overtime).toBe(true);
  });

  it("Golden Goal beendet die Verlängerung", () => {
    const w = createWorld(undefined, { mode: "1v1", duration: 120 });
    w.overtime = true;
    w.phase = "play";
    w.ball.x = 33;
    w.ball.y = 13;
    w.ball.vx = 30;
    for (let i = 0; i < 6 / DT && (w.phase as string) !== "ended"; i++) step(w, []);
    expect(w.phase).toBe("ended");
    expect(w.winner).toBe(0);
  });

  it("Profi-Bot schlägt Einfach-Bot (über mehrere Spiele)", () => {
    let wins = 0;
    let goals = 0;
    let against = 0;
    for (let seed = 0; seed < 6; seed++) {
      const w = playMatch(["profi", "einfach"], "1v1", 400, seed);
      expect(w.phase).toBe("ended");
      if (w.score[0] > w.score[1]) wins++;
      goals += w.score[0];
      against += w.score[1];
    }
    expect(wins).toBeGreaterThanOrEqual(4);
    expect(goals).toBeGreaterThan(against);
  }, 30000);

  it("2v2 mit Bots läuft stabil bis zum Ende", () => {
    const w = playMatch(["mittel", "schwer", "schwer", "mittel"], "2v2");
    expect(w.phase).toBe("ended");
    for (const c of w.cars) expect(Number.isFinite(c.x + c.y)).toBe(true);
  });
});
