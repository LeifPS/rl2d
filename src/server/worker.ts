// Cloudflare Worker: liefert das Spiel (statische Dateien) und leitet /api an die Durable Objects weiter.
//  - Hub (ein einziges Objekt): Konten, Profile, Freunde, Party, Matchmaking, Bestenliste
//  - Match (eins pro Spiel): läuft die Simulation autoritativ und verteilt Zustände per WebSocket

import { Hub } from "./hub";
import { Match } from "./match";

export { Hub, Match };

export interface Env {
  HUB: DurableObjectNamespace;
  MATCH: DurableObjectNamespace;
  ASSETS: Fetcher;
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname.startsWith("/api/match/")) {
      // /api/match/<id>/ws?ticket=...
      const id = url.pathname.split("/")[3];
      if (!id || !/^[a-z0-9]{8,32}$/.test(id)) return new Response("Ungültiges Spiel", { status: 400 });
      return env.MATCH.get(env.MATCH.idFromName(id)).fetch(request);
    }
    if (url.pathname.startsWith("/api/")) {
      return env.HUB.get(env.HUB.idFromName("hub")).fetch(request);
    }
    return env.ASSETS.fetch(request);
  },
} satisfies ExportedHandler<Env>;
