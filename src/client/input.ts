import type { Input } from "../sim/world";

// Tastatur. Mehrere Belegungen, damit es auf PC und iPad-Tastatur bequem ist.
const LEFT = ["KeyA", "ArrowLeft"];
const RIGHT = ["KeyD", "ArrowRight"];
const UP = ["KeyW", "ArrowUp"];
const DOWN = ["KeyS", "ArrowDown"];
const JUMP = ["Space", "KeyJ"];
const BOOST = ["ShiftLeft", "ShiftRight", "KeyK"];
const ROLL_LEFT = ["KeyQ"];
const ROLL_RIGHT = ["KeyE"];

const GAME_KEYS = new Set([...LEFT, ...RIGHT, ...UP, ...DOWN, ...JUMP, ...BOOST, ...ROLL_LEFT, ...ROLL_RIGHT]);

export class Keyboard {
  private down = new Set<string>();
  private pressed = new Set<string>();
  /** Maus im Spielfeld: linke Taste Boost, rechte Taste Sprung */
  private mouseBoost = false;
  private mouseJump = false;

  constructor(target: Window) {
    target.addEventListener("mousedown", (e) => {
      if (!(e.target instanceof HTMLCanvasElement)) return;
      if (e.button === 0) this.mouseBoost = true;
      if (e.button === 2) this.mouseJump = true;
    });
    target.addEventListener("mouseup", (e) => {
      if (e.button === 0) this.mouseBoost = false;
      if (e.button === 2) this.mouseJump = false;
    });
    target.addEventListener("contextmenu", (e) => {
      if (e.target instanceof HTMLCanvasElement) e.preventDefault();
    });
    target.addEventListener("keydown", (e) => {
      if ((e.target as HTMLElement | null)?.tagName === "INPUT") return;
      if (GAME_KEYS.has(e.code)) e.preventDefault();
      if (!this.down.has(e.code)) this.pressed.add(e.code);
      this.down.add(e.code);
    });
    target.addEventListener("keyup", (e) => {
      this.down.delete(e.code);
    });
    target.addEventListener("blur", () => {
      this.down.clear();
      this.mouseBoost = this.mouseJump = false;
    });
  }

  private any(codes: string[]): boolean {
    return codes.some((c) => this.down.has(c));
  }

  /** Einmaliges Drücken (für Menütasten wie R oder P). */
  takePressed(code: string): boolean {
    const had = this.pressed.has(code);
    this.pressed.delete(code);
    return had;
  }

  clearPressed(): void {
    this.pressed.clear();
  }

  read(): Input {
    const x = (this.any(RIGHT) ? 1 : 0) - (this.any(LEFT) ? 1 : 0);
    const y = (this.any(UP) ? 1 : 0) - (this.any(DOWN) ? 1 : 0);
    const len = Math.hypot(x, y) || 1;
    const roll = (this.any(ROLL_LEFT) ? 1 : 0) - (this.any(ROLL_RIGHT) ? 1 : 0);
    return { x: x / len, y: y / len, jump: this.any(JUMP) || this.mouseJump, boost: this.any(BOOST) || this.mouseBoost, roll };
  }
}
