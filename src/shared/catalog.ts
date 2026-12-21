// Erzeugter Teil des Kosmetik-Katalogs: viele Varianten aus Mustern, Formen und Farben.
// Die Reihenfolge und die IDs müssen stabil bleiben, sonst verlieren Spieler ihre Teile.
// Neue Teile also immer nur HINTEN an eine Liste anhängen.

import type { Category, Item, ItemParams, Rarity } from "./cosmetics";

function g(cat: Category, id: string, name: string, rarity: Rarity, p?: ItemParams): Item {
  return { id: `${cat}.${id}`, cat, name, rarity, p };
}

/** Benannte Farben für Muster, Felgen, Spuren usw. */
const C = {
  rot: ["Rot", "#ff3b4f"],
  koralle: ["Koralle", "#ff7a6b"],
  orange: ["Orange", "#ff8f1f"],
  gelb: ["Gelb", "#ffd23f"],
  limette: ["Limette", "#b6f23d"],
  gruen: ["Grün", "#3ddc84"],
  mint: ["Mint", "#8ff7d0"],
  tuerkis: ["Türkis", "#1de9b6"],
  himmel: ["Himmel", "#3dd6ff"],
  kobalt: ["Kobalt", "#2f5bff"],
  lila: ["Lila", "#a855f7"],
  pink: ["Pink", "#ff4fd8"],
  weiss: ["Weiß", "#f4f6fb"],
  silber: ["Silber", "#c0c7d4"],
  schwarz: ["Schwarz", "#1a1a24"],
  gold: ["Gold", "#f5c542"],
} as const;
type ColorKey = keyof typeof C;
const col = (k: ColorKey) => C[k][1];
const cname = (k: ColorKey) => C[k][0];

// ---------- Karosserien ----------

const BODY_DEFS: Array<[string, string, Rarity, ItemParams]> = [
  ["bolzen", "Bolzen", "gewoehnlich", { roof: 0.7, front: 0.3, rear: 0.36, cabF: 0.45, cabR: -0.7, rake: 0.3, round: 0.1 }],
  ["kiesel", "Kiesel", "gewoehnlich", { roof: 0.82, front: 0.34, rear: 0.4, cabF: 0.55, cabR: -0.95, rake: 0.25, round: 0.2 }],
  ["pfeil", "Pfeil", "gewoehnlich", { roof: 0.5, front: 0.05, rear: 0.32, cabF: 0.3, cabR: -0.6, rake: 0.5, round: 0.06, extra: "lippe" }],
  ["hummel", "Hummel", "gewoehnlich", { roof: 0.92, front: 0.32, rear: 0.5, cabF: 0.75, cabR: -1.1, rake: 0.15, round: 0.16 }],
  ["sprinter", "Sprinter", "selten", { roof: 0.62, front: 0.18, rear: 0.4, cabF: 0.35, cabR: -0.8, rake: 0.4, round: 0.1, extra: "fluegel" }],
  ["dachs", "Dachs", "selten", { roof: 0.86, front: 0.36, rear: 0.4, cabF: 0.6, cabR: -0.7, rake: 0.2, round: 0.08, extra: "buegel" }],
  ["libelle", "Libelle", "selten", { roof: 0.56, front: 0.08, rear: 0.24, cabF: 0.6, cabR: -0.3, rake: 0.45, round: 0.18 }],
  ["wiesel", "Wiesel", "selten", { roof: 0.6, front: 0.14, rear: 0.3, cabF: 0.1, cabR: -0.9, rake: 0.4, round: 0.12, extra: "hutze" }],
  ["orkan", "Orkan", "episch", { roof: 0.54, front: 0.04, rear: 0.38, cabF: 0.4, cabR: -0.55, rake: 0.55, round: 0.05, extra: "doppelfluegel" }],
  ["rochen", "Rochen", "episch", { roof: 0.46, front: 0.0, rear: 0.2, cabF: 0.5, cabR: -0.5, rake: 0.6, round: 0.2, extra: "finne" }],
  ["bulldogge", "Bulldogge", "episch", { roof: 0.95, front: 0.42, rear: 0.46, cabF: 0.5, cabR: -0.9, rake: 0.12, round: 0.06, extra: "buegel" }],
  ["meteor", "Meteor", "legendaer", { roof: 0.66, front: 0.02, rear: 0.44, cabF: 0.55, cabR: -0.45, rake: 0.6, round: 0.12, extra: "fluegel" }],
  ["mamba", "Mamba", "legendaer", { roof: 0.5, front: 0.06, rear: 0.26, cabF: -0.1, cabR: -0.95, rake: 0.5, round: 0.1, extra: "hutze" }],
  ["komet", "Komet", "exotisch", { roof: 0.58, front: 0.0, rear: 0.34, cabF: 0.65, cabR: -0.6, rake: 0.65, round: 0.16, extra: "doppelfluegel", rainbow: true }],
];

