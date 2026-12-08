import { EmbedBuilder, InteractionContextType, MessageFlags, SlashCommandBuilder } from "discord.js";
import { FilterManager } from "lavalink-client";
import { updateSettings } from "../settings.js";
import { BRAND_COLOR } from "../ui/nowPlaying.js";
import { controllablePlayer } from "./helpers.js";
import type { Command } from "./types.js";

const guildOnly = [InteractionContextType.Guild];

const autoplay: Command = {
  category: "Extras",
  usage: "/autoplay <on|off>",
  data: new SlashCommandBuilder()
    .setName("autoplay")
    .setDescription("When the queue runs out, keep playing related songs (off by default)")
    .setContexts(guildOnly)
    .addStringOption((o) =>
      o.setName("mode").setDescription("On or off").setRequired(true).addChoices({ name: "On", value: "on" }, { name: "Off", value: "off" }),
    ),
  async execute(interaction) {
    const enabled = interaction.options.getString("mode", true) === "on";
    updateSettings(interaction.guildId, { autoplay: enabled });
    await interaction.reply(
      enabled
        ? "🤖 Autoplay is **on**. When the queue runs out I'll keep playing related songs."
        : "🤖 Autoplay is **off**. I'll stop when the queue runs out.",
    );
  },
};

const FILTERS = {
  off: "No filter",
  bassboost: "Bass boost",
  nightcore: "Nightcore",
  vaporwave: "Vaporwave",
  "8d": "8D audio",
} as const;
type FilterName = keyof typeof FILTERS;

const filter: Command = {
  category: "Extras",
  usage: "/filter <name>",
  data: new SlashCommandBuilder()
    .setName("filter")
    .setDescription("Apply an audio effect")
    .setContexts(guildOnly)
    .addStringOption((o) =>
      o
        .setName("name")
        .setDescription("Effect")
        .setRequired(true)
        .addChoices(...Object.entries(FILTERS).map(([value, name]) => ({ name, value }))),
    ),
  async execute(interaction, lavalink) {
    const player = await controllablePlayer(interaction, lavalink, false);
    if (!player) return;
    const name = interaction.options.getString("name", true) as FilterName;
    await interaction.deferReply();

    const fm = player.filterManager;
    await fm.resetFilters();
    switch (name) {
      case "bassboost":
        await fm.setEQ(FilterManager.EQList.BassboostMedium);
        break;
      case "nightcore":
        await fm.toggleNightcore();
        break;
      case "vaporwave":
        await fm.toggleVaporwave();
        break;
      case "8d":
        await fm.toggleRotation(0.2);
        break;
      case "off":
        break;
    }
    await interaction.editReply(name === "off" ? "🎚️ Filters cleared." : `🎚️ **${FILTERS[name]}** enabled. Use \`/filter No filter\` to turn it off.`);
  },
};

// /help is built from the other commands so it never goes out of date.
let helpEmbed: EmbedBuilder | null = null;
export function buildHelp(commands: Command[]): void {
  const sections = (["Music", "Queue", "Radio", "Extras"] as const).map((category) => ({
    name: category,
    value: commands
      .filter((c) => c.category === category)
      .map((c) => `\`${c.usage ?? `/${c.data.name}`}\` – ${c.data.description}`)
      .join("\n"),
  }));
  helpEmbed = new EmbedBuilder()
    .setColor(BRAND_COLOR)
    .setTitle("🎵 Music bot commands")
    .setDescription(
      "Paste a YouTube link (song or playlist) or just type what you want to hear: `/play never gonna give you up`.\n" +
        "Tip: for the best sound, keep the volume at 100%, use no filter, and raise the voice channel's bitrate.",
    )
    .addFields(sections);
}

const help: Command = {
  category: "Extras",
  data: new SlashCommandBuilder().setName("help").setDescription("Show all commands").setContexts(guildOnly),
  async execute(interaction) {
    await interaction.reply({ embeds: helpEmbed ? [helpEmbed] : [], flags: MessageFlags.Ephemeral });
  },
};

export const extraCommands = [autoplay, filter, help];
