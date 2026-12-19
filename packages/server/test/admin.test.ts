import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { clock, DATA_DIR, makeGame, TestClient } from './helpers';

beforeEach(() => clock.install());

let scratch: string | null = null;
afterEach(() => {
  if (scratch) rmSync(scratch, { recursive: true, force: true });
  scratch = null;
});

async function chief(overrides: Parameters<typeof makeGame>[0] = {}) {
  const made = makeGame({ adminEmails: ['chefe@example.com'], ...overrides }, 'valdoren:square');
  const admin = new TestClient(made.gateway, made.game, '10.0.0.1');
  await admin.create('chefe@example.com', 'Chefe');
  const player = new TestClient(made.gateway, made.game, '10.0.0.2');
  await player.create('ana@example.com', 'Ana');
  admin.clear();
  player.clear();
  return { ...made, admin, player, p: made.game.world.findPlayer('Chefe')!, ana: made.game.world.findPlayer('Ana')! };
}

describe('administrator commands', () => {
  it('do not exist for a common player', async () => {
    const { player, ana } = await chief();
    for (const cmd of ['criar objeto valdoren:healing-potion', 'recarregar', 'desligar agora', 'ir valdoren:temple']) {
      player.clear();
      await player.cmd(cmd);
      expect(player.text().join(' ')).toContain('Hã? Digite AJUDA');
    }
    expect(ana.room.id).toBe('valdoren:square');
    await player.cmd('ajuda desligar');
    expect(player.text().join(' ')).not.toContain('DESLIGAR <minutos>');
  });

  it('CRIAR puts a creature in the room and an object in the bag', async () => {
    const { admin, player, p } = await chief();
    await admin.cmd('criar criatura valdoren:gallery-rat');
    expect([...p.room.mobs].some((m) => m.key === 'valdoren:gallery-rat')).toBe(true);
    expect(player.text()).toContain('Uma ratazana-do-poço surge do nada.');
    await admin.cmd('criar objeto healing-potion');
    expect(admin.text()).toContain('Uma poção de cura aparece nas suas mãos.');
    expect(p.inventory.some((i) => i.key === 'valdoren:healing-potion')).toBe(true);
    admin.clear();
    await admin.cmd('criar criatura valdoren:dragao');
    expect(admin.text()[0]).toMatch(/^Não existe a criatura "valdoren:dragao"/);
    await admin.cmd('criar');
    expect(admin.text().at(-1)).toMatch(/^Use CRIAR CRIATURA <id> ou CRIAR OBJETO <id>/);
  });

  it('RECARREGAR swaps the world with everybody inside, and refuses files with errors', async () => {
    scratch = mkdtempSync(path.join(tmpdir(), 'aurinor-data-'));
    cpSync(DATA_DIR, scratch, { recursive: true });
    const { game, admin, player, ana } = await chief({ dataDir: scratch });
    const file = path.join(scratch, 'areas', 'valdoren.yaml');
    const original = readFileSync(file, 'utf8');
    expect(original).toContain('name: Praça do Poço');
    writeFileSync(file, original.replace('name: Praça do Poço', 'name: Praça da Fonte Nova'));
    await admin.cmd('recarregar');
    expect(admin.text().some((l) => /^Áreas recarregadas: \d+ salas\./.test(l))).toBe(true);
    expect(player.text()).toContain('O mundo estremece por um instante. As áreas foram recarregadas.');
    expect(ana.room.name).toBe('Praça da Fonte Nova');
    expect(ana.room).toBe(game.world.rooms.get('valdoren:square'));
    expect(player.last('room')).toMatchObject({ id: 'valdoren:square', name: 'Praça da Fonte Nova' });
    // A broken file changes nothing.
    writeFileSync(file, original.replace('name: Praça do Poço', 'name: Praça Quebrada').replace('south: gate-street', 'south: rua-que-nao-existe'));
    admin.clear();
    await admin.cmd('recarregar');
    expect(admin.text()[0]).toMatch(/^Os arquivos têm \d+ erro\(s\)\. Nada mudou no jogo\.$/);
    expect(admin.text().some((l) => l.includes('rua-que-nao-existe'))).toBe(true);
    expect(ana.room.name).toBe('Praça da Fonte Nova');
  });

  it('DESLIGAR warns everybody, counts down, can be called off and then stops the server', async () => {
    const { game, admin, player } = await chief();
    const stopped: string[] = [];
    game.onShutdown = (reason) => stopped.push(reason);
    await admin.cmd('desligar');
    expect(admin.text()[0]).toMatch(/^Use DESLIGAR <minutos>/);
    await admin.cmd('desligar 2');
    expect(player.text()).toContain('*** O servidor reinicia em 2 minutos. Procure um lugar seguro. ***');
    for (let i = 0; i < 620; i++) game.loop.step();
    expect(player.text()).toContain('*** O servidor reinicia em 1 minuto. Procure um lugar seguro. ***');
    await admin.cmd('desligar cancelar');
    expect(player.text()).toContain('*** O reinício do servidor foi cancelado. ***');
    for (let i = 0; i < 1300; i++) game.loop.step();
    expect(stopped).toEqual([]);
    await admin.cmd('desligar 1');
    for (let i = 0; i < 610; i++) game.loop.step();
    expect(player.text()).toContain('*** O servidor reinicia em 30 segundos. ***');
    expect(player.text()).toContain('*** O servidor reinicia em 10 segundos. ***');
    expect(stopped).toHaveLength(1);
  });
});