// ---------- Lackierungen ----------

/** Muster mit Grundseltenheit */
const WRAP_PATTERNS: Array<[string, string, Rarity]> = [
  ["zweifarbig", "Zweifarbig", "gewoehnlich"],
  ["doppelstreifen", "Doppelstreifen", "gewoehnlich"],
  ["punkte", "Punkte", "gewoehnlich"],
  ["diagonal", "Schräg", "gewoehnlich"],
  ["zickzack", "Zickzack", "selten"],
  ["winkel", "Winkel", "selten"],
  ["wellen", "Wellen", "selten"],
  ["kreise", "Zielscheibe", "selten"],
  ["waben", "Waben", "episch"],
  ["carbon", "Carbon", "episch"],
  ["tiger", "Tiger", "episch"],
  ["splitter", "Splitter", "episch"],
  ["schuppen", "Schuppen", "legendaer"],
  ["pixel", "Pixel", "legendaer"],
];
const WRAP_COLORS: ColorKey[][] = [
  ["weiss", "schwarz", "gelb", "gruen"],
  ["weiss", "schwarz", "rot", "himmel"],
  ["weiss", "gelb", "pink", "tuerkis"],
  ["schwarz", "weiss", "lila", "limette"],
  ["schwarz", "gelb", "himmel", "pink"],
  ["schwarz", "weiss", "lila", "mint"],
  ["weiss", "kobalt", "koralle", "tuerkis"],
  ["weiss", "schwarz", "gelb", "lila"],
  ["schwarz", "gold", "silber", "tuerkis"],
  ["schwarz", "silber", "rot", "gruen"],
  ["schwarz", "weiss", "orange", "lila"],
  ["schwarz", "silber", "himmel", "pink"],
  ["gold", "silber", "schwarz", "mint"],
  ["schwarz", "weiss", "lila", "limette"],
];
// Besondere Lackierungen (animiert)
const WRAP_SPECIAL: Array<[string, string, Rarity, ItemParams]> = [
  ["lavastrom", "Lavastrom", "legendaer", { pat: "wellen", cols: ["#ff4500", "#ffb347"], anim: true }],
  ["aurora", "Aurora", "legendaer", { pat: "diagonal", cols: ["#1de9b6", "#7c4dff"], anim: true }],
  ["matrix", "Matrix", "legendaer", { pat: "pixel", cols: ["#3dff7a", "#0b2a12"], anim: true }],
  ["hologramm", "Hologramm", "exotisch", { pat: "waben", cols: [], rainbow: true, anim: true }],
  ["prisma", "Prisma", "exotisch", { pat: "splitter", cols: [], rainbow: true, anim: true }],
  ["chamaeleon", "Chamäleon", "exotisch", { pat: "schuppen", cols: [], rainbow: true, anim: true }],
];

// ---------- Reifen ----------

const HUBS: Array<[string, string]> = [
  ["fuenf", "Fünfspeiche"],
  ["scheibe", "Scheibe"],
  ["stern", "Stern"],
  ["kreuz", "Kreuz"],
  ["ringe", "Ringe"],
  ["schaufel", "Schaufel"],
];
const HUB_COLORS: Array<[ColorKey, Rarity]> = [
  ["silber", "gewoehnlich"],
  ["weiss", "gewoehnlich"],
  ["rot", "selten"],
  ["himmel", "selten"],
  ["gold", "episch"],
];
const TIRE_SPECIAL: Array<[string, string, Rarity, ItemParams]> = [
  ["glutring", "Glutring", "legendaer", { hub: "ringe", cols: ["#ff6a1a"], glow: true }],
  ["frostspeiche", "Frostspeiche", "legendaer", { hub: "stern", cols: ["#9fe8ff"], glow: true }],
  ["giftschaufel", "Giftschaufel", "legendaer", { hub: "schaufel", cols: ["#7dff3a"], glow: true }],
  ["wirbel", "Wirbel", "exotisch", { hub: "schaufel", cols: [], glow: true, rainbow: true }],
  ["kaleidoskop", "Kaleidoskop", "exotisch", { hub: "stern", cols: [], glow: true, rainbow: true }],
];

