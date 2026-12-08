import { LavalinkManager, type Player, type Track } from "lavalink-client";
import type { Client, User } from "discord.js";
import { config } from "./config.js";
import { getSettings } from "./settings.js";
import { clearNowPlaying, sendNowPlaying, sendToPlayerChannel } from "./ui/nowPlaying.js";
import { escapeMd, truncate } from "./utils/format.js";
import { endRadioSession, getRadio, recoverRadio, topUpRadio } from "./radio/radio.js";

/** What we store as `track.requester`. */
export interface Requester {
  id: string;
  username: string;
  avatarUrl?: string;
}

function toRequester(raw: unknown): Requester {
  if (raw && typeof raw === "object" && "id" in raw) {
    const user = raw as User & Partial<Requester>;
    return {
      id: user.id,
      username: user.globalName ?? user.username ?? "unknown",
      avatarUrl: typeof user.displayAvatarURL === "function" ? user.displayAvatarURL() : user.avatarUrl,
    };
  }
  return { id: "unknown", username: "unknown" };
}

export const AUTOPLAY_REQUESTER: Requester = { id: "autoplay", username: "Autoplay" };

/**
 * Queues related tracks when the queue runs out, but only if /autoplay is on for this server.
 * Uses YouTube's own "Mix" radio playlist for the last song (list=RD<videoId>).
 */
async function autoplay(player: Player, lastTrack: Track): Promise<void> {
  if (getRadio(player.guildId)) return; // the radio refills its own queue
  if (!getSettings(player.guildId).autoplay) return;
  if (lastTrack.info.sourceName !== "youtube") return;

  const id = lastTrack.info.identifier;
  const res = await player
    .search({ query: `https://www.youtube.com/watch?v=${id}&list=RD${id}` }, AUTOPLAY_REQUESTER)
    .catch(() => null);
  if (!res?.tracks.length) return;

  const played = new Set<string>([id, ...player.queue.previous.map((t) => t.info.identifier)]);
  const candidates = res.tracks
    .filter((t) => !played.has(t.info.identifier ?? "") && !t.info.isStream && (t.info.duration ?? 0) < 15 * 60_000)
    .slice(0, 8);
  const pick = candidates[Math.floor(Math.random() * candidates.length)];
  if (pick) await player.queue.add(pick);
}

/**
 * Skips the current track. If the queue is empty and autoplay is on, a related song is queued first,
 * so skipping an autoplayed song you don't like moves on to the next one instead of ending playback.
 * (lavalink-client's own autoplay-on-stop is rate-limited by minAutoPlayMs and would end the queue on quick skips.)
 */
export async function skipTrack(player: Player): Promise<"skipped" | "live"> {
  const radio = getRadio(player.guildId);
  if (radio?.kind === "station") return "live";
  if (radio?.kind === "genre") {
    await topUpRadio(player);
    if (player.queue.tracks.length > 0) await player.skip();
    return "skipped";
  }
  const current = player.queue.current;
  if (player.queue.tracks.length === 0 && current) {
    await autoplay(player, current as Track).catch((err) => console.warn("[autoplay] failed:", err));
  }
  if (player.queue.tracks.length > 0) await player.skip();
  else await player.stopPlaying(false, false);
  return "skipped";
}

/** Per-guild timers that make the bot leave an empty voice channel. */
const aloneTimers = new Map<string, NodeJS.Timeout>();

export function clearAloneTimer(guildId: string): void {
  const timer = aloneTimers.get(guildId);
  if (timer) clearTimeout(timer);
  aloneTimers.delete(guildId);
}

