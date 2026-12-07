function required(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) {
    console.error(`Missing required environment variable ${name} (see .env.example)`);
    process.exit(1);
  }
  return value;
}

export const config = {
  token: required("DISCORD_TOKEN"),
  clientId: required("CLIENT_ID"),
  /** If set, slash commands are registered to this guild only (instant updates, good for testing). */
  devGuildId: process.env.DEV_GUILD_ID?.trim() || undefined,
  lavalink: {
    host: process.env.LAVALINK_HOST?.trim() || "lavalink",
    port: Number(process.env.LAVALINK_PORT ?? 2333),
    password: required("LAVALINK_PASSWORD"),
  },
  dataDir: process.env.DATA_DIR?.trim() || "/app/data",
  /** Leave when alone in the voice channel for this long. */
  aloneTimeoutMs: 2 * 60_000,
  /** Leave when the queue has been empty for this long. */
  idleTimeoutMs: 5 * 60_000,
  defaultVolume: 100,
} as const;