// ---------- Boost-Spuren ----------

const TRAIL_DEFS: Array<[string, string, Rarity, ItemParams]> = [
  ["glut", "Glut", "gewoehnlich", { cols: ["#ffd9a8", "#ff8a3d", "#c43d0a"], shape: "circle", size: 0.4, life: 0.3, gravity: 1 }],
  ["dampf", "Dampf", "gewoehnlich", { cols: ["#ffffff", "#e3e8f0", "#c3cad6"], shape: "circle", size: 0.55, life: 0.45, gravity: -3 }],
  ["minze", "Minze", "gewoehnlich", { cols: ["#e6fff5", "#8ff7d0", "#2fd6a0"], shape: "circle", size: 0.42, life: 0.3, gravity: 0 }],
  ["kaugummi", "Kaugummi", "gewoehnlich", { cols: ["#ffe0f4", "#ff8fd8", "#ff4fb0"], shape: "circle", size: 0.45, life: 0.32, gravity: 0 }],
  ["zitrone", "Zitrone", "gewoehnlich", { cols: ["#fffbd0", "#ffe94d", "#e0c000"], shape: "square", size: 0.32, life: 0.3, gravity: 0 }],
  ["ozean", "Ozean", "selten", { cols: ["#d8f6ff", "#3dd6ff", "#1557b8"], shape: "circle", size: 0.45, life: 0.4, gravity: 2 }],
  ["lavendel", "Lavendel", "selten", { cols: ["#f2e6ff", "#c9a6ff", "#8a4dff"], shape: "circle", size: 0.42, life: 0.38, gravity: -1 }],
  ["funkenflug", "Funkenflug", "selten", { cols: ["#ffffff", "#ffe08a", "#ff9f1c"], shape: "spark", size: 0.28, life: 0.3, gravity: 6 }],
  ["blaetter", "Herbstlaub", "selten", { cols: ["#ffb347", "#e0602a", "#a8321a"], shape: "square", size: 0.3, life: 0.6, gravity: 3 }],
  ["schnee", "Schneegestöber", "selten", { cols: ["#ffffff", "#e8f6ff", "#bfe6ff"], shape: "star", size: 0.26, life: 0.6, gravity: 2 }],
  ["blut", "Rubin", "episch", { cols: ["#ffd0d6", "#ff3b4f", "#8a0a1a"], shape: "star", size: 0.34, life: 0.42, gravity: 0 }],
  ["smaragd", "Smaragd", "episch", { cols: ["#d6ffe6", "#3ddc84", "#0f6b3a"], shape: "star", size: 0.34, life: 0.42, gravity: 0 }],
  ["neonpink", "Neonpink", "episch", { cols: ["#ffffff", "#ff4fd8", "#7b2cff"], shape: "spark", size: 0.3, life: 0.3, gravity: 0 }],
  ["schatten", "Schatten", "episch", { cols: ["#5a4a7a", "#2a1f40", "#0d0a16"], shape: "circle", size: 0.55, life: 0.5, gravity: -1 }],
  ["goldstaub", "Goldstaub", "legendaer", { cols: ["#fff7cf", "#f5c542", "#b8860b"], shape: "star", size: 0.3, life: 0.6, gravity: 2, anim: true }],
  ["plasma", "Plasmastrahl", "legendaer", { cols: ["#ffffff", "#7fe8ff", "#a855f7"], shape: "spark", size: 0.32, life: 0.3, gravity: 0, anim: true }],
  ["polarlicht", "Polarlicht", "legendaer", { cols: ["#1de9b6", "#7c4dff", "#00e5ff"], shape: "circle", size: 0.5, life: 0.5, gravity: -1, anim: true }],
  ["galaxie", "Milchstraße", "exotisch", { cols: [], shape: "star", size: 0.36, life: 0.6, gravity: 0, rainbow: true }],
  ["konfetti", "Konfettiregen", "exotisch", { cols: [], shape: "square", size: 0.3, life: 0.7, gravity: 4, rainbow: true }],
];

// ---------- Torexplosionen ----------

