import { BOT_LEVELS, BOT_LEVEL_NAMES, botInput, createBot, type BotLevel, type BotState } from "../sim/bot";
import { DT, createWorld, dropBallNearCar, type GameMode, type World, step } from "../sim/world";
import { Keyboard } from "./input";
import { Renderer, type Pose, type RenderState } from "./render";
import { TuningPanel, loadTuning } from "./tuning-ui";

const canvas = document.getElementById("game") as HTMLCanvasElement;
const renderer = new Renderer(canvas);
const keyboard = new Keyboard(window);
const tuning = loadTuning();
const panel = new TuningPanel(tuning);

const MODES: GameMode[] = ["freeplay", "1v1", "2v2"];
const MODE_NAMES: Record<GameMode, string> = { freeplay: "Freies Spiel", "1v1": "1 gegen 1 (Bot)", "2v2": "2 gegen 2 (Bots)" };

let mode: GameMode = "freeplay";
let botLevel: BotLevel = "mittel";
let world: World;
let bots: BotState[] = [];
let showHelp = true;
let paused = false;

function start(): void {
  world = createWorld(tuning, { mode, duration: 120 });
  // Spieler ist immer Auto 0 (Orange); alle anderen Autos steuern Bots
  bots = world.cars.slice(1).map((c) => createBot(botLevel, c.id));
  prev = snapshot();
}

renderer.resize();
// In einer eingebetteten Ansicht braucht die Seite den Fokus, damit Tasten ankommen
window.addEventListener("pointerdown", () => window.focus());
window.addEventListener("resize", () => renderer.resize());

function pose(o: { x: number; y: number; a: number }): Pose {
  return { x: o.x, y: o.y, a: o.a };
}

function snapshot(): RenderState {
  return { cars: world.cars.map(pose), ball: pose(world.ball), local: 0 };
}

function lerpAngle(a: number, b: number, t: number): number {
  let d = b - a;
  while (d > Math.PI) d -= 2 * Math.PI;
  while (d < -Math.PI) d += 2 * Math.PI;
  return a + d * t;
}

function lerpPose(a: Pose, b: Pose, t: number): Pose {
  if (Math.hypot(b.x - a.x, b.y - a.y) > 5) return b; // Sprung (Anstoß, Ball geholt)
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, a: lerpAngle(a.a, b.a, t) };
}

let prev: RenderState;
start();
let acc = 0;
let last = performance.now();
let fps = 60;

function frame(now: number): void {
  const elapsed = Math.min(0.1, (now - last) / 1000);
  last = now;
  fps = fps * 0.95 + (1 / Math.max(elapsed, 1e-3)) * 0.05;

  if (keyboard.takePressed("KeyP")) panel.toggle();
  if (keyboard.takePressed("KeyH")) showHelp = !showHelp;
  if (keyboard.takePressed("KeyZ")) renderer.toggleZoom();
  if (keyboard.takePressed("KeyV")) renderer.nextCarStyle();
  if (keyboard.takePressed("Escape")) paused = !paused;
  if (keyboard.takePressed("KeyM")) {
    mode = MODES[(MODES.indexOf(mode) + 1) % MODES.length];
    start();
  }
  if (keyboard.takePressed("KeyL")) {
    botLevel = BOT_LEVELS[(BOT_LEVELS.indexOf(botLevel) + 1) % BOT_LEVELS.length];
    start();
  }
  if (keyboard.takePressed("KeyR")) start();
  if (keyboard.takePressed("KeyB") && mode === "freeplay") {
    dropBallNearCar(world);
    prev = snapshot();
  }
  keyboard.clearPressed();

  if (!paused) {
    acc += elapsed;
    const input = keyboard.read();
    while (acc >= DT) {
      prev = snapshot();
      step(world, [input, ...bots.map((b) => botInput(world, b))]);
      renderer.handleEvents(world.events, world);
      acc -= DT;
    }
  }

  const cur = snapshot();
  const t = paused ? 1 : acc / DT;
  const rs: RenderState = {
    cars: cur.cars.map((c, i) => lerpPose(prev.cars[i] ?? c, c, t)),
    ball: lerpPose(prev.ball, cur.ball, t),
    local: 0,
  };

  renderer.draw(world, rs, paused ? 0 : elapsed, {
    fps,
    showHelp,
    paused,
    modeLabel: mode === "freeplay" ? MODE_NAMES[mode] : `${MODE_NAMES[mode]} · ${BOT_LEVEL_NAMES[botLevel]}`,
  });
  requestAnimationFrame(frame);
}

requestAnimationFrame(frame);
