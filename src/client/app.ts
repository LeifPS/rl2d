// Einstieg: Menüs, Profil, Shop, Garage, Online-Anbindung und das laufende Spiel.

import "./ui.css";
import { BOT_LEVELS, BOT_LEVEL_NAMES, type BotLevel } from "../sim/bot";
import { DEFAULT_TUNING } from "../sim/tuning";
import { NO_INPUT, dropBallNearCar, type GameMode, type Input } from "../sim/world";
import {
  CATEGORIES,
  CATEGORY_NAMES,
  ITEMS,
  ITEM_BY_ID,
  PIN_GLYPHS,
  RARITY_NAMES,
  type Category,
  type Item,
  type Loadout,
} from "../shared/cosmetics";
import { BOX_ODDS, BOX_PRICE, CURRENCY, ITEM_PRICE, rollRarity, type ShopOffer } from "../shared/economy";
import type { MatchReward, Profile, RankedMode } from "../shared/profile";
import type { FriendInfo, HubServerMsg, LeaderboardEntry, LobbyInfo, PartyInfo, QueueInfo } from "../shared/protocol";
import { QUICK_CHAT, validName } from "../shared/protocol";
import { PLACEMENT_GAMES, isPlaced, rankFor } from "../shared/ranks";
import { pickBackend, type Backend } from "./backend";
import { CAR_STYLES, CAR_STYLE_NAMES } from "./cars";
import { Keyboard } from "./input";
import { bannerAttrs, carShowcase, frameAttrs, itemPreview } from "./previews";
import { Renderer } from "./render";
import { LocalSession, OnlineSession, type GameSession } from "./session";
import { Tutorial } from "./tutorial";
import { TuningPanel, loadTuning } from "./tuning-ui";

// ---------- kleine DOM-Helfer ----------

type Child = Node | string | number | null | undefined | false;

function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: Record<string, unknown> | null = null,
  ...children: Child[]
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  if (props) {
    for (const [k, v] of Object.entries(props)) {
      if (v === undefined || v === null || v === false) continue;
      if (k === "class") el.className = String(v);
      else if (k.startsWith("on") && typeof v === "function") el.addEventListener(k.slice(2), v as EventListener);
      else if (k === "style") el.setAttribute("style", String(v));
      else if (k in el) (el as unknown as Record<string, unknown>)[k] = v;
      else el.setAttribute(k, String(v));
    }
  }
  for (const c of children) {
    if (c === null || c === undefined || c === false) continue;
    el.append(c instanceof Node ? c : String(c));
  }
  return el;
}

