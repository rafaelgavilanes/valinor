import type { Direction, MapMsg } from '@aurinor/shared';

const STEP: Record<Direction, [number, number]> = { north: [0, -1], south: [0, 1], east: [1, 0], west: [-1, 0], up: [0, 0], down: [0, 0] };

/** Draws the visited rooms of the area on a small canvas, centred on the current room. */
export function drawMinimap(canvas: HTMLCanvasElement, map: MapMsg, large: boolean): void {
  const size = large ? 228 : 92;
  const cell = large ? 30 : 15;
  const box = large ? 16 : 8;
  const ratio = Math.min(devicePixelRatio || 1, 2);
  canvas.width = size * ratio;
  canvas.height = size * ratio;
  canvas.style.width = `${size}px`;
  canvas.style.height = `${size}px`;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  ctx.clearRect(0, 0, size, size);

  const here = map.rooms.find((r) => r.id === map.here);
  if (!here) return;
  const visited = new Set(map.rooms.filter((r) => r.z === here.z).map((r) => `${r.x},${r.y}`));
  const px = (x: number): number => size / 2 + (x - here.x) * cell;
  const py = (y: number): number => size / 2 + (y - here.y) * cell;

  ctx.lineWidth = large ? 2 : 1.5;
  for (const room of map.rooms) {
    if (room.z !== here.z) continue;
    for (const dir of room.exits) {
      const [dx, dy] = STEP[dir];
      if (!dx && !dy) continue;
      // A way out to a room not yet seen is drawn as a short, dim stub.
      const known = visited.has(`${room.x + dx},${room.y + dy}`);
      ctx.strokeStyle = known ? '#8a90aa' : '#565c78';
      ctx.setLineDash(known ? [] : [2, 2]);
      ctx.beginPath();
      ctx.moveTo(px(room.x), py(room.y));
      ctx.lineTo(px(room.x) + dx * cell * (known ? 1 : 0.62), py(room.y) + dy * cell * (known ? 1 : 0.62));
      ctx.stroke();
    }
  }
  ctx.setLineDash([]);

  for (const room of map.rooms) {
    if (room.z !== here.z) continue;
    const x = px(room.x);
    const y = py(room.y);
    const current = room.id === map.here;
    ctx.fillStyle = current ? '#e8c170' : '#3a4060';
    ctx.strokeStyle = current ? '#fff3cf' : '#8a90aa';
    ctx.beginPath();
    ctx.rect(x - box / 2, y - box / 2, box, box);
    ctx.fill();
    ctx.stroke();
    // Stairs: a small triangle pointing up or down.
    ctx.fillStyle = current ? '#1a1408' : '#d5d1c8';
    const s = box * 0.28;
    if (room.exits.includes('up')) {
      ctx.beginPath();
      ctx.moveTo(x, y - s - (room.exits.includes('down') ? s * 0.6 : 0) - 0.5);
      ctx.lineTo(x + s, y - (room.exits.includes('down') ? s * 0.6 : -s * 0.5));
      ctx.lineTo(x - s, y - (room.exits.includes('down') ? s * 0.6 : -s * 0.5));
      ctx.fill();
    }
    if (room.exits.includes('down')) {
      ctx.beginPath();
      ctx.moveTo(x, y + s + (room.exits.includes('up') ? s * 0.6 : 0) + 0.5);
      ctx.lineTo(x + s, y + (room.exits.includes('up') ? s * 0.6 : -s * 0.5));
      ctx.lineTo(x - s, y + (room.exits.includes('up') ? s * 0.6 : -s * 0.5));
      ctx.fill();
    }
  }
}
