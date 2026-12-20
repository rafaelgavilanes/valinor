import { span } from '../text/rich';
import { accept, active, offers, onTalk, questMark, quests } from '../engine/quests';
import { serve } from '../engine/services';
import { normalize } from '../text/pt';
import type { CommandDef } from './registry';

export const npcCommands: CommandDef[] = [
  {
    name: 'falar',
    aliases: ['conversar', 'talk'],
    run({ game, player: p, args }) {
      const talkers = [...p.room.mobs].filter((m) => m.def.talk.length || m.def.heals || m.def.gives || questMark(game, p, m.key));
      // With nobody named, the only one who has something to say answers.
      const mob = args.length ? game.world.findMob(p.room, args) : talkers.length === 1 ? talkers[0]! : null;
      if (!mob) {
        if (args.length && game.world.findPlayer(args[0]!, p.room.players)) {
          return p.line('plain', "Com outro jogador, use DIZER <texto> ou comece a linha com '.");
        }
        return p.line('plain', args.length ? 'Não há ninguém assim para conversar aqui.' : 'Falar com quem? Use FALAR <nome>.');
      }
      game.world.toRoom(p.room, 'plain', `${p.name} conversa com ${mob.name}.`, [p]);
      // First what the resident does for a visitor (healing, a free meal), then what it has to say.
      const served = serve(game, p, mob);
      // A quest comes before small talk: a step that ends here, or one this resident has to offer.
      if (onTalk(game, p, mob)) return;
      const lines = mob.def.talk;
      if (!lines.length) return served ? undefined : p.line('plain', `${mob.Name} não tem nada a dizer.`);
      // Whoever was just looked after has heard enough for one visit.
      if (served) return;
      const index = p.talked.get(mob.key) ?? 0;
      p.talked.set(mob.key, (index + 1) % lines.length);
      p.line('npc', `${mob.Name} diz: '${lines[index]!.replace(/\s+/g, ' ').trim()}'`);
      if (lines.length > 1 && index < lines.length - 1) p.line('system', `(FALAR ${mob.handle.toUpperCase()} de novo para ouvir o resto.)`);
    },
  },
  {
    name: 'aceitar',
    aliases: ['accept', 'aceito'],
    run({ game, player: p }) {
      const here = [...p.room.mobs];
      const pending = p.offered ? quests(game).get(p.offered) : undefined;
      // The offer just heard, if whoever made it is still here; otherwise whatever somebody in the room has to offer.
      const quest = pending && here.some((m) => m.key === pending.giver) && offers(game, p, pending.giver).includes(pending) ? pending : here.flatMap((m) => offers(game, p, m.key))[0];
      if (!quest) return p.line('plain', 'Ninguém aqui ofereceu missão a você. Quem tem uma mostra um ! sobre a cabeça: FALAR com a pessoa.');
      accept(game, p, quest);
    },
  },
  {
    name: 'missoes',
    aliases: ['missao', 'diario', 'quests', 'quest', 'journal'],
    whileAsleep: true,
    run({ game, player: p }) {
      const all = quests(game);
      const now = active(game, p);
      const done = Object.entries(p.data.quests).filter(([key, state]) => state.done && all.has(key));
      p.line('title', 'Diário de missões');
      if (!now.length) p.line('plain', 'Nenhuma missão em andamento. Quem tem uma para dar mostra um ! sobre a cabeça.');
      for (const { quest, state, step } of now) {
        const goal = step.goal;
        const count = goal.kind === 'kill' && goal.count > 1 ? ` (${Math.min(state.n, goal.count)} de ${goal.count})` : goal.kind === 'deliver' && goal.count > 1 ? ` (${Math.min(p.inventory.filter((i) => i.key === goal.object).length, goal.count)} de ${goal.count})` : '';
        p.rich('quest', [quest.def.name, ...(quest.steps.length > 1 ? [span('dim', ` — passo ${state.step + 1} de ${quest.steps.length}`)] : [])]);
        p.rich('plain', [`  ${step.def.text.replace(/\s+/g, ' ').trim()}`, span('value', count)]);
      }
      if (done.length) p.rich('plain', [span('label', 'Cumpridas: '), span('good', done.map(([key]) => all.get(key)!.def.name).join(', ')), '.']);
      if (now.length) p.line('system', 'Para desistir de uma: ABANDONAR <nome>.');
    },
  },
  {
    name: 'abandonar',
    aliases: ['abandon', 'desistir'],
    run({ game, player: p, args }) {
      const now = active(game, p);
      if (!now.length) return p.line('plain', 'Você não tem missão em andamento.');
      if (!args.length) return p.line('plain', 'Abandonar qual? MISSOES mostra as suas. Exemplo: ABANDONAR ' + normalize(now[0]!.quest.def.name).split(' ')[0]!.toUpperCase() + '.');
      const found = now.find(({ quest }) => args.every((a) => normalize(quest.def.name).split(/\s+/).some((w) => w.startsWith(a))));
      if (!found) return p.line('plain', 'Você não tem missão com esse nome. MISSOES mostra as suas.');
      delete p.data.quests[found.quest.key];
      p.dirty = true;
      p.questsDirty = true;
      p.line('system', `Você desiste de "${found.quest.def.name}". Quem a ofereceu pode oferecer de novo.`);
      game.world.refreshRoomFor(p);
    },
  },
];
