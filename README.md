# Aurinor

MUD ilustrado: RPG de texto on-line, na tradição Diku/Merc/SMAUG, com um diorama 3D de cada sala acima do texto. Mundo original, em português do Brasil, feito para jogar no celular com os amigos.

O plano completo da fase 1 está em [`docs/DESIGN.md`](docs/DESIGN.md).

## Em que ponto está

**M1 entregue:** servidor com os laços de tempo, protocolo, login, criação de personagem (7 raças: Humano, Anão, Elfo, Halfling, Meio-Elfo, Gnomo e Meio-Orc; 8 classes: Guerreiro, Mago, Clérigo, Ladrão, Paladino, Patrulheiro, Druida e Bárbaro; 5 atributos; texto no masculino ou no feminino), interpretador de comandos em português com abreviações e apelidos, conversa entre jogadores, salvamento e reconexão.

**M2 entregue:** diorama 3D de cada sala montado a partir dos dados (14 cenários, 36 peças, miniaturas que mudam com raça e classe), toque na cena para andar, falar e olhar, minimapa das salas visitadas, e o **Pátio dos Aprendizes**: 15 salas com 13 moradores que ensinam o jogo. Novos comandos: `falar`, `sentar`, `descansar`, `dormir`, `acordar`, `levantar`.

**M3 entregue:** combate em rodadas de 2 segundos (`matar`, `fugir`, `covardia`, `considerar`), criaturas que atacam, ajudam, fogem e vagam, experiência e níveis até 15, morte com corpo que guarda tudo e volta ao templo, objetos e equipamento em 15 posições, peso, recipientes, comida e bebida, fome e sede, poção, pergaminho, tocha que acaba e salas escuras, lojas, banco e estalagem. Na cena: objetos e corpos no chão, golpes animados, barra de vida do adversário com botão de fuga, e toda linha da bolsa ou da loja responde ao toque. Na escola: espantalhos no terreiro, ratazanas no porão, a lojinha de Vessa; na cidade: a forja de Odran, o Cofre do Vale e os quartos do Javali Dourado.

**M4 entregue:** 58 perícias e magias para as 8 classes, aprendidas com o mestre da guilda (`praticar`) e melhoradas com o uso; cada perícia se usa pelo nome e cada magia com `conjurar`; custo em mana ou movimento, recarga, efeitos temporários (`efeitos`), veneno, sono, esconder e esgueirar, segundo ataque, esquiva e aparo; portas com fechadura, chave e gazua; `prompt` configurável. Em Valdoren, as oito guildas com seus mestres e um alçapão trancado no Beco do Gato. Na tela: barra de botões com o que o personagem sabe, efeitos em vigor, magias no menu de toque do alvo e portas marcadas na cena.

**M5 entregue:** Valdoren inteira, com 40 salas: armazém, botica, loja de pergaminhos, padaria, os portões Sul, Leste e Norte, a muralha e, debaixo da cidade, as **Galerias do Poço**, seis salas de caça para os níveis 2 a 6, com um chefe para grupo. **Grupo:** `seguir`, `agrupar`, `grupo`, `desagrupar`, `dividir`, `ajudar`, conversa de grupo (`gc` ou `;`), experiência e ouro divididos, quem segue anda junto e entra na luta do companheiro. **36 gestos** (`sorrir`, `acenar`, `abraçar`…, `sociais` mostra todos). **Missões** escritas nos arquivos de área: quem tem uma mostra "!" na cena, `falar` traz a oferta, `aceitar` pega, `missoes` abre o diário; são 7, uma na escola e seis na cidade, com entrega, caça, ronda e uma cadeia que termina no Rei dos Ratos. Na tela: painel do grupo com a vida de cada um, linha da missão sobre a cena e ações de grupo no toque em outro jogador.

**M6 entregue:** os portões Sul e Leste abriram, e o mundo passou a ter 122 salas em cinco áreas. **Bosque Velho** (20 salas, níveis 1 a 5: lobos, javalis, aranhas que envenenam, batedores goblins e a Loba Velha), **Brejo da Garoa** (22 salas, níveis 5 a 10: jararacas, sanguessugas, fogo-fátuo, o eremita Olmar e o acampamento de Rasco Meia-Orelha) e **Furnas de Grukk** (25 salas, níveis 10 a 15: caverna, masmorra tomada e cripta, com dois chefes menores e, no fim, **Grukk, o Rei Goblin**, feito para um grupo de quatro). **Criaturas com golpes próprios**, escritos no arquivo da área: mordida com veneno, teia, berro que derruba todo mundo, cura própria. **Chefes** que barram a fuga no começo da luta, chamam a guarda quando a vida cai e batem mais forte no fim. **14 missões**, com as cinco novas: Presas e peles, Olhos na trilha, Erva-da-lua, A Caneca de Prata e a cadeia em três partes **O Sino Rachado**, que passa pelas três áreas. **Comandos de administrador:** `ir`, `criar criatura|objeto`, `recarregar`, `avisar`, `desligar`, `convidar`.

Com isso a fase 1 está completa no código. Falta só a publicação (seção Publicar), que depende de contas e chaves que são suas.

## Rodar no computador

Precisa do Node 22 ou mais novo.

```bash
npm install
```

```bash
npm run dev
```

Abra `http://localhost:5173`. Sem arquivo `.env` o servidor sobe em **modo de desenvolvimento**: qualquer e-mail entra, sem senha e sem mensagem de confirmação, e os personagens ficam em `.data/dev-store.json`. Esse modo se recusa a ligar em produção.

