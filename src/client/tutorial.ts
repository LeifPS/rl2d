// Tutorial im Freien Spiel: kurze Aufgaben, die nacheinander erklärt und geprüft werden.

import { createBall, type World } from "../sim/world";

interface Step {
  text: string;
  hint: string;
  /** Wird beim Start des Schritts aufgerufen */
  start?: (w: World) => void;
  /** Gibt true zurück, wenn geschafft */
  check: (w: World, s: StepState) => boolean;
}

interface StepState {
  x0: number;
  t: number;
  boostTime: number;
  score0: number;
}

const STEPS: Step[] = [
  {
    text: "Fahre ein Stück nach rechts und zurück.",
    hint: "A und D (oder Pfeiltasten) zum Fahren.",
    start: (w) => (w.ballParked = true),
    check: (w, s) => Math.abs(w.cars[0].x - s.x0) > 8 && w.cars[0].vx < -2,
  },
  {
    text: "Spring!",
    hint: "Leertaste. Länger halten = höher.",
    check: (w) => !w.cars[0].grounded && w.cars[0].y > 2.5,
  },
  {
    text: "Mach einen Flip: In der Luft nochmal springen.",
    hint: "Mit W/A/S/D bestimmst du die Richtung des Flips.",
    check: (w) => w.cars[0].flipping > 0,
  },
  {
    text: "Boost eine Sekunde lang.",
    hint: "Shift halten. Boost lädt sich auf, wenn deine Räder etwas berühren.",
    check: (_w, s) => s.boostTime > 1,
  },
  {
    text: "Fahr die Wand hoch.",
    hint: "Mit Tempo in die Rundung fahren. Ohne Gas fällst du wieder ab.",
    check: (w) => w.cars[0].grounded && Math.abs(w.cars[0].groundNx) > 0.8 && w.cars[0].y > 5,
  },
  {
    text: "Flieg hoch hinaus!",
    hint: "Springen, Nase mit W nach oben drehen, dann boosten.",
    check: (w) => !w.cars[0].grounded && w.cars[0].y > 16,
  },
  {
    text: "Schieß den Ball ins rechte Tor.",
    hint: "Das Tor ist der Kasten mitten in der rechten Wand. B holt den Ball zu dir.",
    start: (w) => {
      w.ballParked = false;
      w.ball = createBall(w.tuning, 6, 3);
    },
    check: (w, s) => w.score[0] > s.score0,
  },
];

export class Tutorial {
  index = 0;
  done = false;
  rewarded = false;
  private st: StepState;
  private doneTimer = 0;

  constructor(world: World) {
    this.st = this.fresh(world);
    STEPS[0].start?.(world);
  }

  get count(): number {
    return STEPS.length;
  }

  private fresh(w: World): StepState {
    return { x0: w.cars[0].x, t: 0, boostTime: 0, score0: w.score[0] };
  }

  current(): { text: string; hint: string } {
    if (this.done) return { text: "Geschafft! Du kennst jetzt alle Grundlagen.", hint: "Esc öffnet das Menü. Viel Spaß!" };
    return STEPS[this.index];
  }

  /** Gibt true zurück, wenn sich die Anzeige ändern soll. */
  update(w: World, dt: number): boolean {
    if (this.done) return false;
    this.st.t += dt;
    if (w.cars[0].boosting) this.st.boostTime += dt;
    if (STEPS[this.index].check(w, this.st)) {
      this.doneTimer += dt;
      if (this.doneTimer < 0.25) return false;
      this.doneTimer = 0;
      this.index++;
      if (this.index >= STEPS.length) {
        this.done = true;
        return true;
      }
      this.st = this.fresh(w);
      STEPS[this.index].start?.(w);
      return true;
    }
    return false;
  }
}
