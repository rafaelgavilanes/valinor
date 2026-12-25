/** Pulses per second and the classic Diku cadences derived from it. */
export const PULSE_MS = 100;
export const PULSES = {
  round: 30, // 3 s: combat
  hunt: 40, // 4 s: creatures after who ran from them
  mobile: 80, // 8 s: wandering creatures
  tick: 600, // 60 s: regeneration, hunger, effects, saving
} as const;

type Task = { every: number; run: () => void };

/** Fixed-step game loop. Everything that changes the world runs inside a pulse, on one thread. */
export class GameLoop {
  private tasks: Task[] = [];
  private timer: NodeJS.Timeout | null = null;
  private last = 0;
  pulse = 0;

  constructor(private pulseMs = PULSE_MS) {}

  /** Runs `run` every `everyPulses` pulses. Tasks run in registration order. */
  every(everyPulses: number, run: () => void): void {
    this.tasks.push({ every: everyPulses, run });
  }

  /** Advances one pulse. Tests call this directly instead of waiting for the clock. */
  step(): void {
    this.pulse++;
    for (const task of this.tasks) {
      if (this.pulse % task.every !== 0) continue;
      try {
        task.run();
      } catch (err) {
        console.error('[loop] task failed', err);
      }
    }
  }

  start(): void {
    if (this.timer) return;
    this.last = Date.now();
    this.timer = setInterval(() => {
      // Catch up after a stall, but never more than a second's worth: better to lose time than to freeze.
      let due = Math.min(10, Math.floor((Date.now() - this.last) / this.pulseMs));
      this.last += due * this.pulseMs;
      if (Date.now() - this.last > 1000) this.last = Date.now();
      while (due-- > 0) this.step();
    }, this.pulseMs / 2);
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }
}
