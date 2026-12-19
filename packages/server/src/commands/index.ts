import { adminCommands } from './admin';
import { commCommands } from './comm';
import { infoCommands } from './info';
import { lookCommands } from './look';
import { movementCommands } from './movement';
import { npcCommands } from './npc';
import { positionCommands } from './position';
import { CommandRegistry } from './registry';
import { systemCommands } from './system';

/** Builds the command table. The order below is the abbreviation priority. */
export function buildCommands(): CommandRegistry {
  const registry = new CommandRegistry();
  registry.add(...movementCommands, ...lookCommands, ...infoCommands, ...npcCommands, ...commCommands, ...positionCommands, ...systemCommands, ...adminCommands);
  return registry;
}
