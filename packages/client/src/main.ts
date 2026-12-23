import type { ByeMsg, Card, ClientConfig, Prefs, Direction, EntityView, GroupMember, MapMsg, MenuMsg, QuestView, RoomMsg, ServerMsg, SkillView, TapAction, TextLine, VitalsMsg } from '@aurinor/shared';
import { createAuth, type Auth } from './auth';
import { highlight, renderCard } from './card';
import { MapView } from './mapview';
import { drawMinimap } from './minimap';
import { cleanPad, loadPad, padSteps, pathSteps, renderPad, renderPadEditor, savePad, WALKS } from './pad';
import { renderInstallPanel, setupInstall } from './install';
import { play, renderSoundPanel, setSound, setVibrate, soundPrefs, unlockSound } from './sound';
import type { Stage } from './scene/stage';
import { GameSocket, type LinkStatus } from './net';
import { watchViewport } from './viewport';

const $ = <T extends HTMLElement = HTMLElement>(id: string): T => document.getElementById(id) as T;

const DIR_LABEL: Record<Direction, string> = { north: 'norte', south: 'sul', east: 'leste', west: 'oeste', up: 'cima', down: 'baixo' };
const MAX_LOG_LINES = 400;
const PAD_KEY = 'aurinor.pad';
const QUEST_KEY = 'aurinor.quest';

type View = 'loading' | 'login' | 'menu' | 'game';

let areaName = '';
let others = '';
function paintArea(): void {
  $('room-area').textContent = others ? `${areaName} · ${others}` : areaName;
}

function show(view: View): void {
  const wasHidden = $(`view-${view}`).hidden;
  for (const v of ['loading', 'login', 'menu', 'game'] as const) $(`view-${v}`).hidden = v !== view;
  // The settings and the large map belong to the game screen.
  $('open-settings').hidden = view !== 'game';
  // In the game the bar with the name of the game gives its place to the picture of the room.
  document.documentElement.classList.toggle('in-game', view === 'game');
  if (view !== 'game') {
    $('settings').hidden = true;
    $('map-panel').hidden = true;
  }
  // A hidden log cannot scroll, so lines that arrived meanwhile left it at the top.
  if (view === 'game' && wasHidden) $('log').scrollTop = $('log').scrollHeight;
}

function banner(text: string | null, action?: { label: string; run(): void }): void {
  const box = $('banner');
  box.hidden = !text;
  box.replaceChildren(text ?? '');
  if (!action) return;
  const b = document.createElement('button');
  b.className = 'primary';
  b.textContent = action.label;
  b.addEventListener('click', action.run);
  box.appendChild(b);
}

// ---------------------------------------------------------------- log

const log = $('log');
/** Lines written by the game itself. In these, a COMMAND in capitals gets its colour; what players say is left as it is. */
const GAME_VOICE = new Set<string>(['plain', 'desc', 'system', 'good', 'bad', 'quest', 'item', 'npc']);

// ---------------------------------------------------------------- settings and help

type SettingsTab = 'buttons' | 'help' | 'sound';
let openTab: SettingsTab = 'buttons';

function showSettings(tab: SettingsTab): void {
  openTab = tab;
  for (const b of $('settings-tabs').querySelectorAll<HTMLButtonElement>('button')) b.setAttribute('aria-selected', String(b.dataset.tab === tab));
  for (const panel of $('settings-body').querySelectorAll<HTMLElement>('section')) panel.hidden = panel.dataset.panel !== tab;
  $('settings').hidden = false;
  $('settings-body').scrollTop = 0;
}

/** A help page from the server. It opens in the settings, where it can be read without the game scrolling past. */
function showHelp(card: Card): void {
  const close = (): void => {
    $('settings').hidden = true;
  };
  $('help-page').replaceChildren(
    renderCard(card, {
      // Going from one help page to another stays here, and leaves no trace in the log.
      run: (cmd) => {
        if (/^ajuda\b/.test(cmd)) return void command(cmd, false);
        close();
        command(cmd);
      },
      fill: (text) => {
        close();
        const input = $<HTMLInputElement>('cmd');
        input.value = text;
        input.focus();
      },
      pick: (_name, actions) => {
        if (actions[0]) command(actions[0].cmd, false);
      },
    }),
  );
  showSettings('help');
}

