// Währung, Boxen und Shop. Reine Funktionen, damit Server und Offline-Modus gleich rechnen.

import { ITEMS, RARITIES, type Item, type Rarity } from "./cosmetics";

export const CURRENCY = "Funken";
export const START_CURRENCY = 500;
export const REWARD_WIN = 25;
export const REWARD_LOSS = 10;
export const REWARD_BOT_WIN = 10;
export const REWARD_BOT_LOSS = 5;
export const BOX_PRICE = 200;
/** Nach so vielen Spielen gibt es eine Gratis-Box (ab und zu durch Spielen) */
export const FREE_BOX_EVERY = 8;

/** Wahrscheinlichkeiten in Boxen (Summe 1). */
export const BOX_ODDS: Record<Rarity, number> = {
  gewoehnlich: 0.55,
  selten: 0.28,
  episch: 0.12,
  legendaer: 0.045,
  exotisch: 0.005,
};

export const ITEM_PRICE: Record<Rarity, number> = {
  gewoehnlich: 100,
  selten: 250,
  episch: 600,
  legendaer: 1500,
  exotisch: 4000,
};

/** Bekommt man für ein doppeltes Teil aus der Box zurück */
export const DUPLICATE_REFUND: Record<Rarity, number> = {
  gewoehnlich: 20,
  selten: 50,
  episch: 120,
  legendaer: 300,
  exotisch: 800,
};

export interface Bundle {
  id: string;
  name: string;
  items: string[];
  price: number;
}

export interface ShopOffer {
  day: string;
  items: Array<{ id: string; price: number }>;
  bundle: Bundle;
}

/** Einfacher deterministischer Zufall (Mulberry32). */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hashString(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function rollRarity(r: number): Rarity {
  let acc = 0;
  for (const rar of RARITIES) {
    acc += BOX_ODDS[rar];
    if (r < acc) return rar;
  }
  return "gewoehnlich";
}

/** Box öffnen: Seltenheit würfeln, dann ein Teil dieser Seltenheit. Startteile sind ausgeschlossen. */
export function openBox(random: () => number): Item {
  const rarity = rollRarity(random());
  const pool = ITEMS.filter((i) => i.rarity === rarity && !i.starter);
  return pool[Math.floor(random() * pool.length)];
}

/** Tag im Format JJJJ-MM-TT (Europe/Berlin genügt nicht ohne Zeitzonen-Daten, daher UTC). */
export function dayKey(now: number): string {
  return new Date(now).toISOString().slice(0, 10);
}

/** Tägliches Shop-Angebot: 6 Einzelteile und ein Bundle. Für alle Spieler gleich. */
export function dailyShop(day: string): ShopOffer {
  const r = rng(hashString("shop:" + day));
  const pool = ITEMS.filter((i) => !i.starter && i.rarity !== "exotisch");
  const pick = (n: number, from: Item[]): Item[] => {
    const copy = from.slice();
    const out: Item[] = [];
    while (out.length < n && copy.length) out.push(copy.splice(Math.floor(r() * copy.length), 1)[0]);
    return out;
  };
  const items = pick(6, pool).map((i) => ({ id: i.id, price: ITEM_PRICE[i.rarity] }));
  // Bundle: Karosserie + Lackierung + Reifen, etwa 30 % günstiger
  const body = pick(1, pool.filter((i) => i.cat === "body"))[0];
  const wrap = pick(1, pool.filter((i) => i.cat === "wrap"))[0];
  const tires = pick(1, pool.filter((i) => i.cat === "tires"))[0];
  const parts = [body, wrap, tires];
  const full = parts.reduce((s, i) => s + ITEM_PRICE[i.rarity], 0);
  return {
    day,
    items,
    bundle: { id: `bundle.${day}`, name: `${body.name}-Paket`, items: parts.map((i) => i.id), price: Math.round((full * 0.7) / 10) * 10 },
  };
}
