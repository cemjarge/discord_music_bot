import type { Guild } from "discord.js";
import type { Player } from "lavalink-client";

/** The voice channel the user is currently in (needs the GuildVoiceStates intent). */
export function userVoiceChannelId(guild: Guild | null, userId: string): string | null {
  return guild?.voiceStates.cache.get(userId)?.channelId ?? null;
}

/** Returns an error message if the user may not control this player, otherwise null. */
export function checkSameChannel(guild: Guild | null, userId: string, player: Player): string | null {
  const channelId = userVoiceChannelId(guild, userId);
  if (!channelId) return "Join a voice channel first.";
  if (player.voiceChannelId && channelId !== player.voiceChannelId) {
    return `You need to be in <#${player.voiceChannelId}> to control the music.`;
  }
  return null;
}
