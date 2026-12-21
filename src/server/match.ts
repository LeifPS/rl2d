// Match: ein Durable Object pro Online-Spiel. Rechnet die Simulation autoritativ (120 Hz),
// nimmt Eingaben der Spieler an und schickt 30-mal pro Sekunde den Zustand an alle.
// Wer die Verbindung verliert, wird bis zur Rückkehr von einem Bot vertreten.

import { DurableObject } from "cloudflare:workers";
import { botInput, createBot, type BotState } from "../sim/bot";
import { DEFAULT_TUNING } from "../sim/tuning";
import { DT, NO_INPUT, createWorld, step, type Input, type SimEvent, type World } from "../sim/world";
import type { RankedMode } from "../shared/profile";
import type { MatchClientMsg, MatchServerMsg, PackedInput, RosterEntry, Snapshot } from "../shared/protocol";
import { QUICK_CHAT, packInput, unpackInput } from "../shared/protocol";
import { ITEM_BY_ID, sanitizeLoadout } from "../shared/cosmetics";
import type { Env } from "./worker";

interface Slot extends Omit<RosterEntry, "bot"> {
  userId: string | null;
  ticket: string | null;
  ws: WebSocket | null;
  queue: Array<{ seq: number; input: Input }>;
  lastInput: Input;
  ack: number;
  /** Ersatz-Bot (immer vorhanden, steuert Bots und abwesende Spieler) */
  ai: BotState;
  isBot: boolean;
  lastChat: number;
}

interface InitBody {
  matchId: string;
  mode: RankedMode;
  ranked: boolean;
  privateMatch: boolean;
  roster: Array<RosterEntry & { userId: string | null; ticket: string | null }>;
}

const START_WAIT = 8000; // ms warten, bis alle verbunden sind
const SNAPSHOT_EVERY = 4; // Ticks (120 / 4 = 30 Hz)
const MAX_QUEUE = 8;

