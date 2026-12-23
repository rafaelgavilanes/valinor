import type { Direction, MapMark, MapMsg } from '@aurinor/shared';

const STEP: Record<Direction, [number, number]> = { north: [0, -1], south: [0, 1], east: [1, 0], west: [-1, 0], up: [0, 0], down: [0, 0] };

type MapRoom = MapMsg['rooms'][number];

/** How each kind of place is written on the map: one letter in the room, its colour, and the word for it. */
export const MARKS: Record<MapMark, { letter: string; color: string; fill: string; name: string }> = {
  shop: { letter: 'L', color: '#8fd6c8', fill: '#2f5a5c', name: 'loja' },
  bank: { letter: 'B', color: '#f0cf73', fill: '#5f5330', name: 'banco' },
  heal: { letter: 'T', color: '#ffffff', fill: '#5a6384', name: 'templo' },
  inn: { letter: 'E', color: '#ffb27a', fill: '#6a4632', name: 'estalagem' },
  master: { letter: 'M', color: '#b9a4ff', fill: '#4a4078', name: 'mestre' },
  work: { letter: 'C', color: '#ff9c8f', fill: '#6a3a3c', name: 'contratos' },
  pets: { letter: 'A', color: '#a8dc8c', fill: '#3d5a3a', name: 'animais' },
  wake: { letter: 'R', color: '#ffd9f0', fill: '#6a3f5c', name: 'seu abrigo' },
};

const WORD: Record<Direction, string> = { north: 'norte', south: 'sul', east: 'leste', west: 'oeste', up: 'cima', down: 'baixo' };

/** The steps from the room the character is in to another one, through rooms already visited; null when there is no known way. */
export function routeOnMap(map: MapMsg, target: string): string[] | null {
  const rooms = new Map(map.rooms.map((r) => [r.id, r]));
  const from = new Map<string, { prev: string; dir: Direction }>();
  const queue = [map.here];
  const seen = new Set(queue);
  while (queue.length) {
    const id = queue.shift()!;
    if (id === target) break;
    for (const [dir, to] of Object.entries(rooms.get(id)?.to ?? {}) as Array<[Direction, string]>) {
      if (seen.has(to) || !rooms.has(to)) continue;
      seen.add(to);
      from.set(to, { prev: id, dir });
      queue.push(to);
    }
  }
  if (!seen.has(target)) return null;
  const steps: string[] = [];
  for (let id = target; id !== map.here; id = from.get(id)!.prev) steps.unshift(WORD[from.get(id)!.dir]);
  return steps;
}

export interface MapFrame {
  /** Size of the drawing, in CSS pixels. */
  w: number;
  h: number;
  /** Distance between two neighbouring rooms. */
  cell: number;
  /** Where the current room sits, measured from the centre of the drawing. */
  ox: number;
  oy: number;
  /** Writes the name under each room. */
  names: boolean;
  /** A room to mark, besides the current one. */
  picked?: string;
}

/** The rooms on the same floor as the character, with where each one lands in the drawing. */
export function placeRooms(map: MapMsg, frame: MapFrame): Array<{ room: MapRoom; x: number; y: number }> {
  const here = map.rooms.find((r) => r.id === map.here);
  if (!here) return [];
  return map.rooms
    .filter((r) => r.z === here.z)
    .map((room) => ({ room, x: frame.w / 2 + frame.ox + (room.x - here.x) * frame.cell, y: frame.h / 2 + frame.oy + (room.y - here.y) * frame.cell }));
}

/** Breaks a room name into at most two lines that fit the width; what does not fit ends in an ellipsis. */
function wrap(ctx: CanvasRenderingContext2D, text: string, width: number): string[] {
  const lines: string[] = [];
  let line = '';
  for (const word of text.split(' ')) {
    const next = line ? `${line} ${word}` : word;
    if (!line || ctx.measureText(next).width <= width) line = next;
    else {
      lines.push(line);
      line = word;
    }
  }
  if (line) lines.push(line);
  const kept = lines.slice(0, 2);
  const cut = (s: string, more: boolean): string => {
    let out = more ? `${s}…` : s;
    while (out.length > 2 && ctx.measureText(out).width > width) out = `${out.slice(0, -2)}…`;
    return out;
  };
  return kept.map((s, i) => cut(s, i === kept.length - 1 && lines.length > kept.length));
}

