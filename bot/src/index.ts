import { writeFileSync } from "node:fs";
import { ActivityType, Client, Events, GatewayIntentBits, MessageFlags, type Interaction } from "discord.js";
import { commands } from "./commands/index.js";
import { handleSearchSelect } from "./commands/music.js";
import { config } from "./config.js";
import { deployCommands } from "./deploy.js";
import { createLavalink } from "./lavalink.js";
import { handleNowPlayingButton } from "./ui/nowPlaying.js";
import { queueView } from "./ui/queue.js";

// Only non-privileged intents are needed: slash commands don't read message content.
const client = new Client({
  intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildVoiceStates],
  presence: { activities: [{ name: "/play", type: ActivityType.Listening }] },
});
const lavalink = createLavalink(client);

client.on("raw", (packet) => void lavalink.sendRawData(packet));

client.once(Events.ClientReady, async (ready) => {
  console.log(`[discord] logged in as ${ready.user.tag} in ${ready.guilds.cache.size} server(s)`);
  await lavalink.init({ id: ready.user.id, username: ready.user.username });
  await deployCommands().catch((err) => console.error("[commands] failed to register:", err));
});

async function handleInteraction(interaction: Interaction): Promise<void> {
  if (!interaction.inCachedGuild()) {
    if (interaction.isRepliable()) await interaction.reply({ content: "Use me inside a server.", flags: MessageFlags.Ephemeral });
    return;
  }

  if (interaction.isChatInputCommand()) {
    await commands.get(interaction.commandName)?.execute(interaction, lavalink);
  } else if (interaction.isAutocomplete()) {
    await commands.get(interaction.commandName)?.autocomplete?.(interaction, lavalink);
  } else if (interaction.isButton()) {
    if (interaction.customId.startsWith("np:")) {
      await handleNowPlayingButton(interaction, lavalink);
    } else if (interaction.customId.startsWith("queue:")) {
      const player = lavalink.getPlayer(interaction.guildId);
      if (!player) {
        await interaction.update({ components: [] });
        return;
      }
      await interaction.update(queueView(player, Number(interaction.customId.split(":")[1])));
    }
  } else if (interaction.isStringSelectMenu() && interaction.customId.startsWith("search:")) {
    await handleSearchSelect(interaction, lavalink);
  }
}

client.on(Events.InteractionCreate, async (interaction) => {
  try {
    await handleInteraction(interaction);
  } catch (err) {
    console.error("[interaction] error:", err);
    if (!interaction.isRepliable()) return;
    const payload = { content: "❌ Something went wrong. Please try again.", flags: MessageFlags.Ephemeral } as const;
    await (interaction.deferred || interaction.replied ? interaction.followUp(payload) : interaction.reply(payload)).catch(() => null);
  }
});

// Docker healthcheck: write a heartbeat while Discord and Lavalink are both connected.
setInterval(() => {
  if (client.isReady() && lavalink.useable) writeFileSync("/tmp/healthy", String(Date.now()));
}, 15_000);

process.on("unhandledRejection", (err) => console.error("[process] unhandled rejection:", err));

async function shutdown(signal: string): Promise<void> {
  console.log(`[process] ${signal} received, shutting down`);
  await Promise.allSettled([...lavalink.players.values()].map((p) => p.destroy("shutdown")));
  await client.destroy();
  process.exit(0);
}
process.once("SIGTERM", () => void shutdown("SIGTERM"));
process.once("SIGINT", () => void shutdown("SIGINT"));

await client.login(config.token);
