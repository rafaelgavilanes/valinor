/**
 * Wire protocol between client and server: JSON over WebSocket, one message per frame.
 * All strings are plain text. Clients must render them with textContent, never as HTML.
 */

export const PROTOCOL_VERSION = 6;

export const LIMITS = {
  /** Longest command text the server accepts, in characters. */
  commandLength: 300,
  /** Largest frame the server accepts, in bytes. */
  frameBytes: 4096,
  /** Buttons a player may choose for the screen, and how long a name and its command may be. */
  padButtons: 12,
  padLabel: 9,
  padCommand: 160,
  /** Commands a client may queue before the server starts dropping them. */
  commandQueue: 20,
  /** Sustained commands per second per connection. */
  commandsPerSecond: 8,
  /** Lines the server replays after a reconnection. */
  replayLines: 50,
} as const;

export const DIRECTIONS = ['north', 'south', 'east', 'west', 'up', 'down'] as const;
export type Direction = (typeof DIRECTIONS)[number];

// ---------------------------------------------------------------- client → server

export interface HelloMsg {
  t: 'hello';
  protocol: number;
  /** Supabase access token (or a dev token when the server runs in dev auth mode). */
  token: string;
}

/** The only way to act in the game: buttons and taps send the same text a player would type. */
export interface CmdMsg {
  t: 'cmd';
  text: string;
  /** Set on a step of a path: the server answers with `step`, saying whether the character changed rooms. */
  step?: number;
}

export interface PingMsg {
  t: 'ping';
  ts: number;
}

/** A button the player chose for the screen: what it shows and what it types. */
export interface PadButton {
  label: string;
  cmd: string;
}

/**
 * How the player likes the screen. It is kept with the character, so that it follows from one device to another.
 * The server only stores it: nothing here changes the game.
 */
export interface Prefs {
  pad?: { dirs: boolean; list: PadButton[] };
  padClosed?: boolean;
  questOpen?: boolean;
  sound?: boolean;
  vibrate?: boolean;
}

export interface PrefsMsg {
  t: 'prefs';
  prefs: Prefs;
}

export type ClientMsg = HelloMsg | CmdMsg | PingMsg | PrefsMsg;

// ---------------------------------------------------------------- server → client

/** Style class of a line of text. The client maps each to a colour. */
export type TextClass =
  | 'plain'
  | 'echo'
  | 'room'
  | 'desc'
  | 'exits'
  | 'player'
  | 'npc'
  | 'mob'
  | 'item'
  | 'say'
  | 'shout'
  | 'chat'
  | 'tell'
  /** What the group says among itself. */
  | 'gchat'
  | 'emote'
  /** News of a quest: offered, a step done, finished. */
  | 'quest'
  | 'good'
  | 'bad'
  | 'hit'
  | 'damage'
  | 'miss'
  | 'title'
  | 'system'
  /** The status line a player asked for with PROMPT. */
  | 'prompt';

/** A command offered by a tap: on a miniature, or on a line of text such as an inventory entry. */
export interface TapAction {
  cmd: string;
  label: string;
}

export type CardTone = 'hp' | 'mana' | 'move' | 'xp';

/** One block of a card. The client lays each kind out; the server only says what there is to show. */
export type CardPart =
  /** A small heading over the blocks that follow. */
  | { k: 'head'; s: string }
  /** A paragraph. Words in capitals are commands and are shown as such. */
  | { k: 'text'; s: string }
  /** Something measured against a maximum: life, mana, experience. */
  | { k: 'bars'; items: Array<{ l: string; v: number; max: number; tone: CardTone; note?: string }> }
  /** Short label-and-value pairs, laid out in a grid. */
  | { k: 'stats'; items: Array<{ l: string; v: string }> }
  /** A list: a name, an optional line under it, an optional value on the right, and what a tap offers. */
  | { k: 'rows'; items: Array<{ l: string; s?: string; r?: string; a?: TapAction[]; dim?: boolean }> }
  /** Small buttons that type a command. */
  | { k: 'chips'; items: TapAction[] }
  /** A closing remark, quieter than a paragraph. */
  | { k: 'note'; s: string };

/** A help page with its structure, so that the help screen can lay it out. */
export interface Card {
  title: string;
  sub?: string;
  parts: CardPart[];
}

