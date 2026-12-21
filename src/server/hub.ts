// Hub: ein Durable Object für alles, was nicht im laufenden Spiel passiert.
// Daten liegen in der SQLite-Datenbank des Objekts. Für ~4 gleichzeitige Spieler reicht ein Objekt locker.

import { DurableObject } from "cloudflare:workers";
import type { BotLevel } from "../sim/bot";
import { ITEM_BY_ID } from "../shared/cosmetics";
import { dailyShop, dayKey } from "../shared/economy";
import {
  applyAction,
  applyMatchResult,
  newProfile,
  normalizeProfile,
  type Action,
  type PlayerMatchStats,
  type Profile,
  type RankedMode,
} from "../shared/profile";
import type {
  FriendInfo,
  HubClientMsg,
  HubServerMsg,
  LeaderboardEntry,
  LobbyInfo,
  PublicPlayer,
  QueueInfo,
  RosterEntry,
} from "../shared/protocol";
import { validName } from "../shared/protocol";
import { isPlaced, rankFor } from "../shared/ranks";
import type { Env } from "./worker";

const BOT_FILL_AFTER = 10_000; // ms bis Bots ein ungewertetes Spiel auffüllen
const BOT_MATCH_COOLDOWN = 45_000; // Belohnung für Bot-Spiele höchstens so oft

interface QueueEntry {
  id: string;
  members: string[]; // Nutzer-IDs (Party)
  mode: RankedMode;
  ranked: boolean;
  since: number;
  mmr: number;
}

interface Party {
  leader: string;
  members: string[];
}

interface Lobby {
  code: string;
  host: string;
  mode: RankedMode;
  botLevel: BotLevel | null;
  members: Array<{ id: string; team: 0 | 1 }>;
}

interface ActiveMatch {
  matchId: string;
  ticket: string;
  since: number;
}

interface MatchResultBody {
  matchId: string;
  mode: RankedMode;
  ranked: boolean;
  privateMatch: boolean;
  winner: 0 | 1 | -1;
  mvp: number;
  players: Array<{ userId: string | null; team: 0 | 1; bot: boolean; stats: PlayerMatchStats }>;
}

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json; charset=utf-8" } });
}

function randomId(len = 16): string {
  const a = new Uint8Array(len);
  crypto.getRandomValues(a);
  return Array.from(a, (b) => "abcdefghijklmnopqrstuvwxyz0123456789"[b % 36]).join("");
}

function randomCode(): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const a = new Uint8Array(5);
  crypto.getRandomValues(a);
  return Array.from(a, (b) => chars[b % chars.length]).join("");
}

function toHex(buf: ArrayBuffer): string {
  return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, "0")).join("");
}

async function hashPassword(password: string, salt: string): Promise<string> {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", hash: "SHA-256", salt: new TextEncoder().encode(salt), iterations: 100_000 },
    key,
    256,
  );
  return toHex(bits);
}

function secureRandom(): () => number {
  return () => {
    const a = new Uint32Array(1);
    crypto.getRandomValues(a);
    return a[0] / 4294967296;
  };
}

