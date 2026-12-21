// Alle Werte, die das Spielgefühl bestimmen. Einheiten: 1 Einheit ≈ 0,4 m, Zeit in Sekunden.
// Die Werte lassen sich im Spiel mit P live ändern (Tuning-Panel).

export const DEFAULT_TUNING = {
  gravity: 16,

  // Fahren
  maxDriveSpeed: 35,
  maxCarSpeed: 57.5,
  throttleAccel: 80,
  brakeDecel: 90,
  coastDecel: 15,
  turnaroundSpeed: 5,

  // Haftung an Boden, Wand und Decke (Vielfaches der Schwerkraft)
  stickIdle: 0.2,
  stickThrottle: 1.1,
  wallMinSpeed: 12,

  // Boost
  boostAccel: 20,
  boostUsePerSec: 33.3,
  boostRechargePerSec: 40,

  // Sprung und Flip
  jumpImpulse: 7.3,
  jumpHoldAccel: 36,
  jumpHoldTime: 0.2,
  flipImpulse: 13,
  flipWindow: 1.25,
  flipDuration: 0.55,

  // Luftsteuerung
  airTurnRate: 5.5,
  airTurnResponse: 9,
  airAccel: 10,

  // Ball
  ballRadius: 1.75,
  ballRestitution: 0.6,
  ballFriction: 0.3,
  ballDrag: 0.03,
  ballMaxSpeed: 150,

  // Treffer Auto gegen Ball
  carMass: 180,
  ballMass: 30,
  hitRestitution: 0.15,
  hitBoostLow: 0,
  hitBoostHigh: 0,
  hitVerticalScale: 0.5,
  ballStickPull: 8,
  ballStickFriction: 0.25,
};

export type Tuning = typeof DEFAULT_TUNING;
export type TuningKey = keyof Tuning;

export interface TuningMeta {
  key: TuningKey;
  label: string;
  min: number;
  max: number;
  step: number;
  group: string;
}

export const TUNING_META: TuningMeta[] = [
  { group: "Allgemein", key: "gravity", label: "Schwerkraft", min: 4, max: 40, step: 0.5 },
  { group: "Fahren", key: "maxDriveSpeed", label: "Höchstgeschw. ohne Boost", min: 15, max: 60, step: 0.5 },
  { group: "Fahren", key: "maxCarSpeed", label: "Höchstgeschw. mit Boost", min: 30, max: 90, step: 0.5 },
  { group: "Fahren", key: "throttleAccel", label: "Beschleunigung", min: 10, max: 200, step: 1 },
  { group: "Fahren", key: "brakeDecel", label: "Bremsen", min: 20, max: 200, step: 1 },
  { group: "Fahren", key: "coastDecel", label: "Ausrollen", min: 0, max: 40, step: 0.5 },
  { group: "Fahren", key: "turnaroundSpeed", label: "Wenden unter Geschw.", min: 0, max: 20, step: 0.5 },
  { group: "Haftung", key: "stickIdle", label: "Haftung ohne Gas", min: 0, max: 2, step: 0.05 },
  { group: "Haftung", key: "stickThrottle", label: "Haftung mit Gas", min: 0, max: 3, step: 0.05 },
  { group: "Haftung", key: "wallMinSpeed", label: "Mindesttempo Wand/Decke", min: 0, max: 40, step: 0.5 },
  { group: "Boost", key: "boostAccel", label: "Boost-Schub", min: 5, max: 80, step: 0.5 },
  { group: "Boost", key: "boostUsePerSec", label: "Verbrauch pro s", min: 5, max: 100, step: 0.5 },
  { group: "Boost", key: "boostRechargePerSec", label: "Aufladen pro s", min: 5, max: 200, step: 1 },
  { group: "Sprung", key: "jumpImpulse", label: "Sprungkraft", min: 2, max: 20, step: 0.1 },
  { group: "Sprung", key: "jumpHoldAccel", label: "Halten-Kraft", min: 0, max: 80, step: 1 },
  { group: "Sprung", key: "jumpHoldTime", label: "Halten-Dauer", min: 0, max: 0.6, step: 0.01 },
  { group: "Sprung", key: "flipImpulse", label: "Flip-Kraft", min: 2, max: 30, step: 0.1 },
  { group: "Sprung", key: "flipWindow", label: "Flip-Zeitfenster", min: 0.3, max: 5, step: 0.05 },
  { group: "Sprung", key: "flipDuration", label: "Flip-Drehdauer", min: 0.2, max: 1.5, step: 0.01 },
  { group: "Luft", key: "airTurnRate", label: "Max. Drehgeschw.", min: 1, max: 15, step: 0.1 },
  { group: "Luft", key: "airTurnResponse", label: "Drehreaktion", min: 1, max: 30, step: 0.5 },
  { group: "Luft", key: "airAccel", label: "Schwung ändern (WASD)", min: 0, max: 40, step: 0.5 },
  { group: "Ball", key: "ballRadius", label: "Ballradius", min: 1, max: 4, step: 0.05 },
  { group: "Ball", key: "ballRestitution", label: "Sprungkraft Ball", min: 0, max: 1, step: 0.01 },
  { group: "Ball", key: "ballFriction", label: "Reibung Ball", min: 0, max: 1, step: 0.01 },
  { group: "Ball", key: "ballDrag", label: "Luftwiderstand", min: 0, max: 0.5, step: 0.005 },
  { group: "Treffer", key: "ballMass", label: "Ballmasse", min: 5, max: 180, step: 1 },
  { group: "Treffer", key: "hitRestitution", label: "Abprall Treffer", min: 0, max: 1, step: 0.01 },
  { group: "Treffer", key: "hitBoostLow", label: "Extra-Schuss langsam", min: 0, max: 1.5, step: 0.01 },
  { group: "Treffer", key: "hitBoostHigh", label: "Extra-Schuss schnell", min: 0, max: 1.5, step: 0.01 },
  { group: "Treffer", key: "hitVerticalScale", label: "Vertikalanteil Extra", min: 0, max: 1, step: 0.01 },
  { group: "Treffer", key: "ballStickPull", label: "Klebrigkeit (Zug)", min: 0, max: 30, step: 0.5 },
  { group: "Treffer", key: "ballStickFriction", label: "Klebrigkeit (Reibung)", min: 0, max: 1, step: 0.01 },
];