/** Colours for a piece of a line. They say what the piece is; the screen decides how it looks. */
export type SpanClass = 'head' | 'label' | 'value' | 'dim' | 'hp' | 'mana' | 'move' | 'xp' | 'gold' | 'good' | 'bad' | 'cmd';
export interface TextSpan {
  c?: SpanClass;
  s: string;
}

export interface TextLine {
  c: TextClass;
  /** The text. For a help page, the same content as plain lines, for whoever cannot show the page. */
  s: string;
  /** Commands a tap on this line offers. The first is the default. */
  a?: TapAction[];
  /** The same text as `s`, cut into pieces with a colour each. */
  r?: TextSpan[];
  /** A help page. It is shown on the help screen, not in the log. */
  card?: Card;
}

export interface WelcomeMsg {
  t: 'welcome';
  protocol: number;
  game: string;
  role: 'player' | 'admin';
}

export interface MenuOption {
  /** Text sent back as a `cmd` when the option is chosen. */
  cmd: string;
  label: string;
  hint?: string;
  disabled?: boolean;
  /** The choice that moves the flow forward, drawn with emphasis. */
  primary?: boolean;
}

/** A question outside the game world: character list, creation steps. */
export interface MenuMsg {
  t: 'menu';
  id: string;
  title: string;
  lines: string[];
  /** Why the previous answer was refused, when it was. */
  error?: string;
  options: MenuOption[];
  /** Present when the answer is free text (a name). */
  input?: { placeholder: string; maxLength: number };
}

export interface TextMsg {
  t: 'text';
  lines: TextLine[];
  /** True when these lines are a replay sent after a reconnection. */
  replay?: boolean;
}

export interface ExitView {
  dir: Direction;
  /** Door state, when the exit has a door. */
  door?: 'open' | 'closed' | 'locked';
}

/** One piece of scenery placed on the floor of a room. */
export interface SceneProp {
  piece: PieceName;
  /** Position on the floor: x from -5 (west) to 5 (east), z from -4 (north) to 4 (south). */
  at: [number, number];
  scale?: number;
  /** Rotation around the vertical axis, in degrees. */
  rot?: number;
  /** Main colour, as #rrggbb, for pieces that take one (banner, rug, tent, stall, flowers, tapestry, crystal…). */
  color?: string;
  /** Command sent when the piece is tapped: a sign to read, a chest to open. */
  tap?: string;
}

/** Data-driven description of the 3D diorama of a room. Interpreted only by the client. */
export interface SceneSpec {
  kind: SceneKind;
  /** Scatters the automatic decoration (trees, rocks, flowers) the same way every time. Another seed, another look. */
  seed?: number;
  /** Sides with a worn path on the ground, in outdoor sceneries. Defaults to the exits. */
  paths?: Direction[];
  props?: SceneProp[];
  /** Hour and weather of the picture. Defaults to the scenery's own (day outdoors). */
  mood?: SceneMood;
  /** Floor, when it is not the scenery's usual one. */
  floor?: SceneFloor;
  /** How the walls of an indoor scenery are built. */
  walls?: SceneWalls;
  /** Main colour of the scenery, as #rrggbb: plaster of the walls, house fronts, tent cloth. */
  tint?: string;
  /** The trees that the scenery plants by itself. */
  trees?: SceneTrees;
  /** What stands along the two far edges of an outdoor floor. */
  rim?: SceneRim;
  /** How much the scenery plants and scatters by itself: 0 nothing, 1 the usual, 2 thick. */
  growth?: number;
  /** Small things that move in the air. */
  air?: SceneAir[];
}

export const SCENE_MOODS = ['day', 'dawn', 'dusk', 'night', 'overcast', 'mist'] as const;
export type SceneMood = (typeof SCENE_MOODS)[number];

export const SCENE_FLOORS = ['wood', 'planks', 'cobble', 'slab', 'pale', 'tiles', 'brick', 'grass', 'moss', 'rock', 'mud', 'dirt', 'sand', 'straw'] as const;
export type SceneFloor = (typeof SCENE_FLOORS)[number];

export const SCENE_WALLS = ['plaster', 'stone', 'brick', 'timber', 'log', 'marble', 'dark', 'canvas', 'cave'] as const;
export type SceneWalls = (typeof SCENE_WALLS)[number];

export const SCENE_TREES = ['pine', 'oak', 'birch', 'willow', 'dead', 'autumn', 'mixed', 'none'] as const;
export type SceneTrees = (typeof SCENE_TREES)[number];

