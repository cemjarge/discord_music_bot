import { buildHelp, extraCommands } from "./extras.js";
import { musicCommands } from "./music.js";
import { queueCommands } from "./queue.js";
import type { Command } from "./types.js";

export const commandList: Command[] = [...musicCommands, ...queueCommands, ...extraCommands];
export const commands = new Map(commandList.map((c) => [c.data.name, c]));
buildHelp(commandList);
