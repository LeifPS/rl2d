// Verbindung zum Server. Ohne Server (Datei geöffnet, Vorschau) läuft alles offline:
// Profil, Boxen und Shop werden dann lokal im Browser gespeichert, Online-Spiele sind aus.

import { dailyShop, dayKey, type ShopOffer } from "../shared/economy";
import {
  applyAction,
  applyMatchResult,
  newProfile,
  normalizeProfile,
  type Action,
  type ActionResult,
  type MatchReward,
  type PlayerMatchStats,
  type Profile,
} from "../shared/profile";
import type { HubClientMsg, HubServerMsg, LeaderboardEntry } from "../shared/protocol";

const TOKEN_KEY = "rl2d.token";
const LOCAL_PROFILE_KEY = "rl2d.localProfile";

function store(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export interface Backend {
  readonly online: boolean;
  profile: Profile | null;
  /** Gespeicherte Anmeldung wiederherstellen */
  restore(): Promise<boolean>;
  guest(): Promise<void>;
  login(name: string, password: string): Promise<void>;
  register(name: string, password: string): Promise<void>;
  logout(): Promise<void>;
  rename(name: string): Promise<void>;
  action(a: Action): Promise<ActionResult>;
  botMatch(won: boolean, stats: PlayerMatchStats, mvp: boolean): Promise<MatchReward | null>;
  shop(): Promise<ShopOffer>;
  leaderboard(mode: "1v1" | "2v2"): Promise<LeaderboardEntry[]>;
  /** Hub-Verbindung (Freunde, Suche, Party). Nur online. */
  connect(onMsg: (m: HubServerMsg) => void, onState: (connected: boolean) => void): void;
  sendHub(m: HubClientMsg): void;
  matchUrl(matchId: string, ticket: string): string;
}

class ApiError extends Error {}

export class RemoteBackend implements Backend {
  readonly online = true;
  profile: Profile | null = null;
  private token: string | null = store()?.getItem(TOKEN_KEY) ?? null;
  private ws: WebSocket | null = null;
  private wantSocket = false;
  private onMsg: (m: HubServerMsg) => void = () => {};
  private onState: (c: boolean) => void = () => {};
  private pingTimer: ReturnType<typeof setInterval> | null = null;

  constructor(private base: string) {}

  private async call<T>(path: string, body?: unknown): Promise<T> {
    const res = await fetch(this.base + path, {
      method: body === undefined ? "GET" : "POST",
      headers: {
        "content-type": "application/json",
        ...(this.token ? { authorization: "Bearer " + this.token } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const data = (await res.json().catch(() => ({}))) as { error?: string } & T;
    if (!res.ok) throw new ApiError(data.error ?? `Fehler ${res.status}`);
    return data;
  }

  private setSession(token: string, profile: Profile): void {
    this.token = token;
    this.profile = profile;
    store()?.setItem(TOKEN_KEY, token);
  }

  async restore(): Promise<boolean> {
    if (!this.token) return false;
    try {
      const { profile } = await this.call<{ profile: Profile }>("/api/me");
      this.profile = profile;
      return true;
    } catch {
      return false;
    }
  }

  async guest(): Promise<void> {
    const r = await this.call<{ token: string; profile: Profile }>("/api/guest", {});
    this.setSession(r.token, r.profile);
  }

  async login(name: string, password: string): Promise<void> {
    const r = await this.call<{ token: string; profile: Profile }>("/api/login", { name, password });
    this.setSession(r.token, r.profile);
  }

  async register(name: string, password: string): Promise<void> {
    // Ist man als Gast angemeldet, wird das Gastkonto übernommen
    const guestToken = this.profile?.guest ? this.token : undefined;
    const r = await this.call<{ token: string; profile: Profile }>("/api/register", { name, password, guestToken });
    this.setSession(r.token, r.profile);
    this.reconnect();
  }

  async logout(): Promise<void> {
    try {
      await this.call("/api/logout", {});
    } catch {
      // egal
    }
    this.token = null;
    this.profile = null;
    store()?.removeItem(TOKEN_KEY);
    this.wantSocket = false;
    this.ws?.close();
  }

  async rename(name: string): Promise<void> {
    const r = await this.call<{ profile: Profile }>("/api/rename", { name });
    this.profile = r.profile;
  }

  async action(a: Action): Promise<ActionResult> {
    const r = await this.call<{ result: ActionResult; profile: Profile }>("/api/action", { action: a });
    this.profile = r.profile;
    return r.result;
  }

  async botMatch(won: boolean, stats: PlayerMatchStats, mvp: boolean): Promise<MatchReward | null> {
    try {
      const r = await this.call<{ reward: MatchReward | null; profile: Profile }>("/api/botmatch", { won, stats, mvp });
      this.profile = r.profile;
      return r.reward;
    } catch {
      return null;
    }
  }

  async shop(): Promise<ShopOffer> {
    return this.call<ShopOffer>("/api/shop");
  }

  async leaderboard(mode: "1v1" | "2v2"): Promise<LeaderboardEntry[]> {
    return this.call<LeaderboardEntry[]>("/api/leaderboard?mode=" + mode);
  }

  connect(onMsg: (m: HubServerMsg) => void, onState: (connected: boolean) => void): void {
    this.onMsg = onMsg;
    this.onState = onState;
    this.wantSocket = true;
    this.reconnect();
  }

  private reconnect(): void {
    if (!this.wantSocket || !this.token) return;
    this.ws?.close();
    const ws = new WebSocket(this.base.replace(/^http/, "ws") + "/api/ws?token=" + encodeURIComponent(this.token));
    this.ws = ws;
    ws.onopen = () => {
      this.onState(true);
      if (this.pingTimer) clearInterval(this.pingTimer);
      this.pingTimer = setInterval(() => this.sendHub({ t: "ping" }), 20000);
    };
    ws.onmessage = (ev) => {
      const m = JSON.parse(String(ev.data)) as HubServerMsg;
      if (m.t === "hello" || m.t === "profile" || m.t === "result") this.profile = m.profile;
      this.onMsg(m);
    };
    ws.onclose = () => {
      if (this.ws !== ws) return;
      this.onState(false);
      if (this.wantSocket) setTimeout(() => this.ws === ws && this.reconnect(), 2000);
    };
  }

  sendHub(m: HubClientMsg): void {
    if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(m));
  }

  matchUrl(matchId: string, ticket: string): string {
    return `${this.base.replace(/^http/, "ws")}/api/match/${matchId}/ws?ticket=${encodeURIComponent(ticket)}`;
  }
}

/** Offline: alles im Browser. */
export class LocalBackend implements Backend {
  readonly online = false;
  profile: Profile | null = null;

  private save(): void {
    if (this.profile) store()?.setItem(LOCAL_PROFILE_KEY, JSON.stringify(this.profile));
  }

  async restore(): Promise<boolean> {
    const raw = store()?.getItem(LOCAL_PROFILE_KEY);
    if (!raw) return false;
    try {
      this.profile = normalizeProfile(JSON.parse(raw) as Profile, Date.now());
      return true;
    } catch {
      return false;
    }
  }

  async guest(): Promise<void> {
    this.profile = newProfile("lokal", "Spieler", true, Date.now());
    this.save();
  }

  async login(): Promise<void> {
    throw new ApiError("Anmelden geht nur mit Server-Verbindung.");
  }

  async register(): Promise<void> {
    throw new ApiError("Registrieren geht nur mit Server-Verbindung.");
  }

  async logout(): Promise<void> {
    this.profile = null;
    store()?.removeItem(LOCAL_PROFILE_KEY);
  }

  async rename(name: string): Promise<void> {
    if (this.profile) {
      this.profile.name = name;
      this.save();
    }
  }

  async action(a: Action): Promise<ActionResult> {
    const r = applyAction(this.profile!, a, Date.now(), Math.random);
    this.save();
    return r;
  }

  async botMatch(won: boolean, stats: PlayerMatchStats, mvp: boolean): Promise<MatchReward | null> {
    const r = applyMatchResult(this.profile!, { won, stats, mvp, vsBots: true });
    this.save();
    return r;
  }

  async shop(): Promise<ShopOffer> {
    return dailyShop(dayKey(Date.now()));
  }

  async leaderboard(): Promise<LeaderboardEntry[]> {
    return [];
  }

  connect(_onMsg: (m: HubServerMsg) => void, onState: (connected: boolean) => void): void {
    onState(false);
  }

  sendHub(): void {}

  matchUrl(): string {
    return "";
  }
}

/** Server erreichbar? Dann online, sonst offline. */
export async function pickBackend(): Promise<Backend> {
  if (location.protocol === "http:" || location.protocol === "https:") {
    try {
      const ctrl = new AbortController();
      const t = setTimeout(() => ctrl.abort(), 2500);
      const res = await fetch(location.origin + "/api/shop", { signal: ctrl.signal });
      clearTimeout(t);
      if (res.ok && (res.headers.get("content-type") ?? "").includes("json")) return new RemoteBackend(location.origin);
    } catch {
      // kein Server
    }
  }
  return new LocalBackend();
}
