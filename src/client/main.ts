import { DT, createWorld, dropBallNearCar, resetWorld, step } from "../sim/world";
import { Keyboard } from "./input";
import { Renderer, type RenderState } from "./render";
import { TuningPanel, loadTuning } from "./tuning-ui";

const canvas = document.getElementById("game") as HTMLCanvasElement;
const renderer = new Renderer(canvas);
const keyboard = new Keyboard(window);
const world = createWorld(loadTuning());
const panel = new TuningPanel(world.tuning);

let showHelp = true;
let paused = false;

renderer.resize();
// In einer eingebetteten Ansicht braucht die Seite den Fokus, damit Tasten ankommen
window.addEventListener("pointerdown", () => window.focus());
window.addEventListener("resize", () => renderer.resize());

function snapshot(): RenderState {
  return {
    car: { x: world.car.x, y: world.car.y, a: world.car.a },
    ball: { x: world.ball.x, y: world.ball.y, a: world.ball.a },
  };
}

function lerpAngle(a: number, b: number, t: number): number {
  let d = b - a;
  while (d > Math.PI) d -= 2 * Math.PI;
  while (d < -Math.PI) d += 2 * Math.PI;
  return a + d * t;
}

let prev = snapshot();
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
  if (keyboard.takePressed("KeyR")) {
    resetWorld(world);
    prev = snapshot();
  }
  if (keyboard.takePressed("KeyB")) {
    dropBallNearCar(world);
    prev = snapshot();
  }
  keyboard.clearPressed();

  if (!paused) {
    acc += elapsed;
    const input = keyboard.read();
    while (acc >= DT) {
      prev = snapshot();
      step(world, input);
      renderer.handleEvents(world.events, world);
      acc -= DT;
    }
  }

  const cur = snapshot();
  const t = paused ? 1 : acc / DT;
  const ballJumped = Math.hypot(cur.ball.x - prev.ball.x, cur.ball.y - prev.ball.y) > 5;
  const rs: RenderState = {
    car: {
      x: prev.car.x + (cur.car.x - prev.car.x) * t,
      y: prev.car.y + (cur.car.y - prev.car.y) * t,
      a: lerpAngle(prev.car.a, cur.car.a, t),
    },
    ball: ballJumped
      ? cur.ball
      : {
          x: prev.ball.x + (cur.ball.x - prev.ball.x) * t,
          y: prev.ball.y + (cur.ball.y - prev.ball.y) * t,
          a: lerpAngle(prev.ball.a, cur.ball.a, t),
        },
  };

  renderer.draw(world, rs, paused ? 0 : elapsed, { fps, showHelp, paused });
  requestAnimationFrame(frame);
}

requestAnimationFrame(frame);