function print(line: TextLine): void {
  const stick = log.scrollHeight - log.scrollTop - log.clientHeight < 60;
  if (line.card) return showHelp(line.card);
  const div = document.createElement('div');
  div.className = line.c;
  // Always text, never HTML: lines carry what other players typed.
  if (line.r) {
    // Pieces with a colour each: the sheet, the lists.
    for (const piece of line.r) {
      if (!piece.c) div.append(piece.s);
      else {
        const span = document.createElement('span');
        span.className = `s-${piece.c}`;
        span.textContent = piece.s;
        div.append(span);
      }
    }
  } else if (GAME_VOICE.has(line.c)) highlight(div, line.s);
  else div.textContent = line.s;
  const actions = line.a;
  if (actions?.length) {
    // An entry of the bag or of a shop: a tap shows what can be done with it.
    div.classList.add('tap');
    div.tabIndex = 0;
    div.setAttribute('role', 'button');
    div.addEventListener('click', (event) => offerActions(line.s.trim(), actions, { x: event.clientX, y: event.clientY }, $('view-game'), true));
  }
  log.appendChild(div);
  while (log.childElementCount > MAX_LOG_LINES) log.firstElementChild!.remove();
  if (stick) log.scrollTop = log.scrollHeight;
}

// ---------------------------------------------------------------- game view

let socket: GameSocket;
let room: RoomMsg | null = null;
const entities = new Map<string, EntityView>();

function command(text: string, echo = true, step?: number): boolean {
  const clean = text.trim();
  if (!clean) return false;
  if (echo) print({ c: 'echo', s: `> ${clean}` });
  const sent = socket.send(step === undefined ? { t: 'cmd', text: clean } : { t: 'cmd', text: clean, step });
  if (!sent) print({ c: 'system', s: 'Sem conexão. O comando não foi enviado.' });
  log.scrollTop = log.scrollHeight;
  return sent;
}

/** Set by the input code: hears the server's answer to a step of a path. */
let onStep: (n: number, moved: boolean) => void = () => {};

// ---------------------------------------------------------------- 3D stage

let stage: Stage | null = null;
let stageState: 'none' | 'loading' | 'ready' | 'failed' = 'none';

/** Loads the 3D code the first time a room arrives, so that the login screen stays light. */
function startStage(): void {
  if (stageState !== 'none') return;
  stageState = 'loading';
  import('./scene/stage')
    .then(({ Stage }) => {
      stage = new Stage($('stage'), $<HTMLCanvasElement>('scene'), $('labels'), {
        command: (cmd) => command(cmd),
        entity: (entity, at) => offerActions(entity.name, entity.actions, at, $('stage')),
      });
      stageState = 'ready';
      $('stage').classList.add('live');
      if (room) stage.setRoom(room);
      stage.setEntities([...entities.values()]);
    })
    .catch((err) => {
      // No WebGL, or the code did not load: the plain panel of exits and names stays.
      console.warn('3D scene unavailable', err);
      stageState = 'failed';
    });
}

/** A tap on someone or something: run the only action, or let the player pick one. */
function offerActions(name: string, actions: TapAction[], at: { x: number; y: number }, within: HTMLElement, always = false): void {
  const box = $('actions');
  if (actions.length <= 1 && !always) {
    box.hidden = true;
    if (actions[0]) command(actions[0].cmd);
    return;
  }
  const title = document.createElement('span');
  title.textContent = name;
  box.replaceChildren(
    title,
    ...actions.map((action) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = action.label;
      b.addEventListener('click', () => {
        box.hidden = true;
        command(action.cmd);
      });
      return b;
    }),
  );
  // The menu lives in the game view, so that it can open over the scene or over the text. It is never wider than
  // the part it opens over: the buttons that do not fit go to the next row.
  const host = $('view-game').getBoundingClientRect();
  const area = within.getBoundingClientRect();
  box.style.transform = 'none';
  box.style.maxWidth = `${area.width - 16}px`;
  box.style.maxHeight = `${area.height - 16}px`;
  box.scrollTop = 0;
  box.hidden = false;
  const x = Math.max(area.left + 8, Math.min(area.right - box.offsetWidth - 8, at.x - box.offsetWidth / 2)) - host.left;
  const y = Math.max(area.top + 8, Math.min(area.bottom - box.offsetHeight - 8, at.y - box.offsetHeight - 14)) - host.top;
  box.style.transform = `translate(${x}px, ${y}px)`;
}

