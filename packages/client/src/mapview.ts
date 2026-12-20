import type { MapMsg } from '@aurinor/shared';
import { fitCanvas, paintMap, placeRooms, type MapFrame } from './minimap';

const MIN_CELL = 26;
const MAX_CELL = 150;
/** From this size on there is room to write the names. */
const NAMES_FROM = 58;

/**
 * The map opened large: it can be dragged, zoomed with two fingers, the mouse wheel or the + and − buttons,
 * and a tap on a room says which one it is.
 */
export class MapView {
  private map: MapMsg | null = null;
  private cell = 84;
  private ox = 0;
  private oy = 0;
  private picked: string | undefined;
  private touches = new Map<number, { x: number; y: number }>();
  private moved = 0;
  private pinch = 0;

  constructor(
    private panel: HTMLElement,
    private canvas: HTMLCanvasElement,
    private title: HTMLElement,
    private hint: HTMLElement,
  ) {
    new ResizeObserver(() => this.draw()).observe(canvas.parentElement!);
    canvas.addEventListener('pointerdown', this.down);
    canvas.addEventListener('pointermove', this.move);
    canvas.addEventListener('pointerup', this.up);
    canvas.addEventListener('pointercancel', this.up);
    canvas.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        const r = canvas.getBoundingClientRect();
        this.zoom(e.deltaY < 0 ? 1.15 : 1 / 1.15, e.clientX - r.left, e.clientY - r.top);
      },
      { passive: false },
    );
    panel.addEventListener('click', (e) => {
      if (e.target === panel) this.close();
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && this.isOpen) this.close();
    });
  }

  get isOpen(): boolean {
    return !this.panel.hidden;
  }

  open(): void {
    this.panel.hidden = false;
    this.picked = undefined;
    this.centre();
  }

  close(): void {
    this.panel.hidden = true;
    this.touches.clear();
  }

  /** A fresh map from the server. An open map follows it. */
  update(map: MapMsg | null): void {
    const moved = map?.here !== this.map?.here;
    this.map = map;
    if (!map) return this.close();
    if (moved) {
      this.ox = 0;
      this.oy = 0;
    }
    if (this.isOpen) this.draw();
  }

  /** Back to the room the character is in. */
  centre(): void {
    this.ox = 0;
    this.oy = 0;
    this.draw();
  }

  /** Makes everything bigger or smaller, keeping the point under the finger (or the middle) where it is. */
  zoom(by: number, px?: number, py?: number): void {
    const { w, h } = this.size();
    const x = (px ?? w / 2) - w / 2;
    const y = (py ?? h / 2) - h / 2;
    const next = Math.max(MIN_CELL, Math.min(MAX_CELL, this.cell * by));
    const k = next / this.cell;
    this.ox = x - (x - this.ox) * k;
    this.oy = y - (y - this.oy) * k;
    this.cell = next;
    this.draw();
  }

  private size(): { w: number; h: number } {
    const host = this.canvas.parentElement!;
    return { w: host.clientWidth, h: host.clientHeight };
  }

  private frame(): MapFrame {
    return { ...this.size(), cell: this.cell, ox: this.ox, oy: this.oy, names: this.cell >= NAMES_FROM, picked: this.picked };
  }

  private draw(): void {
    if (!this.isOpen || !this.map) return;
    const { w, h } = this.size();
    if (!w || !h) return;
    const ctx = fitCanvas(this.canvas, w, h);
    if (!ctx) return;
    paintMap(ctx, this.map, this.frame());
    this.title.textContent = this.map.area;
    const room = this.map.rooms.find((r) => r.id === (this.picked ?? this.map!.here));
    this.hint.textContent = room ? (room.id === this.map.here ? `Você está em: ${room.name ?? ''}` : (room.name ?? '')) : '';
  }

  private spread(): number {
    const [a, b] = [...this.touches.values()];
    return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0;
  }

  private down = (e: PointerEvent): void => {
    this.canvas.setPointerCapture(e.pointerId);
    if (!this.touches.size) this.moved = 0;
    this.touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
    this.pinch = this.spread();
  };

  private move = (e: PointerEvent): void => {
    const last = this.touches.get(e.pointerId);
    if (!last) return;
    const dx = e.clientX - last.x;
    const dy = e.clientY - last.y;
    this.touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
    this.moved += Math.abs(dx) + Math.abs(dy);
    if (this.touches.size === 1) {
      this.ox += dx;
      this.oy += dy;
      this.draw();
      return;
    }
    // Two fingers: the distance between them sets the size, around the point halfway.
    const spread = this.spread();
    if (this.pinch > 0 && spread > 0) {
      const [a, b] = [...this.touches.values()];
      const r = this.canvas.getBoundingClientRect();
      this.zoom(spread / this.pinch, (a!.x + b!.x) / 2 - r.left, (a!.y + b!.y) / 2 - r.top);
    }
    this.pinch = spread;
  };

  private up = (e: PointerEvent): void => {
    const was = this.touches.size;
    this.touches.delete(e.pointerId);
    this.pinch = this.spread();
    // A touch that did not travel is a tap: say which room is under it.
    if (was !== 1 || this.moved > 8 || !this.map || e.type === 'pointercancel') return;
    const r = this.canvas.getBoundingClientRect();
    const reach = Math.max(18, this.cell * 0.4);
    const hit = placeRooms(this.map, this.frame())
      .map((p) => ({ id: p.room.id, d: Math.hypot(p.x - (e.clientX - r.left), p.y - (e.clientY - r.top)) }))
      .sort((a, b) => a.d - b.d)[0];
    this.picked = hit && hit.d <= reach && hit.id !== this.map.here ? hit.id : undefined;
    this.draw();
  };
}
