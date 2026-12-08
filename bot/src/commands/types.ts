import type {
  AutocompleteInteraction,
  ChatInputCommandInteraction,
  RESTPostAPIChatInputApplicationCommandsJSONBody,
} from "discord.js";
import type { LavalinkManager } from "lavalink-client";

export interface Command {
  data: { name: string; description: string; toJSON(): RESTPostAPIChatInputApplicationCommandsJSONBody };
  /** Shown in /help, grouped by category. */
  category: "Music" | "Queue" | "Radio" | "Extras";
  usage?: string;
  execute(interaction: ChatInputCommandInteraction<"cached">, lavalink: LavalinkManager): Promise<unknown>;
  autocomplete?(interaction: AutocompleteInteraction<"cached">, lavalink: LavalinkManager): Promise<unknown>;
}
