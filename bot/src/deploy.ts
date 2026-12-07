import { REST, Routes } from "discord.js";
import { commandList } from "./commands/index.js";
import { config } from "./config.js";

/** Registers slash commands. Guild commands update instantly; global ones can take a while to show up. */
export async function deployCommands(): Promise<void> {
  const rest = new REST().setToken(config.token);
  const body = commandList.map((c) => c.data.toJSON());
  if (config.devGuildId) {
    await rest.put(Routes.applicationGuildCommands(config.clientId, config.devGuildId), { body });
    console.log(`[commands] registered ${body.length} commands to guild ${config.devGuildId}`);
  } else {
    await rest.put(Routes.applicationCommands(config.clientId), { body });
    console.log(`[commands] registered ${body.length} global commands`);
  }
}
