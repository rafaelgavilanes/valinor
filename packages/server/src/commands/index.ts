import { adminCommands } from './admin';
import { attrCommands } from './attrs';
import { commCommands } from './comm';
import { doorCommands } from './doors';
import { fightCommands } from './fight';
import { infoCommands } from './info';
import { itemCommands } from './items';
import { configCommands } from './config';
import { playCommands } from './play';
import { compareCommands, lookCommands } from './look';
import { movementCommands } from './movement';
import { npcCommands } from './npc';
import { positionCommands } from './position';
import { skillCommands } from './skills';
import { groupCommands } from './group';
import { socialCommands } from './social';
import { CommandRegistry } from './registry';
import { systemCommands } from './system';
import { tradeCommands } from './trade';

/** Builds the command table. The order below is the abbreviation priority. */
export function buildCommands(): CommandRegistry {
  const registry = new CommandRegistry();
  registry.add(
    ...movementCommands,
    ...lookCommands,
    ...infoCommands,
    ...fightCommands,
    ...skillCommands,
    ...itemCommands,
    ...doorCommands,
    ...tradeCommands,
    ...npcCommands,
    ...commCommands,
    ...groupCommands,
    ...socialCommands,
    ...positionCommands,
    ...systemCommands,
    ...attrCommands,
    ...compareCommands,
    ...configCommands,
    ...playCommands,
    ...adminCommands,
  );
  return registry;
}
