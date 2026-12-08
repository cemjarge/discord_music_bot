import {
  ActionRowBuilder,
  InteractionContextType,
  MessageFlags,
  SlashCommandBuilder,
  StringSelectMenuBuilder,
  type StringSelectMenuInteraction,
} from "discord.js";
import type { LavalinkManager, Track } from "lavalink-client";
import { escapeMd, formatDuration, parseTimestamp, trackLine, truncate } from "../utils/format.js";
import {
  cleanupIfIdle,
  controllablePlayer,
  enqueue,
  ensurePlayer,
  isUrl,
  isYouTubeUrl,
  replyError,
  searchTracks,
} from "./helpers.js";
import type { Command } from "./types.js";
import { skipTrack } from "../lavalink.js";
import { endRadioSession, getRadio } from "../radio/radio.js";

const guildOnly = [InteractionContextType.Guild];

const play: Command = {
  category: "Music",
  usage: "/play <song name or YouTube link>",
  data: new SlashCommandBuilder()
    .setName("play")
    .setDescription("Play a song or playlist from YouTube (link or search text)")
    .setContexts(guildOnly)
    .addStringOption((o) =>
      o.setName("query").setDescription("YouTube link, playlist link or search text").setRequired(true).setAutocomplete(true),
    ),
  async autocomplete(interaction, lavalink) {
    const focused = interaction.options.getFocused().trim();
    const node = lavalink.nodeManager.leastUsedNodes()[0];
    if (focused.length < 2 || isUrl(focused) || !node) return interaction.respond([]);
    try {
      const res = await Promise.race([
        node.search({ query: focused, source: "ytsearch" }, interaction.user),
        new Promise<never>((_, reject) => setTimeout(() => reject(new Error("timeout")), 2500)),
      ]);
      const choices = res.tracks.slice(0, 10).map((t) => ({
        name: truncate(`${t.info.title} — ${t.info.author} (${t.info.isStream ? "LIVE" : formatDuration(t.info.duration)})`, 100),
        value: t.info.uri && t.info.uri.length <= 100 ? t.info.uri : truncate(focused, 100),
      }));
      await interaction.respond(choices);
    } catch {
      await interaction.respond([]).catch(() => null);
    }
  },
  async execute(interaction, lavalink) {
    const query = interaction.options.getString("query", true);
    if (isUrl(query) && !isYouTubeUrl(query)) {
      return replyError(interaction, "Only YouTube links work with /play. For live radio stations use **/radio station**.");
    }
    await interaction.deferReply();

    const player = await ensurePlayer(lavalink, interaction.guild, interaction.user.id, interaction.channelId);
    if (typeof player === "string") return replyError(interaction, player);

    const res = await searchTracks(player, query, interaction.user).catch((err: Error) => err);
    if (res instanceof Error || res.loadType === "error" || res.loadType === "empty" || res.tracks.length === 0) {
      await cleanupIfIdle(player);
      const reason = res instanceof Error ? res.message : res.exception?.message;
      return replyError(interaction, `No results for **${escapeMd(truncate(query, 100))}**.${reason ? ` (${reason})` : ""}`);
    }

    const tracks = res.tracks as Track[];
    const embed =
      res.loadType === "playlist"
        ? await enqueue(player, tracks, res.playlist?.name ?? res.playlist?.title ?? "Playlist")
        : await enqueue(player, [tracks[0]!]);
    await interaction.editReply({ embeds: [embed] });
  },
};

/** Results of /search, kept briefly so the select menu can queue the chosen track. */
const pendingSearches = new Map<string, { userId: string; tracks: Track[]; expires: number }>();

const search: Command = {
  category: "Music",
  usage: "/search <text>",
  data: new SlashCommandBuilder()
    .setName("search")
    .setDescription("Search YouTube and pick from the top 5 results")
    .setContexts(guildOnly)
    .addStringOption((o) => o.setName("query").setDescription("What to search for").setRequired(true)),
  async execute(interaction, lavalink) {
    const query = interaction.options.getString("query", true);
    if (isUrl(query)) return replyError(interaction, "/search is for search text. Paste YouTube links into /play instead.");
    const node = lavalink.nodeManager.leastUsedNodes()[0];
    if (!node) return replyError(interaction, "The audio server is still starting up. Try again in a few seconds.");
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });

    const res = await node.search({ query, source: "ytsearch" }, interaction.user).catch(() => null);
    const tracks = (res?.tracks ?? []).slice(0, 5);
    if (tracks.length === 0) return replyError(interaction, `No results for **${escapeMd(truncate(query, 100))}**.`);

    for (const [key, value] of pendingSearches) if (value.expires < Date.now()) pendingSearches.delete(key);
    pendingSearches.set(interaction.id, { userId: interaction.user.id, tracks, expires: Date.now() + 5 * 60_000 });

    const menu = new StringSelectMenuBuilder()
      .setCustomId(`search:${interaction.id}`)
      .setPlaceholder("Pick a song to queue")
      .addOptions(
        tracks.map((t, i) => ({
          label: truncate(`${i + 1}. ${t.info.title}`, 100),
          description: truncate(`${t.info.author} · ${t.info.isStream ? "LIVE" : formatDuration(t.info.duration)}`, 100),
          value: String(i),
        })),
      );
    await interaction.editReply({
      content: `🔎 Results for **${escapeMd(truncate(query, 100))}**:`,
      components: [new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(menu)],
    });
  },
};

