import type { Card, CardPart, TapAction } from '@aurinor/shared';

/** What a card can ask of the screen. Every text it shows goes in as text, never as HTML. */
export interface CardHooks {
  /** Run a command, as if typed. */
  run(cmd: string): void;
  /** Put the start of a command in the field, for the player to finish. */
  fill(text: string): void;
  /** A row with more than one thing to do: let the player pick. */
  pick(name: string, actions: TapAction[], at: { x: number; y: number }): void;
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, text?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text !== undefined) node.textContent = text;
  return node;
}

/** A command as the help writes it: WORDS IN CAPITALS, with <what to fill in> after them. */
const COMMAND = /[A-ZÁÉÍÓÚÂÊÔÃÕÇ]{2,}(?:\s+(?:[A-ZÁÉÍÓÚÂÊÔÃÕÇ]{2,}|\d+|<[^<>]+>))*|<[^<>]+>/g;

/**
 * Fills a line of the log with its text, giving the commands their colour. Pieces only, never HTML:
 * every piece goes in as text.
 */
export function highlight(host: HTMLElement, text: string): void {
  let at = 0;
  for (const match of text.matchAll(COMMAND)) {
    const found = match[0];
    if (match.index > at) host.append(text.slice(at, match.index));
    at = match.index + found.length;
    if (found.startsWith('<')) {
      host.append(el('span', 's-slot', found));
      continue;
    }
    let from = 0;
    for (const slot of found.matchAll(/<[^<>]+>/g)) {
      if (slot.index > from) host.append(el('span', 's-cmd', found.slice(from, slot.index)));
      host.append(el('span', 's-slot', slot[0]));
      from = slot.index + slot[0].length;
    }
    if (from < found.length) host.append(el('span', 's-cmd', found.slice(from)));
  }
  if (at < text.length) host.append(text.slice(at));
}

/** A paragraph in which the commands stand out and can be tapped to start typing them. */
function prose(text: string, cls: string, hooks: CardHooks): HTMLElement {
  const p = el('p', cls);
  let at = 0;
  for (const match of text.matchAll(COMMAND)) {
    const found = match[0];
    const start = match.index;
    if (start > at) p.append(text.slice(at, start));
    at = start + found.length;
    if (found.startsWith('<')) {
      p.append(el('span', 'card-slot', found.slice(1, -1)));
      continue;
    }
    const cut = found.indexOf('<');
    const typed = (cut < 0 ? found : found.slice(0, cut)).trim().toLowerCase();
    const b = el('button', 'card-cmd');
    b.type = 'button';
    // The words in capitals, then each <blank> in its own quieter piece.
    let from = 0;
    for (const slot of found.matchAll(/<([^<>]+)>/g)) {
      if (slot.index > from) b.append(found.slice(from, slot.index).toLowerCase());
      b.append(el('span', 'card-slot', slot[1]));
      from = slot.index + slot[0].length;
    }
    if (from < found.length) b.append(found.slice(from).toLowerCase());
    b.addEventListener('click', () => hooks.fill(cut < 0 ? typed : `${typed} `));
    p.append(b);
  }
  if (at < text.length) p.append(text.slice(at));
  return p;
}

function part(piece: CardPart, hooks: CardHooks): HTMLElement {
  switch (piece.k) {
    case 'head':
      return el('h4', 'card-head', piece.s);
    case 'text':
      return prose(piece.s, 'card-text', hooks);
    case 'note':
      return prose(piece.s, 'card-note', hooks);
    case 'bars': {
      const box = el('div', 'card-bars');
      for (const item of piece.items) {
        const row = el('div', 'card-bar');
        row.append(el('span', 'card-bar-name', item.l));
        const track = el('span', `card-track ${item.tone}`);
        const fill = el('i', '');
        fill.style.width = `${item.max > 0 ? Math.max(0, Math.min(100, (item.v / item.max) * 100)) : 0}%`;
        track.append(fill);
        row.append(track);
        // The numbers sit at the end of the bar; a longer remark goes on a line of its own.
        if (item.note) row.append(el('span', 'card-bar-note', item.note));
        else row.append(el('span', 'card-bar-value', `${item.v} / ${item.max}`));
        box.append(row);
      }
      return box;
    }
    case 'stats': {
      const box = el('div', 'card-stats');
      for (const item of piece.items) {
        const cell = el('div', 'card-stat');
        cell.append(el('b', '', item.v), el('span', '', item.l));
        box.append(cell);
      }
      return box;
    }
    case 'rows': {
      const box = el('div', 'card-rows');
      for (const item of piece.items) {
        const actions = item.a ?? [];
        const row = actions.length ? el('button', 'card-row tap') : el('div', 'card-row');
        if (item.dim) row.classList.add('dim');
        const left = el('span', 'card-row-main');
        left.append(el('b', '', item.l));
        if (item.s) left.append(el('small', '', item.s));
        row.append(left);
        if (item.r) row.append(el('span', 'card-row-side', item.r));
        if (actions.length) {
          (row as HTMLButtonElement).type = 'button';
          row.append(el('span', 'card-row-go', '›'));
          row.addEventListener('click', (event) => {
            const at = event as MouseEvent;
            if (actions.length === 1) hooks.run(actions[0]!.cmd);
            else hooks.pick(item.l, actions, { x: at.clientX, y: at.clientY });
          });
        }
        box.append(row);
      }
      return box;
    }
    case 'chips': {
      const box = el('div', 'card-chips');
      for (const action of piece.items) {
        const b = el('button', 'card-chip', action.label);
        b.type = 'button';
        b.addEventListener('click', () => hooks.run(action.cmd));
        box.append(b);
      }
      return box;
    }
  }
}

/** A help page laid out to be read. */
export function renderCard(card: Card, hooks: CardHooks): HTMLElement {
  const box = el('div', 'card');
  const top = el('div', 'card-top');
  top.append(el('h3', '', card.title));
  if (card.sub) top.append(el('span', '', card.sub));
  box.append(top);
  for (const piece of card.parts) box.append(part(piece, hooks));
  return box;
}