function fmtTime(ms: number): string {
  const s = Math.floor(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

function rarityClass(item: Item): string {
  return `rar-${item.rarity}`;
}

function titleEl(id: string): HTMLElement {
  const it = ITEM_BY_ID[id];
  if (!it) return h("span");
  return h("span", { class: `ptitle txt-${it.rarity}` }, it.name);
}

function avatarEl(name: string, frame: string): HTMLElement {
  const fa = frameAttrs(frame);
  return h("div", { ...fa, class: `avatar ${fa.class}` }, name.slice(0, 1).toUpperCase());
}

function playerCard(name: string, title: string, banner: string, frame: string): HTMLElement {
  return h(
    "div",
    (() => {
      const ba = bannerAttrs(banner);
      return { ...ba, class: `player-card ${ba.class}` };
    })(),
    avatarEl(name, frame),
    h("div", null, h("div", { class: "pname" }, name), titleEl(title)),
  );
}

// ---------- App ----------

type Screen =
  | "laden"
  | "anmelden"
  | "menue"
  | "spielen"
  | "garage"
  | "shop"
  | "boxen"
  | "profil"
  | "bestenliste"
  | "freunde"
  | "einstellungen"
  | "lobby"
  | "spiel";

class App {
  private ui = document.getElementById("ui") as HTMLDivElement;
  private canvas = document.getElementById("game") as HTMLCanvasElement;
  private renderer = new Renderer(this.canvas);
  private keyboard = new Keyboard(window);
  private tuning = loadTuning();
  private panel = new TuningPanel(this.tuning);
  private backend!: Backend;
  private screen: Screen = "laden";
  private session: GameSession;
  private hubOnline = false;
  private friends: FriendInfo[] = [];
  private party: PartyInfo | null = null;
  private queue: QueueInfo | null = null;
  private lobby: LobbyInfo | null = null;
  private invites: string[] = [];
  private toasts: HTMLDivElement;
  private paused = false;
  private showHelp = true;
  private lastReward: MatchReward | null = null;
  private endInfo: { winner: 0 | 1 | -1; mvp: number } | null = null;
  private pinMode = false;
  private tutorial: Tutorial | null = null;
  private garageCat: Category = "body";
  private boardMode: RankedMode = "1v1";
  private playOpts = { mode: "1v1" as RankedMode, ranked: false, botMode: "1v1" as RankedMode, botLevel: "mittel" as BotLevel };
  private lastFrame = performance.now();
  private fps = 60;
  private queueTimer: ReturnType<typeof setInterval> | null = null;
  private lastSessionArgs: { kind: "bots" | "frei" | "tutorial"; mode: GameMode; level: BotLevel } | null = null;

  constructor() {
    this.toasts = h("div", { class: "toast-wrap" });
    this.session = this.makeKulisse();
    this.renderer.resize();
    window.addEventListener("resize", () => this.renderer.resize());
    window.addEventListener("pointerdown", (e) => {
      if ((e.target as HTMLElement).tagName !== "INPUT") window.focus();
    });
    requestAnimationFrame((t) => this.frame(t));
    this.render();
    void this.boot();
  }

  private get profile(): Profile | null {
    return this.backend?.profile ?? null;
  }

  private async boot(): Promise<void> {
    this.backend = await pickBackend();
    const ok = await this.backend.restore();
    if (ok) this.afterLogin();
    else this.go("anmelden");
  }

  private afterLogin(): void {
    this.backend.connect(
      (m) => this.onHub(m),
      (c) => {
        this.hubOnline = c;
        if (this.screen !== "spiel") this.render();
      },
    );
    this.go("menue");
  }

  private go(s: Screen): void {
    this.screen = s;
    this.render();
  }

  toast(text: string, err = false): void {
    const t = h("div", { class: "toast" + (err ? " err" : "") }, text);
    this.toasts.append(t);
    setTimeout(() => t.remove(), 3500);
  }

  private async run<T>(fn: () => Promise<T>): Promise<T | undefined> {
    try {
      return await fn();
    } catch (e) {
      this.toast(e instanceof Error ? e.message : String(e), true);
      return undefined;
    }
  }

  // ---------- Hub-Nachrichten ----------

  private onHub(m: HubServerMsg): void {
    switch (m.t) {
      case "friends":
        this.friends = m.list;
        break;
      case "party":
        this.party = m.party;
        break;
      case "invite":
        if (!this.invites.includes(m.from)) this.invites.push(m.from);
        this.toast(`${m.from} lädt dich in die Party ein.`);
        break;
      case "queue":
        this.queue = m.queue;
        break;
      case "lobby":
        this.lobby = m.lobby;
        if (m.lobby && this.screen !== "spiel") this.screen = "lobby";
        if (!m.lobby && this.screen === "lobby") this.screen = "spielen";
        break;
      case "match":
        this.startOnline(m.matchId, m.ticket);
        return;
      case "result":
        this.lastReward = m.reward;
        break;
      case "info":
        this.toast(m.text);
        break;
      case "error":
        this.toast(m.text, true);
        break;
      default:
        break;
    }
    if (this.screen !== "spiel" || m.t === "result") this.render();
  }

  // ---------- Spiele starten ----------

  private me(): { name: string; title: string; loadout: Loadout } {
    const p = this.profile;
    return { name: p?.name ?? "Spieler", title: p?.loadout.title ?? "title.neuling", loadout: p?.loadout ?? ({} as Loadout) };
  }

  private makeKulisse(): GameSession {
    const s = new LocalSession("kulisse", "1v1", "profi", this.me(), { ...DEFAULT_TUNING });
    s.onEnd = () => {
      setTimeout(() => {
        if (this.session === s) this.session = this.makeKulisse();
      }, 3000);
    };
    return s;
  }

  private startLocal(kind: "bots" | "frei" | "tutorial", mode: GameMode, level: BotLevel): void {
    this.session.destroy();
    this.lastSessionArgs = { kind, mode, level };
    const s = new LocalSession(kind, mode, level, this.me(), this.tuning);
    this.session = s;
    this.tutorial = kind === "tutorial" ? new Tutorial(s.world) : null;
    this.endInfo = null;
    this.lastReward = null;
    this.paused = false;
    s.onEnd = (winner, mvp) => {
      this.endInfo = { winner, mvp };
      if (kind === "bots") {
        const car = s.world.cars[0];
        void this.backend.botMatch(winner === car.team, car.stats, mvp === 0).then((r) => {
          this.lastReward = r;
          this.render();
        });
      }
      this.render();
    };
    this.go("spiel");
  }

  private startOnline(matchId: string, ticket: string): void {
    this.session.destroy();
    this.lastSessionArgs = null;
    const s = new OnlineSession(this.backend.matchUrl(matchId, ticket));
    this.session = s;
    this.tutorial = null;
    this.endInfo = null;
    this.lastReward = null;
    this.paused = false;
    this.queue = null;
    s.onReady = () => this.render();
    s.onEnd = (winner, mvp) => {
      this.endInfo = { winner, mvp };
      this.render();
    };
    this.go("spiel");
  }

  private leaveGame(): void {
    this.session.destroy();
    this.session = this.makeKulisse();
    this.tutorial = null;
    this.endInfo = null;
    this.paused = false;
    this.panel.hide();
    this.go("menue");
  }

  // ---------- Hauptschleife ----------

  private frame(now: number): void {
    const elapsed = Math.min(0.1, (now - this.lastFrame) / 1000);
    this.lastFrame = now;
    this.fps = this.fps * 0.95 + (1 / Math.max(elapsed, 1e-3)) * 0.05;
    const inGame = this.screen === "spiel";
    const kb = this.keyboard;

    let input: Input = NO_INPUT;
    if (inGame) {
      if (kb.takePressed("Escape")) {
        if (this.pinMode) this.pinMode = false;
        else this.paused = !this.paused;
        this.render();
      }
      const local = this.session.kind !== "online";
      if (local && kb.takePressed("KeyP")) this.panel.toggle();
      if (kb.takePressed("KeyH")) this.showHelp = !this.showHelp;
      if (kb.takePressed("KeyZ")) this.renderer.toggleZoom();
      if ((this.session.kind === "frei" || this.session.kind === "tutorial") && kb.takePressed("KeyB") && !this.session.world.ballParked) {
        dropBallNearCar(this.session.world);
      }
      if (local && this.session.kind !== "tutorial" && kb.takePressed("KeyR") && this.lastSessionArgs) {
        const a = this.lastSessionArgs;
        this.startLocal(a.kind, a.mode, a.level);
      }
      if (kb.takePressed("KeyQ")) {
        this.pinMode = !this.pinMode;
        this.render();
      }
      for (let d = 1; d <= 9; d++) {
        if (kb.takePressed("Digit" + d)) this.chatKey(d);
      }
      if (!this.paused || this.session.kind === "online") input = this.paused ? NO_INPUT : kb.read();
    }
    kb.clearPressed();

    const s = this.session;
    if (!(this.paused && s.kind !== "online")) {
      s.update(elapsed, input, (ev) => this.renderer.handleEvents(ev, s.world));
    }
    if (this.tutorial && s instanceof LocalSession) {
      if (this.tutorial.update(s.world, elapsed)) this.renderTutorialBox();
      if (this.tutorial.done && !this.tutorial.rewarded) {
        this.tutorial.rewarded = true;
        void this.run(() => this.backend.action({ type: "tutorialDone" })).then(() => this.toast("Tutorial geschafft! +100 Funken"));
      }
    }
    const rs = s.renderState();
    if (inGame) rs.labels = s.players.map((p, i) => (i === s.local ? "" : p.name + (p.connected ? "" : " (getrennt)")));
    this.renderer.draw(s.world, rs, this.paused && s.kind !== "online" ? 0 : elapsed, {
      fps: this.fps,
      showHelp: inGame && this.showHelp,
      paused: false,
      modeLabel: this.modeLabel(),
      hideHud: !inGame,
    });
    if (inGame) this.updateChatFeed();
    requestAnimationFrame((t) => this.frame(t));
  }

  private modeLabel(): string {
    const s = this.session;
    if (s.kind === "frei") return "Freies Spiel";
    if (s.kind === "tutorial") return "Tutorial";
    if (s.kind === "online") return `${s.ranked ? "Ranked" : "Online"} ${s.world.config.mode}`;
    if (s.kind === "bots") return `${s.world.config.mode} gegen Bots · ${BOT_LEVEL_NAMES[this.lastSessionArgs?.level ?? "mittel"]}`;
    return "";
  }

  private chatKey(d: number): void {
    const s = this.session;
    if (this.pinMode) {
      const pins = this.ownedPins();
      const pin = pins[d - 1];
      if (pin) s.sendChat(pin);
      this.pinMode = false;
      this.render();
    } else if (d <= QUICK_CHAT.length) {
      s.sendChat(QUICK_CHAT[d - 1]);
    }
  }

  private ownedPins(): string[] {
    return ITEMS.filter((i) => i.cat === "pin" && this.profile?.inventory.includes(i.id)).map((i) => i.id);
  }

  private chatFeedEl: HTMLDivElement | null = null;
  private chatShown = -1;

  private updateChatFeed(): void {
    const s = this.session;
    if (!this.chatFeedEl) return;
    const now = performance.now();
    const visible = s.chat.filter((c) => now - c.time < 6000).slice(-5);
    const key = visible.length * 100000 + (visible[visible.length - 1]?.time ?? 0);
    if (key === this.chatShown) return;
    this.chatShown = key;
    this.chatFeedEl.replaceChildren(
      ...visible.map((c) => {
        const p = s.players[c.from];
        const text = c.text.startsWith("pin.") ? PIN_GLYPHS[c.text] ?? "" : c.text;
        return h(
          "div",
          { class: "line" },
          h("b", { style: `color:${p?.team === 1 ? "#6fb6ff" : "#ffb347"}` }, (p?.name ?? "?") + ": "),
          h("span", { style: c.text.startsWith("pin.") ? "font-size:22px" : "" }, text),
        );
      }),
    );
  }

  private tutorialBoxEl: HTMLDivElement | null = null;

  private renderTutorialBox(): void {
    if (!this.tutorialBoxEl || !this.tutorial) return;
    const st = this.tutorial.current();
    this.tutorialBoxEl.replaceChildren(
      h("div", null, `${this.tutorial.index + 1}/${this.tutorial.count}  ${st.text}`),
      h("small", null, st.hint),
    );
  }

  // ---------- Bildschirme ----------

  render(): void {
    const root = this.ui;
    root.replaceChildren();
    this.chatFeedEl = null;
    this.tutorialBoxEl = null;
    let el: HTMLElement;
    switch (this.screen) {
      case "laden":
        el = h("div", { class: "overlay-center" }, h("div", { class: "dialog" }, h("h2", null, "Lädt …")));
        break;
      case "anmelden":
        el = this.screenLogin();
        break;
      case "menue":
        el = this.screenMenu();
        break;
      case "spielen":
        el = this.screenPlay();
        break;
      case "garage":
        el = this.screenGarage();
        break;
      case "shop":
        el = this.screenShop();
        break;
      case "boxen":
        el = this.screenBoxes();
        break;
      case "profil":
        el = this.screenProfile();
        break;
      case "bestenliste":
        el = this.screenBoard();
        break;
      case "freunde":
        el = this.screenFriends();
        break;
      case "einstellungen":
        el = this.screenSettings();
        break;
      case "lobby":
        el = this.screenLobby();
        break;
      case "spiel":
        el = this.screenGame();
        break;
    }
    root.append(el);
    if (this.queue && this.screen !== "spiel") root.append(this.queuePill());
    root.append(this.toasts);
  }

  private header(title: string, back: Screen = "menue"): HTMLElement {
    const p = this.profile;
    return h(
      "div",
      { class: "topbar" },
      h("button", { class: "back", onclick: () => this.go(back) }, "← Zurück"),
      h("h1", { style: "margin:0;font-size:26px" }, title),
      h("div", { class: "spacer" }),
      p ? this.currencyEl() : null,
      p ? playerCard(p.name, p.loadout.title, p.loadout.banner, p.loadout.frame) : null,
    );
  }

  private currencyEl(): HTMLElement {
    return h("div", { class: "currency" }, h("span", { class: "spark" }, "✦"), `${this.profile?.currency ?? 0} ${CURRENCY}`);
  }

  private queuePill(): HTMLElement {
    const q = this.queue!;
    const time = h("span", null, fmtTime(Date.now() - q.since));
    if (this.queueTimer) clearInterval(this.queueTimer);
    this.queueTimer = setInterval(() => {
      if (!time.isConnected || !this.queue) {
        clearInterval(this.queueTimer!);
        this.queueTimer = null;
        return;
      }
      time.textContent = fmtTime(Date.now() - this.queue.since);
    }, 500);
    return h(
      "div",
      { class: "queue-pill" },
      h("span", null, `Suche ${q.ranked ? "Ranked " : ""}${q.mode} … `),
      time,
      h("button", { class: "btn ghost", onclick: () => this.backend.sendHub({ t: "unqueue" }) }, "Abbrechen"),
    );
  }

  private screenLogin(): HTMLElement {
    const online = this.backend?.online;
    const name = h("input", { placeholder: "Name", maxLength: 16, autocomplete: "username" });
    const pw = h("input", { placeholder: "Passwort", type: "password", autocomplete: "current-password" });
    const err = h("div", { class: "error" });
    const doIt = async (kind: "login" | "register") => {
      err.textContent = "";
      const n = name.value.trim();
      const e = kind === "register" ? validName(n) : null;
      if (e) return void (err.textContent = e);
      try {
        if (kind === "login") await this.backend.login(n, pw.value);
        else await this.backend.register(n, pw.value);
        this.afterLogin();
      } catch (ex) {
        err.textContent = ex instanceof Error ? ex.message : String(ex);
      }
    };
    return h(
      "div",
      { class: "overlay-center" },
      h(
        "div",
        { class: "dialog", style: "width:380px" },
        h("div", { class: "title-main" }, "rl", h("span", null, "2d")),
        h("div", { class: "subtitle" }, "2D-Autofußball"),
        online
          ? h(
              "div",
              { style: "display:flex;flex-direction:column;gap:10px;margin-top:10px" },
              name,
              pw,
              err,
              h(
                "div",
                { class: "row" },
                h("button", { class: "btn", onclick: () => doIt("login") }, "Anmelden"),
                h("button", { class: "btn orange", onclick: () => doIt("register") }, "Registrieren"),
              ),
              h("div", { class: "muted", style: "margin-top:6px" }, "oder"),
            )
          : h("p", { class: "muted" }, "Kein Server erreichbar: Du spielst offline. Fortschritt wird nur in diesem Browser gespeichert."),
        h(
          "button",
          {
            class: "btn ghost",
            onclick: async () => {
              await this.run(() => this.backend.guest());
              if (this.profile) this.afterLogin();
            },
          },
          online ? "Als Gast spielen" : "Offline spielen",
        ),
      ),
    );
  }

  private screenMenu(): HTMLElement {
    const p = this.profile!;
    const online = this.backend.online;
    const left = h(
      "div",
      { class: "menu-col" },
      h("div", { class: "title-main" }, "rl", h("span", null, "2d")),
      h("div", { class: "subtitle", style: "margin-bottom:12px" }, online ? (this.hubOnline ? "● Online" : "○ Verbinde …") : "Offline-Modus"),
      h("button", { class: "menu-btn primary", onclick: () => this.go("spielen") }, "Spielen"),
      h("button", { class: "menu-btn", onclick: () => this.go("garage") }, "Garage", h("small", null, "Auto und Profil gestalten")),
      h("button", { class: "menu-btn", onclick: () => this.go("shop") }, "Shop", h("small", null, "Tagesangebote")),
      h(
        "button",
        { class: "menu-btn", onclick: () => this.go("boxen") },
        `Boxen${p.boxes ? ` (${p.boxes})` : ""}`,
        h("small", null, "Zufällige Kosmetik"),
      ),
      h("button", { class: "menu-btn", onclick: () => this.go("profil") }, "Profil & Rang"),
      online ? h("button", { class: "menu-btn", onclick: () => this.go("bestenliste") }, "Bestenliste") : null,
      online ? h("button", { class: "menu-btn", onclick: () => this.go("freunde") }, `Freunde${this.invites.length ? " •" : ""}`) : null,
      h("button", { class: "menu-btn", onclick: () => this.go("einstellungen") }, "Einstellungen"),
    );
    const top = h(
      "div",
      { class: "topbar" },
      h("div", { class: "spacer" }),
      this.currencyEl(),
      playerCard(p.name, p.loadout.title, p.loadout.banner, p.loadout.frame),
    );
    const partyBox = this.party
      ? h(
          "div",
          { class: "panel", style: "position:absolute;right:22px;bottom:22px;width:260px" },
          h("h3", { style: "margin-top:0" }, "Party"),
          ...this.party.members.map((m) => h("div", { class: "friend" }, avatarEl(m.name, m.frame), m.name, m.name === this.party!.leader ? " ★" : "")),
          h("button", { class: "btn ghost", onclick: () => this.backend.sendHub({ t: "party.leave" }) }, "Party verlassen"),
        )
      : null;
    const tutorialHint =
      !p.tutorialDone
        ? h(
            "div",
            { class: "panel", style: "position:absolute;left:340px;bottom:22px;max-width:320px" },
            h("b", null, "Neu hier? "),
            "Das Tutorial zeigt dir in 2 Minuten alle Tricks. Dafür gibt es 100 Funken.",
            h("div", { style: "margin-top:8px" }, h("button", { class: "btn orange", onclick: () => this.startLocal("tutorial", "freeplay", "mittel") }, "Tutorial starten")),
          )
        : null;
    return h("div", { class: "screen" }, top, left, partyBox, tutorialHint);
  }

  private screenPlay(): HTMLElement {
    const online = this.backend.online && this.hubOnline;
    const o = this.playOpts;
    const seg = <T extends string>(vals: T[], cur: T, names: Record<string, string>, set: (v: T) => void) =>
      h("div", { class: "seg" }, ...vals.map((v) => h("button", { class: v === cur ? "on" : "", onclick: () => (set(v), this.render()) }, names[v] ?? v)));
    const guest = this.profile?.guest;
    const onlineCard = h(
      "div",
      { class: "card" },
      h("h3", null, "Online"),
      h("div", { class: "muted" }, online ? "Gegen echte Spieler. Ungewertet füllen Bots nach 10 Sekunden auf." : "Server nicht erreichbar."),
      seg(["1v1", "2v2"], o.mode, {}, (v) => (o.mode = v)),
      seg(["false", "true"], String(o.ranked) as "false" | "true", { false: "Ungewertet", true: "Ranked" }, (v) => (o.ranked = v === "true")),
      guest && o.ranked ? h("div", { class: "error" }, "Ranked gibt es nur mit Konto.") : null,
      h(
        "button",
        {
          class: "btn orange",
          disabled: !online || !!this.queue || (guest && o.ranked),
          onclick: () => this.backend.sendHub({ t: "queue", mode: o.mode, ranked: o.ranked }),
        },
        this.queue ? "Suche läuft …" : "Spiel suchen",
      ),
    );
    const botCard = h(
      "div",
      { class: "card" },
      h("h3", null, "Gegen Bots"),
      h("div", { class: "muted" }, "Offline gegen den Computer."),
      seg(["1v1", "2v2"], o.botMode, {}, (v) => (o.botMode = v)),
      seg(BOT_LEVELS, o.botLevel, BOT_LEVEL_NAMES, (v) => (o.botLevel = v)),
      h("button", { class: "btn", onclick: () => this.startLocal("bots", o.botMode, o.botLevel) }, "Los geht's"),
    );
    const freeCard = h(
      "div",
      { class: "card" },
      h("h3", null, "Freies Spiel"),
      h("div", { class: "muted" }, "Allein üben. B holt den Ball, P öffnet das Tuning."),
      h("button", { class: "btn", onclick: () => this.startLocal("frei", "freeplay", "mittel") }, "Starten"),
    );
    const tutCard = h(
      "div",
      { class: "card" },
      h("h3", null, "Tutorial"),
      h("div", { class: "muted" }, "Fahren, Springen, Flip, Boost, Wand, Tor."),
      h("button", { class: "btn", onclick: () => this.startLocal("tutorial", "freeplay", "mittel") }, "Starten"),
    );
    const code = h("input", { placeholder: "Code", maxLength: 5, style: "width:110px;text-transform:uppercase" });
    const privCard = h(
      "div",
      { class: "card" },
      h("h3", null, "Privates Spiel"),
      h("div", { class: "muted" }, "Mit Freunden per Code. Zählt nicht für Belohnungen."),
      h(
        "button",
        { class: "btn", disabled: !online, onclick: () => this.backend.sendHub({ t: "lobby.create", mode: "1v1", botLevel: null }) },
        "Spiel erstellen",
      ),
      h(
        "div",
        { class: "row" },
        code,
        h(
          "button",
          { class: "btn ghost", disabled: !online, onclick: () => code.value.trim() && this.backend.sendHub({ t: "lobby.join", code: code.value.trim() }) },
          "Beitreten",
        ),
      ),
    );
    return h(
      "div",
      { class: "screen dim" },
      this.header("Spielen"),
      h("div", { class: "content" }, h("div", { class: "panel", style: "flex:1" }, h("div", { class: "cards" }, onlineCard, botCard, freeCard, tutCard, privCard))),
    );
  }

  private screenLobby(): HTMLElement {
    const l = this.lobby;
    if (!l) return this.screenPlay();
    const me = this.profile!.name;
    const host = l.host === me;
    const team = (t: 0 | 1) =>
      h(
        "div",
        { class: `lobby-team t${t}` },
        h("b", null, t === 0 ? "Orange" : "Blau"),
        ...l.members.filter((m) => m.team === t).map((m) => h("div", null, m.name + (m.name === l.host ? " ★" : ""))),
        h("button", { class: "btn ghost", style: "margin-top:8px", onclick: () => this.backend.sendHub({ t: "lobby.team", team: t }) }, "Hierher wechseln"),
      );
    const settings = host
      ? h(
          "div",
          { class: "row" },
          h(
            "div",
            { class: "seg" },
            ...(["1v1", "2v2"] as RankedMode[]).map((m) =>
              h("button", { class: l.mode === m ? "on" : "", onclick: () => this.backend.sendHub({ t: "lobby.settings", mode: m, botLevel: l.botLevel }) }, m),
            ),
          ),
          h(
            "div",
            { class: "seg" },
            h("button", { class: !l.botLevel ? "on" : "", onclick: () => this.backend.sendHub({ t: "lobby.settings", mode: l.mode, botLevel: null }) }, "Keine Bots"),
            ...BOT_LEVELS.map((b) =>
              h("button", { class: l.botLevel === b ? "on" : "", onclick: () => this.backend.sendHub({ t: "lobby.settings", mode: l.mode, botLevel: b }) }, BOT_LEVEL_NAMES[b]),
            ),
          ),
        )
      : h("div", { class: "muted" }, `${l.mode} · ${l.botLevel ? "Bots: " + BOT_LEVEL_NAMES[l.botLevel] : "ohne Bots"}`);
    return h(
      "div",
      { class: "screen dim" },
      this.header("Privates Spiel", "spielen"),
      h(
        "div",
        { class: "content" },
        h(
          "div",
          { class: "panel", style: "flex:1;max-width:720px" },
          h("div", { class: "muted" }, "Code für deine Freunde:"),
          h("div", { class: "code" }, l.code),
          h("h3", null, "Einstellungen"),
          settings,
          h("h3", null, "Teams"),
          h("div", { class: "lobby-teams" }, team(0), team(1)),
          h(
            "div",
            { class: "row", style: "margin-top:16px" },
            host ? h("button", { class: "btn orange", onclick: () => this.backend.sendHub({ t: "lobby.start" }) }, "Spiel starten") : h("div", { class: "muted" }, "Warte auf den Gastgeber …"),
            h("button", { class: "btn ghost", onclick: () => this.backend.sendHub({ t: "lobby.leave" }) }, "Verlassen"),
          ),
        ),
      ),
    );
  }

  private async equip(id: string): Promise<void> {
    const r = await this.run(() => this.backend.action({ type: "equip", id }));
    if (r && !r.ok) this.toast(r.error ?? "Fehler", true);
    this.render();
  }

  private itemCard(item: Item, opts: { owned: boolean; equipped?: boolean; price?: number; onclick?: () => void }): HTMLElement {
    return h(
      "div",
      {
        class: `item ${rarityClass(item)} ${opts.owned || opts.price !== undefined ? "" : "locked"} ${opts.equipped ? "equipped" : ""}`,
        onclick: opts.onclick,
        title: `${item.name} · ${RARITY_NAMES[item.rarity]}`,
      },
      itemPreview(item.id, this.profile!.loadout),
      h("div", { class: "iname" }, item.name),
      h("div", { class: `irar txt-${item.rarity}` }, RARITY_NAMES[item.rarity]),
      opts.price !== undefined ? h("div", { class: "price" }, opts.owned ? "Im Besitz" : `✦ ${opts.price}`) : null,
    );
  }

  private screenGarage(): HTMLElement {
    const p = this.profile!;
    const cat = this.garageCat;
    const owned = new Set(p.inventory);
    const items = ITEMS.filter((i) => i.cat === cat);
    const ownedCount = items.filter((i) => owned.has(i.id)).length;
    const grid = h(
      "div",
      { class: "items" },
      ...items
        .sort((a, b) => Number(owned.has(b.id)) - Number(owned.has(a.id)))
        .map((it) =>
          this.itemCard(it, {
            owned: owned.has(it.id),
            equipped: cat !== "pin" && p.loadout[cat as keyof Loadout] === it.id,
            onclick: owned.has(it.id) && cat !== "pin" ? () => void this.equip(it.id) : undefined,
          }),
        ),
    );
    const tabs = h(
      "div",
      { class: "tabs" },
      ...CATEGORIES.map((c) => h("button", { class: c === cat ? "on" : "", onclick: () => ((this.garageCat = c), this.render()) }, CATEGORY_NAMES[c])),
    );
    const left = h(
      "div",
      { class: "panel", style: "width:420px;flex:none" },
      carShowcase(() => this.profile!.loadout, 0),
      h("div", { style: "margin-top:12px" }, playerCard(p.name, p.loadout.title, p.loadout.banner, p.loadout.frame)),
      h("p", { class: "muted" }, "Die Hitbox ist bei allen Karosserien gleich. Im Spiel trägst du die Farbe deines Teams."),
    );
    return h(
      "div",
      { class: "screen dim" },
      this.header("Garage"),
      h(
        "div",
        { class: "content" },
        left,
        h("div", { class: "panel", style: "flex:1" }, tabs, h("div", { class: "muted", style: "margin-bottom:8px" }, `${ownedCount} von ${items.length} gesammelt`), grid),
      ),
    );
  }

  private shopOffer: ShopOffer | null = null;

  private screenShop(): HTMLElement {
    const p = this.profile!;
    const body = h("div", { class: "panel", style: "flex:1" }, h("div", { class: "muted" }, "Lädt …"));
    const fill = (offer: ShopOffer) => {
      const owned = new Set(p.inventory);
      const buy = async (type: "buyItem" | "buyBundle", id: string) => {
        const r = await this.run(() => this.backend.action({ type, id }));
        if (r && !r.ok) this.toast(r.error ?? "Fehler", true);
        else if (r) this.toast("Gekauft! Ausrüsten kannst du in der Garage.");
        this.render();
      };
      const b = offer.bundle;
      body.replaceChildren(
        h("h2", null, "Tagesangebot"),
        h("div", { class: "muted", style: "margin-bottom:10px" }, "Wechselt jeden Tag um Mitternacht (UTC)."),
        h(
          "div",
          { class: "items" },
          ...offer.items.map((o) => {
            const it = ITEM_BY_ID[o.id];
            return this.itemCard(it, { owned: owned.has(o.id), price: o.price, onclick: owned.has(o.id) ? undefined : () => void buy("buyItem", o.id) });
          }),
        ),
        h("h3", null, "Paket"),
        h(
          "div",
          { class: "card", style: "max-width:520px" },
          h("h3", null, b.name),
          h("div", { class: "items" }, ...b.items.map((id) => this.itemCard(ITEM_BY_ID[id], { owned: owned.has(id) }))),
          h(
            "div",
            { class: "row" },
            h("b", { style: "color:#ffd23f" }, `✦ ${b.price}`),
            h("span", { class: "muted" }, "statt " + b.items.reduce((s, id) => s + ITEM_PRICE[ITEM_BY_ID[id].rarity], 0)),
            h("button", { class: "btn orange", disabled: b.items.every((id) => owned.has(id)), onclick: () => void buy("buyBundle", b.id) }, "Paket kaufen"),
          ),
        ),
        h("h3", null, "Boxen"),
        h(
          "div",
          { class: "row" },
          h(
            "button",
            {
              class: "btn",
              onclick: async () => {
                const r = await this.run(() => this.backend.action({ type: "buyBox" }));
                if (r && !r.ok) this.toast(r.error ?? "Fehler", true);
                else if (r) this.toast("Box gekauft!");
                this.render();
              },
            },
            `Box kaufen (✦ ${BOX_PRICE})`,
          ),
          h("button", { class: "btn ghost", onclick: () => this.go("boxen") }, "Zu den Boxen"),
        ),
      );
    };
    if (this.shopOffer) fill(this.shopOffer);
    void this.backend.shop().then((o) => {
      const fresh = !this.shopOffer || this.shopOffer.day !== o.day;
      this.shopOffer = o;
      if (fresh && body.isConnected) fill(o);
    });
    return h("div", { class: "screen dim" }, this.header("Shop"), h("div", { class: "content" }, body));
  }

  private screenBoxes(): HTMLElement {
    const p = this.profile!;
    const stage = h("div", { class: "box-stage" });
    const result = h("div", { style: "min-height:40px;font-weight:800;font-size:18px;margin-top:10px" });
    let opening = false;
    const open = async () => {
      if (opening) return;
      opening = true;
      const r = await this.run(() => this.backend.action({ type: "openBox" }));
      if (!r || !r.ok || !r.item) {
        if (r && !r.ok) this.toast(r.error ?? "Fehler", true);
        opening = false;
        return;
      }
      // Walze mit zufälligen Teilen (nach Box-Quoten gemischt), das Gewonnene landet genau unter der Markierung
      const filler = () => {
        const rar = rollRarity(Math.random());
        const pool = ITEMS.filter((i) => !i.starter && i.rarity === rar);
        return pool[Math.floor(Math.random() * pool.length)] ?? ITEMS[ITEMS.length - 1];
      };
      const reel = h("div", { class: "box-reel" });
      const N = 40;
      const target = N - 5;
      const cards: HTMLElement[] = [];
      for (let i = 0; i < N; i++) {
        const card = this.itemCard(i === target ? r.item : filler(), { owned: true });
        cards.push(card);
        reel.append(card);
      }
      stage.replaceChildren(reel, h("div", { class: "box-marker" }));
      result.textContent = "";
      // Position aus dem echten Layout messen statt schätzen
      const tc = cards[target];
      const jitter = (Math.random() - 0.5) * tc.offsetWidth * 0.6;
      const endX = -(tc.offsetLeft + tc.offsetWidth / 2) + stage.clientWidth / 2 + jitter;
      reel.animate([{ transform: "translateX(0)" }, { transform: `translateX(${endX}px)` }], {
        duration: 4200,
        easing: "cubic-bezier(0.1, 0.7, 0.1, 1)",
        fill: "forwards",
      }).onfinish = () => {
        const it = r.item!;
        result.replaceChildren(
          h("span", { class: `txt-${it.rarity}` }, `${RARITY_NAMES[it.rarity]}: ${it.name}`),
          ` (${CATEGORY_NAMES[it.cat]})`,
          r.duplicate ? h("span", { class: "muted" }, ` – schon im Besitz, +${r.refund} Funken`) : "",
        );
        opening = false;
        this.refreshBoxCount(count);
      };
    };
    const count = h("b", null, String(p.boxes));
    const odds = h(
      "table",
      { class: "stats", style: "max-width:360px" },
      ...Object.entries(BOX_ODDS).map(([rar, v]) =>
        h("tr", null, h("td", { class: `txt-${rar}` }, RARITY_NAMES[rar as keyof typeof RARITY_NAMES]), h("td", { class: "num" }, `${(v * 100).toLocaleString("de-DE")} %`)),
      ),
    );
    return h(
      "div",
      { class: "screen dim" },
      this.header("Boxen"),
      h(
        "div",
        { class: "content" },
        h(
          "div",
          { class: "panel", style: "flex:1" },
          h("div", { class: "row" }, "Deine Boxen: ", count),
          h("div", { style: "margin:12px 0" }, stage, result),
          h(
            "div",
            { class: "row" },
            h("button", { class: "btn orange", onclick: () => void open() }, "Box öffnen"),
            h(
              "button",
              {
                class: "btn ghost",
                onclick: async () => {
                  const r = await this.run(() => this.backend.action({ type: "buyBox" }));
                  if (r && !r.ok) this.toast(r.error ?? "Fehler", true);
                  this.refreshBoxCount(count);
                },
              },
              `Box kaufen (✦ ${BOX_PRICE})`,
            ),
          ),
          h("h3", null, "Chancen"),
          odds,
          h("p", { class: "muted" }, "Alle 8 Spiele gibt es eine Box gratis. Doppelte Teile werden in Funken umgewandelt."),
        ),
      ),
    );
  }

  private refreshBoxCount(el: HTMLElement): void {
    el.textContent = String(this.profile?.boxes ?? 0);
    const cur = this.ui.querySelector(".currency");
    cur?.replaceWith(this.currencyEl());
  }

  private screenProfile(): HTMLElement {
    const p = this.profile!;
    const rankBox = (mode: RankedMode) => {
      const r = p.ranked[mode];
      const placed = isPlaced(r);
      const info = rankFor(r.mmr);
      return h(
        "div",
        { class: "card" },
        h("h3", null, `Ranked ${mode}`),
        placed
          ? h("div", null, h("span", { class: "rank-badge", style: `color:${info.color}` }, info.name), h("span", { class: "muted" }, `  ${r.mmr} MMR`))
          : h("div", null, h("b", null, "Platzierung"), h("span", { class: "muted" }, `  ${r.games}/${PLACEMENT_GAMES} Spiele`)),
        placed && info.next ? h("div", { class: "muted" }, `Noch ${info.next - r.mmr} MMR bis zum nächsten Rang`) : null,
        h("div", { class: "muted" }, `Saison ${r.season} · ${r.wins} Siege aus ${r.games} Spielen`),
      );
    };
    const st = p.stats;
    const name = h("input", { value: p.name, maxLength: 16 });
    const pw = h("input", { type: "password", placeholder: "Passwort (min. 6)" });
    const guestBox = p.guest && this.backend.online
      ? h(
          "div",
          { class: "card" },
          h("h3", null, "Konto erstellen"),
          h("div", { class: "muted" }, "Als Gast geht dein Fortschritt verloren, wenn du den Browser wechselst. Mit Konto behältst du alles und kannst Ranked spielen und Freunde hinzufügen."),
          name,
          pw,
          h(
            "button",
            {
              class: "btn orange",
              onclick: async () => {
                await this.run(() => this.backend.register(name.value.trim(), pw.value));
                this.render();
              },
            },
            "Konto erstellen",
          ),
        )
      : h(
          "div",
          { class: "card" },
          h("h3", null, "Name ändern"),
          name,
          h(
            "button",
            {
              class: "btn",
              onclick: async () => {
                const e = validName(name.value.trim());
                if (e) return this.toast(e, true);
                await this.run(() => this.backend.rename(name.value.trim()));
                this.render();
              },
            },
            "Speichern",
          ),
        );
    return h(
      "div",
      { class: "screen dim" },
      this.header("Profil & Rang"),
      h(
        "div",
        { class: "content" },
        h(
          "div",
          { class: "panel", style: "flex:1" },
          h("div", { class: "cards" }, rankBox("1v1"), rankBox("2v2"), guestBox),
          h("h3", null, "Statistik"),
          h(
            "table",
            { class: "stats", style: "max-width:420px" },
            ...(
              [
                ["Spiele", st.games],
                ["Siege", st.wins],
                ["Tore", st.goals],
                ["Schüsse", st.shots],
                ["Paraden", st.saves],
                ["MVP", st.mvps],
                ["Sammlung", `${p.inventory.length} / ${ITEMS.length}`],
              ] as Array<[string, string | number]>
            ).map(([k, v]) => h("tr", null, h("td", null, k), h("td", { class: "num" }, String(v)))),
          ),
        ),
      ),
    );
  }

  private screenBoard(): HTMLElement {
    const body = h("div", null, h("div", { class: "muted" }, "Lädt …"));
    const mode = this.boardMode;
    void this.backend.leaderboard(mode).then((list: LeaderboardEntry[]) => {
      body.replaceChildren(
        list.length
          ? h(
              "table",
              { class: "stats" },
              h("tr", null, h("th", null, "#"), h("th", null, "Name"), h("th", null, "Rang"), h("th", { class: "num" }, "MMR"), h("th", { class: "num" }, "Siege")),
              ...list.map((e, i) =>
                h(
                  "tr",
                  { class: e.name === this.profile?.name ? "me" : "" },
                  h("td", null, String(i + 1)),
                  h("td", null, e.name, " ", titleEl(e.title)),
                  h("td", { style: `color:${rankFor(e.mmr).color};font-weight:800` }, e.rank),
                  h("td", { class: "num" }, String(e.mmr)),
                  h("td", { class: "num" }, `${e.wins}/${e.games}`),
                ),
              ),
            )
          : h("div", { class: "muted" }, "Noch niemand platziert. Spiele 5 Ranked-Spiele, um hier zu erscheinen."),
      );
    });
    return h(
      "div",
      { class: "screen dim" },
      this.header("Bestenliste"),
      h(
        "div",
        { class: "content" },
        h(
          "div",
          { class: "panel", style: "flex:1;max-width:760px" },
          h(
            "div",
            { class: "tabs" },
            ...(["1v1", "2v2"] as RankedMode[]).map((m) => h("button", { class: m === mode ? "on" : "", onclick: () => ((this.boardMode = m), this.render()) }, `Ranked ${m}`)),
          ),
          body,
        ),
      ),
    );
  }

  private screenFriends(): HTMLElement {
    const add = h("input", { placeholder: "Name des Freundes", maxLength: 16 });
    const guest = this.profile?.guest;
    const list = this.friends.map((f) =>
      h(
        "div",
        { class: "friend" },
        h("span", { class: "dot" + (f.online ? " on" : "") }),
        avatarEl(f.name, f.frame),
        h("div", { style: "flex:1" }, h("b", null, f.name), " ", titleEl(f.title), h("div", { class: "muted", style: "font-size:12px" }, f.status === "freund" ? (f.inMatch ? "im Spiel" : f.online ? "online" : "offline") : f.status === "anfrage" ? "möchte dein Freund sein" : "Anfrage gesendet")),
        f.status === "anfrage" ? h("button", { class: "btn good", onclick: () => this.backend.sendHub({ t: "friend.accept", name: f.name }) }, "Annehmen") : null,
        f.status === "freund" && f.online ? h("button", { class: "btn", onclick: () => this.backend.sendHub({ t: "party.invite", name: f.name }) }, "In Party einladen") : null,
        h("button", { class: "btn ghost", onclick: () => this.backend.sendHub({ t: "friend.remove", name: f.name }) }, "✕"),
      ),
    );
    const invites = this.invites.map((from) =>
      h(
        "div",
        { class: "friend" },
        h("div", { style: "flex:1" }, `${from} lädt dich in die Party ein.`),
        h(
          "button",
          {
            class: "btn good",
            onclick: () => {
              this.backend.sendHub({ t: "party.accept", from });
              this.invites = this.invites.filter((x) => x !== from);
              this.render();
            },
          },
          "Beitreten",
        ),
        h("button", { class: "btn ghost", onclick: () => ((this.invites = this.invites.filter((x) => x !== from)), this.render()) }, "Ablehnen"),
      ),
    );
    return h(
      "div",
      { class: "screen dim" },
      this.header("Freunde"),
      h(
        "div",
        { class: "content" },
        h(
          "div",
          { class: "panel", style: "flex:1;max-width:760px" },
          guest
            ? h("p", { class: "muted" }, "Freunde gibt es nur mit Konto. Erstelle eins unter Profil.")
            : h(
                "div",
                { class: "row" },
                add,
                h("button", { class: "btn", onclick: () => add.value.trim() && this.backend.sendHub({ t: "friend.add", name: add.value.trim() }) }, "Anfrage senden"),
              ),
          invites.length ? h("h3", null, "Einladungen") : null,
          ...invites,
          h("h3", null, "Freunde"),
          ...(list.length ? list : [h("div", { class: "muted" }, "Noch keine Freunde.")]),
          this.party ? h("h3", null, "Party") : null,
          this.party
            ? h(
                "div",
                { class: "row" },
                this.party.members.map((m) => m.name).join(" & "),
                h("button", { class: "btn ghost", onclick: () => this.backend.sendHub({ t: "party.leave" }) }, "Verlassen"),
              )
            : null,
        ),
      ),
    );
  }

  private screenSettings(): HTMLElement {
    const styleSeg = h(
      "div",
      { class: "seg" },
      ...CAR_STYLES.map((s) =>
        h(
          "button",
          {
            class: this.renderer.carStyle === s ? "on" : "",
            onclick: () => {
              this.renderer.setCarStyle(s);
              this.render();
            },
          },
          CAR_STYLE_NAMES[s],
        ),
      ),
    );
    return h(
      "div",
      { class: "screen dim" },
      this.header("Einstellungen"),
      h(
        "div",
        { class: "content" },
        h(
          "div",
          { class: "panel", style: "flex:1;max-width:760px" },
          h("h3", null, "Grafikstil der Autos"),
          styleSeg,
          h("p", { class: "muted" }, "Kosmetik (Karosserie, Lackierung, Reifen) sieht man im Stil Comic. Neon und Pixel sind Test-Stile."),
          h("h3", null, "Steuerung"),
          h(
            "table",
            { class: "stats" },
            ...(
              [
                ["W A S D / Pfeile", "Fahren, in der Luft drehen und Schwung ändern"],
                ["Leertaste / J", "Springen, zweimal = Flip in WASD-Richtung"],
                ["Shift / K", "Boost"],
                ["1 – 8", "Schnellnachricht"],
                ["Q, dann 1 – 9", "Pin senden"],
                ["Z", "Kamera-Zoom"],
                ["Esc", "Pause / Menü"],
                ["P", "Physik-Tuning (nur offline)"],
              ] as Array<[string, string]>
            ).map(([k, v]) => h("tr", null, h("td", null, h("b", null, k)), h("td", null, v))),
          ),
          h("h3", null, "Konto"),
          h(
            "button",
            {
              class: "btn ghost",
              onclick: async () => {
                await this.backend.logout();
                this.go("anmelden");
              },
            },
            this.profile?.guest ? "Gast-Profil zurücksetzen" : "Abmelden",
          ),
        ),
      ),
    );
  }

  private screenGame(): HTMLElement {
    const s = this.session;
    const wrap = h("div", { style: "position:absolute;inset:0;pointer-events:none" });
    this.chatFeedEl = h("div", { class: "chat-feed" });
    this.chatShown = -1;
    wrap.append(this.chatFeedEl);
    if (this.tutorial) {
      this.tutorialBoxEl = h("div", { class: "tutorial-box" });
      wrap.append(this.tutorialBoxEl);
      this.renderTutorialBox();
    }
    if (s.status) wrap.append(h("div", { class: "queue-pill" }, s.status));
    if (this.pinMode) {
      const pins = this.ownedPins();
      wrap.append(
        h(
          "div",
          { class: "chat-bar", style: "pointer-events:auto" },
          ...pins.map((id, i) => h("button", { onclick: () => this.chatKey(i + 1) }, h("b", null, String(i + 1)), h("span", { style: "font-size:20px" }, PIN_GLYPHS[id]))),
        ),
      );
    }
    if (this.paused && !this.endInfo) {
      wrap.append(
        h(
          "div",
          { class: "overlay-center", style: "pointer-events:auto" },
          h(
            "div",
            { class: "dialog" },
            h("h2", null, s.kind === "online" ? "Menü (das Spiel läuft weiter)" : "Pause"),
            h("button", { class: "btn", onclick: () => ((this.paused = false), this.render()) }, "Weiterspielen"),
            s.kind !== "online" && this.lastSessionArgs && s.kind !== "tutorial"
              ? h("button", { class: "btn ghost", onclick: () => this.startLocal(this.lastSessionArgs!.kind, this.lastSessionArgs!.mode, this.lastSessionArgs!.level) }, "Neu starten")
              : null,
            h("div", { class: "muted" }, "Schnellchat: " + QUICK_CHAT.map((q, i) => `${i + 1} ${q}`).join(" · ")),
            h("button", { class: "btn orange", onclick: () => this.leaveGame() }, s.kind === "online" ? "Spiel verlassen (Bot übernimmt)" : "Zum Hauptmenü"),
          ),
        ),
      );
    }
    if (this.endInfo) wrap.append(this.endScreen());
    return wrap;
  }

  private endScreen(): HTMLElement {
    const s = this.session;
    const w = s.world;
    const { winner, mvp } = this.endInfo!;
    const myTeam = w.cars[s.local]?.team ?? 0;
    const title = winner === -1 ? "Unentschieden" : winner === myTeam ? "Sieg!" : "Niederlage";
    const rows = w.cars.map((c, i) =>
      h(
        "tr",
        { class: `team${c.team} ${i === s.local ? "me" : ""}` },
        h("td", null, s.players[i]?.name ?? "?", i === mvp ? " ★ MVP" : ""),
        h("td", { class: "num" }, String(c.stats.goals)),
        h("td", { class: "num" }, String(c.stats.shots)),
        h("td", { class: "num" }, String(c.stats.saves)),
        h("td", { class: "num" }, String(c.stats.touches)),
      ),
    );
    const r = this.lastReward;
    const rewardEl = r
      ? h(
          "div",
          { class: "card" },
          h("div", null, `+${r.currency} Funken`, r.freeBox ? " · Gratis-Box erhalten!" : ""),
          r.mmrAfter !== undefined
            ? h(
                "div",
                null,
                `MMR ${r.mmrBefore} → ${r.mmrAfter} (${r.mmrAfter - r.mmrBefore! >= 0 ? "+" : ""}${r.mmrAfter - r.mmrBefore!})`,
                r.placement && r.placement.done < r.placement.of ? ` · Platzierung ${r.placement.done}/${r.placement.of}` : ` · ${r.rankAfter}`,
              )
            : null,
        )
      : s.kind === "online" || s.kind === "bots"
        ? h("div", { class: "muted" }, s.kind === "bots" ? "" : "Belohnung wird berechnet …")
        : null;
    return h(
      "div",
      { class: "overlay-center", style: "pointer-events:auto" },
      h(
        "div",
        { class: "dialog", style: "min-width:480px" },
        h("h2", { style: `font-size:40px;color:${winner === -1 ? "#fff" : winner === myTeam ? "#3ddc84" : "#ff7a7a"}` }, title),
        h("div", { class: "muted" }, `${w.score[0]} : ${w.score[1]}`),
        h(
          "table",
          { class: "stats" },
          h("tr", null, h("th", null, "Spieler"), h("th", { class: "num" }, "Tore"), h("th", { class: "num" }, "Schüsse"), h("th", { class: "num" }, "Paraden"), h("th", { class: "num" }, "Ballkontakte")),
          ...rows,
        ),
        rewardEl,
        h(
          "div",
          { class: "row" },
          this.lastSessionArgs && s.kind === "bots"
            ? h("button", { class: "btn orange", onclick: () => this.startLocal(this.lastSessionArgs!.kind, this.lastSessionArgs!.mode, this.lastSessionArgs!.level) }, "Nochmal")
            : null,
          s.kind === "online"
            ? h(
                "button",
                {
                  class: "btn orange",
                  onclick: () => {
                    const mode = w.config.mode === "2v2" ? "2v2" : "1v1";
                    this.leaveGame();
                    this.backend.sendHub({ t: "queue", mode, ranked: s.ranked });
                  },
                },
                "Nächstes Spiel suchen",
              )
            : null,
          h("button", { class: "btn ghost", onclick: () => this.leaveGame() }, "Hauptmenü"),
        ),
      ),
    );
  }
}

new App();