let map: MapMsg | null = null;
const mapView = new MapView($('map-panel'), $<HTMLCanvasElement>('map-canvas'), $('map-title'), $('map-hint'), $<HTMLButtonElement>('map-go'), $('map-legend'), $('map-note'));

function renderMap(): void {
  $('map').hidden = !map;
  if (map) drawMinimap($<HTMLCanvasElement>('minimap'), map);
  mapView.update(map);
}

const padConfig = loadPad();

/** The direction buttons only light up for the ways out of the room. */
function syncDirections(): void {
  const open = new Set(room?.exits.map((e) => e.dir) ?? []);
  for (const b of document.querySelectorAll<HTMLButtonElement>('#pad [data-dir]')) b.disabled = !open.has(b.dataset.dir as Direction);
}

function renderPadButtons(): void {
  renderPad($('pad'), padConfig);
  syncDirections();
}

// ---------------------------------------------------------------- preferences

/** Shows or hides the rows of buttons. Set once the game screen is wired. */
let setPadClosed: (closed: boolean) => void = () => {};
let prefsTimer = 0;

/** How the screen is set right now, as it is saved with the character. */
function prefsNow(): Prefs {
  return {
    pad: padConfig,
    padClosed: localStorage.getItem(PAD_KEY) === 'closed',
    questOpen: localStorage.getItem(QUEST_KEY) === 'open',
    ...soundPrefs(),
  };
}

/** Sends the preferences to be kept with the character, a moment after the last change. */
function pushPrefs(): void {
  window.clearTimeout(prefsTimer);
  prefsTimer = window.setTimeout(() => socket?.send({ t: 'prefs', prefs: prefsNow() }), 700);
}

/** Preferences saved with the character arrive on entering the world and replace what this device had. */
function applyPrefs(prefs: Prefs | null): void {
  // A character that never saved any takes what this device has.
  if (!prefs) return pushPrefs();
  const pad = cleanPad(prefs.pad);
  if (pad) {
    padConfig.dirs = pad.dirs;
    padConfig.list = pad.list;
    savePad(padConfig);
    renderPadButtons();
  }
  if (prefs.padClosed !== undefined) {
    localStorage.setItem(PAD_KEY, prefs.padClosed ? 'closed' : 'open');
    setPadClosed(prefs.padClosed);
  }
  if (prefs.questOpen !== undefined) {
    localStorage.setItem(QUEST_KEY, prefs.questOpen ? 'open' : 'closed');
    setQuestOpen(prefs.questOpen);
  }
  if (prefs.sound !== undefined) setSound(prefs.sound);
  if (prefs.vibrate !== undefined) setVibrate(prefs.vibrate);
}

function renderRoom(): void {
  if (!room) return;
  $('room-name').textContent = room.name;
  areaName = room.area;
  paintArea();
  const exits = $('exits');
  exits.replaceChildren(
    ...room.exits.map((exit) => {
      const b = document.createElement('button');
      const shut = exit.door === 'closed' || exit.door === 'locked';
      b.dataset.dir = exit.dir;
      b.textContent = shut ? `${DIR_LABEL[exit.dir]} (${exit.door === 'locked' ? 'trancada' : 'fechada'})` : DIR_LABEL[exit.dir];
      b.addEventListener('click', () => command(shut ? `abrir ${DIR_LABEL[exit.dir]}` : DIR_LABEL[exit.dir]));
      return b;
    }),
  );
  syncDirections();
}

function renderEntities(): void {
  $('entities').replaceChildren(
    ...[...entities.values()].map((e) => {
      const b = document.createElement('button');
      b.textContent = e.state ? `${e.name} (${e.state})` : e.name;
      b.className = [e.self ? 'self' : '', e.state ? 'away' : ''].join(' ').trim();
      const action = e.actions[0];
      if (action) {
        b.title = action.label;
        b.addEventListener('click', () => command(action.cmd));
      }
      return b;
    }),
  );
}

