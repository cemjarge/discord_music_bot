import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder,
  MessageFlags,
  type ButtonInteraction,
  type Client,
  type Message,
} from "discord.js";
import type { LavalinkManager, Player, Track } from "lavalink-client";
import type { Requester } from "../lavalink.js";
import { getSettings } from "../settings.js";
import { formatDuration, progressBar, truncate } from "../utils/format.js";
import { checkSameChannel } from "../utils/voice.js";

const NP_KEY = "nowPlayingMessage";
interface NpRef {
  channelId: string;
  messageId: string;
}

export const BRAND_COLOR = 0xff0033;

async function getTextChannel(client: Client, channelId: string | null | undefined) {
  if (!channelId) return null;
  const channel = client.channels.cache.get(channelId) ?? (await client.channels.fetch(channelId).catch(() => null));
  return channel?.isSendable() ? channel : null;
}

export async function sendToPlayerChannel(client: Client, player: Player, content: string): Promise<Message | null> {
  const channel = await getTextChannel(client, player.textChannelId);
  if (!channel) return null;
  return channel.send({ content, allowedMentions: { parse: [] } }).catch(() => null);
}

export function requesterLabel(track: Track): string {
  const requester = track.requester as Requester | undefined;
  if (!requester || requester.id === "autoplay") return "🤖 Autoplay";
  return `<@${requester.id}>`;
}

const LOOP_LABEL = { off: "Off", track: "🔂 Track", queue: "🔁 Queue" } as const;

export function nowPlayingEmbed(player: Player, track: Track): EmbedBuilder {
  const { info } = track;
  const length = info.isStream ? "🔴 LIVE" : formatDuration(info.duration);
  const position = info.isStream
    ? "🔴 LIVE"
    : `${progressBar(player.position, info.duration)}\n\`${formatDuration(player.position)} / ${length}\``;

  const embed = new EmbedBuilder()
    .setColor(BRAND_COLOR)
    .setAuthor({ name: player.paused ? "⏸ Paused" : "🎶 Now playing" })
    .setTitle(truncate(info.title, 256))
    .setDescription(`${truncate(info.author, 100)}\n\n${position}`)
    .addFields(
      { name: "Requested by", value: requesterLabel(track), inline: true },
      { name: "Up next", value: `${player.queue.tracks.length} track(s)`, inline: true },
      { name: "Loop", value: LOOP_LABEL[player.repeatMode], inline: true },
    )
    .setFooter({
      text: `Volume ${player.volume}% · Autoplay ${getSettings(player.guildId).autoplay ? "on" : "off"}`,
    });
  if (info.uri) embed.setURL(info.uri);
  if (info.artworkUrl) embed.setThumbnail(info.artworkUrl);
  return embed;
}

export function controlsRow(player: Player): ActionRowBuilder<ButtonBuilder> {
  return new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder()
      .setCustomId("np:pause")
      .setEmoji(player.paused ? "▶️" : "⏸️")
      .setStyle(player.paused ? ButtonStyle.Success : ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("np:skip").setEmoji("⏭️").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("np:stop").setEmoji("⏹️").setStyle(ButtonStyle.Danger),
    new ButtonBuilder()
      .setCustomId("np:loop")
      .setEmoji(player.repeatMode === "track" ? "🔂" : "🔁")
      .setStyle(player.repeatMode === "off" ? ButtonStyle.Secondary : ButtonStyle.Primary),
    new ButtonBuilder().setCustomId("np:shuffle").setEmoji("🔀").setStyle(ButtonStyle.Secondary),
  );
}

/** Removes the buttons from the last now-playing message so stale controls aren't left around. */
export async function clearNowPlaying(client: Client, player: Player): Promise<void> {
  const ref = player.get<NpRef | undefined>(NP_KEY);
  if (!ref) return;
  player.set(NP_KEY, undefined);
  const channel = await getTextChannel(client, ref.channelId);
  if (!channel || !("messages" in channel)) return;
  await channel.messages.edit(ref.messageId, { components: [] }).catch(() => null);
}

export async function sendNowPlaying(client: Client, player: Player, track: Track): Promise<void> {
  await clearNowPlaying(client, player);
  const channel = await getTextChannel(client, player.textChannelId);
  if (!channel) return;
  const message = await channel
    .send({ embeds: [nowPlayingEmbed(player, track)], components: [controlsRow(player)], allowedMentions: { parse: [] } })
    .catch(() => null);
  if (message) player.set(NP_KEY, { channelId: message.channelId, messageId: message.id } satisfies NpRef);
}

const NEXT_LOOP = { off: "track", track: "queue", queue: "off" } as const;

export async function handleNowPlayingButton(interaction: ButtonInteraction, lavalink: LavalinkManager): Promise<void> {
  const player = interaction.guildId ? lavalink.getPlayer(interaction.guildId) : undefined;
  const track = player?.queue.current;
  if (!player || !track) {
    await interaction.update({ components: [] }).catch(() => null);
    return;
  }

  const denied = checkSameChannel(interaction.guild, interaction.user.id, player);
  if (denied) {
    await interaction.reply({ content: denied, flags: MessageFlags.Ephemeral });
    return;
  }

  switch (interaction.customId) {
    case "np:pause":
      if (player.paused) await player.resume();
      else await player.pause();
      break;
    case "np:skip":
      await interaction.deferUpdate();
      if (player.queue.tracks.length > 0) await player.skip();
      else await player.stopPlaying(false, true); // lets autoplay kick in if enabled
      return;
    case "np:stop":
      await interaction.update({ components: [] });
      await player.stopPlaying(true, false);
      await interaction.followUp({ content: `⏹️ Stopped by <@${interaction.user.id}>.`, allowedMentions: { parse: [] } });
      return;
    case "np:loop":
      await player.setRepeatMode(NEXT_LOOP[player.repeatMode]);
      break;
    case "np:shuffle":
      await player.queue.shuffle();
      break;
  }
  await interaction.update({ embeds: [nowPlayingEmbed(player, track)], components: [controlsRow(player)] });
}
