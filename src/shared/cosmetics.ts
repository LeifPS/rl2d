// Kosmetik-Katalog. Alles wird im Code gezeichnet (keine Bilddateien).
// Wird von Client (Anzeige) und Server (Boxen, Shop, Inventar) gemeinsam genutzt.

export type Rarity = "gewoehnlich" | "selten" | "episch" | "legendaer" | "exotisch";

export const RARITIES: Rarity[] = ["gewoehnlich", "selten", "episch", "legendaer", "exotisch"];

export const RARITY_NAMES: Record<Rarity, string> = {
  gewoehnlich: "Gewöhnlich",
  selten: "Selten",
  episch: "Episch",
  legendaer: "Legendär",
  exotisch: "Exotisch",
};

export const RARITY_COLORS: Record<Rarity, string> = {
  gewoehnlich: "#9aa3b2",
  selten: "#3d8bff",
  episch: "#a855f7",
  legendaer: "#facc15",
  exotisch: "#ff4fd8", // wird in der Anzeige als Regenbogen animiert
};

export type Category = "body" | "wrap" | "tires" | "trail" | "explosion" | "title" | "banner" | "frame" | "pin";

export const CATEGORIES: Category[] = ["body", "wrap", "tires", "trail", "explosion", "title", "banner", "frame", "pin"];

export const CATEGORY_NAMES: Record<Category, string> = {
  body: "Karosserie",
  wrap: "Lackierung",
  tires: "Reifen",
  trail: "Boost-Spur",
  explosion: "Torexplosion",
  title: "Titel",
  banner: "Namenshintergrund",
  frame: "Avatar-Rahmen",
  pin: "Pins",
};

export interface Item {
  id: string;
  cat: Category;
  name: string;
  rarity: Rarity;
  /** Bekommt jeder Spieler von Anfang an */
  starter?: boolean;
  /** Zeichen-Parameter für erzeugte Teile (siehe Katalog unten) */
  p?: ItemParams;
}

/** Parameter, mit denen der Client erzeugte Teile zeichnet. */
export interface ItemParams {
  // Karosserie
  roof?: number;
  front?: number;
  rear?: number;
  cabF?: number;
  cabR?: number;
  rake?: number;
  round?: number;
  extra?: "lippe" | "fluegel" | "hutze" | "buegel" | "finne" | "doppelfluegel";
  // Lackierung
  pat?: string;
  // Farben (Lackierung, Reifen, Spur, Explosion, Hintergrund, Rahmen)
  cols?: string[];
  // Animiert (Farbverlauf wandert / Regenbogen)
  anim?: boolean;
  rainbow?: boolean;
  // Reifen
  hub?: string;
  glow?: boolean;
  // Spur / Explosion
  shape?: "circle" | "square" | "star" | "spark";
  size?: number;
  life?: number;
  gravity?: number;
  count?: number;
  speed?: number;
  rings?: number;
  implode?: boolean;
  // Rahmen
  frame?: "einfach" | "doppelt" | "gestrichelt" | "leuchten";
  icon?: string;
  // Pin
  glyph?: string;
}

function it(cat: Category, id: string, name: string, rarity: Rarity, starter = false): Item {
  return { id: `${cat}.${id}`, cat, name, rarity, starter };
}

