/**
 * End-to-end check over real WebSockets: starts a server with development login and a
 * throwaway store, connects two players and walks them through the game.
 * Exits with code 1 at the first thing that does not happen as expected.
 * Usage: npm run sim
 */
import { mkdtempSync, rmSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { PROTOCOL_VERSION, type ClientMsg, type ServerMsg } from '@aurinor/shared';
import WebSocket from 'ws';
import { startApp } from '../packages/server/src/app';
import { loadConfig } from '../packages/server/src/config';

const TIMEOUT_MS = 5000;
/** The server allows 8 commands per second; the bots stay under it, as a person would. */
const PACE_MS = 140;

class Bot {
  private ws!: WebSocket;
  private inbox: ServerMsg[] = [];
  private waiters: Array<() => void> = [];
  private lastSent = 0;
  private recent: string[] = [];

  constructor(
    readonly name: string,
    private url: string,
    private email: string,
  ) {}

  async connect(): Promise<void> {
    this.inbox = [];
    this.ws = new WebSocket(this.url);
    this.ws.on('message', (data) => {
      const msg = JSON.parse(data.toString()) as ServerMsg;
      this.inbox.push(msg);
      if (msg.t === 'text') this.recent = [...this.recent, ...msg.lines.map((l) => l.s)].slice(-4);
      if (msg.t === 'bye') this.recent = [...this.recent, `(bye ${msg.reason}) ${msg.text}`].slice(-4);
      for (const wake of this.waiters.splice(0)) wake();
    });
    await new Promise<void>((resolve, reject) => {
      this.ws.once('open', () => resolve());
      this.ws.once('error', reject);
    });
    this.send({ t: 'hello', protocol: PROTOCOL_VERSION, token: `dev:${this.email}` });
  }

  send(msg: ClientMsg): void {
    this.ws.send(JSON.stringify(msg));
  }

  async cmd(text: string): Promise<void> {
    const wait = this.lastSent + PACE_MS - Date.now();
    if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
    this.lastSent = Date.now();
    this.send({ t: 'cmd', text });
  }

  drop(): void {
    this.ws.terminate();
  }

  /** Waits until a message satisfying `match` arrives and returns it, consuming everything before it. */
  async expect<T extends ServerMsg>(what: string, match: (m: ServerMsg) => m is T, timeout?: number): Promise<T>;
  async expect(what: string, match: (m: ServerMsg) => boolean, timeout?: number): Promise<ServerMsg>;
  async expect(what: string, match: (m: ServerMsg) => boolean, timeout = TIMEOUT_MS): Promise<ServerMsg> {
    const deadline = Date.now() + timeout;
    for (;;) {
      const i = this.inbox.findIndex(match);
      if (i >= 0) {
        const [found] = this.inbox.splice(0, i + 1).slice(-1);
        console.log(`  ok  ${this.name}: ${what}`);
        return found!;
      }
      const left = deadline - Date.now();
      if (left <= 0) throw new Error(`${this.name}: não aconteceu — ${what}\n  últimas linhas recebidas:\n    ${this.recent.join('\n    ') || '(nenhuma)'}`);
      await new Promise<void>((resolve) => {
        const timer = setTimeout(resolve, left);
        this.waiters.push(() => {
          clearTimeout(timer);
          resolve();
        });
      });
    }
  }

  text(what: string, fragment: string, timeout?: number): Promise<ServerMsg> {
    return this.expect(what, (m) => m.t === 'text' && m.lines.some((l) => l.s.includes(fragment)), timeout);
  }

  menu(id: string): Promise<ServerMsg> {
    return this.expect(`menu ${id}`, (m) => m.t === 'menu' && m.id === id);
  }

  room(id: string): Promise<ServerMsg> {
    return this.expect(`está em ${id}`, (m) => m.t === 'room' && m.id === id);
  }

  async create(gender: string, race: string, cls: string): Promise<void> {
    await this.menu('account');
    await this.cmd('novo');
    await this.menu('create-name');
    await this.cmd(this.name);
    await this.menu('create-gender');
    await this.cmd(gender);
    await this.menu('create-race');
    await this.cmd(race);
    await this.menu('create-class');
    await this.cmd(cls);
    await this.menu('create-attrs');
    await this.cmd('recomendado');
    await this.menu('create-attrs');
    await this.cmd('pronto');
    await this.menu('create-confirm');
    await this.cmd('criar');
    await this.room('school:entrance');
  }
}

async function run(): Promise<void> {
  const dir = mkdtempSync(path.join(tmpdir(), 'aurinor-sim-'));
  const config = loadConfig({ AUTH_MODE: 'dev', PORT: '8080', HOST: '127.0.0.1', DEV_STORE_FILE: path.join(dir, 'store.json'), ADMIN_EMAILS: 'mestre@example.com' });
  const app = await startApp({ ...config, port: 0 });
  const url = `ws://127.0.0.1:${(app.server.http.address() as AddressInfo).port}/ws`;
  console.log(`Servidor de teste em ${url}`);

  try {
    const ana = new Bot('Ana', url, 'ana@example.com');
    const beto = new Bot('Beto', url, 'beto@example.com');

    console.log('\nCriação de personagem');
    await ana.connect();
    await ana.create('ela', 'humana', 'guerreira');
    await beto.connect();
    await beto.create('ele', 'elfo', 'mago');
    await ana.text('vê Beto chegar', 'Beto chega.');

    console.log('\nEscola');
    await ana.cmd('falar halrik');
    await ana.text('ouve o porteiro oferecer a missão', 'Missão oferecida: Formatura');
    await ana.cmd('aceitar');
    await ana.text('aceita a missão', 'Missão aceita: Formatura');
    await ana.expect('recebe a missão no painel', (m) => m.t === 'quests' && m.list.some((q) => q.name === 'Formatura'));
    await ana.cmd('falar halrik');
    await ana.text('ouve o porteiro', 'Halrik diz:');
    await ana.cmd('olhar placa');
    await ana.text('lê a placa do portão', 'Arco da Formatura fica três salas ao norte');
    await ana.cmd('norte');
    await ana.expect('recebe a cena do pátio', (m) => m.t === 'room' && m.id === 'school:courtyard' && m.scene.kind === 'square' && (m.scene.props?.length ?? 0) > 0);
    await ana.expect('recebe o mapa com duas salas', (m) => m.t === 'map' && m.rooms.length === 2 && m.here === 'school:courtyard');
    await beto.text('vê Ana sair', 'Ana parte para o norte.');
    await beto.cmd('n');
    await beto.room('school:courtyard');
    await ana.expect('vê o boneco de Beto entrar pelo sul', (m) => m.t === 'entity' && m.op === 'enter' && m.entity?.name === 'Beto' && m.dir === 'south' && m.entity.mini.cls === 'mage');
    await beto.cmd('sentar');
    await ana.expect('vê Beto sentar', (m) => m.t === 'entity' && m.op === 'update' && m.entity?.name === 'Beto' && m.entity.pose === 'sit');
    await beto.cmd('levantar');
    await ana.cmd('oeste');
    await ana.expect('encontra o almoxarife na despensa', (m) => m.t === 'entities' && m.list.some((e) => e.kind === 'npc' && e.name.includes('Bramor')));
    await ana.cmd('leste');
    await ana.room('school:courtyard');

    console.log('\nEquipamento, luta e loja');
    await ana.cmd('inventario');
    await ana.expect('tem o enxoval na bolsa, com toque', (m) => m.t === 'text' && m.lines.some((l) => l.s.includes('espada de treino') && (l.a?.length ?? 0) > 0));
    await ana.cmd('empunhar espada');
    await ana.text('empunha a espada', 'Você empunha uma espada de treino');
    await beto.expect('vê o boneco de Ana armado', (m) => m.t === 'entity' && m.op === 'update' && m.entity?.name === 'Ana' && m.entity.mini.held === 'sword');
    await ana.cmd('vestir tunica');
    await ana.text('veste a túnica', 'uma túnica de aprendiz');
    await ana.cmd('beber');
    await ana.text('o chafariz responde ao BEBER', 'sede');
    await ana.cmd('leste');
    await ana.expect('vê espantalhos que dá para atacar', (m) => m.t === 'entities' && m.list.some((e) => e.kind === 'mob' && e.actions.some((a) => a.cmd.startsWith('matar'))));
    await beto.cmd('leste');
    await beto.room('school:yard');
    await ana.cmd('considerar espantalho');
    await ana.text('mede forças', 'espantalho');
    await ana.cmd('matar espantalho');
    await ana.expect('vê o golpe na cena', (m) => m.t === 'fx' && (m.fx === 'hit' || m.fx === 'miss'));
    await ana.expect('recebe a vida do alvo', (m) => m.t === 'vitals' && m.target !== undefined);
    await beto.expect('assiste à luta', (m) => m.t === 'fx' && (m.fx === 'hit' || m.fx === 'miss'), 8000);
    await ana.cmd('leste');
    await ana.text('não sai andando no meio da luta', 'luta');
    await ana.text('derruba o espantalho e ganha experiência', 'pontos de experiência', 60000);
    await beto.expect('vê o espantalho cair', (m) => m.t === 'fx' && m.fx === 'die', 60000);
    await ana.expect('fica sem alvo', (m) => m.t === 'vitals' && m.target === undefined);
    await ana.expect('avança a missão para o porão', (m) => m.t === 'quests' && m.list.some((q) => q.name === 'Formatura' && q.progress === '0/2'));
    await ana.cmd('leste');
    await ana.room('school:shop');
    await ana.cmd('lista');
    await ana.expect('vê a lista da loja, com toque para comprar', (m) => m.t === 'text' && m.lines.some((l) => l.s.includes('gorro de couro') && l.a?.some((a) => a.cmd.startsWith('comprar')) === true));
    await ana.cmd('comprar gorro');
    await ana.text('compra o gorro', 'Você compra um gorro de couro');
    await ana.cmd('vestir gorro');
    await ana.text('veste o gorro', 'gorro de couro');
    await ana.cmd('vender pao');
    await ana.text('vende o pão', 'Você vende');
    await ana.cmd('largar tocha');
    await ana.expect('vê a tocha no chão da cena', (m) => m.t === 'entities' && m.list.some((e) => e.kind === 'item' && e.icon === 'light'));
    await ana.cmd('pegar tocha');
    await ana.text('pega de volta', 'Você pega uma tocha');
    await ana.cmd('oeste');
    await ana.room('school:yard');
    for (const bot of [ana, beto]) {
      await bot.cmd('oeste');
      await bot.room('school:courtyard');
    }

    console.log('\nCaminho de veterano até a cidade');
    for (const bot of [ana, beto]) {
      await bot.cmd('norte');
      await bot.room('school:practice-hall');
      await bot.cmd('norte');
      await bot.room('school:arch');
      await bot.cmd('leste');
      await bot.text('é avisado de que por ali não se volta', 'não');
      await bot.cmd('leste');
      await bot.room('valdoren:temple');
    }
    await ana.text('vê Beto chegar ao templo', 'Beto chega do oeste.');

    console.log('\nAndar');
    await ana.cmd('sul');
    await ana.room('valdoren:square');
    await beto.text('vê Ana sair', 'Ana parte para o sul.');
    await beto.cmd('s');
    await beto.room('valdoren:square');
    await ana.text('vê Beto chegar pela porta certa', 'Beto chega do norte.');
    await ana.cmd('norte');
    await ana.room('valdoren:temple');
    await ana.cmd('leste');
    await ana.text('não atravessa parede', 'Você não pode ir nessa direção.');
    await ana.cmd('s');
    await ana.room('valdoren:square');

    console.log('\nGuildas, perícias e portas');
    await ana.cmd('oeste');
    await ana.room('valdoren:market-street');
    await ana.cmd('norte');
    await ana.room('valdoren:alley');
    await ana.cmd('oeste');
    await ana.room('valdoren:grate-lane');
    await ana.cmd('oeste');
    await ana.room('valdoren:barracks');
    await ana.expect('pode tocar na mestra para praticar', (m) => m.t === 'entities' && m.list.some((e) => e.kind === 'npc' && e.actions.some((x) => x.cmd === 'praticar')));
    await ana.cmd('praticar');
    await ana.text('vê o que a capitã ensina', 'A capitã Maera ensina armas');
    await ana.cmd('praticar chutar');
    await ana.text('a mestra de armas não ensina perícia e diz quem ensina', 'Isso não é comigo. Em Valdoren: perícias com a batedora Lysa (Casa dos Batedores).');
    await ana.cmd('praticar espadas');
    await ana.text('a espada com que nasceu ela já sabe', 'O que eu tinha para ensinar de espadas, você já sabe.');
    await ana.cmd('leste');
    await ana.room('valdoren:grate-lane');
    await ana.cmd('leste');
    await ana.room('valdoren:alley');
    await ana.cmd('sul');
    await ana.room('valdoren:market-street');
    await ana.cmd('leste');
    await ana.room('valdoren:square');
    // Skills have a master of their own, by the south gate.
    await ana.cmd('sul');
    await ana.room('valdoren:gate-street');
    await ana.cmd('sul');
    await ana.room('valdoren:south-gate');
    await ana.cmd('oeste');
    await ana.room('valdoren:scouts-house');
    await ana.cmd('praticar');
    await ana.text('vê o que a batedora ensina', 'A batedora Lysa ensina perícias');
    await ana.cmd('praticar chutar');
    await ana.text('aprende a chutar, gastando uma prática', 'Você pratica chutar com');
    await ana.expect('ganha o botão da perícia', (m) => m.t === 'skills' && m.list.some((x) => x.cmd === 'chutar'));
    await ana.cmd('ajuda chutar');
    await ana.text('lê o que a perícia faz', 'Como usar: CHUTAR <alvo>');
    await ana.cmd('leste');
    await ana.room('valdoren:south-gate');
    await ana.cmd('norte');
    await ana.room('valdoren:gate-street');
    await ana.cmd('norte');
    await ana.room('valdoren:square');

    await beto.cmd('norte');
    await beto.room('valdoren:temple');
    await beto.cmd('oeste');
    await beto.text('não volta para a escola', 'Você não pode ir nessa direção.');
    await beto.cmd('norte');
    await beto.room('valdoren:cloister');
    await beto.cmd('oeste');
    await beto.room('valdoren:lume-tower');
    await beto.cmd('praticar centelha');
    await beto.text('aprende a centelha', 'Você pratica centelha com');
    await beto.expect('ganha o botão da magia', (m) => m.t === 'skills' && m.list.some((x) => x.cmd === 'conjurar centelha' && x.mana === 5));
    await beto.cmd('conjurar centelha');
    await beto.text('não acha alvo onde não há criatura', 'Não há em quem usar isso aqui.');
    await beto.cmd('chutar');
    await beto.text('não usa o que é de outra classe', 'Chutar é coisa de Guerreiro');
    await beto.cmd('leste');
    await beto.room('valdoren:cloister');
    await beto.cmd('sul');
    await beto.room('valdoren:temple');
    await beto.cmd('sul');
    await beto.room('valdoren:square');
    await beto.cmd('oeste');
    await beto.room('valdoren:market-street');
    await beto.cmd('norte');
    await beto.expect('vê o alçapão trancado', (m) => m.t === 'room' && m.id === 'valdoren:alley' && m.exits.some((e) => e.dir === 'down' && e.door === 'locked'));
    await beto.cmd('baixo');
    await beto.text('não passa por porta trancada', 'está trancada');
    await beto.cmd('sul');
    await beto.room('valdoren:market-street');
    await beto.cmd('leste');
    await beto.room('valdoren:square');

    console.log('\nConversar');
    await ana.cmd("'Olá, Beto!");
    await beto.text('ouve Ana', "Ana exclama: 'Olá, Beto!'");
    await beto.cmd('oeste');
    await beto.room('valdoren:market-street');
    await beto.cmd('oeste');
    await beto.room('valdoren:tavern');
    await beto.cmd('sussurrar ana Estou na taverna');
    await ana.text('recebe o sussurro de outra sala', "Beto sussurra para você: 'Estou na taverna'");
    await ana.cmd('responder Já vou');
    await beto.text('recebe a resposta', "Ana sussurra para você: 'Já vou'");
    await ana.cmd('.alguém mais on-line?');
    await beto.text('lê a conversa global', '[Conversa] Ana: alguém mais on-line?');
    await beto.cmd('quem');
    await beto.text('vê os dois em QUEM', '2 on-line.');

    console.log('\nGrupo e gestos');
    await beto.cmd('leste');
    await beto.room('valdoren:market-street');
    await beto.cmd('leste');
    await beto.room('valdoren:square');
    await beto.cmd('seguir ana');
    await ana.text('vê Beto passar a segui-la', 'Beto passa a seguir você.');
    await ana.cmd('agrupar beto');
    await beto.text('entra para o grupo', 'Você agora faz parte do grupo de Ana.');
    await beto.expect('recebe o painel do grupo', (m) => m.t === 'group' && m.members.length === 2 && m.members.some((x) => x.name === 'Ana' && x.leader === true));
    await ana.cmd('gc vamos juntos');
    await beto.text('lê a conversa do grupo', '[Grupo] Ana: vamos juntos');
    await beto.cmd('acenar ana');
    await ana.text('recebe o aceno', 'Beto acena para você.');
    await ana.cmd('wave');
    await beto.text('vê o gesto pelo nome em inglês', 'Ana acena.');
    await ana.cmd('norte');
    await ana.room('valdoren:temple');
    await beto.text('vai atrás da líder', 'Ana parte para o norte, e você vai atrás.');
    await ana.cmd('sul');
    await beto.room('valdoren:square');
    await ana.cmd('grupo');
    await ana.text('vê o grupo na lista', 'Beto');
    await beto.cmd('seguir eu');
    await ana.text('vê o grupo se desfazer', 'O grupo se desfez.');
    await ana.expect('fica sem painel de grupo', (m) => m.t === 'group' && m.members.length === 0);

    console.log('\nQueda e retorno');
    ana.drop();
    await beto.cmd('olhar');
    await beto.text('vê Ana sem conexão', 'Ana está aqui. (sem conexão)');
    await beto.cmd('dizer Ana, cadê você?');
    await beto.text('fala para a sala', "Você pergunta: 'Ana, cadê você?'");
    await ana.connect();
    await ana.expect('recebe o que perdeu', (m) => m.t === 'text' && m.replay === true && m.lines.some((l) => l.s.includes('Ana, cadê você?')));
    await ana.room('valdoren:square');
    await beto.text('vê Ana voltar', 'Ana recuperou a conexão.');

    console.log('\nAlém dos portões, com o administrador');
    const mestre = new Bot('Caio', url, 'mestre@example.com');
    await mestre.connect();
    await mestre.create('ele', 'anão', 'clérigo');
    await ana.cmd('ir valdoren:temple');
    await ana.text('não tem os comandos de administrador', 'Hã? Digite AJUDA');
    await ana.cmd('sul');
    await ana.room('valdoren:gate-street');
    await ana.cmd('sul');
    await ana.room('valdoren:south-gate');
    await ana.cmd('sul');
    await ana.expect('atravessa o Portão Sul e recebe a cena da estrada', (m) => m.t === 'room' && m.id === 'oldwood:south-road' && m.scene.kind === 'road');
    await ana.cmd('sul');
    await ana.expect('entra no Bosque Velho', (m) => m.t === 'room' && m.id === 'oldwood:wood-edge' && m.scene.kind === 'clearing');
    await mestre.cmd('ir ana');
    await mestre.room('oldwood:wood-edge');
    await ana.text('vê o administrador chegar', 'Caio surge num clarão.');
    await mestre.cmd('criar objeto valdoren:healing-potion');
    await mestre.text('cria um objeto', 'aparece nas suas mãos.');
    await mestre.cmd('criar criatura furnas:cave-bat');
    await ana.text('vê a criatura criada', 'surge do nada.');
    await ana.cmd('matar morcego');
    // Who falls faint may come round alone: she goes back to the fight, or lets go, until the creature is done with her.
    const fall = mestre.text('vê Ana cair diante da criatura das Furnas', 'Ana cai morta.', 60_000);
    const insist = setInterval(() => {
      void ana.cmd('desistir');
      void ana.cmd('matar morcego');
    }, 2000);
    await fall.finally(() => clearInterval(insist));
    await ana.expect('abre os olhos do outro lado', (m) => m.t === 'room' && m.id === 'passage:shore');
    await ana.text('sabe onde o corpo espera', 'O seu corpo espera por você no Templo da Fonte');
    for (const id of ['passage:lanterns', 'passage:root-bridge', 'passage:spring-foot']) {
      await ana.cmd('norte');
      await ana.room(id);
    }
    await ana.cmd('norte');
    await ana.expect('acorda no Templo da Fonte', (m) => m.t === 'room' && m.id === 'valdoren:temple');
    await ana.cmd('pegar tudo corpo');
    await ana.text('pega o que é seu', 'O corpo vazio se desfaz em pó.');
    await ana.cmd('olhar');
    await ana.text('está no templo', 'Templo da Fonte');
    await mestre.cmd('avisar teste de aviso');
    await beto.text('lê o aviso do administrador', '*** Aviso: teste de aviso ***');
    await mestre.cmd('recarregar');
    await mestre.text('recarrega as áreas', 'Áreas recarregadas: ');
    await beto.text('sente o mundo recarregar', 'As áreas foram recarregadas.');
    await mestre.cmd('desligar 5');
    await ana.text('é avisada do reinício', 'O servidor reinicia em 5 minutos.');
    await mestre.cmd('desligar cancelar');
    await beto.text('é avisado do cancelamento', 'O reinício do servidor foi cancelado.');
    await mestre.cmd('ir valdoren:temple');
    await mestre.room('valdoren:temple');
    await ana.text('vê o administrador no templo', 'Caio surge num clarão.');
    await ana.cmd('sul');
    await ana.room('valdoren:square');

    console.log('\nSair e voltar');
    await ana.cmd('oeste');
    await ana.room('valdoren:market-street');
    await ana.cmd('oeste');
    await ana.room('valdoren:tavern');
    await ana.cmd('sair');
    await ana.menu('account');
    await beto.text('vê Ana sair do jogo', '[Ana saiu de Aurinor.]');
    await ana.cmd('1');
    await ana.room('valdoren:tavern');

    console.log('\nSegurança');
    const intruder = new WebSocket(url);
    await new Promise((resolve) => intruder.once('open', resolve));
    intruder.send('isto não é JSON');
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('quadro inválido não derrubou a conexão')), TIMEOUT_MS);
      intruder.once('close', () => {
        clearTimeout(timer);
        resolve();
      });
    });
    console.log('  ok  quadro inválido fecha a conexão');
    const big = new WebSocket(url);
    await new Promise((resolve) => big.once('open', resolve));
    big.send(JSON.stringify({ t: 'cmd', text: 'x'.repeat(5000) }));
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('quadro grande demais não derrubou a conexão')), TIMEOUT_MS);
      big.once('close', () => {
        clearTimeout(timer);
        resolve();
      });
      big.once('error', () => {});
    });
    console.log('  ok  quadro grande demais fecha a conexão');

    console.log('\nPercurso completo: tudo certo.');
  } finally {
    await app.stop();
    rmSync(dir, { recursive: true, force: true });
  }
}

run().then(
  () => process.exit(0),
  (err) => {
    console.error(`\nFALHOU: ${(err as Error).message}`);
    process.exit(1);
  },
);