function renderVitals(v: VitalsMsg): void {
  $('hud-name').textContent = `${v.name} · Nv ${v.level}`;
  const bar = (id: string, cur: number, max: number): void => {
    $(`bar-${id}`).style.width = `${Math.max(0, Math.min(100, (cur / Math.max(1, max)) * 100))}%`;
    $(`txt-${id}`).textContent = `${cur}/${max}`;
  };
  bar('hp', v.hp, v.maxHp);
  bar('mana', v.mana, v.maxMana);
  bar('move', v.move, v.maxMove);
  $('hud-gold').textContent = `${v.gold} ouro`;
  // How far the next level is, in a thin line under the bars.
  const full = v.xpNext <= 0;
  $('bar-xp').style.width = `${full ? 100 : Math.max(0, Math.min(100, (v.xp / v.xpNext) * 100))}%`;
  const n = (x: number): string => x.toLocaleString('pt-BR');
  $('txt-xp').textContent = full ? 'nível máximo desta fase' : `nível ${v.level + 1}: faltam ${n(Math.max(0, v.xpNext - v.xp))} de experiência`;
  const fight = $('fight');
  fight.hidden = !v.target;
  if (v.target) {
    $('fight-name').textContent = v.target.name;
    $('bar-target').style.width = `${v.target.hp}%`;
  }
  // Warnings first, then what is in force, each with the minutes it has left.
  const notes = $('hud-notes');
  const warn = document.createElement('span');
  warn.textContent = v.notes?.join(' · ') ?? '';
  const effects = document.createElement('span');
  effects.className = 'effects';
  effects.textContent = (v.affects ?? []).map((a) => `${a.name} ${a.ticks}min`).join(' · ');
  notes.replaceChildren(...(warn.textContent ? [warn] : []), ...(effects.textContent ? [effects] : []));
  notes.hidden = !warn.textContent && !effects.textContent;
}

/** The companions, each with health and mana. A tap on one who is in the room opens what can be done with them. */
function renderGroup(members: GroupMember[]): void {
  const box = $('group');
  box.hidden = !members.length;
  box.replaceChildren(
    ...members.map((m) => {
      const row = document.createElement('button');
      row.type = 'button';
      row.className = [m.self ? 'self' : '', m.here ? '' : 'away'].join(' ').trim();
      const name = document.createElement('span');
      name.textContent = `${m.leader ? '★ ' : ''}${m.name}`;
      const bars = document.createElement('span');
      bars.className = 'bars';
      for (const [cls, value] of [['hp', m.hp], ['mana', m.mana]] as const) {
        const bar = document.createElement('i');
        bar.className = cls;
        const fill = document.createElement('b');
        fill.style.width = `${value}%`;
        bar.appendChild(fill);
        bars.appendChild(bar);
      }
      row.append(name, bars);
      row.addEventListener('click', (event) => {
        const entity = [...entities.values()].find((e) => e.kind === 'player' && e.name === m.name);
        if (entity && !m.self) offerActions(entity.name, entity.actions, { x: event.clientX, y: event.clientY }, $('stage'), true);
        else command('grupo');
      });
      return row;
    }),
  );
}

let questStep = '';

/** Opens or folds the quest note; the choice stays on this device. */
function setQuestOpen(open: boolean): void {
  const toggle = $('quest-toggle');
  $('quest-body').hidden = !open;
  $('quest').classList.toggle('open', open);
  toggle.setAttribute('aria-expanded', String(open));
  toggle.setAttribute('aria-label', open ? 'Recolher a missão' : 'Mostrar a missão');
  toggle.title = open ? 'Recolher a missão' : 'Mostrar a missão';
  if (open) toggle.classList.remove('fresh');
}

/**
 * The quest being followed, over the scene: folded into a "?" or open in one line of what to do next.
 * A tap on the "?" opens and folds it; a tap on the text opens the diary.
 */
function renderQuests(list: QuestView[]): void {
  const box = $('quest');
  const first = list[0];
  box.hidden = !first;
  if (!first) {
    questStep = '';
    return;
  }
  const name = document.createElement('b');
  name.textContent = `${first.name}${first.progress ? ` · ${first.progress}` : ''}${list.length > 1 ? ` (+${list.length - 1})` : ''}`;
  const step = document.createElement('span');
  step.textContent = first.step;
  $('quest-body').replaceChildren(name, step);
  // Something new to do while the note is folded: the "?" pulses until it is opened.
  const now = `${first.id}|${first.step}`;
  if (questStep && now !== questStep && $('quest-body').hidden) $('quest-toggle').classList.add('fresh');
  questStep = now;
}

