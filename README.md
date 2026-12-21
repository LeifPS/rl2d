# rl2d

Codename für ein 2D-Autofußball-Spiel (eigenes Spiel im Genre, keine Assets oder Namen anderer Spiele).

## Stand: Physik-Prototyp (Free Play)

- Fahren mit Haftung an Boden, Wand, Decke und in den Torecken, Schwerkraft wirkt weiter
- Sprung, zweiter Sprung als Flip in WASD-Richtung (Zeitfenster 1,25 s), Flip Reset am Ball
- Luftsteuerung: die Nase dreht sich zur WASD-Richtung
- Boost lädt, solange die Räder eine Fläche berühren
- Fußball mit kräftigem, berechenbarem Schuss, Tore, Kamera mit Zoom
- Tuning-Panel (Taste P) zum Live-Einstellen aller Physikwerte

## Steuerung

| Taste | Aktion |
| --- | --- |
| W A S D / Pfeile | fahren, in der Luft kippen |
| Leertaste / J | springen, zweimal = Flip in WASD-Richtung |
| Shift / K | Boost |
| B | Ball vors Auto holen |
| R | Neustart |
| Z | Zoom: folgen / ganze Arena |
| P | Tuning-Panel |
| H | Hilfe ein/aus |
| Esc | Pause |

## Entwicklung

```bash
npm install
npm run dev        # lokaler Server
npm test           # Physik-Tests
npm run typecheck
npm run build      # dist/index.html, eine einzige Datei
```

## Aufbau

- `src/sim/` deterministische Simulation mit festem 120-Hz-Takt, ohne DOM (läuft später auch auf dem Server)
- `src/client/` Eingabe, Grafik (Canvas 2D), Tuning-Panel
- `tests/` Physik-Tests (Vitest)
