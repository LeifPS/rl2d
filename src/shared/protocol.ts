// Nachrichten zwischen Client und Server (JSON über HTTP und WebSocket).

import type { BotLevel } from "../sim/bot";
import type { Ball, Car, GameMode, Phase, SimEvent } from "../sim/world";
import type { Loadout } from "./cosmetics";
import type { MatchReward, Profile, RankedMode } from "./profile";

/** Öffentliche Ansicht eines Spielers (für Freunde, Bestenliste, Mitspieler) */
export interface PublicPlayer {
  name: string;
  title: string;
  banner: string;
  frame: string;
}

export interface FriendInfo extends PublicPlayer {
  online: boolean;
  /** "freund" = bestätigt, "anfrage" = an mich, "gesendet" = von mir */
  status: "freund" | "anfrage" | "gesendet";
  inMatch: boolean;
}

export interface PartyInfo {
  leader: string;
  members: PublicPlayer[];
}

export interface QueueInfo {
  mode: RankedMode;
  ranked: boolean;
  since: number;
}

export interface LobbySlot {
  team: 0 | 1;
  name: string | null;
  bot: boolean;
}

export interface LobbyInfo {
  code: string;
  host: string;
  mode: RankedMode;
  botLevel: BotLevel | null;
  members: Array<{ name: string; team: 0 | 1 }>;
}

export interface LeaderboardEntry {
  name: string;
  mmr: number;
  rank: string;
  wins: number;
  games: number;
  title: string;
}

// ---------- Hub-WebSocket ----------

export type HubClientMsg =
  | { t: "queue"; mode: RankedMode; ranked: boolean }
  | { t: "unqueue" }
  | { t: "lobby.create"; mode: RankedMode; botLevel: BotLevel | null }
  | { t: "lobby.join"; code: string }
  | { t: "lobby.team"; team: 0 | 1 }
  | { t: "lobby.settings"; mode: RankedMode; botLevel: BotLevel | null }
  | { t: "lobby.start" }
  | { t: "lobby.leave" }
  | { t: "party.invite"; name: string }
  | { t: "party.accept"; from: string }
  | { t: "party.leave" }
  | { t: "friend.add"; name: string }
  | { t: "friend.accept"; name: string }
  | { t: "friend.remove"; name: string }
  | { t: "ping" };

export type HubServerMsg =
  | { t: "hello"; profile: Profile }
  | { t: "profile"; profile: Profile }
  | { t: "friends"; list: FriendInfo[] }
  | { t: "party"; party: PartyInfo | null }
  | { t: "invite"; from: string }
  | { t: "queue"; queue: QueueInfo | null }
  | { t: "lobby"; lobby: LobbyInfo | null }
  | { t: "match"; matchId: string; ticket: string }
  | { t: "result"; reward: MatchReward; profile: Profile }
  | { t: "info"; text: string }
  | { t: "error"; text: string }
  | { t: "pong" };

// ---------- Match-WebSocket ----------

export interface RosterEntry {
  name: string;
  team: 0 | 1;
  loadout: Loadout;
  title: string;
  bot: BotLevel | null;
}

/** Eingabe kompakt: [x, y, flags] mit flags = 1 Sprung, 2 Boost */
export type PackedInput = [number, number, number];

export type MatchClientMsg =
  | { t: "in"; s: number; i: PackedInput[] }
  | { t: "chat"; m: string }
  | { t: "leave" };

export interface Snapshot {
  t: "s";
  tick: number;
  /** Letzte vom Server verarbeitete Eingabe dieses Clients */
  ack: number;
  cars: Car[];
  /** Letzte Eingabe jedes Autos (für die Vorhersage) */
  inputs: PackedInput[];
  ball: Ball;
  score: [number, number];
  phase: Phase;
  phaseTime: number;
  clock: number;
  overtime: boolean;
  timeUp: boolean;
  winner: 0 | 1 | -1 | null;
  lastTouch: number;
  lastShotSpeed: number;
  events: SimEvent[];
}

export type MatchServerMsg =
  | { t: "welcome"; you: number; mode: GameMode; ranked: boolean; roster: RosterEntry[] }
  | Snapshot
  | { t: "chat"; from: number; m: string }
  | { t: "roster"; roster: RosterEntry[]; connected: boolean[] }
  | { t: "end"; winner: 0 | 1 | -1; mvp: number }
  | { t: "error"; text: string };

export const QUICK_CHAT = [
  "Schöner Schuss!",
  "Ich hab ihn!",
  "Zentrieren!",
  "Verteidigen!",
  "Sorry!",
  "Wow!",
  "Danke!",
  "Gutes Spiel!",
];

export function packInput(i: { x: number; y: number; jump: boolean; boost: boolean; roll?: number }): PackedInput {
  const roll = i.roll ? (i.roll > 0 ? 4 : 8) : 0;
  return [Math.round(i.x * 100) / 100, Math.round(i.y * 100) / 100, (i.jump ? 1 : 0) | (i.boost ? 2 : 0) | roll];
}

export function unpackInput(p: PackedInput): { x: number; y: number; jump: boolean; boost: boolean; roll: number } {
  const x = Math.max(-1, Math.min(1, Number(p[0]) || 0));
  const y = Math.max(-1, Math.min(1, Number(p[1]) || 0));
  const len = Math.hypot(x, y);
  return { x: len > 1 ? x / len : x, y: len > 1 ? y / len : y, jump: (p[2] & 1) !== 0, boost: (p[2] & 2) !== 0, roll: p[2] & 4 ? 1 : p[2] & 8 ? -1 : 0 };
}

/** Benutzernamen: 3–16 Zeichen, Buchstaben, Ziffern, _ und - */
export function validName(name: string): string | null {
  if (!/^[A-Za-z0-9ÄÖÜäöüß_-]{3,16}$/.test(name)) return "Name: 3–16 Zeichen, nur Buchstaben, Ziffern, _ und -.";
  return null;
}
