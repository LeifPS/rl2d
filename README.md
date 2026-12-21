# rl2d

Codename für ein 2D-Autofußball-Spiel (eigenes Spiel im Genre, keine Assets oder Namen anderer Spiele).

## Inhalt

- **Physik**: Fahren mit Haftung an Boden, Wand und Decke, Sprung und Flip in WASD-Richtung, Flip Reset, Boost lädt bei Bodenkontakt, Luftsteuerung, klebriger Ball für Dribbles. Maße und Tempo sind aus einer Match-Aufnahme gemessen (Arena ca. 20 × 10,5 Autolängen).
- **Modi**: Freies Spiel, Tutorial, 1v1 und 2v2 gegen Bots (Einfach, Mittel, Schwer, Profi), online 1v1/2v2 ungewertet und Ranked, private Spiele per Code.
- **Online**: Konten (Name + Passwort), Gastmodus, Freunde, Party (2 Spieler), Matchmaking. Ungewertet füllen nach 10 s Bots auf, Ranked nie. Wer die Verbindung verliert, wird von einem Bot vertreten und kann zurückkehren.
- **Ranked**: MMR (Elo), 5 Platzierungsspiele, Ränge Bronze bis Großmeister (je I–III) und Legende, Saisons (2 Monate), Bestenliste.
- **Kosmetik**: Karosserie, Lackierung, Reifen, Boost-Spur, Torexplosion, Titel, Namenshintergrund, Avatar-Rahmen, Pins. Alles im Code gezeichnet, Seltenheiten Gewöhnlich bis Exotisch, seltene Teile animiert. Die Hitbox ist bei allen Karosserien gleich.
- **Wirtschaft**: eine Währung (Funken), Boxen (kaufen oder alle 8 Spiele gratis), Tagesshop mit Einzelteilen und Paket. Kein Echtgeld, kein Handel.
- **Chat**: Schnellnachrichten (1–8) und Pins (T, dann 1–9).

## Steuerung

| Taste | Aktion |
| --- | --- |
| W A S D / Pfeile | fahren, in der Luft drehen und Schwung ändern |
| Leertaste / J / rechte Maustaste | springen, zweimal = Flip in WASD-Richtung |
| Shift / K / linke Maustaste | Boost |
| Q / E | in der Luft rollen |
| 1 – 8 | Schnellnachricht |
| T, dann 1 – 9 | Pin senden |
| Z | Zoom: folgen / ganze Arena |
| Esc | Pause / Menü |
| B | Ball holen (Freies Spiel) |
| P | Physik-Tuning (offline) |

## Entwicklung

```bash
npm install
npm run dev          # nur Client, ohne Server (läuft offline)
npm run dev:server   # Client bauen + Worker lokal (wrangler dev), mit Online-Funktionen
npm test             # Tests
npm run typecheck    # Client und Server
npm run build        # dist/index.html, eine einzige Datei
```

Cloudflare baut und veröffentlicht bei jedem Push automatisch (`wrangler.jsonc`, Worker-Name `rl2d`).
Ohne erreichbaren Server startet das Spiel im Offline-Modus: Profil, Boxen und Shop liegen dann im Browser.

## Aufbau

- `src/sim/` Simulation mit festem 120-Hz-Takt und Bots, ohne DOM (läuft im Browser und auf dem Server)
- `src/shared/` Kosmetik-Katalog, Wirtschaft, Ränge, Profil-Logik, Nachrichtenformat
- `src/server/` Cloudflare Worker mit zwei Durable Objects: `Hub` (Konten, Freunde, Party, Matchmaking, Bestenliste; SQLite) und `Match` (ein Spiel, autoritativ, 30 Zustände pro Sekunde)
- `src/client/` Menüs, Grafik (Canvas 2D), Kosmetik-Zeichnungen, Online-Spiel mit Vorhersage
- `tests/` Tests (Vitest)