export async function handleSearchSelect(
  interaction: StringSelectMenuInteraction<"cached">,
  lavalink: LavalinkManager,
): Promise<void> {
  const key = interaction.customId.slice("search:".length);
  const pending = pendingSearches.get(key);
  const track = pending?.tracks[Number(interaction.values[0])];
  if (!pending || !track) {
    await interaction.update({ content: "This search expired. Run /search again.", components: [] });
    return;
  }
  const player = await ensurePlayer(lavalink, interaction.guild, interaction.user.id, interaction.channelId);
  if (typeof player === "string") {
    await interaction.reply({ content: `❌ ${player}`, flags: MessageFlags.Ephemeral });
    return;
  }
  pendingSearches.delete(key);
  await interaction.update({ content: `✅ Picked ${trackLine(track)}`, components: [] });
  const embed = await enqueue(player, [track]);
  await interaction.followUp({ embeds: [embed] });
}

const pause: Command = {
  category: "Music",
  data: new SlashCommandBuilder().setName("pause").setDescription("Pause the music").setContexts(guildOnly),
  async execute(interaction, lavalink) {
    const player = await controllablePlayer(interaction, lavalink);
    if (!player) return;
    if (player.paused) return replyError(interaction, "Already paused. Use /resume.");
    await player.pause();
    await interaction.reply("⏸️ Paused.");
  },
};

const resume: Command = {
  category: "Music",
  data: new SlashCommandBuilder().setName("resume").setDescription("Resume the music").setContexts(guildOnly),
  async execute(interaction, lavalink) {
    const player = await controllablePlayer(interaction, lavalink);
    if (!player) return;
    if (!player.paused) return replyError(interaction, "The music isn't paused.");
    await player.resume();
    await interaction.reply("▶️ Resumed.");
  },
};

const skip: Command = {
  category: "Music",
  usage: "/skip [to]",
  data: new SlashCommandBuilder()
    .setName("skip")
    .setDescription("Skip the current song")
    .setContexts(guildOnly)
    .addIntegerOption((o) => o.setName("to").setDescription("Jump to this position in the queue").setMinValue(1)),
  async execute(interaction, lavalink) {
    const player = await controllablePlayer(interaction, lavalink);
    if (!player) return;
    const to = interaction.options.getInteger("to");
    const skipped = player.queue.current!;
    if (to !== null) {
      if (getRadio(player.guildId)) return replyError(interaction, "You can't jump ahead while the radio is on. Use /skip.");
      if (to > player.queue.tracks.length) return replyError(interaction, `The queue only has ${player.queue.tracks.length} track(s).`);
      await player.skip(to);
    } else if ((await skipTrack(player)) === "live") {
      return replyError(interaction, "This is a live radio station, so it can't be skipped. Use /radio station to switch.");
    }
    await interaction.reply({ content: `⏭️ Skipped ${trackLine(skipped)}`, allowedMentions: { parse: [] } });
  },
};

const stop: Command = {
  category: "Music",
  data: new SlashCommandBuilder().setName("stop").setDescription("Stop the music and clear the queue").setContexts(guildOnly),
  async execute(interaction, lavalink) {
    const player = await controllablePlayer(interaction, lavalink, false);
    if (!player) return;
    endRadioSession(player.guildId);
    await player.stopPlaying(true, false);
    await interaction.reply("⏹️ Stopped and cleared the queue.");
  },
};

const seek: Command = {
  category: "Music",
  usage: "/seek <1:30>",
  data: new SlashCommandBuilder()
    .setName("seek")
    .setDescription("Jump to a time in the current song")
    .setContexts(guildOnly)
    .addStringOption((o) => o.setName("time").setDescription("e.g. 90, 1:30 or 1:02:03").setRequired(true)),
  async execute(interaction, lavalink) {
    const player = await controllablePlayer(interaction, lavalink);
    if (!player) return;
    const track = player.queue.current!;
    if (!track.info.isSeekable || track.info.isStream) return replyError(interaction, "This track can't be seeked.");
    const ms = parseTimestamp(interaction.options.getString("time", true));
    if (ms === null) return replyError(interaction, "Use a time like `90`, `1:30` or `1:02:03`.");
    if (ms >= track.info.duration) return replyError(interaction, `The song is only ${formatDuration(track.info.duration)} long.`);
    await player.seek(ms);
    await interaction.reply(`⏩ Jumped to \`${formatDuration(ms)}\`.`);
  },
};

const volume: Command = {
  category: "Music",
  usage: "/volume <0-150>",
  data: new SlashCommandBuilder()
    .setName("volume")
    .setDescription("Set the volume (100 = original, best quality)")
    .setContexts(guildOnly)
    .addIntegerOption((o) => o.setName("percent").setDescription("0-150").setRequired(true).setMinValue(0).setMaxValue(150)),
  async execute(interaction, lavalink) {
    const player = await controllablePlayer(interaction, lavalink, false);
    if (!player) return;
    const percent = interaction.options.getInteger("percent", true);
    await player.setVolume(percent);
    const icon = percent === 0 ? "🔇" : percent < 50 ? "🔉" : "🔊";
    await interaction.reply(`${icon} Volume set to **${percent}%**.`);
  },
};

const leave: Command = {
  category: "Music",
  data: new SlashCommandBuilder().setName("leave").setDescription("Disconnect from the voice channel").setContexts(guildOnly),
  async execute(interaction, lavalink) {
    const player = await controllablePlayer(interaction, lavalink, false);
    if (!player) return;
    await player.destroy("leaveCommand");
    await interaction.reply("👋 Bye!");
  },
};

export const musicCommands = [play, search, pause, resume, skip, stop, seek, volume, leave];
