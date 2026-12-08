import { buildHelp, extraCommands } from "./extras.js";
import { musicCommands } from "./music.js";
import { queueCommands } from "./queue.js";
import { radioCommands } from "./radio.js";
import type { Command } from "./types.js";

export const commandList: Command[] = [...musicCommands, ...queueCommands, ...radioCommands, ...extraCommands];
export const commands = new Map(commandList.map((c) => [c.data.name, c]));
buildHelp(commandList);
