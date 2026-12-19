import { startFight, whyNotAttack } from '../engine/combat';
import { follow, followers, groupHere, join, leaveGroup, sameGroup, shareGold, stopFollowing, whyNotFollow } from '../engine/group';
import { isPlayer } from '../world/being';
import { kindName } from '../text/pt';
import type { CommandDef } from './registry';

const ALONE = new Set(['eu', 'mim', 'ninguem', 'parar', 'self']);

export const groupCommands: CommandDef[] = [
  {
    name: 'seguir',
    aliases: ['follow', 'fol'],
    run({ game, player: p, args }) {
      if (!args.length || ALONE.has(args[0]!)) {
        if (!p.following) return p.line('plain', 'Você não segue ninguém. Use SEGUIR <nome>.');
        return stopFollowing(game, p);
      }
      const target = game.world.findPlayer(args[0]!, game.world.visiblePlayers(p.room, p));
      if (!target) return p.line('plain', 'Não há ninguém com esse nome aqui.');
      if (target === p) return p.following ? stopFollowing(game, p) : p.line('plain', 'Você já anda atrás dos próprios pés.');
      const why = whyNotFollow(p, target);
      if (why) return p.line('plain', why);
      follow(game, p, target);
    },
  },
  {
    name: 'agrupar',
    aliases: ['convocar'],
    run({ game, player: p, args }) {
      const max = game.data.tables.group.maxSize;
      if (!args.length) return p.line('plain', 'Use AGRUPAR <nome> para pôr no grupo quem segue você, ou AGRUPAR TUDO. GRUPO mostra quem está nele.');
      if (p.group && p.group.leader !== p) return p.line('plain', `Quem monta o grupo é ${p.group.leader.name}, que vai na frente.`);
      if (p.following) return p.line('plain', `Você segue ${p.following.name}. Para liderar um grupo, pare de seguir: SEGUIR EU.`);
      const everyone = args[0] === 'tudo' || args[0] === 'todos';
      const wanted = everyone ? followers(game, p).filter((f) => f.room === p.room) : [game.world.findPlayer(args[0]!, game.world.visiblePlayers(p.room, p))];
      if (everyone && !wanted.length) return p.line('plain', 'Ninguém aqui segue você. Peça que usem SEGUIR ' + p.name.toUpperCase() + '.');
      for (const target of wanted) {
        if (!target) return p.line('plain', 'Não há ninguém com esse nome aqui.');
        if (target === p) return p.line('plain', 'Você já está no seu próprio grupo, por definição.');
        if (p.group?.members.includes(target)) {
          if (!everyone) p.line('plain', `${target.name} já está no grupo.`);
          continue;
        }
        if ((p.group?.members.length ?? 1) >= max) return p.line('plain', `O grupo já tem ${max}, que é o máximo.`);
        if (target.following !== p) {
          // The invitation: accepting is following.
          p.line('plain', `Você chama ${target.name} para o grupo. Falta ${target.name} seguir você.`);
          target.line('player', `${p.name} chama você para o grupo. Para aceitar: SEGUIR ${p.name.toUpperCase()}.`, [{ cmd: `seguir ${p.name}`, label: `Seguir ${p.name}` }]);
          p.invited.add(target.id);
          continue;
        }
        join(game, p, target);
      }
    },
  },
  {
    name: 'grupo',
    aliases: ['gr', 'group'],
    whileAsleep: true,
    run({ game, player: p }) {
      if (!p.group) {
        p.line('plain', p.following ? `Você segue ${p.following.name}, mas ainda não está no grupo. Quem vai na frente usa AGRUPAR ${p.name.toUpperCase()}.` : 'Você não está em grupo.');
        return p.line('system', 'Para montar um: os companheiros usam SEGUIR <seu nome>, e você usa AGRUPAR TUDO.');
      }
      p.line('title', `Grupo de ${p.group.leader.name}`);
      // Short rows: a phone shows some 45 letters across.
      for (const m of p.group.members) {
        const cls = kindName(game.data.classes[m.rec.cls], m.gender, m.rec.cls);
        p.line('player', `${m === p.group.leader ? '★' : ' '} ${m.name}, ${cls} de nível ${m.level}${m.room === p.room ? '' : ` (em ${m.room.name})`}`);
        p.line('plain', `    vida ${m.hp}/${m.maxHp}  mana ${m.data.mana}/${m.maxMana}  mov ${m.data.move}/${m.maxMove}`);
      }
      p.line('system', 'GCONVERSA <texto> (ou ; antes do texto) fala só com o grupo. A experiência e o ouro dos abates são divididos entre quem está na sala.');
    },
  },
  {
    name: 'desagrupar',
    aliases: ['ungroup', 'debandar'],
    run({ game, player: p, args }) {
      if (!p.group) return p.line('plain', 'Você não está em grupo.');
      if (!args.length) {
        const leader = p.group.leader;
        leaveGroup(game, p);
        if (leader !== p && p.following === leader) stopFollowing(game, p, true);
        return;
      }
      if (p.group.leader !== p) return p.line('plain', `Só ${p.group.leader.name}, que lidera, tira alguém do grupo. Para sair você mesmo: DESAGRUPAR.`);
      const target = game.world.findPlayer(args[0]!, p.group.members);
      if (!target || target === p) return p.line('plain', 'Não há ninguém com esse nome no grupo.');
      target.line('system', `${p.name} tirou você do grupo.`);
      leaveGroup(game, target, true);
      p.line('system', `Você tira ${target.name} do grupo.`);
    },
  },
  {
    name: 'gconversa',
    aliases: ['gc', 'gtell', 'gt', 'gsay', 'gdizer'],
    whileAsleep: true,
    run({ player: p, rest }) {
      if (!p.group) return p.line('plain', 'Você não está em grupo.');
      if (!rest) return p.line('plain', 'Use GCONVERSA <texto> (ou ; antes do texto) para falar só com o grupo.');
      for (const m of p.group.members) m.line('gchat', m === p ? `[Grupo] Você: ${rest}` : `[Grupo] ${p.name}: ${rest}`);
    },
  },
  {
    name: 'dividir',
    aliases: ['split', 'repartir'],
    run({ game, player: p, args }) {
      const amount = /^\d+$/.test(args[0] ?? '') ? Number(args[0]) : 0;
      if (amount < 1) return p.line('plain', 'Use DIVIDIR <ouro>: a quantia é repartida entre os companheiros de grupo que estão na sala.');
      if (amount > p.data.gold) return p.line('plain', `Você tem ${p.data.gold} de ouro na bolsa.`);
      const here = groupHere(p);
      if (here.length < 2) return p.line('plain', 'Não há companheiro de grupo aqui para dividir.');
      if (amount < here.length) return p.line('plain', `São ${here.length} para dividir: precisa de pelo menos ${here.length} de ouro.`);
      p.data.gold -= amount;
      shareGold(game, p, amount);
      game.world.toRoom(p.room, 'plain', `${p.name} divide ouro com o grupo.`, here);
    },
  },
  {
    name: 'ajudar',
    aliases: ['assist', 'socorrer'],
    run({ game, player: p, args }) {
      if (p.fighting) return p.line('plain', 'Você já tem a sua luta.');
      if (p.dazed > 0) return p.line('plain', 'Você ainda está no chão.');
      const friends = game.world.visiblePlayers(p.room, p).filter((o) => o !== p);
      const friend = args.length ? game.world.findPlayer(args[0]!, friends) : (friends.find((o) => sameGroup(o, p) && o.fighting) ?? friends.find((o) => o.fighting));
      if (!friend) return p.line('plain', args.length ? 'Não há ninguém com esse nome aqui.' : 'Ninguém aqui está lutando.');
      const target = friend.fighting;
      if (!target || isPlayer(target) || target.room !== p.room) return p.line('plain', `${friend.name} não está lutando.`);
      const why = whyNotAttack(game, p, target);
      if (why) return p.line('plain', why);
      p.line('hit', `Você entra na luta ao lado de ${friend.name}!`);
      game.world.toRoom(p.room, 'plain', `${p.name} entra na luta ao lado de ${friend.name}!`, [p]);
      startFight(game, p, target);
    },
  },
  {
    name: 'autoajuda',
    aliases: ['autoassist'],
    whileAsleep: true,
    run({ player: p, args }) {
      const on = args[0] === 'ligar' || args[0] === 'on' ? true : args[0] === 'desligar' || args[0] === 'off' ? false : p.data.autoAssist === false;
      p.data.autoAssist = on;
      p.dirty = true;
      p.line('system', on ? 'Quando alguém do seu grupo lutar na mesma sala, você entra na luta sem precisar mandar.' : 'Você só entra na luta dos companheiros quando mandar: AJUDAR <nome>.');
    },
  },
];