const EXPLOSION_DEFS: Array<[string, string, Rarity, ItemParams]> = [
  ["knall", "Knall", "gewoehnlich", { cols: ["#ffffff", "#ffd23f"], shape: "circle", count: 80, speed: 38, life: 1.1, gravity: 10, rings: 1 }],
  ["staub", "Staubwolke", "gewoehnlich", { cols: ["#d8cfc0", "#a89c88"], shape: "circle", count: 70, speed: 26, life: 1.4, gravity: -2, rings: 0 }],
  ["blasen", "Seifenblasen", "gewoehnlich", { cols: ["#bfefff", "#ffd0f4", "#ffffff"], shape: "circle", count: 60, speed: 22, life: 2, gravity: -6, rings: 0 }],
  ["eiskristall", "Eiskristall", "selten", { cols: ["#ffffff", "#bfefff", "#6fd3ff"], shape: "star", count: 90, speed: 34, life: 1.4, gravity: 6, rings: 2 }],
  ["giftwolke", "Giftwolke", "selten", { cols: ["#eaffb0", "#8cff3a", "#2fbf2f"], shape: "circle", count: 100, speed: 28, life: 1.6, gravity: -3, rings: 1 }],
  ["glitzer", "Glitzer", "selten", { cols: ["#fff7a8", "#ffffff", "#ff9fe8"], shape: "star", count: 120, speed: 30, life: 1.8, gravity: 6, rings: 0 }],
  ["blitzschlag", "Blitzschlag", "episch", { cols: ["#ffffff", "#bfe6ff", "#3d7bff"], shape: "spark", count: 110, speed: 60, life: 0.9, gravity: 0, rings: 3 }],
  ["vulkan", "Vulkan", "episch", { cols: ["#ffe08a", "#ff6a1a", "#8a1a00"], shape: "circle", count: 170, speed: 50, life: 1.6, gravity: 22, rings: 1 }],
  ["herzen", "Herzregen", "episch", { cols: ["#ff4f7a", "#ff9fb8", "#ffffff"], shape: "star", count: 110, speed: 30, life: 2, gravity: 10, rings: 1 }],
  ["pixelbombe", "Pixelbombe", "episch", { cols: ["#ff4fd8", "#3dd6ff", "#a6ff4f", "#ffd23f"], shape: "square", count: 150, speed: 42, life: 1.4, gravity: 12, rings: 0 }],
  ["goldregen", "Goldregen", "legendaer", { cols: ["#fff7cf", "#f5c542", "#b8860b"], shape: "star", count: 200, speed: 45, life: 2.2, gravity: 14, rings: 2 }],
  ["sturm", "Sturmauge", "legendaer", { cols: ["#d8f6ff", "#3dd6ff", "#2f5bff"], shape: "spark", count: 160, speed: 34, life: 1.6, gravity: 0, rings: 4, implode: true }],
  ["drachenfeuer", "Drachenfeuer", "legendaer", { cols: ["#fff6c2", "#ff8a1f", "#ff2a1a", "#6a0a00"], shape: "circle", count: 220, speed: 58, life: 1.5, gravity: -4, rings: 3 }],
  ["urknall", "Urknall", "exotisch", { cols: [], shape: "star", count: 240, speed: 70, life: 2.2, gravity: 2, rings: 6, rainbow: true }],
  ["dimension", "Dimensionsriss", "exotisch", { cols: [], shape: "spark", count: 200, speed: 40, life: 1.8, gravity: 0, rings: 5, implode: true, rainbow: true }],
];

// ---------- Titel ----------

const TITLES: Array<[string, Rarity]> = [
  ["Rookie", "gewoehnlich"], ["Kickoff-König", "gewoehnlich"], ["Boostjunkie", "gewoehnlich"], ["Garagenheld", "gewoehnlich"],
  ["Sonntagsfahrer", "gewoehnlich"], ["Ballschubser", "gewoehnlich"], ["Teamplayer", "gewoehnlich"], ["Frühstarter", "gewoehnlich"],
  ["Pfostenpech", "gewoehnlich"], ["Kurvenkratzer", "gewoehnlich"],
  ["Deckenläufer", "selten"], ["Torwand", "selten"], ["Pass-Profi", "selten"], ["Konterkönig", "selten"],
  ["Abstauber", "selten"], ["Flipper", "selten"], ["Rückwärtsgang", "selten"], ["Bandenzauberer", "selten"],
  ["Lufthoheit", "episch"], ["Dribbelkönig", "episch"], ["Präzisionsschütze", "episch"], ["Unhaltbar", "episch"],
  ["Abwehrmauer", "episch"], ["Wandläufer", "episch"], ["Flip-Reset-Magier", "episch"],
  ["Himmelsstürmer", "legendaer"], ["Arenakönig", "legendaer"], ["Torgott", "legendaer"], ["Schwerelos", "legendaer"],
  ["Meister der Lüfte", "legendaer"],
  ["Unbesiegbar", "exotisch"], ["Funkenkaiser", "exotisch"], ["Die Rakete", "exotisch"],
];

