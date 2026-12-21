import { DEFAULT_TUNING, TUNING_META, type Tuning } from "../sim/tuning";

const STORAGE_KEY = "rl2d.tuning.v6";

export function loadTuning(): Tuning {
  const t = { ...DEFAULT_TUNING };
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const saved = JSON.parse(raw) as Partial<Tuning>;
      for (const k of Object.keys(t) as Array<keyof Tuning>) {
        if (typeof saved[k] === "number" && Number.isFinite(saved[k])) t[k] = saved[k] as number;
      }
    }
  } catch {
    // localStorage nicht verfügbar (z. B. in einer Vorschau): Standardwerte
  }
  return t;
}

function save(t: Tuning): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(t));
  } catch {
    // ignorieren
  }
}

/** Panel zum Live-Einstellen der Physikwerte. Taste P blendet es ein und aus. */
export class TuningPanel {
  private root: HTMLDivElement;
  private inputs = new Map<keyof Tuning, { range: HTMLInputElement; out: HTMLSpanElement }>();

  constructor(private tuning: Tuning) {
    this.root = document.createElement("div");
    this.root.className = "tuning";
    this.root.hidden = true;

    const head = document.createElement("div");
    head.className = "tuning-head";
    head.innerHTML = "<strong>Tuning</strong><span>P schließt</span>";
    this.root.appendChild(head);

    let group = "";
    for (const m of TUNING_META) {
      if (m.group !== group) {
        group = m.group;
        const h = document.createElement("div");
        h.className = "tuning-group";
        h.textContent = group;
        this.root.appendChild(h);
      }
      const row = document.createElement("label");
      row.className = "tuning-row";
      const name = document.createElement("span");
      name.textContent = m.label;
      const range = document.createElement("input");
      range.type = "range";
      range.min = String(m.min);
      range.max = String(m.max);
      range.step = String(m.step);
      range.value = String(tuning[m.key]);
      const out = document.createElement("span");
      out.className = "tuning-val";
      out.textContent = String(tuning[m.key]);
      range.addEventListener("input", () => {
        tuning[m.key] = Number(range.value);
        out.textContent = range.value;
        save(tuning);
      });
      row.append(name, range, out);
      this.root.appendChild(row);
      this.inputs.set(m.key, { range, out });
    }

    const buttons = document.createElement("div");
    buttons.className = "tuning-buttons";
    const copy = document.createElement("button");
    copy.textContent = "Werte kopieren";
    copy.addEventListener("click", async () => {
      const changed: Partial<Tuning> = {};
      for (const k of Object.keys(DEFAULT_TUNING) as Array<keyof Tuning>) {
        if (tuning[k] !== DEFAULT_TUNING[k]) changed[k] = tuning[k];
      }
      const text = JSON.stringify(changed, null, 1);
      try {
        await navigator.clipboard.writeText(text);
        copy.textContent = "Kopiert!";
      } catch {
        window.prompt("Geänderte Werte:", text);
      }
      setTimeout(() => (copy.textContent = "Werte kopieren"), 1500);
    });
    const reset = document.createElement("button");
    reset.textContent = "Standard";
    reset.addEventListener("click", () => {
      Object.assign(tuning, DEFAULT_TUNING);
      save(tuning);
      this.sync();
    });
    buttons.append(copy, reset);
    this.root.appendChild(buttons);
    document.body.appendChild(this.root);
  }

  private sync(): void {
    for (const [k, { range, out }] of this.inputs) {
      range.value = String(this.tuning[k]);
      out.textContent = String(this.tuning[k]);
    }
  }

  hide(): void {
    this.root.hidden = true;
  }

  toggle(): void {
    this.root.hidden = !this.root.hidden;
    if (!this.root.hidden) this.sync();
  }
}
