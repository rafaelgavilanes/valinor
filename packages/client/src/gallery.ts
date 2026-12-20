import { DIRECTIONS, MINI_BODIES, PIECES, SCENE_KINDS, type Direction, type EntityView, type PieceName, type RoomMsg, type SceneKind, type SceneProp } from '@aurinor/shared';
import { Stage } from './scene/stage';

/** Development gallery: one scenery, picked by the query string. See gallery.html. */
const q = new URLSearchParams(location.search);
const kind = (SCENE_KINDS as readonly string[]).includes(q.get('kind') ?? '') ? (q.get('kind') as SceneKind) : 'square';
const exits = (q.get('exits') ?? 'north,south,east,west').split(',').filter((d): d is Direction => (DIRECTIONS as readonly string[]).includes(d));

function parseProps(text: string | null): SceneProp[] {
  if (text === 'all') {
    // Every piece of the library on one floor, in rows.
    return PIECES.map((piece, i) => ({ piece, at: [-4.2 + (i % 6) * 1.7, -3.3 + Math.floor(i / 6) * 1.35] }));
  }
  return (text ?? '')
    .split(';')
    .filter(Boolean)
    .map((item): SceneProp => {
      const [piece, at = '0,0'] = item.split('@');
      const [x = 0, z = 0, rot = 0] = at.split(',').map(Number);
      return { piece: piece as PieceName, at: [x, z], rot };
    })
    .filter((p) => (PIECES as readonly string[]).includes(p.piece));
}

const SETS: Record<string, EntityView[]> = {
  none: [],
  players: ['human', 'dwarf', 'elf', 'halfling', 'half-elf', 'gnome', 'half-orc', 'human'].flatMap((race, r) =>
    (r < 4 ? ['warrior', 'mage', 'cleric', 'thief'] : ['paladin', 'ranger', 'druid', 'barbarian']).map((cls, c): EntityView => ({
      id: `p${r}${c}`,
      kind: 'player',
      name: `${race.slice(0, 3)} ${cls.slice(0, 3)}`,
      mini: { body: 'humanoid', race, cls },
      actions: [],
    })),
  ),
  bodies: MINI_BODIES.map((body, i): EntityView => ({ id: `m${i}`, kind: 'mob', name: body, mini: { body }, actions: [] })),
  poses: (['stand', 'sit', 'rest', 'sleep'] as const).map((pose, i): EntityView => ({
    id: `s${i}`,
    kind: 'player',
    name: pose,
    mini: { body: 'humanoid', race: 'human', cls: 'warrior' },
    pose,
    actions: [],
  })),
};

const room: RoomMsg = {
  t: 'room',
  id: `gallery:${kind}`,
  name: `Cenário: ${kind}`,
  area: 'Galeria',
  exits: exits.map((dir) => ({ dir })),
  scene: { kind, seed: Number(q.get('seed') ?? 1), props: parseProps(q.get('props')) },
  dark: q.get('dark') === '1',
};
// A whole scene as the area file has it, for the tool that photographs every room: ?scene=<json>&id=<room id>
if (q.get('scene')) {
  room.scene = JSON.parse(q.get('scene')!) as RoomMsg['scene'];
  room.id = q.get('id') ?? room.id;
  room.name = q.get('name') ?? room.id;
}
if (q.get('gloom') === '1') room.gloom = true;

const $ = (id: string): HTMLElement => document.getElementById(id)!;
$('room-name').textContent = room.name;
$('room-area').textContent = room.area;
const stage = new Stage($('stage'), $('scene') as HTMLCanvasElement, $('labels'), {
  command: (cmd) => console.log('command', cmd),
  entity: (e) => console.log('entity', e.name),
});
stage.setRoom(room);
const self: EntityView = { id: 'self', kind: 'player', name: 'Você', self: true, mini: { body: 'humanoid', race: 'human', cls: 'warrior' }, actions: [] };
stage.setEntities(q.get('minis') === 'only' ? [] : [...(SETS[q.get('minis') ?? 'none'] ?? []), ...(q.get('self') === '0' ? [] : [self])]);
(window as unknown as { cost: () => unknown }).cost = () => stage.cost();
document.body.dataset.ready = '1';
