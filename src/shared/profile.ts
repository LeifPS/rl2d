// Spielerprofil und alle Aktionen darauf (Kaufen, Boxen, Ausrüsten, Spielergebnis).
// Reine Funktionen: Der Server rechnet damit, der Offline-Modus ebenso.

import { DEFAULT_LOADOUT, ITEM_BY_ID, sanitizeLoadout, starterInventory, type Item, type Loadout } from "./cosmetics";
import {
  BOX_PRICE,
  DUPLICATE_REFUND,
  FREE_BOX_EVERY,
  ITEM_PRICE,
  REWARD_BOT_LOSS,
  REWARD_BOT_WIN,
  REWARD_LOSS,
  REWARD_WIN,
  START_CURRENCY,
  dailyShop,
  dayKey,
  openBox,
} from "./economy";
import { freshRanked, mmrDelta, rankFor, seasonFor, softReset, type RankedState } from "./ranks";

export type RankedMode = "1v1" | "2v2";

export interface Stats {
  games: number;
  wins: number;
  goals: number;
  shots: number;
  saves: number;
  mvps: number;
}

export interface Profile {
  id: string;
  name: string;
  guest: boolean;
  currency: number;
  inventory: string[];
  boxes: number;
  loadout: Loadout;
  ranked: Record<RankedMode, RankedState>;
  stats: Stats;
  gamesSinceBox: number;
  tutorialDone: boolean;
}

export function newProfile(id: string, name: string, guest: boolean, now: number): Profile {
  const season = seasonFor(now);
  return {
    id,
    name,
    guest,
    currency: START_CURRENCY,
    inventory: starterInventory(),
    boxes: 1,
    loadout: { ...DEFAULT_LOADOUT },
    ranked: { "1v1": freshRanked(season), "2v2": freshRanked(season) },
    stats: { games: 0, wins: 0, goals: 0, shots: 0, saves: 0, mvps: 0 },
    gamesSinceBox: 0,
    tutorialDone: false,
  };
}

/** Fehlende Felder ergänzen (ältere Profile) und Saisonwechsel anwenden. */
export function normalizeProfile(p: Profile, now: number): Profile {
  const base = newProfile(p.id, p.name, p.guest, now);
  const out: Profile = { ...base, ...p, stats: { ...base.stats, ...p.stats }, ranked: { ...base.ranked, ...p.ranked } };
  const season = seasonFor(now);
  for (const m of ["1v1", "2v2"] as RankedMode[]) {
    if (out.ranked[m].season !== season) out.ranked[m] = softReset(out.ranked[m], season);
  }
  out.loadout = sanitizeLoadout(out.loadout, new Set(out.inventory));
  return out;
}

export type Action =
  | { type: "buyBox" }
  | { type: "openBox" }
  | { type: "buyItem"; id: string }
  | { type: "buyBundle"; id: string }
  | { type: "equip"; id: string }
  | { type: "tutorialDone" };

export interface ActionResult {
  ok: boolean;
  error?: string;
  /** Aus der Box gezogenes Teil */
  item?: Item;
  duplicate?: boolean;
  refund?: number;
}

