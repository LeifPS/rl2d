// Laufende Spiele: lokal (Freies Spiel, Tutorial, gegen Bots) und online (mit Vorhersage).

import { botInput, createBot, type BotLevel, type BotState } from "../sim/bot";
import { DEFAULT_TUNING, type Tuning } from "../sim/tuning";
import { DT, NO_INPUT, createWorld, type GameMode, type Input, type SimEvent, step, type World } from "../sim/world";
import { DEFAULT_LOADOUT, type Loadout } from "../shared/cosmetics";
import type { MatchClientMsg, MatchServerMsg, PackedInput, RosterEntry, Snapshot } from "../shared/protocol";
import { packInput, unpackInput } from "../shared/protocol";
import type { Pose, RenderState } from "./render";

export interface PlayerInfo {
  name: string;
  title: string;
  team: 0 | 1;
  bot: boolean;
  connected: boolean;
}

export interface ChatLine {
  from: number;
  text: string;
  time: number;
}

export interface GameSession {
  readonly kind: "frei" | "bots" | "tutorial" | "online" | "kulisse";
  world: World;
  /** Index des eigenen Autos, -1 = keins (Kulisse im Menü) */
  local: number;
  loadouts: Loadout[];
  players: PlayerInfo[];
  ranked: boolean;
  chat: ChatLine[];
  /** Status-Text (z. B. Verbindung) */
  status: string;
  update(elapsed: number, input: Input, onEvents: (e: SimEvent[]) => void): void;
  renderState(): RenderState;
  sendChat(m: string): void;
  destroy(): void;
  /** Wird aufgerufen, wenn das Spiel vorbei ist */
  onEnd?: (winner: 0 | 1 | -1, mvp: number) => void;
}

function pose(o: { x: number; y: number; a: number }): Pose {
  return { x: o.x, y: o.y, a: o.a };
}

function lerpAngle(a: number, b: number, t: number): number {
  let d = b - a;
  while (d > Math.PI) d -= 2 * Math.PI;
  while (d < -Math.PI) d += 2 * Math.PI;
  return a + d * t;
}

function lerpPose(a: Pose | undefined, b: Pose, t: number): Pose {
  if (!a || Math.hypot(b.x - a.x, b.y - a.y) > 5) return b;
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, a: lerpAngle(a.a, b.a, t) };
}

export function mvpIndex(world: World): number {
  const score = (i: number) => {
    const s = world.cars[i].stats;
    return s.goals * 100 + s.saves * 50 + s.shots * 20 + s.touches * 2;
  };
  const cand = world.cars.map((_, i) => i).filter((i) => world.winner === null || world.winner === -1 || world.cars[i].team === world.winner);
  return cand.reduce((b, i) => (score(i) > score(b) ? i : b), cand[0] ?? 0);
}

const BOT_NAMES = ["Rakete", "Turbo", "Funkel", "Kolben", "Zündi", "Bolzen"];

// ---------- Lokale Spiele ----------

export class LocalSession implements GameSession {
  world: World;
  local: number;
  loadouts: Loadout[];
  players: PlayerInfo[];
  ranked = false;
  chat: ChatLine[] = [];
  status = "";
  private bots: Array<BotState | null>;
  private acc = 0;
  private prev: RenderState;
  private ended = false;
  onEnd?: (winner: 0 | 1 | -1, mvp: number) => void;

  constructor(
    readonly kind: "frei" | "bots" | "tutorial" | "kulisse",
    mode: GameMode,
    botLevel: BotLevel,
    me: { name: string; title: string; loadout: Loadout },
    tuning: Tuning,
  ) {
    this.world = createWorld(tuning, { mode, duration: 120 });
    this.local = kind === "kulisse" ? -1 : 0;
    const rand = Math.floor(Math.random() * BOT_NAMES.length);
    this.bots = this.world.cars.map((c, i) => (i === this.local ? null : createBot(botLevel, c.id, 31 + i * 101)));
    this.loadouts = this.world.cars.map((_, i) => (i === this.local ? me.loadout : botLoadout(i)));
    this.players = this.world.cars.map((c, i) => ({
      name: i === this.local ? me.name : `${BOT_NAMES[(rand + i) % BOT_NAMES.length]} (Bot)`,
      title: i === this.local ? me.title : "title.neuling",
      team: c.team,
      bot: i !== this.local,
      connected: true,
    }));
    this.prev = this.snap();
  }

  private snap(): RenderState {
    return { cars: this.world.cars.map(pose), ball: pose(this.world.ball), local: this.local, loadouts: this.loadouts };
  }

