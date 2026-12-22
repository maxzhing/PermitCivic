/** Everything the place picker and the map know. Built on the server in placeIndex.ts; types and search only here. */
export interface PlaceOption {
  /** Ruleset id, or "state-xx" for a statewide check. */
  id: string;
  kind: "LOCAL" | "STATE";
  label: string;
  /** Two-letter code. */
  state: string;
  /** Short stamp for the header pill, e.g. "ZTA 26-06 • Oct 2026". */
  shortLabel: string;
  /** Towns and neighborhoods that lead here. */
  aliases: string[];
  /** ISO date when the rules start, if that is still ahead. */
  startsOn?: string;
  dataUrl: string;
}

export const stateIdOf = (placeId: string) => (placeId.startsWith("state-") ? placeId.slice(6) : null);

export interface PlaceMatch {
  place: PlaceOption;
  /** The town that matched, when it was not the place's own name. */
  via?: string;
}

const norm = (s: string) => s.toLowerCase().normalize("NFD").replace(/[^a-z0-9 ]/g, "").replace(/\s+/g, " ").trim();

/** Ranked search over names, state codes and towns. An empty query lists everything in order. */
export function searchPlaces(places: readonly PlaceOption[], query: string): PlaceMatch[] {
  const q = norm(query);
  if (!q) return places.map((place) => ({ place }));
  const scored: { m: PlaceMatch; score: number; i: number }[] = [];
  places.forEach((place, i) => {
    const name = norm(place.label);
    let score = 0;
    let via: string | undefined;
    if (name === q || place.state.toLowerCase() === q) score = 100;
    else if (name.startsWith(q)) score = 90;
    else if (name.split(" ").some((w) => w.startsWith(q))) score = 80;
    else if (q.length > 2 && name.includes(q)) score = 70;
    for (const a of place.aliases) {
      const n = norm(a);
      const s = n === q ? 95 : n.startsWith(q) ? 75 : q.length > 2 && n.split(" ").some((w) => w.startsWith(q)) ? 60 : 0;
      if (s > score) {
        score = s;
        via = a;
      }
    }
    if (score) scored.push({ m: { place, via }, score: score + (place.kind === "LOCAL" ? 0.5 : 0), i });
  });
  return scored.sort((a, b) => b.score - a.score || a.i - b.i).map((s) => s.m);
}