export const SCENE_RIMS = ['none', 'trees', 'cliff', 'wall', 'palisade', 'hedge', 'fence', 'houses', 'ruin', 'water', 'reeds'] as const;
export type SceneRim = (typeof SCENE_RIMS)[number];

export const SCENE_AIR = ['fireflies', 'dust', 'mist', 'leaves', 'embers', 'spores', 'snow', 'rain', 'smoke'] as const;
export type SceneAir = (typeof SCENE_AIR)[number];

/** How a miniature looks. Players send race, class and weapon; creatures send the rest from their data. */
export interface MiniSpec {
  body: MiniBody;
  race?: string;
  cls?: string;
  weapon?: string;
  /** Main colour (clothes, fur), as #rrggbb. */
  color?: string;
  /** Second colour (trim, apron, mane). */
  accent?: string;
  skin?: string;
  hat?: MiniHat;
  held?: MiniHeld;
  scale?: number;
}

export type Pose = 'stand' | 'sit' | 'rest' | 'sleep';

export interface RoomMsg {
  t: 'room';
  id: string;
  name: string;
  area: string;
  exits: ExitView[];
  scene: SceneSpec;
  dark: boolean;
  /** A place dark by nature that the viewer sees only by the light someone carries: drawn by torchlight. */
  gloom?: boolean;
}

export type EntityKind = 'player' | 'npc' | 'mob' | 'item' | 'corpse';

export interface EntityView {
  id: string;
  kind: EntityKind;
  /** Short label shown over the miniature. */
  name: string;
  mini: MiniSpec;
  /** Absent means standing. */
  pose?: Pose;
  /** True for the miniature of the player receiving the message. */
  self?: boolean;
  /** Free-form state shown next to the name: "sem conexão", "dormindo". */
  state?: string;
  /** Health from 0 to 100, sent while the entity is hurt or fighting. */
  hp?: number;
  /** True while the entity is in a fight. */
  fighting?: boolean;
  /** What an object on the floor looks like. Only for `item` and `corpse`. */
  icon?: ItemIcon;
  /** The creature has something for the viewer: a quest to offer, or the viewer's current quest step ends with it. */
  quest?: 'offer' | 'step';
  /** True for a companion of the viewer's group. */
  grouped?: boolean;
  /** Id of the entity this one keeps to the side of: an animal and its owner. */
  beside?: string;
  /** Commands offered when the entity is tapped. The first is the default. */
  actions: TapAction[];
}

export interface EntitiesMsg {
  t: 'entities';
  list: EntityView[];
}

export interface EntityMsg {
  t: 'entity';
  op: 'enter' | 'leave' | 'update';
  id: string;
  entity?: EntityView;
  /** Side of the room the entity came from or left through. */
  dir?: Direction;
}

export interface VitalsMsg {
  t: 'vitals';
  name: string;
  level: number;
  hp: number;
  maxHp: number;
  mana: number;
  maxMana: number;
  move: number;
  maxMove: number;
  xp: number;
  /** Experience the next level asks for. 0 at the last level. */
  xpNext: number;
  gold: number;
  position: string;
  /** Who the character is fighting, with health from 0 to 100. */
  target?: { name: string; hp: number };
  /** Short warnings for the status bar: "com fome", "no escuro". */
  notes?: string[];
  /** Temporary effects in force, with the minutes each has left. */
  affects?: Array<{ name: string; ticks: number }>;
}

/** A skill or spell the character has learned and can use by command. */
export interface SkillView {
  id: string;
  /** As the player reads it: "Chutar", "Casca de pedra". */
  name: string;
  /** The command that uses it, without a target: "chutar", "conjurar centelha". */
  cmd: string;
  kind: 'skill' | 'spell';
  mana?: number;
  move?: number;
  target: 'enemy' | 'self' | 'friend' | 'room' | 'group' | 'door';
  /** Rounds before it can be used again. Zero when it is ready. */
  wait: number;
}

/** Everything the character can use right now. Sent on entering and whenever the list or a cooldown changes. */
export interface SkillsMsg {
  t: 'skills';
  list: SkillView[];
}

export interface GroupMember {
  name: string;
  level: number;
  /** Health and mana from 0 to 100. */
  hp: number;
  mana: number;
  leader?: boolean;
  self?: boolean;
  /** True when the companion is in the same room as the viewer. */
  here: boolean;
}

