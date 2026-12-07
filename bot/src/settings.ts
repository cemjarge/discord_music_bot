import { mkdirSync, readFileSync, writeFileSync, renameSync } from "node:fs";
import { join } from "node:path";
import { config } from "./config.js";

/** Per-server settings that survive the bot leaving the channel and container restarts. */
interface GuildSettings {
  autoplay: boolean;
}

const file = join(config.dataDir, "settings.json");
let store: Record<string, GuildSettings> = {};

try {
  store = JSON.parse(readFileSync(file, "utf8")) as Record<string, GuildSettings>;
} catch {
  store = {};
}

function save(): void {
  try {
    mkdirSync(config.dataDir, { recursive: true });
    writeFileSync(`${file}.tmp`, JSON.stringify(store, null, 2));
    renameSync(`${file}.tmp`, file);
  } catch (err) {
    console.error("Could not save settings:", err);
  }
}

export function getSettings(guildId: string): GuildSettings {
  return store[guildId] ?? { autoplay: false };
}

export function updateSettings(guildId: string, patch: Partial<GuildSettings>): GuildSettings {
  const next = { ...getSettings(guildId), ...patch };
  store[guildId] = next;
  save();
  return next;
}
