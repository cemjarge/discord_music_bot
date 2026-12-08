import { EmbedBuilder, InteractionContextType, SlashCommandBuilder } from "discord.js";
import { genreLabel, resolveGenre, searchGenres } from "../radio/genres.js";
import { startGenreRadio, startStationRadio, stopRadio } from "../radio/radio.js";
import { flag, getStation, isUuid, searchStations, stationLabel } from "../radio/stations.js";
import { BRAND_COLOR } from "../ui/nowPlaying.js";
import { escapeMd, truncate } from "../utils/format.js";
import { cleanupIfIdle, controllablePlayer, ensurePlayer, isUrl, replyError } from "./helpers.js";
import type { Command } from "./types.js";

const radio: Command = {
  category: "Radio",
  usage: "/radio genre · /radio station · /radio off",
  data: new SlashCommandBuilder()
    .setName("radio")
    .setDescription("Radio mode: endless music by genre, or live radio stations")
    .setContexts([InteractionContextType.Guild])
    .addSubcommand((s) =>
      s
        .setName("genre")
        .setDescription("Endless music from a genre (or type any artist or style)")
        .addStringOption((o) =>
          o.setName("genre").setDescription("Pick a genre, or type your own").setRequired(true).setAutocomplete(true),
        ),
    )
    .addSubcommand((s) =>
      s
        .setName("station")
        .setDescription("Listen to a live radio station (Turkish stations first)")
        .addStringOption((o) =>
          o
            .setName("station")
            .setDescription("Station name or style, e.g. kral, power, rock, jazz")
            .setRequired(true)
            .setAutocomplete(true),
        ),
    )
    .addSubcommand((s) => s.setName("off").setDescription("Turn the radio off and play the songs that were waiting")),

  async autocomplete(interaction) {
    const sub = interaction.options.getSubcommand();
    const focused = interaction.options.getFocused().trim();

    if (sub === "genre") {
      const matches = searchGenres(focused).map((g) => ({
        name: truncate(`${genreLabel(g)} · ${g.category}`, 100),
        value: g.id,
      }));
      const custom = focused && !isUrl(focused) ? [{ name: truncate(`✨ Custom radio: "${focused}"`, 100), value: truncate(focused, 100) }] : [];
      // Custom entry goes first only when nothing matches, otherwise last.
      const choices = matches.length ? [...matches.slice(0, 24), ...custom] : custom;
      return interaction.respond(choices.slice(0, 25));
    }

    if (sub === "station") {
      const stations = await searchStations(focused).catch(() => []);
      return interaction.respond(
        stations.slice(0, 25).map((s) => ({ name: truncate(stationLabel(s), 100), value: s.uuid })),
      );
    }
    return interaction.respond([]);
  },

  async execute(interaction, lavalink) {
    const sub = interaction.options.getSubcommand();

    if (sub === "off") {
      const player = await controllablePlayer(interaction, lavalink, false);
      if (!player) return;
      const waiting = await stopRadio(player);
      if (waiting === null) return replyError(interaction, "The radio isn't on.");
      return interaction.reply(
        waiting > 0 ? `📻 Radio off. Playing your ${waiting} waiting song(s).` : "📻 Radio off.",
      );
    }

    if (sub === "genre" && isUrl(interaction.options.getString("genre", true))) {
      return replyError(interaction, "Pick a genre or type a style or artist, not a link.");
    }
    await interaction.deferReply();
    const player = await ensurePlayer(lavalink, interaction.guild, interaction.user.id, interaction.channelId);
    if (typeof player === "string") return replyError(interaction, player);

    if (sub === "genre") {
      const genre = resolveGenre(interaction.options.getString("genre", true));
      const ok = await startGenreRadio(player, genre).catch((err) => {
        console.warn("[radio] start failed:", err);
        return false;
      });
      if (!ok) {
        await cleanupIfIdle(player);
        return replyError(interaction, `Couldn't find songs for **${escapeMd(genre.name)}**. Try another genre.`);
      }
      const embed = new EmbedBuilder()
        .setColor(BRAND_COLOR)
        .setAuthor({ name: "📻 Radio on" })
        .setTitle(`${genreLabel(genre)} radio`)
        .setDescription(
          "Endless music, with no repeats. Press ⏭️ to skip any song.\n" +
            "Songs added with /play wait until you use **/radio off**.",
        );
      return interaction.editReply({ embeds: [embed] });
    }

    // station
    const value = interaction.options.getString("station", true);
    const station = isUuid(value) ? await getStation(value) : ((await searchStations(value).catch(() => []))[0] ?? null);
    if (!station) {
      await cleanupIfIdle(player);
      return replyError(interaction, `No radio station found for **${escapeMd(truncate(value, 80))}**.`);
    }
    const ok = await startStationRadio(player, station).catch(() => false);
    if (!ok) {
      await cleanupIfIdle(player);
      return replyError(interaction, `**${escapeMd(station.name)}** isn't streaming right now. Try another station.`);
    }
    const embed = new EmbedBuilder()
      .setColor(BRAND_COLOR)
      .setAuthor({ name: "📻 Live radio" })
      .setTitle(`${flag(station.countryCode)} ${truncate(station.name, 200)}`)
      .setDescription(
        `${stationLabel(station)}\n\nThis is a live stream, so songs can't be skipped. ` +
          "Switch with **/radio station**, or stop with **/radio off**.",
      );
    if (station.homepage) embed.setURL(station.homepage);
    if (station.favicon) embed.setThumbnail(station.favicon);
    return interaction.editReply({ embeds: [embed] });
  },
};

export const radioCommands = [radio];