/** One button for each skill and spell the character knows. A tap uses it on the opponent, or on the character itself. */
function renderSkills(list: SkillView[]): void {
  const box = $('skills');
  box.hidden = !list.length;
  box.replaceChildren(
    ...list.map((skill) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = skill.kind;
      b.disabled = skill.wait > 0;
      const name = document.createElement('b');
      name.textContent = skill.name;
      const cost = document.createElement('small');
      // One line: the name and what it costs, blue for mana and green for movement, like the bars above.
      cost.textContent = skill.wait > 0 ? `em ${skill.wait}` : String(skill.mana || skill.move || '');
      cost.className = skill.wait > 0 ? '' : skill.mana ? 'mana' : skill.move ? 'move' : '';
      b.setAttribute('aria-label', `${skill.name}${skill.wait > 0 ? `, pronta em ${skill.wait}` : skill.mana ? `, ${skill.mana} de mana` : skill.move ? `, ${skill.move} de movimento` : ''}`);
      b.append(name, cost);
      b.title = skill.cmd;
      b.addEventListener('click', () => {
        // A lock needs a direction: the command waits in the box for it.
        if (skill.target !== 'door') return command(skill.cmd);
        const input = $<HTMLInputElement>('cmd');
        input.value = `${skill.cmd} `;
        input.focus();
      });
      return b;
    }),
  );
}

// ---------------------------------------------------------------- menus

function renderMenu(menu: MenuMsg): void {
  show('menu');
  $('menu-title').textContent = menu.title;
  const paragraph = (text: string, cls = ''): HTMLParagraphElement => {
    const p = document.createElement('p');
    p.textContent = text;
    p.className = cls;
    return p;
  };
  $('menu-lines').replaceChildren(...(menu.error ? [paragraph(menu.error, 'error')] : []), ...menu.lines.map((text) => paragraph(text)));
  const form = $<HTMLFormElement>('menu-form');
  const input = $<HTMLInputElement>('menu-input');
  form.hidden = !menu.input;
  form.querySelector('button')!.textContent = menu.id === 'delete-confirm' ? 'Apagar' : 'Continuar';
  if (menu.input) {
    input.placeholder = menu.input.placeholder;
    input.maxLength = menu.input.maxLength;
    input.value = '';
    input.focus();
  }
  const compact = menu.id === 'create-attrs';
  const box = $('menu-options');
  box.className = compact ? 'compact' : '';
  box.replaceChildren(
    ...menu.options.map((opt) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.disabled = opt.disabled === true;
      const label = document.createElement('b');
      label.textContent = opt.label;
      b.appendChild(label);
      if (opt.hint) {
        const hint = document.createElement('small');
        hint.textContent = opt.hint;
        b.appendChild(hint);
      }
      if (opt.hint || !compact || !/^[+-]/.test(opt.cmd)) b.classList.add('wide');
      if (opt.primary && !opt.disabled) b.classList.add('primary');
      b.addEventListener('click', () => socket.send({ t: 'cmd', text: opt.cmd }));
      return b;
    }),
  );
  $('logout').hidden = menu.id !== 'account';
}

// ---------------------------------------------------------------- server messages

function onMessage(msg: ServerMsg): void {
  switch (msg.t) {
    case 'welcome':
      banner(null);
      break;
    case 'menu':
      renderMenu(msg);
      break;
    case 'text':
      if (msg.replay) {
        log.replaceChildren();
        if (msg.lines.length) msg.lines.forEach(print);
        print({ c: 'system', s: '— conexão retomada —' });
      } else {
        msg.lines.forEach(print);
        // A whisper from somebody else is worth a sound; one's own is not.
        if (msg.lines.some((line) => line.c === 'tell' && !line.s.startsWith('Você '))) play('tell');
      }
      break;
    case 'room': {
      show('game');
      // The same room again with other exits: a door opened or shut, and the scene stays as it is.
      const doorOnly = room !== null && room.id === msg.id && room.dark === msg.dark && JSON.stringify(room.exits) !== JSON.stringify(msg.exits);
      room = msg;
      $('actions').hidden = true;
      renderRoom();
      startStage();
      if (!doorOnly || !stage?.setExits(msg)) stage?.setRoom(msg);
      break;
    }
    case 'entities':
      entities.clear();
      for (const e of msg.list) entities.set(e.id, e);
      renderEntities();
      stage?.setEntities(msg.list);
      break;
    case 'entity':
      if (msg.op === 'leave') {
        entities.delete(msg.id);
        stage?.leave(msg.id, msg.dir);
      } else if (msg.entity) {
        entities.set(msg.id, msg.entity);
        if (msg.op === 'enter') stage?.enter(msg.entity, msg.dir);
        else stage?.update(msg.entity);
      }
      renderEntities();
      break;
    case 'fx': {
      stage?.fx(msg);
      // Sounds are for what happens to the player's own character.
      const mine = entities.get(msg.id)?.self === true;
      if (msg.fx === 'level' && mine) play('level');
      else if (msg.fx === 'die' && mine) play('death');
      else if (msg.fx === 'hit' && mine) play('hurt');
      else if (msg.fx === 'heal' && mine) play('heal');
      break;
    }
    case 'step':
      onStep(msg.n, msg.moved);
      break;
    case 'prefs':
      applyPrefs(msg.prefs);
      break;
    case 'map':
      map = msg;
      renderMap();
      break;
    case 'vitals':
      show('game');
      renderVitals(msg);
      break;
    case 'skills':
      renderSkills(msg.list);
      break;
    case 'group':
      renderGroup(msg.members);
      break;
    case 'quests':
      renderQuests(msg.list);
      break;
    case 'who':
      $('status').textContent = msg.online === 1 ? 'on-line · só você' : `${msg.online} on-line`;
      // Under the name of the room, and only when there is somebody else to meet.
      others = msg.online > 1 ? `${msg.online} on-line` : '';
      paintArea();
      break;
    case 'bye':
      print({ c: 'system', s: msg.text });
      break;
    case 'pong':
      break;
  }
}