const BASE_ITEMS: Item[] = [
  // Karosserien (Hitbox ist bei allen gleich, nur das Aussehen ändert sich)
  it("body", "funke", "Funke", "gewoehnlich", true),
  it("body", "keil", "Keil", "gewoehnlich", true),
  it("body", "brummer", "Brummer", "selten"),
  it("body", "flunder", "Flunder", "selten"),
  it("body", "kugelblitz", "Kugelblitz", "episch"),
  it("body", "hornisse", "Hornisse", "episch"),
  it("body", "donnerkeil", "Donnerkeil", "legendaer"),
  it("body", "phantom", "Phantom", "exotisch"),

  // Lackierungen
  it("wrap", "werk", "Werkslack", "gewoehnlich", true),
  it("wrap", "streifen", "Rennstreifen", "gewoehnlich", true),
  it("wrap", "karo", "Zielflagge", "selten"),
  it("wrap", "flammen", "Flammen", "selten"),
  it("wrap", "tarn", "Tarnmuster", "episch"),
  it("wrap", "blitze", "Blitze", "episch"),
  it("wrap", "sterne", "Sternenhimmel", "legendaer"),
  it("wrap", "regenbogen", "Regenbogenwelle", "exotisch"),

  // Reifen
  it("tires", "standard", "Standard", "gewoehnlich", true),
  it("tires", "speichen", "Speichen", "gewoehnlich"),
  it("tires", "gold", "Goldfelge", "selten"),
  it("tires", "gelaende", "Gelände", "selten"),
  it("tires", "turbine", "Turbine", "episch"),
  it("tires", "neon", "Neonringe", "legendaer"),
  it("tires", "plasma", "Plasma", "exotisch"),

  // Boost-Spuren
  it("trail", "feuer", "Feuer", "gewoehnlich", true),
  it("trail", "rauch", "Rauch", "gewoehnlich"),
  it("trail", "eis", "Eis", "selten"),
  it("trail", "gift", "Gift", "selten"),
  it("trail", "sterne", "Sternschnuppe", "episch"),
  it("trail", "pixel", "Pixelstaub", "episch"),
  it("trail", "blitz", "Blitzspur", "legendaer"),
  it("trail", "regenbogen", "Regenbogen", "exotisch"),

  // Torexplosionen
  it("explosion", "standard", "Standard", "gewoehnlich", true),
  it("explosion", "konfetti", "Konfetti", "selten"),
  it("explosion", "schockwelle", "Schockwelle", "selten"),
  it("explosion", "feuerwerk", "Feuerwerk", "episch"),
  it("explosion", "loch", "Schwarzes Loch", "legendaer"),
  it("explosion", "supernova", "Supernova", "exotisch"),

  // Titel
  it("title", "neuling", "Neuling", "gewoehnlich", true),
  it("title", "ballkuenstler", "Ballkünstler", "gewoehnlich"),
  it("title", "wandfahrer", "Wandfahrer", "selten"),
  it("title", "luftakrobat", "Luftakrobat", "selten"),
  it("title", "torjaeger", "Torjäger", "episch"),
  it("title", "flipmeister", "Flip-Meister", "episch"),
  it("title", "unaufhaltbar", "Unaufhaltbar", "legendaer"),
  it("title", "legende", "Legende der Arena", "exotisch"),

  // Namenshintergründe
  it("banner", "nacht", "Nacht", "gewoehnlich", true),
  it("banner", "abend", "Abendrot", "gewoehnlich"),
  it("banner", "wald", "Wald", "selten"),
  it("banner", "ozean", "Ozean", "selten"),
  it("banner", "lava", "Lava", "episch"),
  it("banner", "galaxie", "Galaxie", "legendaer"),
  it("banner", "polarlicht", "Polarlicht", "exotisch"),

  // Avatar-Rahmen
  it("frame", "schlicht", "Schlicht", "gewoehnlich", true),
  it("frame", "doppelt", "Doppelt", "gewoehnlich"),
  it("frame", "zahnrad", "Zahnrad", "selten"),
  it("frame", "lorbeer", "Lorbeer", "episch"),
  it("frame", "krone", "Krone", "legendaer"),
  it("frame", "prisma", "Prisma", "exotisch"),

  // Pins (im Spiel als Schnellnachricht sendbar)
  it("pin", "ball", "Ball", "gewoehnlich", true),
  it("pin", "daumen", "Daumen hoch", "gewoehnlich", true),
  it("pin", "lachen", "Lachen", "gewoehnlich"),
  it("pin", "feuer", "Feuer", "selten"),
  it("pin", "cool", "Cool", "selten"),
  it("pin", "rakete", "Rakete", "episch"),
  it("pin", "pokal", "Pokal", "episch"),
  it("pin", "diamant", "Diamant", "legendaer"),
  it("pin", "krone", "Krone", "legendaer"),
  it("pin", "regenbogen", "Regenbogen", "exotisch"),
];

import { generatedItems } from "./catalog";

export const ITEMS: Item[] = [...BASE_ITEMS, ...generatedItems()];

export const ITEM_BY_ID: Record<string, Item> = Object.fromEntries(ITEMS.map((i) => [i.id, i]));

export const PIN_GLYPHS: Record<string, string> = {
  "pin.ball": "⚽",
  "pin.daumen": "👍",
  "pin.lachen": "😂",
  "pin.feuer": "🔥",
  "pin.cool": "😎",
  "pin.rakete": "🚀",
  "pin.pokal": "🏆",
  "pin.diamant": "💎",
  "pin.krone": "👑",
  "pin.regenbogen": "🌈",
};
for (const i of ITEMS) if (i.cat === "pin" && i.p?.glyph) PIN_GLYPHS[i.id] = i.p.glyph;

/** Ausgerüstete Gegenstände (Kategorie -> Item-ID). Pins werden nicht ausgerüstet. */
export type Loadout = Record<Exclude<Category, "pin">, string>;

export const DEFAULT_LOADOUT: Loadout = {
  body: "body.funke",
  wrap: "wrap.werk",
  tires: "tires.standard",
  trail: "trail.feuer",
  explosion: "explosion.standard",
  title: "title.neuling",
  banner: "banner.nacht",
  frame: "frame.schlicht",
};

export function starterInventory(): string[] {
  return ITEMS.filter((i) => i.starter).map((i) => i.id);
}

/** Ungültige oder nicht besessene Teile durch Standard ersetzen. */
export function sanitizeLoadout(l: Partial<Loadout> | undefined, owned?: Set<string>): Loadout {
  const out = { ...DEFAULT_LOADOUT };
  if (!l) return out;
  for (const k of Object.keys(DEFAULT_LOADOUT) as Array<keyof Loadout>) {
    const id = l[k];
    const item = id ? ITEM_BY_ID[id] : undefined;
    if (item && item.cat === k && (!owned || owned.has(id!))) out[k] = id!;
  }
  return out;
}
