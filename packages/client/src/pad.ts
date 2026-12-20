/**
 * The fixed buttons under the text: which ones appear is the player's choice, kept on the device.
 * The server never sees this list; a button only types a command the player could type by hand.
 */
export interface PadButton {
  label: string;
  /** What the button types. Ending in a space, it goes to the command field to be finished; otherwise it is sent. */
  cmd: string;
}

export interface PadConfig {
  /** Shows the row with the six directions. */
  dirs: boolean;
  list: PadButton[];
}

const KEY = 'aurinor.buttons';
export const MAX_BUTTONS = 12;
export const MAX_LABEL = 9;
export const MAX_CMD = 60;

const DIRS: Array<[string, string, string]> = [
  ['Norte', 'norte', 'north'],
  ['Sul', 'sul', 'south'],
  ['Leste', 'leste', 'east'],
  ['Oeste', 'oeste', 'west'],
  ['Cima', 'cima', 'up'],
  ['Baixo', 'baixo', 'down'],
];

/** Ready-made buttons to pick from. The first six are what a new player starts with. */
export const CATALOG: PadButton[] = [
  { label: 'Olhar', cmd: 'olhar' },
  { label: 'Dizer', cmd: 'dizer ' },
  { label: 'Bolsa', cmd: 'inventario' },
  { label: 'Equip.', cmd: 'equipamento' },
  { label: 'Ficha', cmd: 'ficha' },
  { label: 'Ajuda', cmd: 'ajuda' },
  { label: 'Missões', cmd: 'missoes' },
  { label: 'Perícias', cmd: 'pericias' },
  { label: 'Efeitos', cmd: 'efeitos' },
  { label: 'Saídas', cmd: 'saidas' },
  { label: 'Pegar', cmd: 'pegar tudo' },
  { label: 'Fugir', cmd: 'fugir' },
  { label: 'Descansar', cmd: 'descansar' },
  { label: 'Dormir', cmd: 'dormir' },
  { label: 'Acordar', cmd: 'acordar' },
  { label: 'Levantar', cmd: 'levantar' },
  { label: 'Grupo', cmd: 'grupo' },
  { label: 'Quem', cmd: 'quem' },
  { label: 'Gritar', cmd: 'gritar ' },
  { label: 'Conversa', cmd: 'conversa ' },
  { label: 'Loja', cmd: 'lista' },
  { label: 'Saldo', cmd: 'saldo' },
  { label: 'Praticar', cmd: 'praticar' },
  { label: 'Gestos', cmd: 'sociais' },
];

export function defaultPad(): PadConfig {
  return { dirs: true, list: CATALOG.slice(0, 6).map((b) => ({ ...b })) };
}

/** Whatever is stored is treated as text typed by a stranger: checked, trimmed and capped. */
export function loadPad(): PadConfig {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? 'null') as { dirs?: unknown; list?: unknown } | null;
    if (!raw || !Array.isArray(raw.list)) return defaultPad();
    const list: PadButton[] = [];
    for (const item of raw.list as Array<{ label?: unknown; cmd?: unknown }>) {
      if (typeof item?.label !== 'string' || typeof item.cmd !== 'string') continue;
      const label = item.label.trim().slice(0, MAX_LABEL);
      const cmd = item.cmd.replace(/\s+/g, ' ').trimStart().slice(0, MAX_CMD);
      if (label && cmd.trim()) list.push({ label, cmd });
      if (list.length === MAX_BUTTONS) break;
    }
    return { dirs: raw.dirs !== false, list };
  } catch {
    return defaultPad();
  }
}

export function savePad(config: PadConfig): void {
  localStorage.setItem(KEY, JSON.stringify(config));
}

/** Builds the buttons. The click handler on the pad reads data-cmd, data-fill and data-dir. */
export function renderPad(host: HTMLElement, config: PadConfig): void {
  const make = (label: string, set: (b: HTMLButtonElement) => void): HTMLButtonElement => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = label;
    set(b);
    return b;
  };
  host.replaceChildren(
    ...(config.dirs
      ? DIRS.map(([label, cmd, dir]) =>
          make(label, (b) => {
            b.dataset.cmd = cmd;
            b.dataset.dir = dir;
          }),
        )
      : []),
    ...config.list.map((item) =>
      make(item.label, (b) => {
        if (item.cmd.endsWith(' ')) b.dataset.fill = item.cmd;
        else b.dataset.cmd = item.cmd;
        b.title = item.cmd.trim();
      }),
    ),
  );
}