function onStatus(status: LinkStatus): void {
  if (status === 'online') banner(null);
  else if (status === 'offline') banner('Sem conexão. Tentando de novo…');
  $('status').textContent = { connecting: 'conectando…', online: 'conectado', offline: 'sem conexão' }[status];
}

// ---------------------------------------------------------------- login

function setupLogin(auth: Auth, enter: () => void): void {
  const form = $<HTMLFormElement>('login-form');
  const password = $<HTMLInputElement>('login-password');
  const switcher = $<HTMLButtonElement>('login-switch');
  let creating = false;

  /** The same card serves to enter and to create the account; only the words and what the button does change. */
  const mode = (create: boolean): void => {
    creating = create;
    $('login-title').textContent = create ? 'Criar conta' : 'Entrar em Aurinor';
    $('login-intro').textContent = create
      ? 'Use o e-mail que foi convidado e escolha uma senha de pelo menos 8 caracteres. Não há e-mail de confirmação: guarde bem a senha.'
      : auth.intro;
    $('login-submit').textContent = create ? 'Criar conta e entrar' : 'Entrar';
    switcher.textContent = create ? 'Já tenho conta' : 'Criar conta';
    password.autocomplete = create ? 'new-password' : 'current-password';
    $('login-error').textContent = '';
  };

  $('login-password-row').hidden = !auth.passwords;
  password.required = auth.passwords;
  switcher.hidden = !auth.passwords;
  mode(false);
  switcher.addEventListener('click', () => mode(!creating));

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const email = $<HTMLInputElement>('login-email').value.trim().toLowerCase();
    if (!email) return;
    if (auth.passwords && password.value.length < 8) {
      $('login-error').textContent = 'A senha tem pelo menos 8 caracteres.';
      return;
    }
    $('login-error').textContent = '';
    const fields = form.querySelectorAll<HTMLButtonElement | HTMLInputElement>('button, input');
    for (const el of fields) el.disabled = true;
    try {
      await (creating ? auth.signup(email, password.value) : auth.login(email, password.value));
      password.value = '';
      mode(false);
      enter();
    } catch (err) {
      $('login-error').textContent = (err as Error).message;
    } finally {
      for (const el of fields) el.disabled = false;
    }
  });
}

function showLogin(message = ''): void {
  $('login-error').textContent = message;
  $('status').textContent = '';
  show('login');
}

// ---------------------------------------------------------------- input

