import { beforeEach, describe, expect, it } from 'vitest';
import { clock, makeGame, TestClient } from './helpers';

beforeEach(() => clock.install());

async function hero() {
  const made = makeGame({}, null);
  const c = new TestClient(made.gateway, made.game);
  await c.create('davi@example.com', 'Davi', 'human', 'warrior');
  const p = [...made.game.world.players.values()][0]!;
  return { ...made, c, p };
}

describe('steps of a path', () => {
  it('says nothing about an ordinary command', async () => {
    const { c } = await hero();
    await c.cmd('norte');
    expect(c.last('step')).toBeUndefined();
  });

  it('tells a step that moved from one that did not', async () => {
    const { c, p } = await hero();
    const start = p.room;
    // The gate of the school has no way south.
    await c.send({ t: 'cmd', text: 'sul', step: 1 });
    expect(c.last('step')).toEqual({ t: 'step', n: 1, moved: false });
    expect(p.room).toBe(start);
    await c.send({ t: 'cmd', text: 'norte', step: 2 });
    expect(c.last('step')).toEqual({ t: 'step', n: 2, moved: true });
    expect(p.room).not.toBe(start);
  });

  it('answers after the text that says why the step failed', async () => {
    const { c } = await hero();
    c.clear();
    await c.send({ t: 'cmd', text: 'sul', step: 7 });
    const kinds = c.msgs.map((m) => m.t);
    expect(kinds.indexOf('text')).toBeGreaterThanOrEqual(0);
    expect(kinds.lastIndexOf('step')).toBeGreaterThan(kinds.indexOf('text'));
  });

  it('refuses a step number that is not a small whole number', async () => {
    const { c } = await hero();
    c.raw(JSON.stringify({ t: 'cmd', text: 'norte', step: 1.5 }));
    expect(c.last('bye')).toMatchObject({ reason: 'protocol' });
  });
});