/** The part of the settings screen where the buttons are chosen. Calls back after every change. */
export function renderPadEditor(host: HTMLElement, config: PadConfig, changed: () => void): void {
  const el = <K extends keyof HTMLElementTagNameMap>(tag: K, text = '', cls = ''): HTMLElementTagNameMap[K] => {
    const node = document.createElement(tag);
    if (text) node.textContent = text;
    if (cls) node.className = cls;
    return node;
  };
  const again = (): void => {
    savePad(config);
    changed();
    renderPadEditor(host, config, changed);
  };
  const full = config.list.length >= MAX_BUTTONS;

  const dirs = el('label', '', 'check');
  const box = el('input');
  box.type = 'checkbox';
  box.checked = config.dirs;
  box.addEventListener('change', () => {
    config.dirs = box.checked;
    again();
  });
  dirs.append(box, el('span', 'Mostrar os botões de direção (Norte, Sul, Leste, Oeste, Cima, Baixo)'));

  const mine = el('div', '', 'rows');
  config.list.forEach((item, i) => {
    const row = el('div', '', 'row');
    const name = el('b', item.label);
    const cmd = el('code', item.cmd.endsWith(' ') ? `${item.cmd.trim()} …` : item.cmd);
    const act = (text: string, label: string, off: boolean, run: () => void): HTMLButtonElement => {
      const b = el('button', text);
      b.type = 'button';
      b.disabled = off;
      b.setAttribute('aria-label', `${label} ${item.label}`);
      b.title = label;
      b.addEventListener('click', run);
      return b;
    };
    const swap = (j: number): void => {
      [config.list[i], config.list[j]] = [config.list[j]!, config.list[i]!];
      again();
    };
    row.append(
      name,
      cmd,
      act('↑', 'Subir', i === 0, () => swap(i - 1)),
      act('↓', 'Descer', i === config.list.length - 1, () => swap(i + 1)),
      act('×', 'Tirar', false, () => {
        config.list.splice(i, 1);
        again();
      }),
    );
    mine.append(row);
  });
  if (!config.list.length) mine.append(el('p', 'Nenhum botão escolhido. Toque num dos comandos abaixo para acrescentar.', 'dim'));

  const more = el('div', '', 'chips');
  for (const item of CATALOG) {
    if (config.list.some((b) => b.cmd === item.cmd)) continue;
    const chip = el('button', `+ ${item.label}`);
    chip.type = 'button';
    chip.disabled = full;
    chip.title = item.cmd.trim();
    chip.addEventListener('click', () => {
      config.list.push({ ...item });
      again();
    });
    more.append(chip);
  }

  const form = el('form', '', 'own');
  const label = el('input');
  label.placeholder = 'Nome';
  label.maxLength = MAX_LABEL;
  label.setAttribute('aria-label', 'Nome do botão');
  const cmd = el('input');
  cmd.placeholder = 'Comando (ex.: beber odre)';
  cmd.maxLength = MAX_CMD;
  cmd.autocapitalize = 'off';
  cmd.spellcheck = false;
  cmd.setAttribute('aria-label', 'Comando do botão');
  const add = el('button', 'Acrescentar', 'primary');
  add.disabled = full;
  form.append(label, cmd, add);
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const text = cmd.value.replace(/\s+/g, ' ').trimStart().slice(0, MAX_CMD);
    const name = (label.value.trim() || text.trim().split(' ')[0] || '').slice(0, MAX_LABEL);
    if (!text.trim() || !name || full) return;
    config.list.push({ label: name, cmd: text });
    again();
  });

  const reset = el('button', 'Voltar aos botões de início', 'link');
  reset.type = 'button';
  reset.addEventListener('click', () => {
    Object.assign(config, defaultPad());
    again();
  });

  host.replaceChildren(
    dirs,
    el('h3', `Seus botões (${config.list.length} de ${MAX_BUTTONS})`),
    mine,
    el('h3', 'Acrescentar'),
    more,
    el('h3', 'Outro comando'),
    form,
    el('p', 'Um comando terminado em espaço vai para o campo de digitação, para você completar (como "dizer "). Os outros são enviados na hora.', 'dim'),
    reset,
  );
}