export function createLavalink(client: Client): LavalinkManager {
  const lavalink = new LavalinkManager({
    nodes: [
      {
        id: "main",
        host: config.lavalink.host,
        port: config.lavalink.port,
        authorization: config.lavalink.password,
        retryAmount: Infinity,
        retryDelay: 10_000,
      },
    ],
    sendToShard: (guildId, payload) => client.guilds.cache.get(guildId)?.shard?.send(payload),
    autoSkip: true,
    autoSkipOnResolveError: true,
    catchLifeCycleRejections: true,
    playerOptions: {
      defaultSearchPlatform: "ytsearch",
      // Volume through Lavalink's own transformer; at 100 with no filters audio is passed through untouched.
      applyVolumeAsFilter: false,
      volumeDecrementer: 1,
      clientBasedPositionUpdateInterval: 250,
      requesterTransformer: toRequester,
      onDisconnect: { autoReconnect: false, destroyPlayer: true },
      onEmptyQueue: { destroyAfterMs: config.idleTimeoutMs, autoPlayFunction: autoplay },
      useUnresolvedData: true,
    },
    queueOptions: { maxPreviousTracks: 25 },
  });

  lavalink.nodeManager
    .on("connect", (node) => console.log(`[lavalink] node "${node.id}" connected`))
    .on("reconnecting", (node) => console.warn(`[lavalink] node "${node.id}" reconnecting…`))
    .on("disconnect", (node, reason) => console.warn(`[lavalink] node "${node.id}" disconnected`, reason))
    .on("error", (node, error) => console.error(`[lavalink] node "${node.id}" error:`, error?.message ?? error));

  lavalink
    .on("trackStart", (player, track) => {
      if (track) void sendNowPlaying(client, player, track);
      const radio = getRadio(player.guildId);
      if (radio?.kind === "station") radio.lastStart = Date.now();
      else if (radio?.kind === "genre") void topUpRadio(player);
    })
    .on("trackError", (player, track, payload) => {
      const title = track ? escapeMd(truncate(track.info.title, 80)) : "that track";
      console.warn(`[player ${player.guildId}] track error:`, payload.exception?.message);
      void sendToPlayerChannel(client, player, `⚠️ Couldn't play **${title}**: ${payload.exception?.message ?? "unknown error"}. Skipping.`);
    })
    .on("trackStuck", (player, track) => {
      const title = track ? escapeMd(truncate(track.info.title, 80)) : "that track";
      void sendToPlayerChannel(client, player, `⚠️ **${title}** got stuck. Skipping.`);
    })
    .on("queueEnd", async (player) => {
      const radio = getRadio(player.guildId);
      if (radio) {
        if (await recoverRadio(player).catch(() => false)) return;
        endRadioSession(player.guildId);
        void sendToPlayerChannel(client, player, "📻 The radio stopped because the stream could not continue.");
        if (radio.held.length > 0) {
          await player.queue.add(radio.held);
          await player.play({ paused: false });
          return;
        }
      }
      void clearNowPlaying(client, player);
      void sendToPlayerChannel(
        client,
        player,
        `✅ Queue finished. I'll leave in ${Math.round(config.idleTimeoutMs / 60_000)} minutes unless something is queued.`,
      );
    })
    .on("playerDestroy", (player) => {
      clearAloneTimer(player.guildId);
      endRadioSession(player.guildId);
      void clearNowPlaying(client, player);
    });

  // Leave when nobody (except bots) is listening for a while; come back to life when someone rejoins.
  client.on("voiceStateUpdate", (oldState, newState) => {
    const guildId = newState.guild.id;
    const player = lavalink.getPlayer(guildId);
    if (!player?.voiceChannelId) return;
    if (oldState.channelId !== player.voiceChannelId && newState.channelId !== player.voiceChannelId) return;

    const channel = newState.guild.channels.cache.get(player.voiceChannelId);
    if (!channel?.isVoiceBased()) return;
    const listeners = channel.members.filter((m) => !m.user.bot).size;

    if (listeners > 0) {
      clearAloneTimer(guildId);
      return;
    }
    if (aloneTimers.has(guildId)) return;
    aloneTimers.set(
      guildId,
      setTimeout(() => {
        aloneTimers.delete(guildId);
        const current = lavalink.getPlayer(guildId);
        if (!current) return;
        void sendToPlayerChannel(client, current, "👋 Left the voice channel because everyone else left.");
        void current.destroy("alone");
      }, config.aloneTimeoutMs),
    );
  });

  return lavalink;
}