export function applyAction(p: Profile, a: Action, now: number, random: () => number): ActionResult {
  switch (a.type) {
    case "buyBox": {
      if (p.currency < BOX_PRICE) return { ok: false, error: "Nicht genug Funken." };
      p.currency -= BOX_PRICE;
      p.boxes++;
      return { ok: true };
    }
    case "openBox": {
      if (p.boxes <= 0) return { ok: false, error: "Keine Box vorhanden." };
      p.boxes--;
      const item = openBox(random);
      if (p.inventory.includes(item.id)) {
        const refund = DUPLICATE_REFUND[item.rarity];
        p.currency += refund;
        return { ok: true, item, duplicate: true, refund };
      }
      p.inventory.push(item.id);
      return { ok: true, item };
    }
    case "buyItem": {
      const offer = dailyShop(dayKey(now)).items.find((o) => o.id === a.id);
      if (!offer) return { ok: false, error: "Dieses Teil gibt es heute nicht im Shop." };
      if (p.inventory.includes(a.id)) return { ok: false, error: "Schon im Besitz." };
      if (p.currency < offer.price) return { ok: false, error: "Nicht genug Funken." };
      p.currency -= offer.price;
      p.inventory.push(a.id);
      return { ok: true };
    }
    case "buyBundle": {
      const b = dailyShop(dayKey(now)).bundle;
      if (b.id !== a.id) return { ok: false, error: "Dieses Paket gibt es heute nicht." };
      const missing = b.items.filter((id) => !p.inventory.includes(id));
      if (!missing.length) return { ok: false, error: "Du hast schon alles aus dem Paket." };
      // Preis anteilig für fehlende Teile
      const full = b.items.reduce((s, id) => s + ITEM_PRICE[ITEM_BY_ID[id].rarity], 0);
      const part = missing.reduce((s, id) => s + ITEM_PRICE[ITEM_BY_ID[id].rarity], 0);
      const price = Math.round(((b.price * part) / full) / 10) * 10;
      if (p.currency < price) return { ok: false, error: "Nicht genug Funken." };
      p.currency -= price;
      p.inventory.push(...missing);
      return { ok: true };
    }
    case "equip": {
      const item = ITEM_BY_ID[a.id];
      if (!item || item.cat === "pin") return { ok: false, error: "Kann nicht ausgerüstet werden." };
      if (!p.inventory.includes(a.id)) return { ok: false, error: "Nicht im Besitz." };
      p.loadout[item.cat] = a.id;
      return { ok: true };
    }
    case "tutorialDone": {
      if (!p.tutorialDone) {
        p.tutorialDone = true;
        p.currency += 100;
      }
      return { ok: true };
    }
  }
}

export interface PlayerMatchStats {
  goals: number;
  shots: number;
  saves: number;
  touches: number;
}

export interface MatchReward {
  won: boolean;
  currency: number;
  freeBox: boolean;
  mvp: boolean;
  mmrBefore?: number;
  mmrAfter?: number;
  rankBefore?: string;
  rankAfter?: string;
  placement?: { done: number; of: number };
}

/** Ergebnis eines Spiels auf das Profil anwenden. vsBots: Spiel nur gegen Bots (weniger Belohnung). */
export function applyMatchResult(
  p: Profile,
  opts: {
    won: boolean;
    stats: PlayerMatchStats;
    mvp: boolean;
    vsBots: boolean;
    ranked?: { mode: RankedMode; ownMmr: number; oppMmr: number };
  },
): MatchReward {
  const reward: MatchReward = { won: opts.won, currency: 0, freeBox: false, mvp: opts.mvp };
  reward.currency = opts.vsBots ? (opts.won ? REWARD_BOT_WIN : REWARD_BOT_LOSS) : opts.won ? REWARD_WIN : REWARD_LOSS;
  p.currency += reward.currency;
  p.stats.games++;
  if (opts.won) p.stats.wins++;
  p.stats.goals += opts.stats.goals;
  p.stats.shots += opts.stats.shots;
  p.stats.saves += opts.stats.saves;
  if (opts.mvp) p.stats.mvps++;
  p.gamesSinceBox++;
  if (p.gamesSinceBox >= FREE_BOX_EVERY) {
    p.gamesSinceBox = 0;
    p.boxes++;
    reward.freeBox = true;
  }
  if (opts.ranked) {
    const r = p.ranked[opts.ranked.mode];
    const delta = mmrDelta(opts.ranked.ownMmr, opts.ranked.oppMmr, opts.won, r.games);
    reward.mmrBefore = r.mmr;
    reward.rankBefore = rankFor(r.mmr).name;
    r.mmr = Math.max(0, r.mmr + delta);
    r.games++;
    if (opts.won) r.wins++;
    r.peak = Math.max(r.peak, r.mmr);
    reward.mmrAfter = r.mmr;
    reward.rankAfter = rankFor(r.mmr).name;
    reward.placement = { done: Math.min(r.games, 5), of: 5 };
  }
  return reward;
}