// ---------- Namenshintergründe ----------

const BANNER_DEFS: Array<[string, string, Rarity, ItemParams]> = [
  ["schiefer", "Schiefer", "gewoehnlich", { cols: ["#2b2f3a", "#4a5060"] }],
  ["sand", "Sand", "gewoehnlich", { cols: ["#a8875a", "#d9b98a"] }],
  ["himmel", "Morgenhimmel", "gewoehnlich", { cols: ["#5aa9ff", "#bfe3ff"] }],
  ["rose", "Rose", "gewoehnlich", { cols: ["#b83b6a", "#ff8fb8"] }],
  ["moos", "Moos", "gewoehnlich", { cols: ["#2f4a1e", "#6b8a3a"] }],
  ["wueste", "Wüste", "selten", { cols: ["#c25a1a", "#ffb347", "#ffe08a"] }],
  ["gletscher", "Gletscher", "selten", { cols: ["#0f3a5a", "#6fd3ff", "#e8faff"] }],
  ["dschungel", "Dschungel", "selten", { cols: ["#0b3a1a", "#1e8a3a", "#b6f23d"] }],
  ["beere", "Beere", "selten", { cols: ["#3a0b3a", "#a8327a", "#ff7ac8"] }],
  ["stahl", "Stahl", "selten", { cols: ["#5c6170", "#c0c7d4", "#5c6170"] }],
  ["synthwave", "Synthwave", "episch", { cols: ["#2a0b4a", "#ff4fd8", "#3dd6ff"], anim: true }],
  ["feuerwerk", "Feuerwerk", "episch", { cols: ["#140a2a", "#ff4d6d", "#ffd23f", "#140a2a"], anim: true }],
  ["tiefsee", "Tiefsee", "episch", { cols: ["#020b1f", "#0f4c75", "#1de9b6", "#020b1f"], anim: true }],
  ["gewitter", "Gewitter", "episch", { cols: ["#1a1f2e", "#3d4a6e", "#bfe6ff", "#1a1f2e"], anim: true }],
  ["goldbarren", "Goldbarren", "legendaer", { cols: ["#7a5a0a", "#f5c542", "#fff3b0", "#f5c542", "#7a5a0a"], anim: true }],
  ["nebel", "Sternennebel", "legendaer", { cols: ["#0b0620", "#7b2cff", "#ff4fd8", "#3dd6ff", "#0b0620"], anim: true }],
  ["regenbogen", "Regenbogenband", "exotisch", { cols: [], anim: true, rainbow: true }],
];

// ---------- Avatar-Rahmen ----------

const FRAME_DEFS: Array<[string, string, Rarity, ItemParams]> = [
  ["rot", "Rotring", "gewoehnlich", { frame: "einfach", cols: ["#ff3b4f"] }],
  ["gruen", "Grünring", "gewoehnlich", { frame: "einfach", cols: ["#3ddc84"] }],
  ["blau", "Blauring", "gewoehnlich", { frame: "einfach", cols: ["#3d8bff"] }],
  ["schwarz", "Schattenring", "gewoehnlich", { frame: "doppelt", cols: ["#1a1a24", "#5c6170"] }],
  ["pink", "Pinkpunkte", "selten", { frame: "gestrichelt", cols: ["#ff4fd8"] }],
  ["gelb", "Warnband", "selten", { frame: "gestrichelt", cols: ["#ffd23f"] }],
  ["tuerkis", "Lagune", "selten", { frame: "doppelt", cols: ["#1de9b6", "#0f4c75"] }],
  ["ball", "Ballfan", "selten", { frame: "einfach", cols: ["#f4f6fb"], icon: "⚽" }],
  ["flamme", "Flamme", "episch", { frame: "leuchten", cols: ["#ff6a1a"], icon: "🔥" }],
  ["frost", "Frost", "episch", { frame: "leuchten", cols: ["#9fe8ff"], icon: "❄️" }],
  ["blitz", "Blitz", "episch", { frame: "leuchten", cols: ["#ffe14d"], icon: "⚡" }],
  ["stern", "Sternenkranz", "legendaer", { frame: "leuchten", cols: ["#f5c542", "#fff3b0"], icon: "⭐", anim: true }],
  ["teufel", "Teufelchen", "legendaer", { frame: "leuchten", cols: ["#ff3b4f", "#6a0a00"], icon: "😈", anim: true }],
  ["engel", "Heiligenschein", "legendaer", { frame: "leuchten", cols: ["#ffffff", "#fff3b0"], icon: "😇", anim: true }],
  ["galaxie", "Galaxie", "exotisch", { frame: "leuchten", cols: [], icon: "🌌", rainbow: true, anim: true }],
];

