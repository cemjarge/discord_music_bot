import { InteractionContextType, MessageFlags, SlashCommandBuilder } from "discord.js";
import { controlsRow, nowPlayingEmbed } from "../ui/nowPlaying.js";
import { queueView } from "../ui/queue.js";
import { trackLine } from "../utils/format.js";
import { controllablePlayer, replyError } from "./helpers.js";
import type { Command } from "./types.js";
import { getRadio } from "../radio/radio.js";

const guildOnly = [InteractionContextType.Guild];

const queue: Command = {
  category: "Queue",
  usage: "/queue [page]",
  data: new SlashCommandBuilder()
    .setName("queue")
    .setDescription("Show the queue")
    .setContexts(guildOnly)
    .addIntegerOption((o) => o.setName("page").setDescription("Page number").setMinValue(1)),
  async execute(interaction, lavalink) {
    const player = lavalink.getPlayer(interaction.guildId);
    if (!player || (!player.queue.current && player.queue.tracks.length === 0)) {
      return interaction.reply({ content: "The queue is empty. Add songs with /play.", flags: MessageFlags.Ephemeral });
    }
    await interaction.reply(queueView(player, interaction.options.getInteger("page") ?? 1));
  },
};

const nowplaying: Command = {
  category: "Queue",
  data: new SlashCommandBuilder().setName("nowplaying").setDescription("Show the current song").setContexts(guildOnly),
  async execute(interaction, lavalink) {
    const player = lavalink.getPlayer(interaction.guildId);
    const track = player?.queue.current;
    if (!player || !track) return replyError(interaction, "Nothing is playing right now.");
    await interaction.reply({
      embeds: [nowPlayingEmbed(player, track)],
      components: [controlsRow(player)],
      allowedMentions: { parse: [] },
    });
  },
};

const loop: Command = {
  category: "Queue",
  usage: "/loop <off|track|queue>",
  data: new SlashCommandBuilder()
    .setName("loop")
    .setDescription("Repeat the current song or the whole queue")
    .setContexts(guildOnly)
    .addStringOption((o) =>
      o
        .setName("mode")
        .setDescription("Loop mode")
        .setRequired(true)
        .addChoices({ name: "Off", value: "off" }, { name: "Current song", value: "track" }, { name: "Whole queue", value: "queue" }),
    ),
  async execute(interaction, lavalink) {
    const player = await controllablePlayer(interaction, lavalink, false);
    if (!player) return;
    const mode = interaction.options.getString("mode", true) as "off" | "track" | "queue";
    if (mode === "queue" && getRadio(player.guildId)) return replyError(interaction, "Queue loop isn't available while the radio is on.");
    await player.setRepeatMode(mode);
    const text = { off: "➡️ Loop is off.", track: "🔂 Looping the current song.", queue: "🔁 Looping the whole queue." };
    await interaction.reply(text[mode]);
  },
};

const shuffle: Command = {
  category: "Queue",
  data: new SlashCommandBuilder().setName("shuffle").setDescription("Shuffle the upcoming songs").setContexts(guildOnly),
  async execute(interaction, lavalink) {
    const player = await controllablePlayer(interaction, lavalink, false);
    if (!player) return;
    const held = getRadio(player.guildId)?.held;
    const count = held ? held.length : player.queue.tracks.length;
    if (count < 2) return replyError(interaction, "Need at least 2 songs in the queue to shuffle.");
    if (held) {
      for (let i = held.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [held[i], held[j]] = [held[j]!, held[i]!];
      }
    } else {
      await player.queue.shuffle();
    }
    await interaction.reply(`🔀 Shuffled ${count} songs.`);
  },
};

const remove: Command = {
  category: "Queue",
  usage: "/remove <position>",
  data: new SlashCommandBuilder()
    .setName("remove")
    .setDescription("Remove a song from the queue")
    .setContexts(guildOnly)
    .addIntegerOption((o) => o.setName("position").setDescription("Position as shown in /queue").setRequired(true).setMinValue(1)),
  async execute(interaction, lavalink) {
    const player = await controllablePlayer(interaction, lavalink, false);
    if (!player) return;
    const position = interaction.options.getInteger("position", true);
    const held = getRadio(player.guildId)?.held;
    const track = (held ?? player.queue.tracks)[position - 1];
    if (!track) return replyError(interaction, `There's no song at position ${position}.`);
    if (held) held.splice(position - 1, 1);
    else await player.queue.splice(position - 1, 1);
    await interaction.reply({ content: `🗑️ Removed ${trackLine(track)}`, allowedMentions: { parse: [] } });
  },
};

const clear: Command = {
  category: "Queue",
  data: new SlashCommandBuilder().setName("clear").setDescription("Remove all upcoming songs (keeps the current one)").setContexts(guildOnly),
  async execute(interaction, lavalink) {
    const player = await controllablePlayer(interaction, lavalink, false);
    if (!player) return;
    const held = getRadio(player.guildId)?.held;
    const count = held ? held.length : player.queue.tracks.length;
    if (count === 0) return replyError(interaction, "The queue is already empty.");
    if (held) held.length = 0;
    else await player.queue.splice(0, count);
    await interaction.reply(`🧹 Cleared ${count} song(s) from the queue.`);
  },
};

export const queueCommands = [queue, nowplaying, loop, shuffle, remove, clear];
