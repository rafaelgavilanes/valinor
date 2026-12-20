import { beforeEach, describe, expect, it } from 'vitest';
import { LIMITS, type Prefs } from '@aurinor/shared';
import { cleanPrefs } from '../src/net/gateway';
import { clock, makeGame, settle, TestClient } from './helpers';

beforeEach(() => clock.install());

async function hero() {
  const made = makeGame();
  const c = new TestClient(made.gateway, made.game);
  await c.create('davi@example.com', 'Davi', 'human', 'warrior');
  const p = [...made.game.world.players.values()][0]!;
  return { ...made, c, p };
}

describe('preferences kept with the character', () => {
  it('tells a new character it has none', async () => {
    const { c } = await hero();
    expect(c.last('prefs')).toEqual({ t: 'prefs', prefs: null });
  });

  it('stores what the screen sends and gives it back on another device', async () => {
    const { c, p, game, gateway } = await hero();
    const prefs: Prefs = { pad: { dirs: false, list: [{ label: 'Volta', cmd: 's n l o' }, { label: 'Dizer', cmd: 'dizer ' }] }, padClosed: true, questOpen: true, sound: false, vibrate: true };
    await c.send({ t: 'prefs', prefs });
    expect(p.data.prefs).toEqual(prefs);
    expect(p.dirty).toBe(true);
    // The same account on another device takes the session over and gets the same choices.
    const other = new TestClient(gateway, game, '10.0.0.9');
    await other.hello('davi@example.com');
    await settle();
    if (!other.last('prefs')) await other.cmd('1');
    expect(other.last('prefs')).toEqual({ t: 'prefs', prefs });
  });

  it('cleans every text like any other text from a player, and caps it', () => {
    const cleaned = cleanPrefs({
      pad: {
        dirs: true,
        list: [
          { label: '  Abre\u0007 ', cmd: 'abrir   porta;\u202e norte ' },
          { label: 'x'.repeat(40), cmd: 'y'.repeat(400) },
          { label: '', cmd: 'olhar' },
          { label: 'Vazio', cmd: '   ' },
        ],
      },
      sound: true,
    });
    expect(cleaned).toEqual({
      pad: {
        dirs: true,
        list: [
          { label: 'Abre', cmd: 'abrir porta; norte ' },
          { label: 'x'.repeat(LIMITS.padLabel), cmd: 'y'.repeat(LIMITS.padCommand) },
        ],
      },
      sound: true,
    });
  });

  it('refuses what is not a preference', async () => {
    for (const bad of [{ t: 'prefs', prefs: { pad: { dirs: true, list: Array(13).fill({ label: 'a', cmd: 'b' }) } } }, { t: 'prefs', prefs: { admin: true } }, { t: 'prefs', prefs: { pad: { dirs: true, list: [{ label: 'a', cmd: 'b', run: 'x' }] } } }]) {
      const { c, p } = await hero();
      await c.send(bad as never);
      expect(p.data.prefs).toBeUndefined();
      expect(c.last('bye')).toMatchObject({ reason: 'protocol' });
    }
  });

  it('ignores preferences from somebody who is not in the world yet', async () => {
    const { game, gateway } = makeGame();
    const c = new TestClient(gateway, game);
    await c.hello('nina@example.com');
    await c.send({ t: 'prefs', prefs: { sound: false } });
    expect(c.last('bye')).toBeUndefined();
    expect(c.last('menu')).toMatchObject({ id: 'account' });
  });
});