/** Paints the visited rooms of the current floor. The small map in the corner and the large one share it. */
export function paintMap(ctx: CanvasRenderingContext2D, map: MapMsg, frame: MapFrame): void {
  ctx.clearRect(0, 0, frame.w, frame.h);
  const placed = placeRooms(map, frame);
  if (!placed.length) return;
  const { cell } = frame;
  const box = Math.min(34, cell * 0.53);
  const at = new Map(placed.map((p) => [`${p.room.x},${p.room.y}`, p]));

  ctx.lineWidth = Math.max(1.5, Math.min(3, cell / 15));
  for (const { room, x, y } of placed) {
    for (const dir of room.exits) {
      const [dx, dy] = STEP[dir];
      if (!dx && !dy) continue;
      // A way out to a room not yet seen, or to another region, is drawn as a short, dim stub. So is one whose
      // other end is drawn somewhere else on the grid: a full line would tie it to the wrong neighbour.
      const next = at.get(`${room.x + dx},${room.y + dy}`);
      const known = next !== undefined && (room.to ? room.to[dir] === next.room.id : !room.gate?.[dir]);
      ctx.strokeStyle = known ? '#8a90aa' : '#565c78';
      ctx.setLineDash(known ? [] : [2, 2]);
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + dx * cell * (known ? 1 : 0.62), y + dy * cell * (known ? 1 : 0.62));
      ctx.stroke();
    }
  }
  ctx.setLineDash([]);

  for (const { room, x, y } of placed) {
    const current = room.id === map.here;
    const picked = room.id === frame.picked;
    const mark = room.marks?.[0] ? MARKS[room.marks[0]] : undefined;
    ctx.fillStyle = current ? '#e8c170' : mark ? mark.fill : '#3a4060';
    ctx.strokeStyle = current ? '#fff3cf' : picked ? '#8fd6c8' : mark ? mark.color : '#8a90aa';
    ctx.beginPath();
    ctx.rect(x - box / 2, y - box / 2, box, box);
    ctx.fill();
    ctx.stroke();
    // Stairs: a small triangle pointing up or down.
    ctx.fillStyle = current ? '#1a1408' : '#d5d1c8';
    const s = box * 0.28;
    const up = room.exits.includes('up');
    const down = room.exits.includes('down');
    if (up) {
      ctx.beginPath();
      ctx.moveTo(x, y - s - (down ? s * 0.6 : 0) - 0.5);
      ctx.lineTo(x + s, y - (down ? s * 0.6 : -s * 0.5));
      ctx.lineTo(x - s, y - (down ? s * 0.6 : -s * 0.5));
      ctx.fill();
    }
    if (down) {
      ctx.beginPath();
      ctx.moveTo(x, y + s + (up ? s * 0.6 : 0) + 0.5);
      ctx.lineTo(x + s, y + (up ? s * 0.6 : -s * 0.5));
      ctx.lineTo(x - s, y + (up ? s * 0.6 : -s * 0.5));
      ctx.fill();
    }
    // What the place has, as a letter, when the room is large enough to read one and has no stairs drawn in it.
    if (mark && !up && !down && box >= 16) {
      ctx.font = `700 ${Math.round(box * 0.62)}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = current ? '#1a1408' : mark.color;
      ctx.fillText(mark.letter, x, y + 1);
    }
    // A quest waiting here: the same "!" and "?" the people wear over their heads.
    if (room.quest) {
      const r = Math.max(3, box * 0.24);
      const qx = x + box / 2;
      const qy = y - box / 2;
      ctx.beginPath();
      ctx.arc(qx, qy, r, 0, Math.PI * 2);
      ctx.fillStyle = room.quest === 'offer' ? '#e8c170' : '#8fd6c8';
      ctx.fill();
      if (r >= 6) {
        ctx.font = `800 ${Math.round(r * 1.5)}px system-ui, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = '#1a1408';
        ctx.fillText(room.quest === 'offer' ? '!' : '?', qx, qy + 0.5);
      }
    }
  }

  if (!frame.names) return;
  const size = Math.max(10, Math.min(13.5, cell * 0.15));
  ctx.font = `600 ${size}px system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  ctx.lineJoin = 'round';
  // Where a road leaves the region, the name of the one it goes to.
  for (const { room, x, y } of placed) {
    for (const [dir, name] of Object.entries(room.gate ?? {}) as Array<[Direction, string]>) {
      const [dx, dy] = STEP[dir];
      // No room to write it where another room is drawn.
      if ((!dx && !dy) || at.has(`${room.x + dx},${room.y + dy}`)) continue;
      const gx = x + dx * cell * 0.62;
      const gy = y + dy * cell * 0.62;
      ctx.textAlign = dx > 0 ? 'left' : dx < 0 ? 'right' : 'center';
      ctx.textBaseline = dy > 0 ? 'top' : dy < 0 ? 'bottom' : 'middle';
      ctx.font = `italic 600 ${size}px system-ui, sans-serif`;
      const text = `${dy < 0 ? '↑ ' : dy > 0 ? '↓ ' : dx < 0 ? '← ' : ''}${name}${dx > 0 ? ' →' : ''}`;
      ctx.strokeStyle = '#0b0e18';
      ctx.lineWidth = 3;
      ctx.strokeText(text, gx + dx * 4, gy + dy * 4);
      ctx.fillStyle = '#9fb7e8';
      ctx.fillText(text, gx + dx * 4, gy + dy * 4);
    }
  }
  ctx.font = `600 ${size}px system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  for (const { room, x, y } of placed) {
    const lines = wrap(ctx, room.name ?? '', cell * 0.94);
    lines.forEach((line, i) => {
      const ty = y + box / 2 + 4 + i * (size + 1.5);
      // A dark edge keeps the name readable over the lines it crosses.
      ctx.strokeStyle = '#0b0e18';
      ctx.lineWidth = 3;
      ctx.strokeText(line, x, ty);
      ctx.fillStyle = room.id === map.here ? '#f0cf73' : room.id === frame.picked ? '#bfeee4' : '#cfd3e2';
      ctx.fillText(line, x, ty);
    });
  }
}

/** Fits a canvas to a size in CSS pixels, sharp on dense screens, and returns its context. */
export function fitCanvas(canvas: HTMLCanvasElement, w: number, h: number): CanvasRenderingContext2D | null {
  const ratio = Math.min(devicePixelRatio || 1, 2);
  canvas.width = Math.round(w * ratio);
  canvas.height = Math.round(h * ratio);
  canvas.style.width = `${w}px`;
  canvas.style.height = `${h}px`;
  const ctx = canvas.getContext('2d');
  ctx?.setTransform(ratio, 0, 0, ratio, 0, 0);
  return ctx;
}

/** The small map in the corner of the scene, centred on the current room. */
export function drawMinimap(canvas: HTMLCanvasElement, map: MapMsg): void {
  const size = 92;
  const ctx = fitCanvas(canvas, size, size);
  if (ctx) paintMap(ctx, map, { w: size, h: size, cell: 15, ox: 0, oy: 0, names: false });
}