// ---------- Pins ----------

const PINS: Array<[string, string, string, Rarity]> = [
  ["hallo", "Hallo", "👋", "gewoehnlich"], ["sorry", "Sorry", "🙏", "gewoehnlich"], ["nein", "Nein", "👎", "gewoehnlich"],
  ["schock", "Schock", "😱", "gewoehnlich"], ["denken", "Hmm", "🤔", "gewoehnlich"], ["schlaf", "Müde", "😴", "gewoehnlich"],
  ["wut", "Wut", "😡", "gewoehnlich"], ["traurig", "Traurig", "😢", "gewoehnlich"], ["klatschen", "Applaus", "👏", "gewoehnlich"],
  ["auto", "Auto", "🏎️", "gewoehnlich"], ["ziel", "Zielflagge", "🏁", "gewoehnlich"], ["herz", "Herz", "❤️", "gewoehnlich"],
  ["muskel", "Stark", "💪", "selten"], ["blitz", "Blitz", "⚡", "selten"], ["stern", "Stern", "⭐", "selten"],
  ["ziel2", "Volltreffer", "🎯", "selten"], ["clown", "Clown", "🤡", "selten"], ["geist", "Geist", "👻", "selten"],
  ["schnecke", "Schnecke", "🐌", "selten"], ["eis", "Eiskalt", "🥶", "selten"], ["popcorn", "Popcorn", "🍿", "selten"],
  ["party", "Party", "🥳", "episch"], ["roboter", "Roboter", "🤖", "episch"], ["alien", "Alien", "👽", "episch"],
  ["totenkopf", "Totenkopf", "💀", "episch"], ["vulkan", "Vulkan", "🌋", "episch"], ["medaille", "Medaille", "🥇", "episch"],
  ["einhorn", "Einhorn", "🦄", "legendaer"], ["drache", "Drache", "🐉", "legendaer"], ["komet", "Komet", "☄️", "legendaer"],
  ["ufo", "UFO", "🛸", "legendaer"],
  ["galaxie", "Galaxie", "🌌", "exotisch"], ["kristallkugel", "Orakel", "🔮", "exotisch"],
];

const BUMP: Record<Rarity, Rarity> = {
  gewoehnlich: "selten",
  selten: "episch",
  episch: "legendaer",
  legendaer: "legendaer",
  exotisch: "exotisch",
};

export function generatedItems(): Item[] {
  const out: Item[] = [];
  for (const [id, name, r, p] of BODY_DEFS) out.push(g("body", id, name, r, p));

  WRAP_PATTERNS.forEach(([pat, pname, base], pi) => {
    WRAP_COLORS[pi].forEach((ck, ci) => {
      // Gold/Silber und die vierte Farbe sind eine Stufe seltener
      const r = ck === "gold" || ck === "silber" || ci === 3 ? BUMP[base] : base;
      out.push(g("wrap", `${pat}-${ck}`, `${pname} ${cname(ck)}`, r, { pat, cols: [col(ck)] }));
    });
  });
  for (const [id, name, r, p] of WRAP_SPECIAL) out.push(g("wrap", id, name, r, p));

  for (const [hub, hname] of HUBS) {
    for (const [ck, r] of HUB_COLORS) out.push(g("tires", `${hub}-${ck}`, `${hname} ${cname(ck)}`, r, { hub, cols: [col(ck)] }));
  }
  for (const [id, name, r, p] of TIRE_SPECIAL) out.push(g("tires", id, name, r, p));

  for (const [id, name, r, p] of TRAIL_DEFS) out.push(g("trail", id, name, r, p));
  for (const [id, name, r, p] of EXPLOSION_DEFS) out.push(g("explosion", id, name, r, p));
  TITLES.forEach(([name, r], i) => out.push(g("title", `t${i + 1}`, name, r)));
  for (const [id, name, r, p] of BANNER_DEFS) out.push(g("banner", id, name, r, p));
  for (const [id, name, r, p] of FRAME_DEFS) out.push(g("frame", id, name, r, p));
  for (const [id, name, glyph, r] of PINS) out.push(g("pin", id, name, r, { glyph }));
  return out;
}
