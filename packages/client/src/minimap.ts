import type { Direction, MapMsg } from '@aurinor/shared';

const STEP: Record<Direction, [number, number]> = { north: [0, -1], south: [0, 1], east: [1, 0], west: [-1, 0], up: [0, 0], down: [0, 0] };

type MapRoom = MapMsg['rooms'][number];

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
      // A way out to a room not yet seen is drawn as a short, dim stub.
      const known = at.has(`${room.x + dx},${room.y + dy}`);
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
    ctx.fillStyle = current ? '#e8c170' : '#3a4060';
    ctx.strokeStyle = current ? '#fff3cf' : picked ? '#8fd6c8' : '#8a90aa';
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
  }

  if (!frame.names) return;
  const size = Math.max(10, Math.min(13.5, cell * 0.15));
  ctx.font = `600 ${size}px system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  ctx.lineJoin = 'round';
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
