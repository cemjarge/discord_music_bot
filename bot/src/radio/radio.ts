import type { Player, Track } from "lavalink-client";
import type { Genre } from "./genres.js";
import type { Station } from "./stations.js";

/**
 * Radio mode, per server. While a radio session is active, player.queue only ever holds radio tracks
 * (genre radio keeps it topped up). Songs added with /play or /search go to `held` instead and start
 * playing when the radio is turned off.
 */
export const RADIO_REQUESTER = { id: "radio", username: "Radio" };

interface BaseSession {
  held: Track[];
}
export interface GenreSession extends BaseSession {
  kind: "genre";
  genre: Genre;
  buffer: Track[];
  played: string[];
  refilling?: Promise<void>;
}
export interface StationSession extends BaseSession {
  kind: "station";
  station: Station;
  retries: number;
  /** When the stream last started; a drop after playing a while resets the retry budget. */
  lastStart?: number;
}
export type RadioSession = GenreSession | StationSession;

const sessions = new Map<string, RadioSession>();
const MAX_HISTORY = 300;
const LOOKAHEAD = 2;

export function getRadio(guildId: string): RadioSession | undefined {
  return sessions.get(guildId);
}

export function endRadioSession(guildId: string): void {
  sessions.delete(guildId);
}

const isRadioFriendly = (t: Track) =>
  !t.info.isStream && t.info.duration >= 60_000 && t.info.duration <= 10 * 60_000;

function shuffle<T>(items: T[]): T[] {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
  return a;
}

const pick = <T>(items: T[]): T | undefined => items[Math.floor(Math.random() * items.length)];

/**
 * One batch of songs for a genre: a random YouTube Music search for the genre, plus part of YouTube's
 * "Mix" for one result. Every batch starts from the genre search again, so the station doesn't drift.
 */
async function fetchGenreBatch(player: Player, session: GenreSession): Promise<Track[]> {
  const played = new Set(session.played);
  const query = pick(session.genre.queries) ?? session.genre.name;
  const res = await player.search({ query, source: "ytmsearch" }, RADIO_REQUESTER);
  const songs = (res.tracks as Track[]).filter((t) => isRadioFriendly(t) && !played.has(t.info.identifier));
  if (songs.length === 0) return [];

  const seed = pick(songs.slice(0, 15))!;
  const id = seed.info.identifier;
  const mix = await player
    .search({ query: `https://www.youtube.com/watch?v=${id}&list=RD${id}` }, RADIO_REQUESTER)
    .catch(() => null);
  const mixSongs = ((mix?.tracks ?? []) as Track[]).filter(
    (t) => isRadioFriendly(t) && !played.has(t.info.identifier) && t.info.identifier !== id,
  );

  const batch = [seed, ...shuffle(mixSongs).slice(0, 4), ...shuffle(songs.filter((t) => t !== seed)).slice(0, 3)];
  const unique = new Map(batch.map((t) => [t.info.identifier, t]));
  return shuffle([...unique.values()]);
}

/** Keeps a couple of radio songs queued ahead. Safe to call often; concurrent calls share one refill. */
export async function topUpRadio(player: Player): Promise<void> {
  const session = sessions.get(player.guildId);
  if (session?.kind !== "genre") return;
  if (session.refilling) return session.refilling;

  session.refilling = (async () => {
    let attempts = 0;
    while (sessions.get(player.guildId) === session && player.queue.tracks.length < LOOKAHEAD && attempts < 4) {
      if (session.buffer.length === 0) {
        attempts++;
        session.buffer = await fetchGenreBatch(player, session).catch((err) => {
          console.warn(`[radio ${player.guildId}] fetch failed:`, err instanceof Error ? err.message : err);
          return [];
        });
        continue;
      }
      const next = session.buffer.shift()!;
      if (session.played.includes(next.info.identifier)) continue;
      session.played.push(next.info.identifier);
      if (session.played.length > MAX_HISTORY) session.played.splice(0, session.played.length - MAX_HISTORY);
      await player.queue.add(next);
    }
  })().finally(() => {
    session.refilling = undefined;
  });
  return session.refilling;
}

interface TakeOver {
  held: Track[];
  /** The radio session that was running before (when switching genre/station). */
  previous?: RadioSession;
  /** Upcoming user songs, without the song playing now, for putting back if the radio fails to start. */
  upcoming: Track[];
}

