import { describe, expect, it } from "vitest";
import { BOX_ODDS, BOX_PRICE, dailyShop, openBox, rng } from "../src/shared/economy";
import { ITEMS, RARITIES } from "../src/shared/cosmetics";
import { applyAction, applyMatchResult, newProfile } from "../src/shared/profile";
import { rankFor, RANK_COUNT } from "../src/shared/ranks";

describe("Wirtschaft", () => {
  it("Box-Chancen ergeben 100 %", () => {
    expect(RARITIES.reduce((s, r) => s + BOX_ODDS[r], 0)).toBeCloseTo(1);
  });
  it("Boxen liefern ungefähr die Chancen", () => {
    const r = rng(1);
    const n = 20000;
    let rare = 0;
    for (let i = 0; i < n; i++) if (openBox(r).rarity === "gewoehnlich") rare++;
    expect(rare / n).toBeGreaterThan(0.5);
    expect(rare / n).toBeLessThan(0.6);
  });
  it("Shop ist pro Tag gleich und ohne Startteile", () => {
    const a = dailyShop("2026-12-21");
    expect(dailyShop("2026-12-21")).toEqual(a);
    expect(a.items).toHaveLength(6);
    for (const o of a.items) expect(ITEMS.find((i) => i.id === o.id)?.starter).toBeFalsy();
  });
  it("Kaufen, Öffnen und Ausrüsten", () => {
    const p = newProfile("x", "Test", false, Date.now());
    const start = p.currency;
    expect(applyAction(p, { type: "buyBox" }, Date.now(), Math.random).ok).toBe(true);
    expect(p.currency).toBe(start - BOX_PRICE);
    const boxes = p.boxes;
    const r = applyAction(p, { type: "openBox" }, Date.now(), rng(5));
    expect(r.ok).toBe(true);
    expect(p.boxes).toBe(boxes - 1);
    if (r.item && r.item.cat !== "pin") {
      expect(applyAction(p, { type: "equip", id: r.item.id }, Date.now(), Math.random).ok).toBe(true);
      expect(p.loadout[r.item.cat as "body"]).toBe(r.item.id);
    }
    expect(applyAction(p, { type: "equip", id: "body.phantom" }, Date.now(), Math.random).ok).toBe(p.inventory.includes("body.phantom"));
  });
  it("Ranked: Sieg gibt MMR, Platzierung zählt mit", () => {
    const p = newProfile("x", "Test", false, Date.now());
    const rw = applyMatchResult(p, { won: true, stats: { goals: 1, shots: 2, saves: 0, touches: 5 }, mvp: true, vsBots: false, ranked: { mode: "1v1", ownMmr: 1000, oppMmr: 1000 } });
    expect(rw.mmrAfter!).toBeGreaterThan(rw.mmrBefore!);
    expect(p.ranked["1v1"].games).toBe(1);
    expect(rankFor(0).name).toBe("Bronze I");
    expect(rankFor(99999).name).toBe("Legende");
    expect(RANK_COUNT).toBe(22);
  });
});