  update(elapsed: number, input: Input, onEvents: (e: SimEvent[]) => void): void {
    this.acc += elapsed;
    while (this.acc >= DT) {
      this.prev = this.snap();
      const inputs = this.world.cars.map((_, i) => (i === this.local ? input : botInput(this.world, this.bots[i]!)));
      step(this.world, inputs);
      onEvents(this.world.events);
      this.acc -= DT;
      if (this.world.phase === "ended" && !this.ended) {
        this.ended = true;
        this.onEnd?.((this.world.winner ?? -1) as 0 | 1 | -1, mvpIndex(this.world));
      }
    }
  }

  renderState(): RenderState {
    const cur = this.snap();
    const t = this.acc / DT;
    return {
      cars: cur.cars.map((c, i) => lerpPose(this.prev.cars[i], c, t)),
      ball: lerpPose(this.prev.ball, cur.ball, t),
      local: this.local,
      loadouts: this.loadouts,
    };
  }

  sendChat(m: string): void {
    if (this.local >= 0) this.chat.push({ from: this.local, text: m, time: performance.now() });
  }

  destroy(): void {}
}

function botLoadout(i: number): Loadout {
  const bodies = ["body.funke", "body.keil", "body.brummer", "body.flunder"];
  const wraps = ["wrap.werk", "wrap.streifen", "wrap.karo", "wrap.flammen"];
  const tires = ["tires.standard", "tires.speichen", "tires.gold", "tires.gelaende"];
  return { ...DEFAULT_LOADOUT, body: bodies[i % 4], wrap: wraps[(i + 1) % 4], tires: tires[(i + 2) % 4] };
}

// ---------- Online-Spiel ----------

interface Pending {
  seq: number;
  input: Input;
}

export class OnlineSession implements GameSession {
  readonly kind = "online";
  world: World;
  local = 0;
  loadouts: Loadout[] = [];
  players: PlayerInfo[] = [];
  ranked = false;
  chat: ChatLine[] = [];
  status = "Verbinde …";
  onEnd?: (winner: 0 | 1 | -1, mvp: number) => void;
  /** Wird gerufen, wenn das Spiel bereit ist (Welcome erhalten) */
  onReady?: () => void;

  private ws: WebSocket;
  private seq = 0;
  private pending: Pending[] = [];
  private outbox: PackedInput[] = [];
  private outboxSeq = 0;
  private others: Input[] = [];
  private acc = 0;
  private prev: RenderState | null = null;
  /** Glättung: sichtbarer Versatz nach Korrekturen */
  private offsets: Array<{ x: number; y: number }> = [];
  private ready = false;
  private closed = false;
  private serverEvents: SimEvent[] = [];
  private tuning: Tuning = { ...DEFAULT_TUNING };

  constructor(url: string) {
    this.world = createWorld(this.tuning, { mode: "1v1", duration: 120 });
    this.ws = new WebSocket(url);
    this.ws.onmessage = (ev) => this.onMessage(JSON.parse(String(ev.data)) as MatchServerMsg);
    this.ws.onclose = () => {
      if (!this.closed) this.status = "Verbindung verloren – du wirst von einem Bot vertreten.";
    };
    this.ws.onerror = () => {
      this.status = "Verbindung fehlgeschlagen.";
    };
  }

  private onMessage(m: MatchServerMsg): void {
    if (m.t === "welcome") {
      this.world = createWorld(this.tuning, { mode: m.mode, duration: 120 });
      this.local = m.you;
      this.ranked = m.ranked;
      this.applyRoster(m.roster, m.roster.map(() => true));
      this.others = m.roster.map(() => NO_INPUT);
      this.offsets = m.roster.map(() => ({ x: 0, y: 0 }));
      this.offsets.push({ x: 0, y: 0 }); // Ball
      this.ready = true;
      this.status = "";
      this.onReady?.();
    } else if (m.t === "roster") {
      this.applyRoster(m.roster, m.connected);
    } else if (m.t === "s") {
      this.onSnapshot(m);
    } else if (m.t === "chat") {
      this.chat.push({ from: m.from, text: m.m, time: performance.now() });
    } else if (m.t === "end") {
      this.closed = true;
      this.onEnd?.(m.winner, m.mvp);
    } else if (m.t === "error") {
      this.status = m.text;
    }
  }

  private applyRoster(roster: RosterEntry[], connected: boolean[]): void {
    this.loadouts = roster.map((r) => ({ ...DEFAULT_LOADOUT, ...r.loadout }));
    this.players = roster.map((r, i) => ({ name: r.name, title: r.title, team: r.team, bot: !!r.bot, connected: connected[i] ?? true }));
  }

