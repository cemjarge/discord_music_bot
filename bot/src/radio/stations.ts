/**
 * Internet radio stations from the free Radio Browser directory (https://www.radio-browser.info).
 * Turkish stations are listed first, then the most popular stations worldwide.
 */
const API = "https://all.api.radio-browser.info/json";
const HEADERS = { "User-Agent": "discord-music-bot/2.0" };
const PREFERRED_COUNTRY = "TR";
/** Codecs Lavalink can decode (HLS streams report their inner codec). */
const PLAYABLE_CODECS = new Set(["MP3", "AAC", "AAC+", "OGG"]);

export interface Station {
  uuid: string;
  name: string;
  url: string;
  countryCode: string;
  tags: string;
  codec: string;
  bitrate: number;
  favicon: string | null;
  homepage: string | null;
}

interface ApiStation {
  stationuuid: string;
  name: string;
  url_resolved: string;
  countrycode: string;
  tags: string;
  codec: string;
  bitrate: number;
  favicon: string;
  homepage: string;
  lastcheckok: number;
}

function toStation(s: ApiStation): Station {
  return {
    uuid: s.stationuuid,
    name: s.name.trim(),
    url: s.url_resolved,
    countryCode: s.countrycode,
    tags: s.tags,
    codec: s.codec,
    bitrate: s.bitrate,
    favicon: s.favicon?.startsWith("http") ? s.favicon : null,
    homepage: s.homepage?.startsWith("http") ? s.homepage : null,
  };
}

async function query(path: string, params: Record<string, string> = {}): Promise<Station[]> {
  const url = new URL(`${API}/${path}`);
  for (const [k, v] of Object.entries({ hidebroken: "true", order: "clickcount", reverse: "true", ...params })) {
    url.searchParams.set(k, v);
  }
  const res = await fetch(url, { headers: HEADERS, signal: AbortSignal.timeout(2500) });
  if (!res.ok) throw new Error(`Radio Browser ${res.status}`);
  const data = (await res.json()) as ApiStation[];
  return data
    .filter(
      (s) =>
        s.url_resolved &&
        s.lastcheckok === 1 &&
        (PLAYABLE_CODECS.has(s.codec.toUpperCase()) || s.url_resolved.includes(".m3u8")),
    )
    .map(toStation);
}

const cache = new Map<string, { at: number; stations: Station[] }>();
const CACHE_MS = 10 * 60_000;

/** Search by station name or genre tag. Empty input returns the most popular stations. */
export async function searchStations(input: string): Promise<Station[]> {
  const q = input.trim().toLowerCase();
  const hit = cache.get(q);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.stations;

  const limit = "15";
  const requests = q
    ? [
        query("stations/search", { countrycode: PREFERRED_COUNTRY, name: q, limit }),
        query("stations/search", { countrycode: PREFERRED_COUNTRY, tag: q, limit }),
        query("stations/search", { name: q, limit }),
        query("stations/search", { tag: q, limit }),
      ]
    : [query("stations/search", { countrycode: PREFERRED_COUNTRY, limit }), query("stations/search", { limit })];

  const results = await Promise.allSettled(requests);
  const seen = new Set<string>();
  const stations: Station[] = [];
  for (const r of results) {
    if (r.status !== "fulfilled") continue;
    for (const s of r.value) {
      if (seen.has(s.uuid)) continue;
      seen.add(s.uuid);
      stations.push(s);
    }
  }
  if (stations.length > 0) cache.set(q, { at: Date.now(), stations });
  return stations;
}

export async function getStation(uuid: string): Promise<Station | null> {
  const [station] = await query(`stations/byuuid/${encodeURIComponent(uuid)}`).catch(() => []);
  return station ?? null;
}

export function flag(countryCode: string): string {
  if (!/^[A-Z]{2}$/i.test(countryCode)) return "📻";
  return String.fromCodePoint(...[...countryCode.toUpperCase()].map((c) => 0x1f1e6 + c.charCodeAt(0) - 65));
}

export function stationLabel(s: Station): string {
  const tags = s.tags.split(",").filter(Boolean).slice(0, 3).join(", ");
  const codec = s.codec === "UNKNOWN" ? "HLS" : s.codec;
  const quality = s.bitrate > 0 ? `${s.bitrate}k ${codec}` : codec;
  return [`${flag(s.countryCode)} ${s.name}`, tags, quality].filter(Boolean).join(" · ");
}

export const isUuid = (value: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