/** The viewer's group. An empty list means no group. Sent whenever the group or the health of somebody in it changes. */
export interface GroupMsg {
  t: 'group';
  members: GroupMember[];
}

export interface QuestView {
  id: string;
  name: string;
  /** What to do now, as the diary says it. */
  step: string;
  /** How far along a counted step is: "2/5". */
  progress?: string;
}

/** The quests the character is on, newest first. Sent on entering and whenever one changes. */
export interface QuestsMsg {
  t: 'quests';
  list: QuestView[];
}

/** Something that happened to an entity, for the scene to animate. Text lines tell the same story in words. */
/** The answer to a command sent with `step`: whether it took the character to another room. */
export interface StepMsg {
  t: 'step';
  n: number;
  moved: boolean;
}

/** The preferences saved with the character, sent on entering the world. Null when none were ever saved. */
export interface PrefsStateMsg {
  t: 'prefs';
  prefs: Prefs | null;
}

export interface FxMsg {
  t: 'fx';
  fx: 'hit' | 'miss' | 'die' | 'heal' | 'level' | 'cast';
  /** Entity it happened to. */
  id: string;
  /** Entity that caused it, when there is one. */
  by?: string;
}

/** What a room has for whoever is looking for something: a shop, the bank, a healer, an inn, a master, contracts, animals, and where the character wakes. */
export type MapMark = 'shop' | 'bank' | 'heal' | 'inn' | 'master' | 'work' | 'pets' | 'wake';

/** The rooms of the current area the character has already visited, on a grid. */
export interface MapMsg {
  t: 'map';
  area: string;
  /** Id of the room the character is in. */
  here: string;
  rooms: Array<{
    id: string;
    /** Shown when the map is opened large. */
    name: string;
    x: number;
    y: number;
    /** Floor: rooms reached by going up or down sit on another level. */
    z: number;
    exits: Direction[];
    /** Where each exit leads, when it is a visited room of this area: what a route is worked out from. */
    to?: Partial<Record<Direction, string>>;
    /** The name of the region an exit leaves to. */
    gate?: Partial<Record<Direction, string>>;
    /** What is found here. */
    marks?: MapMark[];
    /** Somebody here has a quest to give, or one of the character's quests goes on here. */
    quest?: 'offer' | 'step';
  }>;
}

export interface WhoMsg {
  t: 'who';
  online: number;
}

export interface PongMsg {
  t: 'pong';
  ts: number;
}

export type ByeReason =
  | 'protocol'
  | 'auth'
  | 'not-invited'
  | 'banned'
  | 'replaced'
  | 'idle'
  | 'shutdown'
  | 'flood'
  | 'error';

export interface ByeMsg {
  t: 'bye';
  reason: ByeReason;
  text: string;
}

export type ServerMsg =
  | WelcomeMsg
  | MenuMsg
  | TextMsg
  | RoomMsg
  | EntitiesMsg
  | EntityMsg
  | VitalsMsg
  | SkillsMsg
  | GroupMsg
  | QuestsMsg
  | FxMsg
  | MapMsg
  | WhoMsg
  | PrefsStateMsg
  | StepMsg
  | PongMsg
  | ByeMsg;

/** Runtime configuration the server hands to the client at `/config.json`. */
export interface ClientConfig {
  game: string;
  protocol: number;
  authMode: 'supabase' | 'dev';
  supabaseUrl?: string;
  supabaseKey?: string;
}

/** Base sceneries the client knows how to build. Area files must use one of these. */
export const SCENE_KINDS = [
  'tavern',
  'shop',
  'temple',
  'guild',
  'house',
  'street',
  'square',
  'gate',
  'forest',
  'clearing',
  'marsh',
  'cave',
  'dungeon',
  'crypt',
  // Added with the second look of the world:
  'road',
  'field',
  'shore',
  'bridge',
  'ruins',
  'graveyard',
  'garden',
  'hall',
  'vault',
  'mine',
  'camp',
  'cliff',
  'dock',
  'tent',
  'rampart',
  'grotto',
] as const;
export type SceneKind = (typeof SCENE_KINDS)[number];

