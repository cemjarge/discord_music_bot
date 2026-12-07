import type { Track, UnresolvedTrack } from "lavalink-client";

export function formatDuration(ms: number): string {
  if (!Number.isFinite(ms) || ms < 0) return "0:00";
  const total = Math.floor(ms / 1000);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const ss = String(s).padStart(2, "0");
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${ss}` : `${m}:${ss}`;
}

/** Parses "90", "1:30" or "1:02:03" into milliseconds. Returns null if invalid. */
export function parseTimestamp(input: string): number | null {
  const parts = input.trim().split(":");
  if (parts.length === 0 || parts.length > 3) return null;
  let seconds = 0;
  for (const part of parts) {
    if (!/^\d+$/.test(part)) return null;
    seconds = seconds * 60 + Number(part);
  }
  return seconds * 1000;
}

export function truncate(text: string, max: number): string {
  return text.length <= max ? text : `${text.slice(0, max - 1)}…`;
}

/** Escapes characters that would break Discord markdown links. */
export function escapeMd(text: string): string {
  return text.replace(/([\\*_`~|[\]()>])/g, "\\$1");
}

export function trackLine(track: Track | UnresolvedTrack): string {
  const { title, uri, duration, isStream } = track.info;
  const length = isStream ? "LIVE" : formatDuration(duration ?? 0);
  const name = escapeMd(truncate(title ?? "Unknown title", 80));
  return uri ? `[${name}](${uri}) \`${length}\`` : `${name} \`${length}\``;
}

export function progressBar(position: number, duration: number, size = 16): string {
  const ratio = duration > 0 ? Math.min(position / duration, 1) : 0;
  const filled = Math.round(ratio * size);
  return `${"▬".repeat(filled)}🔘${"▬".repeat(Math.max(size - filled, 0))}`;
}