function setupInput(): void {
  const input = $<HTMLInputElement>('cmd');
  const history: string[] = [];
  let cursor = 0;

  const sendTyped = (): void => {
    const text = input.value;
    input.value = '';
    if (!text.trim()) return;
    if (history[history.length - 1] !== text) history.push(text);
    if (history.length > 50) history.shift();
    cursor = history.length;
    // A path typed the short way ("n n l b s") is walked step by step.
    const path = pathSteps(text);
    if (!path) return void command(text);
    sequence.push(...path.map((step) => ({ text: step })));
    runSequence();
  };
  $('cmd-form').addEventListener('submit', (event) => {
    event.preventDefault();
    sendTyped();
  });
  // On a phone, a tap on OK used to take the focus from the field: the keyboard closed, the screen rearranged
  // itself under the finger and the tap was lost. So the button never takes the focus, and on touch it sends
  // by itself when the finger lifts, with the keyboard still open for the next command.
  const send = $('cmd-send');
  send.addEventListener('mousedown', (event) => event.preventDefault());
  send.addEventListener('touchstart', (event) => event.preventDefault(), { passive: false });
  send.addEventListener('touchend', (event) => {
    event.preventDefault();
    const touch = event.changedTouches[0];
    const under = touch ? document.elementFromPoint(touch.clientX, touch.clientY) : send;
    if (under === send || send.contains(under)) sendTyped();
  });
  input.addEventListener('keydown', (event) => {
    if (event.key === 'ArrowUp' && cursor > 0) {
      input.value = history[--cursor] ?? '';
      event.preventDefault();
    } else if (event.key === 'ArrowDown' && cursor < history.length) {
      input.value = history[++cursor] ?? '';
    }
  });
  $('pad').addEventListener('click', (event) => {
    const b = (event.target as HTMLElement).closest('button');
    if (!b) return;
    if (b.dataset.cmd) return command(b.dataset.cmd);
    if (b.dataset.seq === undefined) return;
    // A button of the player's own: one command, or several in a row.
    const { send: list, fill } = padSteps(b.dataset.seq);
    sequence.push(...list.map((text) => ({ text })), ...(fill ? [{ fill }] : []));
    runSequence();
  });
  // Commands of a sequence leave one at a time, with a short pause, so that the server takes them in order
  // and does not mistake a button for a flood.
  // A step that walks waits for the server to say whether it moved. When it did not (a shut door, no exit, no
  // breath left), the rest is called off: walking on from the wrong room would end somewhere else.
  const sequence: Array<{ text?: string; fill?: string }> = [];
  const GAP = 260;
  const PATIENCE = 5000;
  let sequenceBusy = false;
  let stepCount = 0;
  let waiting: { n: number; sentAt: number; timer: number } | null = null;
  const callOff = (why: string): void => {
    const left = sequence.splice(0).flatMap((item) => (item.text ? [item.text] : []));
    sequenceBusy = false;
    print({ c: 'system', s: left.length ? `${why} Ficou sem fazer: ${left.join(', ')}.` : why });
    log.scrollTop = log.scrollHeight;
  };
  const resume = (after: number): void => {
    sequenceBusy = true;
    setTimeout(() => {
      sequenceBusy = false;
      runSequence();
    }, after);
  };
  onStep = (n, moved) => {
    if (!waiting || waiting.n !== n) return;
    clearTimeout(waiting.timer);
    const spent = Date.now() - waiting.sentAt;
    waiting = null;
    if (moved) resume(Math.max(0, GAP - spent));
    else callOff('O caminho parou aqui.');
  };
  const runSequence = (): void => {
    if (sequenceBusy) return;
    const next = sequence.shift();
    if (!next) return;
    if (next.fill !== undefined) {
      input.value = next.fill;
      input.focus();
    } else if (next.text && sequence.length && WALKS.has(next.text)) {
      const n = ++stepCount;
      if (!command(next.text, true, n)) return callOff('O caminho parou aqui.');
      sequenceBusy = true;
      waiting = {
        n,
        sentAt: Date.now(),
        timer: window.setTimeout(() => {
          waiting = null;
          callOff('O jogo demorou a responder e o caminho parou.');
        }, PATIENCE),
      };
      return;
    } else if (next.text) command(next.text);
    if (sequence.length) resume(GAP);
  };
  // The two rows of buttons can be put away to leave more room for the text; the choice stays on this device.
  const setPad = (closed: boolean): void => {
    document.documentElement.classList.toggle('pad-closed', closed);
    const toggle = $('pad-toggle');
    toggle.setAttribute('aria-expanded', String(!closed));
    toggle.setAttribute('aria-label', closed ? 'Mostrar os botões' : 'Esconder os botões');
    toggle.title = closed ? 'Mostrar os botões' : 'Esconder os botões';
    log.scrollTop = log.scrollHeight;
  };
  setPadClosed = setPad;
  setPad(localStorage.getItem(PAD_KEY) === 'closed');
  $('pad-toggle').addEventListener('click', () => {
    const closed = !document.documentElement.classList.contains('pad-closed');
    localStorage.setItem(PAD_KEY, closed ? 'closed' : 'open');
    setPad(closed);
    pushPrefs();
  });
  // The first touch or key lets the browser play sounds.
  for (const kind of ['pointerdown', 'keydown'] as const) document.addEventListener(kind, unlockSound, { once: true });
  $('map').addEventListener('click', () => mapView.open());
  // "Ir até lá" on the map: the steps leave one at a time, and a shut door or a fight calls the rest off.
  mapView.onGo = (steps) => {
    sequence.push(...steps.map((text) => ({ text })));
    runSequence();
  };
  $('map-close').addEventListener('click', () => mapView.close());
  $('map-in').addEventListener('click', () => mapView.zoom(1.3));
  $('map-out').addEventListener('click', () => mapView.zoom(1 / 1.3));
  $('map-centre').addEventListener('click', () => mapView.centre());

  renderPadButtons();
  const settings = $('settings');
  const openSettings = (tab: SettingsTab): void => {
    if (tab === 'buttons') {
      renderPadEditor($('pad-editor'), padConfig, () => {
        renderPadButtons();
        pushPrefs();
      });
    }
    if (tab === 'sound') {
      renderSoundPanel($('sound-panel'), pushPrefs);
      renderInstallPanel($('install-panel'));
    }
    // The help comes from the server, which knows what this character may read.
    if (tab === 'help' && !$('help-page').querySelector('.card')) command('ajuda', false);
    showSettings(tab);
  };
  $('open-settings').addEventListener('click', () => openSettings(openTab));
  $('settings-tabs').addEventListener('click', (event) => {
    const tab = (event.target as HTMLElement).closest('button')?.dataset.tab as SettingsTab | undefined;
    if (tab) openSettings(tab);
  });
  $('settings-close').addEventListener('click', () => (settings.hidden = true));
  $('switch-char').addEventListener('click', () => {
    settings.hidden = true;
    command('sair');
  });
  settings.addEventListener('click', (event) => {
    if (event.target === settings) settings.hidden = true;
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') settings.hidden = true;
  });

  setQuestOpen(localStorage.getItem(QUEST_KEY) === 'open');
  $('quest-toggle').addEventListener('click', () => {
    const open = $('quest-body').hidden;
    localStorage.setItem(QUEST_KEY, open ? 'open' : 'closed');
    setQuestOpen(open);
    pushPrefs();
  });
  // A tap anywhere else puts the action menu away.
  document.addEventListener('pointerdown', (event) => {
    if (!(event.target as HTMLElement).closest('#actions, #log .tap, #group')) $('actions').hidden = true;
  });
  $('flee').addEventListener('click', () => command('fugir'));
  $('quest-body').addEventListener('click', () => command('missoes'));
  $('menu-form').addEventListener('submit', (event) => {
    event.preventDefault();
    const field = $<HTMLInputElement>('menu-input');
    if (field.value.trim()) socket.send({ t: 'cmd', text: field.value.trim() });
  });
}