export class Match extends DurableObject<Env> {
  private init: InitBody | null = null;
  private world: World | null = null;
  private slots: Slot[] = [];
  private started = false;
  private finished = false;
  private createdAt = 0;
  private timer: ReturnType<typeof setInterval> | null = null;
  private lastTime = 0;
  private acc = 0;
  private pendingEvents: SimEvent[] = [];

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === "/init" && request.method === "POST") {
      if (this.init) return new Response("schon gestartet", { status: 409 });
      this.init = (await request.json()) as InitBody;
      this.createdAt = Date.now();
      this.setup();
      return new Response("ok");
    }
    if (url.pathname.endsWith("/ws")) {
      if (request.headers.get("upgrade") !== "websocket") return new Response("WebSocket erwartet", { status: 426 });
      if (!this.init || this.finished) return new Response("Spiel nicht gefunden oder vorbei", { status: 404 });
      const ticket = url.searchParams.get("ticket");
      const idx = this.slots.findIndex((s) => s.ticket && s.ticket === ticket);
      if (idx < 0) return new Response("Ungültiges Ticket", { status: 403 });
      const pair = new WebSocketPair();
      const [client, server] = [pair[0], pair[1]];
      server.accept();
      this.attach(idx, server);
      return new Response(null, { status: 101, webSocket: client });
    }
    return new Response("Nicht gefunden", { status: 404 });
  }

  private setup(): void {
    const init = this.init!;
    this.world = createWorld({ ...DEFAULT_TUNING }, { mode: init.mode, duration: 120 });
    // Roster ist nach Team sortiert, passend zur Autoreihenfolge in createWorld
    this.slots = init.roster.map((r, i) => ({
      ...r,
      loadout: sanitizeLoadout(r.loadout),
      ws: null,
      queue: [],
      lastInput: NO_INPUT,
      ack: -1,
      ai: createBot(r.bot ?? "mittel", this.world!.cars[i].id, 1000 + i * 77),
      isBot: !!r.bot,
      lastChat: 0,
    }));
    this.lastTime = Date.now();
    this.timer = setInterval(() => this.tick(), 1000 / 60);
  }

  private attach(idx: number, ws: WebSocket): void {
    const slot = this.slots[idx];
    try {
      slot.ws?.close(4000, "Neu verbunden");
    } catch {
      // egal
    }
    slot.ws = ws;
    slot.queue = [];
    ws.addEventListener("message", (ev) => {
      try {
        this.onMessage(idx, ws, JSON.parse(String(ev.data)) as MatchClientMsg);
      } catch {
        // kaputte Nachricht ignorieren
      }
    });
    const close = () => {
      if (slot.ws === ws) {
        slot.ws = null;
        slot.lastInput = NO_INPUT;
        this.broadcastRoster();
      }
    };
    ws.addEventListener("close", close);
    ws.addEventListener("error", close);
    this.send(ws, { t: "welcome", you: idx, mode: this.init!.mode, ranked: this.init!.ranked, roster: this.roster() });
    this.broadcastRoster();
  }

  private roster(): RosterEntry[] {
    return this.slots.map((s) => ({ name: s.name, team: s.team, loadout: s.loadout, title: s.title, bot: s.isBot ? s.ai.level : null }));
  }

  private broadcastRoster(): void {
    const msg: MatchServerMsg = { t: "roster", roster: this.roster(), connected: this.slots.map((s) => s.isBot || !!s.ws) };
    for (const s of this.slots) if (s.ws) this.send(s.ws, msg);
  }

  private onMessage(idx: number, ws: WebSocket, msg: MatchClientMsg): void {
    const slot = this.slots[idx];
    if (slot.ws !== ws) return;
    if (msg.t === "in" && Array.isArray(msg.i)) {
      let seq = Number(msg.s) | 0;
      for (const p of msg.i.slice(0, 16)) {
        if (seq > slot.ack && !slot.queue.some((q) => q.seq === seq)) slot.queue.push({ seq, input: unpackInput(p as PackedInput) });
        seq++;
      }
      // Zu weit voraus: alte Eingaben verwerfen, damit die Verzögerung klein bleibt
      while (slot.queue.length > MAX_QUEUE) {
        const q = slot.queue.shift()!;
        slot.ack = q.seq;
        slot.lastInput = q.input;
      }
    } else if (msg.t === "chat") {
      const now = Date.now();
      if (now - slot.lastChat < 1500) return;
      const m = String(msg.m);
      const ok = QUICK_CHAT.includes(m) || (m.startsWith("pin.") && ITEM_BY_ID[m]?.cat === "pin");
      if (!ok) return;
      slot.lastChat = now;
      const out: MatchServerMsg = { t: "chat", from: idx, m };
      for (const s of this.slots) if (s.ws) this.send(s.ws, out);
    } else if (msg.t === "leave") {
      try {
        ws.close(1000, "Verlassen");
      } catch {
        // egal
      }
    }
  }

  private send(ws: WebSocket, msg: MatchServerMsg): void {
    try {
      ws.send(JSON.stringify(msg));
    } catch {
      // weg
    }
  }

  private tick(): void {
    const world = this.world!;
    const now = Date.now();
    if (!this.started) {
      const allIn = this.slots.every((s) => s.isBot || s.ws);
      if (allIn || now - this.createdAt > START_WAIT) {
        this.started = true;
        this.lastTime = now;
      } else return;
    }
    // Niemand mehr da: Spiel abbrechen (Ergebnis zählt trotzdem)
    if (!this.finished && this.slots.every((s) => s.isBot || !s.ws) && now - this.createdAt > 60_000) {
      world.phase = "ended";
    }
    this.acc += Math.min(0.25, (now - this.lastTime) / 1000);
    this.lastTime = now;
    while (this.acc >= DT) {
      this.acc -= DT;
      const inputs: Input[] = this.slots.map((s) => {
        if (s.isBot || !s.ws) return botInput(world, s.ai);
        const q = s.queue.shift();
        if (q) {
          s.ack = q.seq;
          s.lastInput = q.input;
        }
        return s.lastInput;
      });
      step(world, inputs);
      for (const e of world.events) this.pendingEvents.push(e);
      if (world.tick % SNAPSHOT_EVERY === 0) this.broadcastSnapshot();
      if (world.phase === "ended" && !this.finished) {
        this.finish();
        break;
      }
    }
  }

  private broadcastSnapshot(): void {
    const w = this.world!;
    const inputs: PackedInput[] = this.slots.map((s) => packInput(s.isBot || !s.ws ? NO_INPUT : s.lastInput));
    const base: Omit<Snapshot, "ack"> = {
      t: "s",
      tick: w.tick,
      cars: w.cars,
      inputs,
      ball: w.ball,
      score: w.score,
      phase: w.phase,
      phaseTime: w.phaseTime,
      clock: w.clock,
      overtime: w.overtime,
      timeUp: w.timeUp,
      winner: w.winner,
      lastTouch: w.lastTouch,
      lastShotSpeed: w.lastShotSpeed,
      events: this.pendingEvents,
    };
    // Gleicher Text für alle, nur ack unterscheidet sich: ack wird vorne eingesetzt
    const body = JSON.stringify(base).slice(1);
    for (const s of this.slots) {
      if (!s.ws) continue;
      try {
        s.ws.send(`{"ack":${s.ack},${body}`);
      } catch {
        // weg
      }
    }
    this.pendingEvents = [];
  }

  private finish(): void {
    this.finished = true;
    const w = this.world!;
    this.broadcastSnapshot();
    const score = (i: number) => {
      const st = w.cars[i].stats;
      return st.goals * 100 + st.saves * 50 + st.shots * 20 + st.touches * 2;
    };
    let mvp = 0;
    for (let i = 1; i < w.cars.length; i++) if (score(i) > score(mvp)) mvp = i;
    // MVP kommt aus dem Siegerteam
    if (w.winner === 0 || w.winner === 1) {
      const winners = w.cars.map((_, i) => i).filter((i) => w.cars[i].team === w.winner);
      mvp = winners.reduce((b, i) => (score(i) > score(b) ? i : b), winners[0]);
    }
    const winner = (w.winner ?? -1) as 0 | 1 | -1;
    for (const s of this.slots) if (s.ws) this.send(s.ws, { t: "end", winner, mvp });
    const init = this.init!;
    const hub = this.env.HUB.get(this.env.HUB.idFromName("hub"));
    void hub.fetch("https://hub/internal/result", {
      method: "POST",
      body: JSON.stringify({
        matchId: init.matchId,
        mode: init.mode,
        ranked: init.ranked,
        privateMatch: init.privateMatch,
        winner,
        mvp,
        players: this.slots.map((s, i) => ({ userId: s.userId, team: s.team, bot: s.isBot, stats: w.cars[i].stats })),
      }),
    });
    setTimeout(() => {
      if (this.timer) clearInterval(this.timer);
      this.timer = null;
      for (const s of this.slots) {
        try {
          s.ws?.close(1000, "Spiel vorbei");
        } catch {
          // egal
        }
      }
    }, 3000);
  }
}