/** Scenery pieces the client knows how to build. Area files place them with `scene.props`. */
export const PIECES = [
  'table',
  'bench',
  'barrel',
  'crate',
  'counter',
  'fireplace',
  'torch',
  'campfire',
  'forge',
  'anvil',
  'weapon-rack',
  'target',
  'well',
  'fountain',
  'stall',
  'lamp-post',
  'sign',
  'banner',
  'bell',
  'rug',
  'bookshelf',
  'bed',
  'chest',
  'altar',
  'tree',
  'bush',
  'rock',
  'log',
  'pond',
  'reeds',
  'tent',
  'stalagmite',
  'bones',
  'sarcophagus',
  'throne',
  'bars',
  // Town and indoors
  'chair',
  'stool',
  'shelf',
  'cupboard',
  'cauldron',
  'oven',
  'keg-rack',
  'bunk',
  'desk',
  'lectern',
  'candles',
  'brazier',
  'pew',
  'sacks',
  'tapestry',
  'window',
  'shield',
  'armor-stand',
  'dummy',
  'statue',
  'pillar',
  'cart',
  // Woods, fields and water
  'oak',
  'pine',
  'birch',
  'willow',
  'dead-tree',
  'stump',
  'fallen-tree',
  'boulder',
  'flowers',
  'tall-grass',
  'mushrooms',
  'giant-mushroom',
  'fern',
  'lilypads',
  'boardwalk',
  'boat',
  'fence',
  'hedge',
  'haystack',
  'wheat',
  'scarecrow',
  'standing-stone',
  'hut',
  // Caves, ruins and graves
  'tombstone',
  'grave',
  'obelisk',
  'broken-pillar',
  'rubble',
  'web',
  'cocoon',
  'nest',
  'crystal',
  'ore-vein',
  'minecart',
  'rails',
  'support-beam',
  'pit',
  'spikes',
  'drum',
  'spit-roast',
  'skull-pole',
  'idol',
  'cage',
  'chains',
  'palisade',
  'bedroll',
  'loot-pile',
  'urn',
  'coffin',
  // Asked for while the rooms were written
  'arch',
  'ladder',
  'circle',
  'long-table',
  'cushions',
  'flagpole',
  'trough',
  'bucket',
  'grate',
  'cave-mouth',
  'woodpile',
  'hides',
] as const;
export type PieceName = (typeof PIECES)[number];

/** Body plans for miniatures. */
export const MINI_BODIES = ['humanoid', 'quadruped', 'goblin', 'skeleton', 'spider', 'serpent', 'blob', 'wisp'] as const;
export type MiniBody = (typeof MINI_BODIES)[number];

export const MINI_HATS = ['none', 'hair', 'bun', 'cap', 'hood', 'helm', 'wizard', 'crown'] as const;
export type MiniHat = (typeof MINI_HATS)[number];

export const MINI_HELD = ['none', 'sword', 'dagger', 'mace', 'staff', 'spear', 'hammer', 'shield', 'book', 'broom', 'ladle'] as const;
export type MiniHeld = (typeof MINI_HELD)[number];

/** Shapes for objects lying on the floor of a room. */
export const ITEM_ICONS = ['sack', 'weapon', 'armor', 'food', 'drink', 'potion', 'scroll', 'light', 'key', 'gem', 'coins', 'chest', 'corpse'] as const;
export type ItemIcon = (typeof ITEM_ICONS)[number];

/** Floor of every diorama, in scene units. Props must stay inside it. */
export const FLOOR = { halfWidth: 5, halfDepth: 4 } as const;

/** Where the marker of each exit sits on the floor, as [x, z]. Scene pieces should keep clear of the ones in use. */
export const EXIT_SPOTS: Record<Direction, readonly [number, number]> = {
  north: [0, -3.4],
  south: [0, 3.5],
  east: [4.5, 0],
  west: [-4.4, 0],
  up: [3.9, -3],
  down: [3.7, 2.9],
};

/** Pieces that lie on the floor or hang on a wall: nobody bumps into them. */
export const PASSABLE_PIECES: readonly PieceName[] = ['rug', 'pond', 'banner', 'torch', 'tapestry', 'window', 'shield', 'flowers', 'tall-grass', 'lilypads', 'boardwalk', 'rails', 'web', 'chains', 'pit', 'arch', 'circle', 'grate'];

/** Where the player's own miniature stands. */
export const PLAYER_SPOT: readonly [number, number] = [0, 0.9];
