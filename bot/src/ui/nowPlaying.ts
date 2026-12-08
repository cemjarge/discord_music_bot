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
import { skipTrack, type Requester } from "../lavalink.js";
import { genreLabel } from "../radio/genres.js";
import { endRadioSession, getRadio } from "../radio/radio.js";
import { flag } from "../radio/stations.js";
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
  if (requester?.id === "radio") return "📻 Radio";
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

  const radio = getRadio(player.guildId);
  const radioName = !radio
    ? null
    : radio.kind === "genre"
      ? `📻 ${genreLabel(radio.genre)} radio`
      : `📻 ${flag(radio.station.countryCode)} ${radio.station.name}`;
  const status = player.paused ? "⏸ Paused" : "🎶 Now playing";
  const station = radio?.kind === "station" ? radio.station : null;

  const embed = new EmbedBuilder()
    .setColor(BRAND_COLOR)
    .setAuthor({ name: truncate(radioName ? `${radioName} · ${status}` : status, 256) })
    .setTitle(truncate(station ? station.name : info.title, 256))
    .setDescription(`${truncate(station ? station.tags.split(",").slice(0, 4).join(", ") || "Live radio" : info.author, 100)}\n\n${position}`)
    .addFields(
      { name: "Requested by", value: requesterLabel(track), inline: true },
      radio
        ? { name: "Waiting", value: `${radio.held.length} song(s) until /radio off`, inline: true }
        : { name: "Up next", value: `${player.queue.tracks.length} track(s)`, inline: true },
      { name: "Loop", value: LOOP_LABEL[player.repeatMode], inline: true },
    )
    .setFooter({
      text: `Volume ${player.volume}% · Autoplay ${getSettings(player.guildId).autoplay ? "on" : "off"}`,
    });
  const url = station ? station.homepage : info.uri;
  const art = station ? station.favicon : info.artworkUrl;
  if (url) embed.setURL(url);
  if (art) embed.setThumbnail(art);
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
      if (getRadio(player.guildId)?.kind === "station") {
        await interaction.reply({ content: "This is a live radio station, so it can't be skipped.", flags: MessageFlags.Ephemeral });
        return;
      }
      await interaction.deferUpdate();
      await skipTrack(player);
      return;
    case "np:stop":
      endRadioSession(player.guildId);
      await interaction.update({ components: [] });
      await player.stopPlaying(true, false);
      await interaction.followUp({ content: `⏹️ Stopped by <@${interaction.user.id}>.`, allowedMentions: { parse: [] } });
      return;
    case "np:loop":
      // In radio mode only "repeat this song" makes sense; looping the queue would replay radio songs.
      await player.setRepeatMode(getRadio(player.guildId) ? (player.repeatMode === "off" ? "track" : "off") : NEXT_LOOP[player.repeatMode]);
      break;
    case "np:shuffle":
      if (!getRadio(player.guildId)) await player.queue.shuffle();
      break;
  }
  await interaction.update({ embeds: [nowPlayingEmbed(player, track)], components: [controlsRow(player)] });
}
