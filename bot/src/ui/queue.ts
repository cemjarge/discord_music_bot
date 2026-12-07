import { ActionRowBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder } from "discord.js";
import type { Player, Track } from "lavalink-client";
import { getSettings } from "../settings.js";
import { formatDuration, trackLine } from "../utils/format.js";
import { BRAND_COLOR, requesterLabel } from "./nowPlaying.js";

const PAGE_SIZE = 10;

export function queueView(player: Player, requestedPage: number) {
  const tracks = player.queue.tracks;
  const pages = Math.max(1, Math.ceil(tracks.length / PAGE_SIZE));
  const page = Math.min(Math.max(requestedPage, 1), pages);
  const start = (page - 1) * PAGE_SIZE;
  const current = player.queue.current;

  const upcoming = tracks
    .slice(start, start + PAGE_SIZE)
    .map((t, i) => `\`${start + i + 1}.\` ${trackLine(t)} · ${requesterLabel(t as Track)}`)
    .join("\n");
  const total = tracks.reduce((sum, t) => sum + (t.info.isStream ? 0 : (t.info.duration ?? 0)), 0);

  const embed = new EmbedBuilder()
    .setColor(BRAND_COLOR)
    .setTitle("🎶 Queue")
    .setDescription(
      [
        current ? `**Now playing:** ${trackLine(current)}` : "**Nothing playing.**",
        "",
        upcoming || "*The queue is empty. Add songs with /play.*",
      ].join("\n"),
    )
    .setFooter({
      text: `Page ${page}/${pages} · ${tracks.length} track(s) · ${formatDuration(total)} · Loop ${player.repeatMode} · Autoplay ${
        getSettings(player.guildId).autoplay ? "on" : "off"
      }`,
    });

  const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder().setCustomId(`queue:${page - 1}`).setEmoji("◀️").setStyle(ButtonStyle.Secondary).setDisabled(page <= 1),
    new ButtonBuilder().setCustomId(`queue:${page + 1}`).setEmoji("▶️").setStyle(ButtonStyle.Secondary).setDisabled(page >= pages),
  );
  return { embeds: [embed], components: pages > 1 ? [row] : [] };
}