Para virar administrador no modo de desenvolvimento, crie um `.env` a partir do `.env.example` e ponha o seu e-mail em `ADMIN_EMAILS`. O administrador tem `ir <sala ou jogador>`, `criar criatura <id>`, `criar objeto <id>`, `recarregar` (lê os arquivos de área de novo, sem derrubar ninguém; se houver erro, nada muda), `avisar <texto>`, `desligar <minutos>` (ou `agora`, ou `cancelar`) e `convidar <e-mail>`. `ajuda admin` mostra tudo.

## Testar no celular (mesma rede Wi-Fi)

1. Com `npm run dev` rodando, veja no terminal a linha `Network: http://192.168.x.x:5173/`.
2. No celular, ligado ao mesmo Wi-Fi, abra esse endereço no navegador.
3. Entre com um e-mail qualquer e crie o personagem. Num segundo celular, use outro e-mail. Para testar grupo sem um segundo aparelho, abra uma aba anônima no computador com outro e-mail.

Se a página não abrir, o firewall do computador está barrando as portas 5173 e 8080.

Para testar de fora de casa, o jogo precisa estar publicado (seção abaixo).

## Conferências

| Comando | O que faz |
|---|---|
| `npm run check` | Tipos, validador de áreas e testes automáticos |
| `npm run validate` | Só o validador: saída para sala que não existe, sala sem cena, peça desconhecida ou em cima de uma saída, criatura sem reset, sala inalcançável, ajuda duplicada, missão que pede criatura que não nasce ou objeto que não vem de lugar nenhum |
| `npm test` | Testes do interpretador, da criação de personagem, dos dados e do jogo |
| `npm run sim` | Sobe um servidor de verdade e conecta dois jogadores e um administrador: criam personagem, pegam a missão da escola, vestem, lutam, compram, andam, conversam, formam grupo, trocam gestos, caem e voltam, atravessam o Portão Sul, um deles morre para uma criatura criada pelo administrador e acorda no templo, e o administrador avisa, recarrega as áreas e marca e cancela um reinício |
| `npm run sim:combat [lutas] [classe]` | Centenas de lutas de cada classe contra criaturas do seu nível, no motor do jogo e usando as perícias e magias de cada nível: vitórias, rodadas, vida e mana que sobram e abates por nível |
| `npm run sim:areas [lutas] [área]` | Equilíbrio das áreas de caça, com as criaturas como estão nos arquivos: cada criatura contra as 8 classes, cada chefe na sua sala contra um, dois e quatro personagens, as salas mais cheias de uma vez só, e uma conta das horas de caça do nível 1 ao 15 |
| `npm run build` | Gera o cliente e o servidor para produção |

## Como o projeto se divide

```
packages/shared   tipos e constantes do protocolo
packages/server   o jogo: todas as regras, o mundo em memória, o WebSocket
packages/client   a página: só manda comandos de texto e desenha o que recebe
data/             conteúdo: raças, classes, tabelas, ajuda e um arquivo por área
scripts/          validador de áreas e simulação de dois jogadores
supabase/         migrações do banco
```

O cliente não conhece regra nem mapa. Tudo o que o jogador faz chega ao servidor como texto, igual a um comando digitado.

**Área nova** é um arquivo novo em `data/areas/`, sem mexer no motor. Rode `npm run validate` depois de editar. O melhor exemplo é `data/areas/school.yaml`.

**Galeria de cenas** (só no modo de desenvolvimento): com `npm run dev` ligado, `http://localhost:5173/gallery.html?kind=tavern&exits=north,east` mostra um cenário sem entrar no jogo. Parâmetros: `kind`, `exits`, `seed`, `props` (`all` ou `peça@x,z,rot;…`), `minis` (`players`, `bodies`, `poses`, `only`), `dark=1`.

## Publicar

Produção usa o Supabase para o login e o banco, e o Fly.io para o servidor. O projeto no Supabase existe; a conta no Fly.io ainda não.

### Supabase

1. Projeto criado em 19/12/2026: **Aurinor**, na organização Jogos (plano gratuito, região `ca-central-1`). O endereço já está em `fly.toml`.
2. Tabelas criadas em 19/12/2026 com `supabase/migrations/20261219000000_init.sql` (migração `init`). Conferido: quem não está logado não lê nem grava nenhuma tabela.
3. Em Authentication → Emails, configurar o SMTP próprio. O envio embutido só entrega para membros da organização.
4. No modelo de e-mail "Magic Link", incluir o código além do link: `{{ .Token }}`.
5. Em Authentication → URL Configuration, pôr o endereço do jogo em Site URL.

### Fly.io

1. Criar a conta e o aplicativo (`fly apps create aurinor`; se o nome estiver ocupado, trocar também em `fly.toml`).
2. Guardar os segredos no Fly, nunca no repositório. A chave publicável não é segredo e já está em `fly.toml`; a chave secreta (`sb_secret_...`, em Settings → API Keys) é:

```bash
fly secrets set SUPABASE_SECRET_KEY=... ADMIN_EMAILS=...
```

3. Gerar um token de publicação (`fly tokens create deploy`) e salvá-lo no GitHub em Settings → Secrets → Actions, com o nome `FLY_API_TOKEN`.

A partir daí, cada envio para a `main` que passa nas conferências é publicado sozinho. Enquanto o segredo não existir, o fluxo de publicação termina sem fazer nada.

O servidor é uma máquina só, de propósito: o mundo vive na memória dela. Ela dorme quando não há ninguém conectado e acorda na primeira visita.

## Segredos

Ficam em `.env` (local) e nos segredos do Fly e do GitHub (produção). O `.env` está no `.gitignore`. A chave secreta do Supabase só existe no servidor; a página recebe apenas a chave publicável.
