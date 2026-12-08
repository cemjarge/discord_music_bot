import {
  EmbedBuilder,
  MessageFlags,
  PermissionFlagsBits,
  type ChatInputCommandInteraction,
  type Guild,
  type User,
} from "discord.js";
import type { LavalinkManager, Player, SearchResult, Track, UnresolvedSearchResult } from "lavalink-client";
import { config } from "../config.js";
import { BRAND_COLOR } from "../ui/nowPlaying.js";
import { escapeMd, formatDuration, trackLine, truncate } from "../utils/format.js";
import { checkSameChannel, userVoiceChannelId } from "../utils/voice.js";
import { getRadio } from "../radio/radio.js";

export const isUrl = (text: string) => /^https?:\/\//i.test(text.trim());

/** /play only loads YouTube links (Lavalink's HTTP source is enabled for radio stations only). */
export function isYouTubeUrl(text: string): boolean {
  try {
    const host = new URL(text.trim()).hostname.replace(/^(www|m|music)\./, "");
    return host === "youtube.com" || host === "youtu.be";
  } catch {
    return false;
  }
}

export async function replyError(interaction: ChatInputCommandInteraction, message: string): Promise<void> {
  const payload = { content: `❌ ${message}`, allowedMentions: { parse: [] } };
  if (interaction.deferred || interaction.replied) await interaction.editReply(payload);
  else await interaction.reply({ ...payload, flags: MessageFlags.Ephemeral });
}

/**
 * Returns the guild's player if the user is allowed to control it, or replies with an error and returns null.
 * `needsTrack` also requires something to be playing.
 */
export async function controllablePlayer(
  interaction: ChatInputCommandInteraction<"cached">,
  lavalink: LavalinkManager,
  needsTrack = true,
): Promise<Player | null> {
  const player = lavalink.getPlayer(interaction.guildId);
  if (!player) {
    await replyError(interaction, "I'm not playing anything right now.");
    return null;
  }
  const denied = checkSameChannel(interaction.guild, interaction.user.id, player);
  if (denied) {
    await replyError(interaction, denied);
    return null;
  }
  if (needsTrack && !player.queue.current) {
    await replyError(interaction, "Nothing is playing right now.");
    return null;
  }
  return player;
}

/** Joins the user's voice channel (or reuses the existing player). Returns an error string on failure. */
export async function ensurePlayer(
  lavalink: LavalinkManager,
  guild: Guild,
  userId: string,
  textChannelId: string,
): Promise<Player | string> {
  if (!lavalink.useable) return "The audio server is still starting up. Try again in a few seconds.";

  const voiceChannelId = userVoiceChannelId(guild, userId);
  if (!voiceChannelId) return "Join a voice channel first.";

  const existing = lavalink.getPlayer(guild.id);
  if (existing?.connected && existing.voiceChannelId && existing.voiceChannelId !== voiceChannelId) {
    return `I'm already playing in <#${existing.voiceChannelId}>. Join that channel or use /leave first.`;
  }

  const channel = guild.channels.cache.get(voiceChannelId);
  const me = guild.members.me;
  if (channel && me) {
    const perms = channel.permissionsFor(me);
    if (!perms.has([PermissionFlagsBits.ViewChannel, PermissionFlagsBits.Connect, PermissionFlagsBits.Speak])) {
      return `I don't have permission to join and speak in <#${voiceChannelId}>.`;
    }
  }

  const player =
    existing ??
    lavalink.createPlayer({
      guildId: guild.id,
      voiceChannelId,
      textChannelId,
      selfDeaf: true,
      volume: config.defaultVolume,
      instaUpdateFiltersFix: true,
    });
  if (!player.connected) await player.connect();
  return player;
}

/** Search YouTube or load a URL. */
export function searchTracks(
  player: Player,
  query: string,
  user: User,
): Promise<SearchResult | UnresolvedSearchResult> {
  return player.search(isUrl(query) ? { query: query.trim() } : { query, source: "ytsearch" }, user);
}

/** Adds tracks to the queue, starts playback if idle and returns a confirmation embed. */
export async function enqueue(
  player: Player,
  tracks: Track[],
  playlistName?: string,
): Promise<EmbedBuilder> {
  const radio = getRadio(player.guildId);
  if (radio) {
    // Radio is on: keep the songs aside until /radio off.
    radio.held.push(...tracks);
    const first = tracks[0]!;
    const what =
      playlistName !== undefined
        ? `**${escapeMd(truncate(playlistName || "Playlist", 200))}** (${tracks.length} tracks)`
        : trackLine(first);
    const mode = radio.kind === "genre" ? "Genre radio" : "A radio station";
    const embed = new EmbedBuilder()
      .setColor(0xfee75c) // warning yellow
      .setAuthor({ name: "⚠️ Radio is on: added to the queue, but not playing yet" })
      .setDescription(
        `${what}\n\n` +
          `${mode} is playing right now, so your song is **waiting in the queue**.\n` +
          "👉 Turn the radio off with **/radio off** to play your queue.",
      )
      .setFooter({ text: `${radio.held.length} song(s) waiting in the queue` });
    if (first.info.artworkUrl) embed.setThumbnail(first.info.artworkUrl);
    return embed;
  }

  const startsNow = !player.playing && !player.queue.current;
  const positionBefore = player.queue.tracks.length;
  await player.queue.add(tracks);
  if (!player.playing) await player.play({ paused: false });

  const embed = new EmbedBuilder().setColor(BRAND_COLOR);
  const first = tracks[0]!;
  if (playlistName !== undefined) {
    const total = tracks.reduce((sum, t) => sum + (t.info.isStream ? 0 : t.info.duration), 0);
    embed
      .setAuthor({ name: "📃 Playlist queued" })
      .setDescription(`**${escapeMd(truncate(playlistName || "Playlist", 200))}**\n${tracks.length} tracks · ${formatDuration(total)}`);
  } else {
    embed
      .setAuthor({ name: startsNow ? "▶️ Playing" : "➕ Added to queue" })
      .setDescription(trackLine(first));
    if (!startsNow) embed.setFooter({ text: `Position ${positionBefore + 1} in queue` });
  }
  if (first.info.artworkUrl) embed.setThumbnail(first.info.artworkUrl);
  return embed;
}

/** Destroys a player we just created if it ended up with nothing to play. */
export async function cleanupIfIdle(player: Player): Promise<void> {
  if (!player.queue.current && player.queue.tracks.length === 0) await player.destroy("nothingQueued");
}