const isRadioTrack = (t: Track) => (t.requester as { id?: string } | undefined)?.id === "radio";

/** Moves the user's upcoming songs (and the song playing now) aside so the radio can take over. */
async function takeOverQueue(player: Player): Promise<TakeOver> {
  const previous = sessions.get(player.guildId);
  const removedRaw = (await player.queue.splice(0, player.queue.tracks.length)) ?? [];
  const removed = (Array.isArray(removedRaw) ? removedRaw : [removedRaw]) as Track[];
  if (previous) return { held: previous.held, previous, upcoming: [] }; // queue only had radio tracks
  const upcoming = removed.filter((t) => !isRadioTrack(t));
  const current = player.queue.current as Track | null;
  const held = current && !isRadioTrack(current) ? [current, ...upcoming] : [...upcoming];
  return { held, upcoming };
}

async function startPlayback(player: Player): Promise<void> {
  await player.setRepeatMode("off");
  if (player.paused) await player.resume();
  if (player.queue.current) await player.skip(0, false);
  else await player.play({ paused: false });
}

export async function startGenreRadio(player: Player, genre: Genre): Promise<boolean> {
  const { held, previous, upcoming } = await takeOverQueue(player);
  const session: GenreSession = { kind: "genre", genre, buffer: [], played: [], held };
  sessions.set(player.guildId, session);
  await topUpRadio(player);
  if (player.queue.tracks.length === 0) {
    // Nothing found: put things back the way they were.
    if (previous) {
      sessions.set(player.guildId, previous);
      await topUpRadio(player);
    } else {
      sessions.delete(player.guildId);
      if (upcoming.length) await player.queue.add(upcoming);
    }
    return false;
  }
  await startPlayback(player);
  return true;
}

/** Loads a station stream as a track, labelled with the station's name instead of the raw stream title. */
async function loadStation(player: Player, station: Station): Promise<Track | null> {
  const res = await player.search({ query: station.url }, RADIO_REQUESTER).catch(() => null);
  const track = res?.loadType === "track" || res?.loadType === "search" ? (res.tracks[0] as Track | undefined) : undefined;
  if (!track) return null;
  track.info.title = station.name;
  track.info.author = station.tags.split(",").filter(Boolean).slice(0, 3).join(", ") || "Live radio";
  track.info.artworkUrl = station.favicon;
  track.info.uri = station.homepage ?? station.url;
  return track;
}

export async function startStationRadio(player: Player, station: Station): Promise<boolean> {
  const track = await loadStation(player, station);
  if (!track) return false;
  const { held } = await takeOverQueue(player);
  sessions.set(player.guildId, { kind: "station", station, retries: 0, held });
  await player.queue.add(track);
  await startPlayback(player);
  return true;
}

/**
 * Turns the radio off. Songs that were waiting start playing; otherwise playback stops.
 * Returns the number of waiting songs that were started, or null if the radio wasn't on.
 */
export async function stopRadio(player: Player): Promise<number | null> {
  const session = sessions.get(player.guildId);
  if (!session) return null;
  sessions.delete(player.guildId);
  await player.queue.splice(0, player.queue.tracks.length);
  if (session.held.length > 0) {
    await player.queue.add(session.held);
    await player.skip(0, false);
  } else {
    await player.stopPlaying(true, false);
  }
  return session.held.length;
}

/**
 * Called when the queue ran dry while the radio is on (refill failed or a station stream dropped).
 * Returns true if the radio recovered and keeps playing.
 */
export async function recoverRadio(player: Player): Promise<boolean> {
  const session = sessions.get(player.guildId);
  if (!session) return false;
  if (session.kind === "genre") {
    await topUpRadio(player);
  } else {
    // Retry a dropped stream up to 3 times; a stream that played for over a minute earns a fresh budget.
    if (session.lastStart && Date.now() - session.lastStart > 60_000) session.retries = 0;
    if (session.retries >= 3) return false;
    session.retries++;
    const track = await loadStation(player, session.station);
    if (track) await player.queue.add(track);
  }
  if (player.queue.tracks.length === 0) return false;
  await player.play({ paused: false });
  return true;
}