  private positions(): Array<{ x: number; y: number }> {
    return [...this.world.cars.map((c) => ({ x: c.x, y: c.y })), { x: this.world.ball.x, y: this.world.ball.y }];
  }

  private onSnapshot(s: Snapshot): void {
    if (!this.ready) return;
    const before = this.positions();
    const w = this.world;
    s.cars.forEach((c, i) => {
      if (w.cars[i]) Object.assign(w.cars[i], c);
    });
    Object.assign(w.ball, s.ball);
    w.tick = s.tick;
    w.score = s.score;
    w.phase = s.phase;
    w.phaseTime = s.phaseTime;
    w.clock = s.clock;
    w.overtime = s.overtime;
    w.timeUp = s.timeUp;
    w.winner = s.winner;
    w.lastTouch = s.lastTouch;
    w.lastShotSpeed = s.lastShotSpeed;
    this.others = s.inputs.map(unpackInput);
    for (const e of s.events) this.serverEvents.push(e);
    // Bestätigte Eingaben verwerfen, Rest neu abspielen
    this.pending = this.pending.filter((p) => p.seq > s.ack);
    if (this.pending.length > 90) this.pending = this.pending.slice(-90);
    for (const p of this.pending) {
      step(w, this.inputsWith(p.input));
    }
    // Sprung durch die Korrektur weich ausgleichen (nicht beim Anstoß)
    const after = this.positions();
    for (let i = 0; i < after.length; i++) {
      const dx = before[i].x - after[i].x;
      const dy = before[i].y - after[i].y;
      if (Math.hypot(dx, dy) < 6) {
        this.offsets[i].x += dx;
        this.offsets[i].y += dy;
      } else this.offsets[i] = { x: 0, y: 0 };
    }
    this.prev = null;
  }

  private inputsWith(mine: Input): Input[] {
    return this.world.cars.map((_, i) => (i === this.local ? mine : this.others[i] ?? NO_INPUT));
  }

  update(elapsed: number, input: Input, onEvents: (e: SimEvent[]) => void): void {
    if (this.serverEvents.length) {
      // Ereignisse anderer Spieler und Tore kommen vom Server
      onEvents(this.serverEvents.filter((e) => e.type === "goal" || e.type === "kickoff" || e.type === "overtime" || e.type === "end" || ("car" in e && e.car !== this.world.cars[this.local]?.id) || e.type === "flipReset"));
      this.serverEvents = [];
    }
    if (!this.ready) return;
    this.acc += elapsed;
    // Glättung abbauen
    const k = Math.exp(-elapsed * 10);
    for (const o of this.offsets) {
      o.x *= k;
      o.y *= k;
    }
    while (this.acc >= DT) {
      this.acc -= DT;
      this.prev = this.snapState();
      const seq = this.seq++;
      this.pending.push({ seq, input });
      if (this.outbox.length === 0) this.outboxSeq = seq;
      this.outbox.push(packInput(input));
      step(this.world, this.inputsWith(input));
      // Lokal nur eigene, sofort sichtbare Effekte zeigen
      onEvents(this.world.events.filter((e) => e.type === "jump" || e.type === "flip" || e.type === "turn" || (e.type === "hit" && e.car === this.world.cars[this.local]?.id)));
      if (this.outbox.length >= 2) this.flush();
    }
  }

  private flush(): void {
    if (this.ws.readyState === WebSocket.OPEN && this.outbox.length) {
      const msg: MatchClientMsg = { t: "in", s: this.outboxSeq, i: this.outbox };
      this.ws.send(JSON.stringify(msg));
    }
    this.outbox = [];
  }

  private snapState(): RenderState {
    return {
      cars: this.world.cars.map(pose),
      ball: pose(this.world.ball),
      local: this.local,
      loadouts: this.loadouts,
    };
  }

  renderState(): RenderState {
    const cur = this.snapState();
    const t = this.acc / DT;
    const prev = this.prev ?? cur;
    const off = (i: number, p: Pose): Pose => {
      const o = this.offsets[i];
      return o ? { x: p.x + o.x, y: p.y + o.y, a: p.a } : p;
    };
    return {
      cars: cur.cars.map((c, i) => off(i, lerpPose(prev.cars[i], c, t))),
      ball: off(cur.cars.length, lerpPose(prev.ball, cur.ball, t)),
      local: this.local,
      loadouts: this.loadouts,
    };
  }

  sendChat(m: string): void {
    if (this.ws.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify({ t: "chat", m } satisfies MatchClientMsg));
  }

  destroy(): void {
    this.closed = true;
    try {
      this.ws.send(JSON.stringify({ t: "leave" } satisfies MatchClientMsg));
      this.ws.close();
    } catch {
      // egal
    }
  }
}