export class Hub extends DurableObject<Env> {
  private sql: SqlStorage;
  private sockets = new Map<string, Set<WebSocket>>();
  private queue: QueueEntry[] = [];
  private parties = new Map<string, Party>(); // Nutzer-ID -> Party
  private invites = new Map<string, Set<string>>(); // eingeladener Nutzer -> Einlader
  private lobbies = new Map<string, Lobby>(); // Code -> Lobby
  private lobbyOf = new Map<string, string>(); // Nutzer -> Code
  private active = new Map<string, ActiveMatch>(); // Nutzer -> laufendes Spiel
  private lastBotMatch = new Map<string, number>();
  private timer: ReturnType<typeof setInterval> | null = null;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.sql.exec(`CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY, name TEXT NOT NULL UNIQUE COLLATE NOCASE, pw TEXT, salt TEXT,
      guest INTEGER NOT NULL, created INTEGER NOT NULL, last_seen INTEGER NOT NULL, profile TEXT NOT NULL)`);
    this.sql.exec(`CREATE TABLE IF NOT EXISTS sessions (token TEXT PRIMARY KEY, user_id TEXT NOT NULL, created INTEGER NOT NULL)`);
    this.sql.exec(`CREATE TABLE IF NOT EXISTS friends (a TEXT NOT NULL, b TEXT NOT NULL, status TEXT NOT NULL, PRIMARY KEY (a, b))`);
  }

  // ---------- Datenbank ----------

  private loadProfile(userId: string): Profile | null {
    const row = this.sql.exec<{ profile: string }>("SELECT profile FROM users WHERE id = ?", userId).toArray()[0];
    if (!row) return null;
    return normalizeProfile(JSON.parse(row.profile) as Profile, Date.now());
  }

  private saveProfile(p: Profile): void {
    this.sql.exec("UPDATE users SET profile = ?, last_seen = ? WHERE id = ?", JSON.stringify(p), Date.now(), p.id);
  }

  private userByName(name: string): { id: string; pw: string | null; salt: string | null; guest: number } | null {
    return (
      this.sql
        .exec<{ id: string; pw: string | null; salt: string | null; guest: number }>(
          "SELECT id, pw, salt, guest FROM users WHERE name = ?",
          name,
        )
        .toArray()[0] ?? null
    );
  }

  private userIdForToken(token: string | null): string | null {
    if (!token) return null;
    const row = this.sql.exec<{ user_id: string }>("SELECT user_id FROM sessions WHERE token = ?", token).toArray()[0];
    return row?.user_id ?? null;
  }

  private createSession(userId: string): string {
    const token = randomId(32);
    this.sql.exec("INSERT INTO sessions (token, user_id, created) VALUES (?, ?, ?)", token, userId, Date.now());
    return token;
  }

  private publicOf(p: Profile): PublicPlayer {
    return { name: p.name, title: p.loadout.title, banner: p.loadout.banner, frame: p.loadout.frame };
  }

  // ---------- HTTP ----------

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    const path = url.pathname;
    try {
      if (path === "/internal/result" && request.method === "POST") {
        this.onMatchResult((await request.json()) as MatchResultBody);
        return json({ ok: true });
      }
      if (path === "/api/ws") return this.openSocket(request, url);
      if (path === "/api/register" && request.method === "POST") return await this.register(request);
      if (path === "/api/login" && request.method === "POST") return await this.login(request);
      if (path === "/api/guest" && request.method === "POST") return this.guest();
      if (path === "/api/shop") return json(dailyShop(dayKey(Date.now())));
      if (path === "/api/leaderboard") return json(this.leaderboard(url.searchParams.get("mode") === "2v2" ? "2v2" : "1v1"));

      const auth = request.headers.get("authorization");
      const userId = this.userIdForToken(auth?.startsWith("Bearer ") ? auth.slice(7) : null);
      if (!userId) return json({ error: "Bitte neu anmelden." }, 401);
      const profile = this.loadProfile(userId);
      if (!profile) return json({ error: "Konto nicht gefunden." }, 401);

      if (path === "/api/me") return json({ profile });
      if (path === "/api/logout" && request.method === "POST") {
        this.sql.exec("DELETE FROM sessions WHERE token = ?", auth!.slice(7));
        return json({ ok: true });
      }
      if (path === "/api/action" && request.method === "POST") {
        const body = (await request.json()) as { action: Action };
        const result = applyAction(profile, body.action, Date.now(), secureRandom());
        if (result.ok) this.saveProfile(profile);
        this.sendTo(userId, { t: "profile", profile });
        return json({ result, profile });
      }
      if (path === "/api/rename" && request.method === "POST") {
        const { name } = (await request.json()) as { name: string };
        const err = validName(name);
        if (err) return json({ error: err }, 400);
        if (this.userByName(name)) return json({ error: "Name ist schon vergeben." }, 400);
        this.sql.exec("UPDATE users SET name = ? WHERE id = ?", name, userId);
        profile.name = name;
        this.saveProfile(profile);
        return json({ profile });
      }
      if (path === "/api/botmatch" && request.method === "POST") {
        // Spiel gegen Bots lief auf dem Gerät: kleine Belohnung, mit Abklingzeit gegen Ausnutzen
        const body = (await request.json()) as { won: boolean; stats: PlayerMatchStats; mvp: boolean };
        const last = this.lastBotMatch.get(userId) ?? 0;
        if (Date.now() - last < BOT_MATCH_COOLDOWN) return json({ reward: null, profile });
        this.lastBotMatch.set(userId, Date.now());
        const stats = {
          goals: Math.min(20, Math.max(0, body.stats?.goals | 0)),
          shots: Math.min(40, Math.max(0, body.stats?.shots | 0)),
          saves: Math.min(40, Math.max(0, body.stats?.saves | 0)),
          touches: 0,
        };
        const reward = applyMatchResult(profile, { won: !!body.won, stats, mvp: !!body.mvp, vsBots: true });
        this.saveProfile(profile);
        return json({ reward, profile });
      }
      return json({ error: "Unbekannt" }, 404);
    } catch (e) {
      return json({ error: "Serverfehler: " + String(e) }, 500);
    }
  }

  private async register(request: Request): Promise<Response> {
    const { name, password, guestToken } = (await request.json()) as { name: string; password: string; guestToken?: string };
    const err = validName(name);
    if (err) return json({ error: err }, 400);
    if (typeof password !== "string" || password.length < 6) return json({ error: "Passwort: mindestens 6 Zeichen." }, 400);
    const salt = randomId(16);
    const pw = await hashPassword(password, salt);
    // Gast-Konto übernehmen (Fortschritt bleibt erhalten)
    const guestId = this.userIdForToken(guestToken ?? null);
    const existing = this.userByName(name);
    if (existing && existing.id !== guestId) return json({ error: "Name ist schon vergeben." }, 400);
    if (guestId) {
      const p = this.loadProfile(guestId);
      if (p && p.guest) {
        p.guest = false;
        p.name = name;
        this.sql.exec("UPDATE users SET name = ?, pw = ?, salt = ?, guest = 0 WHERE id = ?", name, pw, salt, guestId);
        this.saveProfile(p);
        return json({ token: this.createSession(guestId), profile: p });
      }
    }
    const id = randomId(16);
    const now = Date.now();
    const p = newProfile(id, name, false, now);
    this.sql.exec(
      "INSERT INTO users (id, name, pw, salt, guest, created, last_seen, profile) VALUES (?, ?, ?, ?, 0, ?, ?, ?)",
      id,
      name,
      pw,
      salt,
      now,
      now,
      JSON.stringify(p),
    );
    return json({ token: this.createSession(id), profile: p });
  }

  private async login(request: Request): Promise<Response> {
    const { name, password } = (await request.json()) as { name: string; password: string };
    const u = this.userByName(String(name ?? ""));
    if (!u || u.guest || !u.pw || !u.salt) return json({ error: "Name oder Passwort falsch." }, 400);
    if ((await hashPassword(String(password ?? ""), u.salt)) !== u.pw) return json({ error: "Name oder Passwort falsch." }, 400);
    return json({ token: this.createSession(u.id), profile: this.loadProfile(u.id) });
  }

  private guest(): Response {
    const id = randomId(16);
    let name = "";
    for (let i = 0; i < 20; i++) {
      name = "Gast" + (1000 + Math.floor(Math.random() * 9000));
      if (!this.userByName(name)) break;
    }
    const now = Date.now();
    const p = newProfile(id, name, true, now);
    this.sql.exec(
      "INSERT INTO users (id, name, pw, salt, guest, created, last_seen, profile) VALUES (?, ?, NULL, NULL, 1, ?, ?, ?)",
      id,
      name,
      now,
      now,
      JSON.stringify(p),
    );
    return json({ token: this.createSession(id), profile: p });
  }

  private leaderboard(mode: RankedMode): LeaderboardEntry[] {
    const rows = this.sql.exec<{ profile: string }>("SELECT profile FROM users WHERE guest = 0").toArray();
    const now = Date.now();
    const list: LeaderboardEntry[] = [];
    for (const r of rows) {
      const p = normalizeProfile(JSON.parse(r.profile) as Profile, now);
      const rk = p.ranked[mode];
      if (!isPlaced(rk)) continue;
      list.push({ name: p.name, mmr: rk.mmr, rank: rankFor(rk.mmr).name, wins: rk.wins, games: rk.games, title: p.loadout.title });
    }
    list.sort((a, b) => b.mmr - a.mmr);
    return list.slice(0, 100);
  }

  // ---------- WebSocket ----------

  private openSocket(request: Request, url: URL): Response {
    if (request.headers.get("upgrade") !== "websocket") return new Response("WebSocket erwartet", { status: 426 });
    const userId = this.userIdForToken(url.searchParams.get("token"));
    if (!userId) return new Response("Nicht angemeldet", { status: 401 });
    const pair = new WebSocketPair();
    const [client, server] = [pair[0], pair[1]];
    server.accept();
    let set = this.sockets.get(userId);
    if (!set) {
      set = new Set();
      this.sockets.set(userId, set);
    }
    set.add(server);
    server.addEventListener("message", (ev) => {
      try {
        this.onMessage(userId, JSON.parse(String(ev.data)) as HubClientMsg);
      } catch (e) {
        this.send(server, { t: "error", text: String(e) });
      }
    });
    const close = () => {
      set!.delete(server);
      if (set!.size === 0) {
        this.sockets.delete(userId);
        this.onOffline(userId);
      }
    };
    server.addEventListener("close", close);
    server.addEventListener("error", close);

    const profile = this.loadProfile(userId)!;
    this.send(server, { t: "hello", profile });
    this.send(server, { t: "friends", list: this.friendList(userId) });
    this.send(server, { t: "party", party: this.partyInfo(userId) });
    const q = this.queue.find((e) => e.members.includes(userId));
    this.send(server, { t: "queue", queue: q ? { mode: q.mode, ranked: q.ranked, since: q.since } : null });
    const act = this.active.get(userId);
    if (act) this.send(server, { t: "match", matchId: act.matchId, ticket: act.ticket });
    this.notifyFriends(userId);
    this.ensureTimer();
    return new Response(null, { status: 101, webSocket: client });
  }

  private send(ws: WebSocket, msg: HubServerMsg): void {
    try {
      ws.send(JSON.stringify(msg));
    } catch {
      // Verbindung ist weg
    }
  }

  private sendTo(userId: string, msg: HubServerMsg): void {
    for (const ws of this.sockets.get(userId) ?? []) this.send(ws, msg);
  }

  private isOnline(userId: string): boolean {
    return this.sockets.has(userId);
  }

  private onOffline(userId: string): void {
    this.queue = this.queue.filter((e) => {
      if (!e.members.includes(userId)) return true;
      for (const m of e.members) if (m !== userId) this.sendTo(m, { t: "queue", queue: null });
      return false;
    });
    this.leaveParty(userId);
    this.leaveLobby(userId);
    this.notifyFriends(userId);
  }

  private onMessage(userId: string, msg: HubClientMsg): void {
    switch (msg.t) {
      case "ping":
        this.sendTo(userId, { t: "pong" });
        break;
      case "queue":
        this.joinQueue(userId, msg.mode === "2v2" ? "2v2" : "1v1", !!msg.ranked);
        break;
      case "unqueue":
        this.leaveQueue(userId);
        break;
      case "lobby.create":
        this.createLobby(userId, msg.mode === "2v2" ? "2v2" : "1v1", msg.botLevel);
        break;
      case "lobby.join":
        this.joinLobby(userId, String(msg.code).toUpperCase().trim());
        break;
      case "lobby.team": {
        const lobby = this.lobbies.get(this.lobbyOf.get(userId) ?? "");
        const m = lobby?.members.find((x) => x.id === userId);
        if (lobby && m) {
          const size = lobby.mode === "2v2" ? 2 : 1;
          const team = msg.team === 1 ? 1 : 0;
          if (lobby.members.filter((x) => x.team === team && x.id !== userId).length >= size) {
            this.sendTo(userId, { t: "error", text: "Dieses Team ist voll." });
          } else m.team = team;
          this.broadcastLobby(lobby);
        }
        break;
      }
      case "lobby.settings": {
        const lobby = this.lobbies.get(this.lobbyOf.get(userId) ?? "");
        if (lobby && lobby.host === userId) {
          lobby.mode = msg.mode === "2v2" ? "2v2" : "1v1";
          lobby.botLevel = msg.botLevel;
          this.broadcastLobby(lobby);
        }
        break;
      }
      case "lobby.start":
        this.startLobby(userId);
        break;
      case "lobby.leave":
        this.leaveLobby(userId);
        break;
      case "party.invite":
        this.inviteParty(userId, String(msg.name));
        break;
      case "party.accept":
        this.acceptParty(userId, String(msg.from));
        break;
      case "party.leave":
        this.leaveParty(userId);
        break;
      case "friend.add":
        this.addFriend(userId, String(msg.name));
        break;
      case "friend.accept":
        this.acceptFriend(userId, String(msg.name));
        break;
      case "friend.remove":
        this.removeFriend(userId, String(msg.name));
        break;
    }
  }

  // ---------- Freunde ----------

  private nameOf(userId: string): string {
    return this.sql.exec<{ name: string }>("SELECT name FROM users WHERE id = ?", userId).toArray()[0]?.name ?? "?";
  }

  private friendList(userId: string): FriendInfo[] {
    const rows = this.sql
      .exec<{ a: string; b: string; status: string }>("SELECT a, b, status FROM friends WHERE a = ? OR b = ?", userId, userId)
      .toArray();
    const out: FriendInfo[] = [];
    for (const r of rows) {
      const other = r.a === userId ? r.b : r.a;
      const p = this.loadProfile(other);
      if (!p) continue;
      const status: FriendInfo["status"] = r.status === "ok" ? "freund" : r.a === userId ? "gesendet" : "anfrage";
      out.push({ ...this.publicOf(p), online: this.isOnline(other), status, inMatch: this.active.has(other) });
    }
    out.sort((a, b) => Number(b.online) - Number(a.online) || a.name.localeCompare(b.name));
    return out;
  }

  private notifyFriends(userId: string): void {
    const rows = this.sql.exec<{ a: string; b: string }>("SELECT a, b FROM friends WHERE a = ? OR b = ?", userId, userId).toArray();
    for (const r of rows) {
      const other = r.a === userId ? r.b : r.a;
      if (this.isOnline(other)) this.sendTo(other, { t: "friends", list: this.friendList(other) });
    }
  }

  private addFriend(userId: string, name: string): void {
    const me = this.loadProfile(userId)!;
    if (me.guest) return this.sendTo(userId, { t: "error", text: "Freunde gibt es nur mit Konto (nicht als Gast)." });
    const u = this.userByName(name);
    if (!u || u.guest) return this.sendTo(userId, { t: "error", text: `Spieler „${name}“ nicht gefunden.` });
    if (u.id === userId) return;
    const back = this.sql.exec<{ status: string }>("SELECT status FROM friends WHERE a = ? AND b = ?", u.id, userId).toArray()[0];
    if (back) {
      // Gegenseitige Anfrage: direkt befreundet
      this.sql.exec("UPDATE friends SET status = 'ok' WHERE a = ? AND b = ?", u.id, userId);
    } else {
      this.sql.exec("INSERT OR IGNORE INTO friends (a, b, status) VALUES (?, ?, 'pending')", userId, u.id);
      this.sendTo(u.id, { t: "info", text: `${me.name} möchte mit dir befreundet sein.` });
    }
    this.sendTo(userId, { t: "friends", list: this.friendList(userId) });
    this.sendTo(u.id, { t: "friends", list: this.friendList(u.id) });
  }

  private acceptFriend(userId: string, name: string): void {
    const u = this.userByName(name);
    if (!u) return;
    this.sql.exec("UPDATE friends SET status = 'ok' WHERE a = ? AND b = ?", u.id, userId);
    this.sendTo(userId, { t: "friends", list: this.friendList(userId) });
    this.sendTo(u.id, { t: "friends", list: this.friendList(u.id) });
  }

  private removeFriend(userId: string, name: string): void {
    const u = this.userByName(name);
    if (!u) return;
    this.sql.exec("DELETE FROM friends WHERE (a = ? AND b = ?) OR (a = ? AND b = ?)", userId, u.id, u.id, userId);
    this.sendTo(userId, { t: "friends", list: this.friendList(userId) });
    this.sendTo(u.id, { t: "friends", list: this.friendList(u.id) });
  }

  private areFriends(a: string, b: string): boolean {
    return (
      this.sql
        .exec("SELECT 1 FROM friends WHERE status = 'ok' AND ((a = ? AND b = ?) OR (a = ? AND b = ?))", a, b, b, a)
        .toArray().length > 0
    );
  }

  // ---------- Party ----------

  private partyInfo(userId: string): { leader: string; members: PublicPlayer[] } | null {
    const party = this.parties.get(userId);
    if (!party) return null;
    return {
      leader: this.nameOf(party.leader),
      members: party.members.map((m) => this.publicOf(this.loadProfile(m)!)),
    };
  }

  private broadcastParty(party: Party): void {
    for (const m of party.members) this.sendTo(m, { t: "party", party: this.partyInfo(m) });
  }

  private inviteParty(userId: string, name: string): void {
    const u = this.userByName(name);
    if (!u || !this.isOnline(u.id)) return this.sendTo(userId, { t: "error", text: `${name} ist nicht online.` });
    if (!this.areFriends(userId, u.id)) return this.sendTo(userId, { t: "error", text: "Nur Freunde können eingeladen werden." });
    const party = this.parties.get(userId);
    if (party && party.members.length >= 2) return this.sendTo(userId, { t: "error", text: "Die Party ist voll (max. 2)." });
    let set = this.invites.get(u.id);
    if (!set) {
      set = new Set();
      this.invites.set(u.id, set);
    }
    set.add(userId);
    this.sendTo(u.id, { t: "invite", from: this.nameOf(userId) });
    this.sendTo(userId, { t: "info", text: `Einladung an ${name} gesendet.` });
  }

  private acceptParty(userId: string, fromName: string): void {
    const from = this.userByName(fromName);
    if (!from || !this.invites.get(userId)?.has(from.id)) return;
    this.invites.get(userId)!.delete(from.id);
    this.leaveParty(userId);
    this.leaveQueue(userId);
    let party = this.parties.get(from.id);
    if (!party) {
      party = { leader: from.id, members: [from.id] };
      this.parties.set(from.id, party);
    }
    if (party.members.length >= 2) return this.sendTo(userId, { t: "error", text: "Die Party ist schon voll." });
    party.members.push(userId);
    this.parties.set(userId, party);
    this.leaveQueue(from.id);
    this.broadcastParty(party);
  }

  private leaveParty(userId: string): void {
    const party = this.parties.get(userId);
    if (!party) return;
    this.leaveQueue(userId);
    party.members = party.members.filter((m) => m !== userId);
    this.parties.delete(userId);
    this.sendTo(userId, { t: "party", party: null });
    if (party.members.length <= 1) {
      for (const m of party.members) {
        this.parties.delete(m);
        this.sendTo(m, { t: "party", party: null });
      }
    } else {
      if (party.leader === userId) party.leader = party.members[0];
      this.broadcastParty(party);
    }
  }

  // ---------- Warteschlange ----------

  private joinQueue(userId: string, mode: RankedMode, ranked: boolean): void {
    if (this.active.has(userId)) return this.sendTo(userId, { t: "error", text: "Du bist noch in einem Spiel." });
    const party = this.parties.get(userId);
    if (party && party.leader !== userId) return this.sendTo(userId, { t: "error", text: "Nur der Party-Leiter startet die Suche." });
    const members = party ? [...party.members] : [userId];
    if (mode === "1v1" && members.length > 1) return this.sendTo(userId, { t: "error", text: "1v1 geht nur allein. Verlasse dazu die Party." });
    const profiles = members.map((m) => this.loadProfile(m)!);
    if (ranked && profiles.some((p) => p.guest)) {
      return this.sendTo(userId, { t: "error", text: "Ranked gibt es nur mit Konto. Als Gast spielst du ungewertet." });
    }
    for (const m of members) this.leaveQueue(m);
    const mmr = profiles.reduce((s, p) => s + p.ranked[mode].mmr, 0) / profiles.length;
    const entry: QueueEntry = { id: randomId(8), members, mode, ranked, since: Date.now(), mmr };
    this.queue.push(entry);
    const info: QueueInfo = { mode, ranked, since: entry.since };
    for (const m of members) this.sendTo(m, { t: "queue", queue: info });
    this.ensureTimer();
    this.matchmake();
  }

  private leaveQueue(userId: string): void {
    const e = this.queue.find((x) => x.members.includes(userId));
    if (!e) return;
    this.queue = this.queue.filter((x) => x !== e);
    for (const m of e.members) this.sendTo(m, { t: "queue", queue: null });
  }

  private ensureTimer(): void {
    if (this.timer) return;
    this.timer = setInterval(() => {
      this.matchmake();
      // Hängengebliebene Spiele (ohne Ergebnis) nach 10 Minuten vergessen
      for (const [u, a] of this.active) if (Date.now() - a.since > 600_000) this.active.delete(u);
      if (this.queue.length === 0 && this.sockets.size === 0 && this.timer) {
        clearInterval(this.timer);
        this.timer = null;
      }
    }, 1000);
  }

  private matchmake(): void {
    const now = Date.now();
    for (const mode of ["1v1", "2v2"] as RankedMode[]) {
      for (const ranked of [true, false]) {
        const size = mode === "2v2" ? 2 : 1;
        let pool = this.queue.filter((e) => e.mode === mode && e.ranked === ranked).sort((a, b) => a.since - b.since);
        // Zwei Teams aus Parties bilden
        while (pool.length) {
          const first = pool[0];
          const window = (w: QueueEntry) => (ranked ? 100 + ((now - w.since) / 1000) * 15 : Infinity);
          const fits = (e: QueueEntry) => Math.abs(e.mmr - first.mmr) <= Math.max(window(first), window(e));
          const others = pool.slice(1).filter(fits);
          const teams = this.formTeams([first, ...others], size);
          if (teams) {
            this.startMatch(mode, ranked, teams, null);
            const used = new Set([...teams[0], ...teams[1]].map((e) => e.id));
            this.queue = this.queue.filter((e) => !used.has(e.id));
            pool = pool.filter((e) => !used.has(e.id));
            continue;
          }
          // Ungewertet: nach einer Weile mit Bots auffüllen
          if (!ranked && now - first.since >= BOT_FILL_AFTER) {
            const t0: QueueEntry[] = [first];
            let filled = first.members.length;
            for (const o of others) {
              if (filled + o.members.length <= size) {
                t0.push(o);
                filled += o.members.length;
              }
            }
            const level: BotLevel = first.mmr > 1400 ? "profi" : first.mmr > 1150 ? "schwer" : first.mmr < 850 ? "einfach" : "mittel";
            this.startMatch(mode, ranked, [t0, []], level);
            const used = new Set(t0.map((e) => e.id));
            this.queue = this.queue.filter((e) => !used.has(e.id));
            pool = pool.filter((e) => !used.has(e.id));
            continue;
          }
          pool = pool.slice(1);
        }
      }
    }
  }

  /** Teilt Einträge (Parties) in zwei volle Teams auf, oder null. */
  private formTeams(entries: QueueEntry[], size: number): [QueueEntry[], QueueEntry[]] | null {
    const a: QueueEntry[] = [];
    const b: QueueEntry[] = [];
    let na = 0;
    let nb = 0;
    for (const e of entries) {
      const n = e.members.length;
      if (na + n <= size && (na <= nb || nb + n > size)) {
        a.push(e);
        na += n;
      } else if (nb + n <= size) {
        b.push(e);
        nb += n;
      }
      if (na === size && nb === size) return [a, b];
    }
    return null;
  }

  private startMatch(mode: RankedMode, ranked: boolean, teams: [QueueEntry[], QueueEntry[]], botLevel: BotLevel | null): void {
    const size = mode === "2v2" ? 2 : 1;
    const players: Array<{ userId: string | null; team: 0 | 1; bot: BotLevel | null }> = [];
    teams.forEach((entries, t) => {
      for (const e of entries) for (const m of e.members) players.push({ userId: m, team: t as 0 | 1, bot: null });
    });
    for (const t of [0, 1] as const) {
      while (players.filter((p) => p.team === t).length < size) players.push({ userId: null, team: t, bot: botLevel ?? "mittel" });
    }
    void this.launch(mode, ranked, false, players);
  }

  private async launch(
    mode: RankedMode,
    ranked: boolean,
    privateMatch: boolean,
    players: Array<{ userId: string | null; team: 0 | 1; bot: BotLevel | null }>,
  ): Promise<void> {
    const matchId = randomId(16);
    const roster: Array<RosterEntry & { userId: string | null; ticket: string | null }> = [];
    const botNames = ["Rakete", "Turbo", "Funkel", "Kolben", "Zündi", "Bolzen"];
    let bi = Math.floor(Math.random() * botNames.length);
    // Team 0 zuerst, damit die Autoreihenfolge zur Simulation passt
    players.sort((x, y) => x.team - y.team);
    for (const p of players) {
      if (p.userId) {
        const prof = this.loadProfile(p.userId)!;
        roster.push({ name: prof.name, team: p.team, loadout: prof.loadout, title: prof.loadout.title, bot: null, userId: p.userId, ticket: randomId(24) });
      } else {
        const name = `${botNames[bi++ % botNames.length]} (Bot)`;
        roster.push({
          name,
          team: p.team,
          loadout: { ...this.randomBotLoadout() },
          title: "title.neuling",
          bot: p.bot,
          userId: null,
          ticket: null,
        });
      }
    }
    const stub = this.env.MATCH.get(this.env.MATCH.idFromName(matchId));
    const res = await stub.fetch("https://match/init", {
      method: "POST",
      body: JSON.stringify({ matchId, mode, ranked, privateMatch, roster }),
    });
    if (!res.ok) {
      for (const r of roster) if (r.userId) this.sendTo(r.userId, { t: "error", text: "Spiel konnte nicht gestartet werden." });
      return;
    }
    for (const r of roster) {
      if (!r.userId || !r.ticket) continue;
      this.active.set(r.userId, { matchId, ticket: r.ticket, since: Date.now() });
      this.sendTo(r.userId, { t: "queue", queue: null });
      this.sendTo(r.userId, { t: "match", matchId, ticket: r.ticket });
      this.notifyFriends(r.userId);
    }
  }

  private randomBotLoadout() {
    const pick = (cat: string, fallback: string) => {
      const items = Object.values(ITEM_BY_ID).filter((i) => i.cat === cat && (i.rarity === "gewoehnlich" || i.rarity === "selten"));
      return items.length ? items[Math.floor(Math.random() * items.length)].id : fallback;
    };
    return {
      body: pick("body", "body.funke"),
      wrap: pick("wrap", "wrap.werk"),
      tires: pick("tires", "tires.standard"),
      trail: pick("trail", "trail.feuer"),
      explosion: "explosion.standard",
      title: "title.neuling",
      banner: "banner.nacht",
      frame: "frame.schlicht",
    };
  }

  // ---------- Private Spiele ----------

  private lobbyInfo(l: Lobby): LobbyInfo {
    return {
      code: l.code,
      host: this.nameOf(l.host),
      mode: l.mode,
      botLevel: l.botLevel,
      members: l.members.map((m) => ({ name: this.nameOf(m.id), team: m.team })),
    };
  }

  private broadcastLobby(l: Lobby): void {
    const info = this.lobbyInfo(l);
    for (const m of l.members) this.sendTo(m.id, { t: "lobby", lobby: info });
  }

  private createLobby(userId: string, mode: RankedMode, botLevel: BotLevel | null): void {
    this.leaveLobby(userId);
    this.leaveQueue(userId);
    let code = randomCode();
    while (this.lobbies.has(code)) code = randomCode();
    const l: Lobby = { code, host: userId, mode, botLevel, members: [{ id: userId, team: 0 }] };
    this.lobbies.set(code, l);
    this.lobbyOf.set(userId, code);
    this.broadcastLobby(l);
  }

  private joinLobby(userId: string, code: string): void {
    const l = this.lobbies.get(code);
    if (!l) return this.sendTo(userId, { t: "error", text: `Kein Spiel mit Code ${code} gefunden.` });
    if (l.members.some((m) => m.id === userId)) return this.broadcastLobby(l);
    const size = l.mode === "2v2" ? 2 : 1;
    if (l.members.length >= size * 2) return this.sendTo(userId, { t: "error", text: "Das Spiel ist voll." });
    this.leaveLobby(userId);
    this.leaveQueue(userId);
    const t0 = l.members.filter((m) => m.team === 0).length;
    const t1 = l.members.filter((m) => m.team === 1).length;
    l.members.push({ id: userId, team: t1 < t0 || t0 >= size ? 1 : 0 });
    this.lobbyOf.set(userId, code);
    this.broadcastLobby(l);
  }

  private leaveLobby(userId: string): void {
    const code = this.lobbyOf.get(userId);
    if (!code) return;
    this.lobbyOf.delete(userId);
    const l = this.lobbies.get(code);
    this.sendTo(userId, { t: "lobby", lobby: null });
    if (!l) return;
    l.members = l.members.filter((m) => m.id !== userId);
    if (l.members.length === 0) {
      this.lobbies.delete(code);
      return;
    }
    if (l.host === userId) l.host = l.members[0].id;
    this.broadcastLobby(l);
  }

  private startLobby(userId: string): void {
    const l = this.lobbies.get(this.lobbyOf.get(userId) ?? "");
    if (!l || l.host !== userId) return;
    const size = l.mode === "2v2" ? 2 : 1;
    // Teams ggf. ausgleichen
    for (const t of [0, 1] as const) {
      const over = l.members.filter((m) => m.team === t);
      while (over.length > size) over.pop()!.team = t === 0 ? 1 : 0;
    }
    const players: Array<{ userId: string | null; team: 0 | 1; bot: BotLevel | null }> = l.members.map((m) => ({
      userId: m.id,
      team: m.team,
      bot: null,
    }));
    for (const t of [0, 1] as const) {
      const n = players.filter((p) => p.team === t).length;
      if (n < size) {
        if (!l.botLevel) return this.sendTo(userId, { t: "error", text: "Teams sind nicht voll. Wähle eine Bot-Stufe zum Auffüllen." });
        for (let i = n; i < size; i++) players.push({ userId: null, team: t, bot: l.botLevel });
      }
    }
    for (const m of l.members) {
      this.lobbyOf.delete(m.id);
      this.sendTo(m.id, { t: "lobby", lobby: null });
    }
    this.lobbies.delete(l.code);
    void this.launch(l.mode, false, true, players);
  }

  // ---------- Spielergebnis ----------

  private onMatchResult(r: MatchResultBody): void {
    const humans = r.players.filter((p) => p.userId);
    const profiles = new Map<string, Profile>();
    for (const p of humans) {
      const prof = this.loadProfile(p.userId!);
      if (prof) profiles.set(p.userId!, prof);
    }
    const teamMmr = (team: 0 | 1) => {
      const ps = humans.filter((p) => p.team === team).map((p) => profiles.get(p.userId!)?.ranked[r.mode].mmr ?? 1000);
      return ps.length ? ps.reduce((s, v) => s + v, 0) / ps.length : 1000;
    };
    const mmr: [number, number] = [teamMmr(0), teamMmr(1)];
    r.players.forEach((p, idx) => {
      if (!p.userId) return;
      const prof = profiles.get(p.userId);
      this.active.delete(p.userId);
      if (!prof) return;
      if (r.privateMatch) {
        // Private Spiele zählen nicht für Belohnungen
        this.sendTo(p.userId, { t: "profile", profile: prof });
        this.notifyFriends(p.userId);
        return;
      }
      const won = r.winner === p.team;
      const opponentsBots = r.players.filter((o) => o.team !== p.team).every((o) => o.bot);
      const reward = applyMatchResult(prof, {
        won,
        stats: p.stats,
        mvp: idx === r.mvp,
        vsBots: opponentsBots,
        ranked: r.ranked ? { mode: r.mode, ownMmr: mmr[p.team], oppMmr: mmr[p.team === 0 ? 1 : 0] } : undefined,
      });
      this.saveProfile(prof);
      this.sendTo(p.userId, { t: "result", reward, profile: prof });
      this.notifyFriends(p.userId);
    });
  }
}
