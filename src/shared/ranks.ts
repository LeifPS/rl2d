// Ränge, MMR und Saisons.

export const START_MMR = 1000;
export const PLACEMENT_GAMES = 5;
const K_PLACEMENT = 64;
const K_NORMAL = 24;

const TIERS = ["Bronze", "Silber", "Gold", "Platin", "Diamant", "Meister", "Großmeister"] as const;
const TIER_COLORS = ["#c27a3f", "#c0c8d4", "#f2c230", "#3fd6c8", "#59a8ff", "#c35cff", "#ff4d6d"];
const DIVISIONS = ["I", "II", "III"];
const BASE = 550;
const STEP = 60;

export interface RankInfo {
  index: number;
  name: string;
  color: string;
  /** Untere MMR-Grenze */
  min: number;
  /** MMR bis zum nächsten Rang (null bei Legende) */
  next: number | null;
}

/** Anzahl Ränge: 7 Stufen × 3 Divisionen + Legende */
export const RANK_COUNT = TIERS.length * DIVISIONS.length + 1;

export function rankMin(index: number): number {
  return index === 0 ? 0 : BASE + index * STEP;
}

export function rankFor(mmr: number): RankInfo {
  let index = 0;
  for (let i = RANK_COUNT - 1; i >= 0; i--) {
    if (mmr >= rankMin(i)) {
      index = i;
      break;
    }
  }
  if (index === RANK_COUNT - 1) {
    return { index, name: "Legende", color: "#ffffff", min: rankMin(index), next: null };
  }
  const tier = Math.floor(index / 3);
  return {
    index,
    name: `${TIERS[tier]} ${DIVISIONS[index % 3]}`,
    color: TIER_COLORS[tier],
    min: rankMin(index),
    next: rankMin(index + 1),
  };
}

export interface RankedState {
  mmr: number;
  games: number;
  wins: number;
  season: number;
  /** Höchster Rang der Saison */
  peak: number;
}

export function freshRanked(season: number): RankedState {
  return { mmr: START_MMR, games: 0, wins: 0, season, peak: START_MMR };
}

export function isPlaced(r: RankedState): boolean {
  return r.games >= PLACEMENT_GAMES;
}

/** Erwartung nach Elo. */
export function expected(a: number, b: number): number {
  return 1 / (1 + Math.pow(10, (b - a) / 400));
}

/** MMR-Änderung für einen Spieler (Teamdurchschnitt gegen Teamdurchschnitt). */
export function mmrDelta(own: number, opp: number, won: boolean, games: number): number {
  const k = games < PLACEMENT_GAMES ? K_PLACEMENT : K_NORMAL;
  return Math.round(k * ((won ? 1 : 0) - expected(own, opp)));
}

/** Saison: jeweils 2 Monate, gezählt ab Januar 2027 (Saison 1). */
export function seasonFor(now: number): number {
  const d = new Date(now);
  const months = (d.getUTCFullYear() - 2027) * 12 + d.getUTCMonth();
  return Math.max(1, Math.floor(months / 2) + 1);
}

/** Saisonwechsel: MMR rückt zur Mitte, Platzierungsspiele beginnen neu. */
export function softReset(r: RankedState, season: number): RankedState {
  const mmr = Math.round(START_MMR + (r.mmr - START_MMR) * 0.5);
  return { mmr, games: 0, wins: 0, season, peak: mmr };
}
