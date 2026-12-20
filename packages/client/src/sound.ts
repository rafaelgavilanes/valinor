/**
 * Short sounds and vibration for what matters in a fight or in a conversation.
 * The sounds are made here, from plain waves: there is no file to download.
 */
export type Sound = 'hurt' | 'level' | 'tell' | 'death' | 'heal';

const SOUND_KEY = 'aurinor.sound';
const VIBRATE_KEY = 'aurinor.vibrate';

/** One note: when it starts (s), how long (s), from which pitch to which (Hz), how loud, which wave. */
type Note = [at: number, len: number, from: number, to: number, gain: number, wave: OscillatorType];

const TUNES: Record<Sound, Note[]> = {
  hurt: [[0, 0.13, 150, 70, 0.22, 'square']],
  heal: [
    [0, 0.14, 523, 659, 0.12, 'sine'],
    [0.1, 0.22, 784, 1047, 0.1, 'sine'],
  ],
  tell: [
    [0, 0.09, 880, 880, 0.14, 'sine'],
    [0.11, 0.14, 1175, 1175, 0.14, 'sine'],
  ],
  level: [
    [0, 0.12, 523, 523, 0.16, 'triangle'],
    [0.11, 0.12, 659, 659, 0.16, 'triangle'],
    [0.22, 0.12, 784, 784, 0.16, 'triangle'],
    [0.33, 0.34, 1047, 1047, 0.18, 'triangle'],
  ],
  death: [
    [0, 0.75, 220, 52, 0.2, 'sawtooth'],
    [0.05, 0.7, 110, 40, 0.14, 'sine'],
  ],
};

/** How the phone shakes with each sound, in milliseconds on and off. */
const BUZZ: Partial<Record<Sound, number[]>> = { hurt: [35], tell: [25, 60, 25], level: [40, 50, 40, 50, 120], death: [300] };

let ctx: AudioContext | null = null;
let soundOn = localStorage.getItem(SOUND_KEY) !== 'off';
let vibrateOn = localStorage.getItem(VIBRATE_KEY) !== 'off';

/** Phones that can shake from a web page. The iPhone cannot: its browsers leave this out. */
export const canVibrate = typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function';

export const soundPrefs = (): { sound: boolean; vibrate: boolean } => ({ sound: soundOn, vibrate: vibrateOn });

export function setSound(on: boolean): void {
  soundOn = on;
  localStorage.setItem(SOUND_KEY, on ? 'on' : 'off');
}

export function setVibrate(on: boolean): void {
  vibrateOn = on;
  localStorage.setItem(VIBRATE_KEY, on ? 'on' : 'off');
}

/**
 * Browsers only let a page make noise after the player has touched it. Called on the first touch or key,
 * this opens the sound for the rest of the session.
 */
export function unlockSound(): void {
  if (!soundOn) return;
  try {
    ctx ??= new AudioContext();
    if (ctx.state === 'suspended') void ctx.resume();
  } catch {
    ctx = null;
  }
}

export function play(sound: Sound): void {
  if (vibrateOn && canVibrate && BUZZ[sound]) {
    try {
      navigator.vibrate(BUZZ[sound]);
    } catch {
      // Some browsers refuse it before a touch; nothing to do about it.
    }
  }
  if (!soundOn) return;
  unlockSound();
  if (!ctx || ctx.state !== 'running') return;
  const start = ctx.currentTime + 0.01;
  for (const [at, len, from, to, gain, wave] of TUNES[sound]) {
    const osc = ctx.createOscillator();
    const amp = ctx.createGain();
    osc.type = wave;
    osc.frequency.setValueAtTime(from, start + at);
    if (to !== from) osc.frequency.exponentialRampToValueAtTime(to, start + at + len);
    // A quick rise and a soft fall, so that no note clicks.
    amp.gain.setValueAtTime(0.0001, start + at);
    amp.gain.exponentialRampToValueAtTime(gain, start + at + 0.012);
    amp.gain.exponentialRampToValueAtTime(0.0001, start + at + len);
    osc.connect(amp).connect(ctx.destination);
    osc.start(start + at);
    osc.stop(start + at + len + 0.03);
  }
}

/** How to put the game on the home screen, for whoever is still playing inside the browser. */
export function renderInstallPanel(host: HTMLElement): void {
  const alone = window.matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
  const heading = document.createElement('h3');
  heading.textContent = 'Tela cheia';
  const text = document.createElement('p');
  text.className = 'dim';
  const apple = /iPhone|iPad|iPod/.test(navigator.userAgent);
  text.textContent = alone
    ? 'O jogo já está aberto pela tela inicial, em tela cheia.'
    : apple
      ? 'Para jogar em tela cheia, sem as barras do navegador: abra o jogo no Safari, toque em Compartilhar e escolha "Adicionar à Tela de Início". Depois abra pelo ícone do Aurinor.'
      : 'Para jogar em tela cheia, sem as barras do navegador: abra o menu do navegador e escolha "Instalar app" ou "Adicionar à tela inicial". Depois abra pelo ícone do Aurinor.';
  host.replaceChildren(heading, text);
}

/** The part of the settings screen for sound and vibration. Calls back after every change. */
export function renderSoundPanel(host: HTMLElement, changed: () => void): void {
  const check = (text: string, on: boolean, off: boolean, set: (value: boolean) => void): HTMLLabelElement => {
    const label = document.createElement('label');
    label.className = 'check';
    const box = document.createElement('input');
    box.type = 'checkbox';
    box.checked = on && !off;
    box.disabled = off;
    box.addEventListener('change', () => {
      set(box.checked);
      changed();
    });
    label.append(box, text);
    return label;
  };
  const note = (text: string): HTMLParagraphElement => {
    const p = document.createElement('p');
    p.className = 'dim';
    p.textContent = text;
    return p;
  };
  const tries = document.createElement('div');
  tries.className = 'chips';
  const samples: Array<[Sound, string]> = [
    ['hurt', 'Golpe recebido'],
    ['heal', 'Cura'],
    ['tell', 'Sussurro'],
    ['level', 'Subiu de nível'],
    ['death', 'Morte'],
  ];
  for (const [sound, label] of samples) {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = label;
    b.addEventListener('click', () => {
      unlockSound();
      // The context wakes up a moment after the touch that opened it.
      setTimeout(() => play(sound), 60);
    });
    tries.append(b);
  }
  const heading = document.createElement('h3');
  heading.textContent = 'Ouvir cada um';
  host.replaceChildren(
    check('Sons do jogo', soundOn, false, setSound),
    note('Toca um som curto quando você leva um golpe, é curado, recebe um sussurro, sobe de nível ou morre. No iPhone, a chave de silencioso do aparelho também cala o jogo.'),
    check('Vibração', vibrateOn, !canVibrate, setVibrate),
    note(canVibrate ? 'O aparelho vibra junto com os mesmos avisos.' : 'Este navegador não deixa uma página vibrar o aparelho. No iPhone é sempre assim; no Android funciona.'),
    heading,
    tries,
  );
}