// ---------------------------------------------------------------- start

async function main(): Promise<void> {
  watchViewport();
  const config = (await (await fetch('/config.json', { cache: 'no-store' })).json()) as ClientConfig;
  const auth = await createAuth(config);

  socket = new GameSocket({
    token: () => auth.token(),
    message: onMessage,
    status: onStatus,
    ended(bye: ByeMsg) {
      banner(null);
      if (bye.reason === 'replaced') {
        banner(bye.text, { label: 'Jogar neste aparelho', run: () => socket.start() });
        return;
      }
      if (bye.reason === 'flood' || bye.reason === 'protocol') {
        banner(bye.text, { label: 'Recarregar', run: () => location.reload() });
        return;
      }
      void auth.logout().finally(() => showLogin(bye.text));
    },
  });

  const enter = (): void => {
    show('loading');
    socket.start();
  };
  setupLogin(auth, enter);
  setupInput();
  $('logout').addEventListener('click', () => {
    socket.stop();
    void auth.logout().finally(() => showLogin());
  });

  if (await auth.token()) enter();
  else showLogin();
}

// Before anything else: the browser may make its offer to install as soon as the page loads.
setupInstall();

main().catch((err) => {
  console.error(err);
  show('loading');
  $('view-loading').textContent = 'Não consegui falar com o servidor. Recarregue a página em instantes.';
});
