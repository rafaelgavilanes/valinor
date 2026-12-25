# Aurinor

MUD ilustrado: RPG de texto on-line, na tradição Diku/Merc/SMAUG, com um diorama 3D de cada sala acima do texto. Mundo original, em português do Brasil, feito para jogar no celular com os amigos.

O plano completo da fase 1 está em [`docs/DESIGN.md`](docs/DESIGN.md).

## Em que ponto está

**M1 entregue:** servidor com os laços de tempo, protocolo, login, criação de personagem (5 raças: Humano, Anão, Elfo, Halfling e Meio-Elfo; 6 classes: Guerreiro, Mago, Clérigo, Ladino, Ranger e Druida, o mesmo elenco do MUD Valinor; 5 atributos; texto no masculino ou no feminino), interpretador de comandos em português com abreviações e apelidos, conversa entre jogadores, salvamento e reconexão.

**M2 entregue:** diorama 3D de cada sala montado a partir dos dados (14 cenários, 36 peças, miniaturas que mudam com raça e classe), toque na cena para andar, falar e olhar, minimapa das salas visitadas, e o **Pátio dos Aprendizes**: 15 salas com 13 moradores que ensinam o jogo. Novos comandos: `falar`, `sentar`, `descansar`, `dormir`, `acordar`, `levantar`.

**M3 entregue:** combate em rodadas de 2 segundos (`matar`, `fugir`, `covardia`, `considerar`), criaturas que atacam, ajudam, fogem e vagam, experiência e níveis até 15, morte com corpo que guarda tudo e volta ao templo, objetos e equipamento em 15 posições, peso, recipientes, comida e bebida, fome e sede, poção, pergaminho, tocha que acaba e salas escuras, lojas, banco e estalagem. Na cena: objetos e corpos no chão, golpes animados, barra de vida do adversário com botão de fuga, e toda linha da bolsa ou da loja responde ao toque. Na escola: espantalhos no terreiro, ratazanas no porão, a lojinha de Vessa; na cidade: a forja de Odran, o Cofre do Vale e os quartos do Javali Dourado.

**M4 entregue:** perícias e magias de cada classe (hoje 57 para as seis classes, mais seis ofícios abertos a todas; o Ranger é a única que luta por perícia e também lança magia), aprendidas com o mestre da guilda (`praticar`) e melhoradas com o uso; cada perícia se usa pelo nome e cada magia com `conjurar`; custo em mana ou movimento, recarga, efeitos temporários (`efeitos`), veneno, sono, esconder e esgueirar, segundo ataque, esquiva e aparo; portas com fechadura, chave e gazua; `prompt` configurável. Em Valdoren, as oito guildas com seus mestres e um alçapão trancado no Beco do Gato. Na tela: barra de botões com o que o personagem sabe, efeitos em vigor, magias no menu de toque do alvo e portas marcadas na cena.

**M5 entregue:** Valdoren inteira, com 40 salas: armazém, botica, loja de pergaminhos, padaria, os portões Sul, Leste e Norte, a muralha e, debaixo da cidade, as **Galerias do Poço**, seis salas de caça para os níveis 2 a 6, com um chefe para grupo. **Grupo:** `seguir`, `agrupar`, `grupo`, `desagrupar`, `dividir`, `ajudar`, conversa de grupo (`gc` ou `;`), experiência e ouro divididos, quem segue anda junto e entra na luta do companheiro. **36 gestos** (`sorrir`, `acenar`, `abraçar`…, `sociais` mostra todos). **Missões** escritas nos arquivos de área: quem tem uma mostra "!" na cena, `falar` traz a oferta, `aceitar` pega, `missoes` abre o diário; são 7, uma na escola e seis na cidade, com entrega, caça, ronda e uma cadeia que termina no Rei dos Ratos. Na tela: painel do grupo com a vida de cada um, linha da missão sobre a cena e ações de grupo no toque em outro jogador.

**M6 entregue:** os portões Sul e Leste abriram, e o mundo passou a ter 122 salas em cinco áreas (hoje 123, com a gruta escondida). **Bosque Velho** (21 salas, níveis 1 a 5: lobos, javalis, aranhas que envenenam, batedores goblins e a Loba Velha), **Brejo da Garoa** (22 salas, níveis 5 a 10: jararacas, sanguessugas, fogo-fátuo, o eremita Olmar e o acampamento de Rasco Meia-Orelha) e **Furnas de Grukk** (25 salas, níveis 10 a 15: caverna, masmorra tomada e cripta, com dois chefes menores e, no fim, **Grukk, o Rei Goblin**, feito para um grupo de quatro). **Criaturas com golpes próprios**, escritos no arquivo da área: mordida com veneno, teia, berro que derruba todo mundo, cura própria. **Chefes** que barram a fuga no começo da luta, chamam a guarda quando a vida cai e batem mais forte no fim. **14 missões**, com as cinco novas: Presas e peles, Olhos na trilha, Erva-da-lua, A Caneca de Prata e a cadeia em três partes **O Sino Rachado**, que passa pelas três áreas. **Comandos de administrador:** `ir`, `criar criatura|objeto`, `recarregar`, `avisar`, `desligar`, `convidar`, `redefinir`.

**O que cada número dá:** o jogo passou a contar o que o equipamento e os atributos fazem pelo personagem. Ao `vestir`, `empunhar` ou `remover`, sai na hora o que mudou (`Defesa 1 → 2`) e o que isso vale numa luta, em golpes que acertam. `olhar <peça>` faz a mesma conta antes de vestir, comparando com o que está em uso. Na loja, cada linha da `lista` termina com o que o objeto faz, e `lista <objeto>` mostra o objeto inteiro antes de pagar. A bolsa marca as peças que melhorariam algum número, e `equipamento` soma tudo o que está no corpo. Na `ficha`, cada atributo vem com o bônus e com aquilo em que o bônus entra; `atributos` abre a conta inteira de ataque, defesa e dano. A tela de criação explica cada atributo para a classe escolhida, e `efeitos` diz o que cada bênção ou veneno está mudando. A comparação é explícita: `olhar`, `lista <objeto>` e `comparar <peça>` dizem o que o personagem usa hoje naquele lugar, os números de antes e de depois e, numa linha colorida, se a troca ajuda ou não; os três alcançam o que a loja da sala vende, sem comprar.

**Proficiência em armas:** cada arma é de uma família (espadas, adagas, maças, cajados, lanças, martelos), e cada família é uma perícia passiva em `data/skills.yaml` (`weapon: sword`), com as classes que a treinam. O quanto o personagem sabe vira ataque enquanto uma arma da família está na mão: família nunca aprendida tira 2, com a aula não muda nada, 45% dá +1, 60% +2, 75% +3, 90% +4 (`tables.yaml › weapons`). O personagem nasce sabendo a arma do kit da classe como quem teve a primeira aula (25% a 50%, conforme a Inteligência); as outras famílias pedem a aula do mestre, e daí em diante todo golpe vale uma lição, melhor quando acerta. Arma de família que a classe não treina fica sempre em −2. A família de uma arma vem do `held` do objeto, ou de `weapon.type` quando a figura na mão é outra. As proficiências aparecem no fim de `pericias`, na `ficha` (linha Arma), em `atributos` e em toda comparação. Personagem salvo antes disso recebe 50% em todas as famílias da classe (versão 5 do save). Os cajados passaram a dar 1 de defesa.

**Um mestre para cada coisa:** o que se aprende vem em três listas (perícias, magias e armas), e em Valdoren cada uma tem o seu mestre, que ensina a todas as classes: armas com a capitã Maera (Quartel da Muralha), perícias com a batedora Lysa (Casa dos Batedores) e magias com Mestre Orvalen (Torre do Lume). Os outros cinco mestres de classe deixaram de ensinar e ficaram como anfitriões das casas. Mestre Aldric, na escola, segue ensinando o começo das três coisas. No arquivo da área, o mestre diz o que ensina em `teaches.subjects`.

**Prática como aula:** `praticar <nome>` diante do mestre ensina a coisa uma vez só. Ela começa entre 25% e 50%, conforme a Inteligência, e daí em diante só o uso melhora, até 100%: errar ensina 1 ponto, acertar ensina até 2, e quanto menos falta mais raro fica. Perícia com espera vale até três lições por uso (`waitMax`). A aula custa práticas (1, mais 1 a cada 5 níveis da perícia) e ouro (5 por nível dela); na escola não custa ouro. Os números ficam em `tables.yaml › practice`, e `goldPerLevel: 0` desliga o ouro.

**Acerto crítico e vantagem por tipo:** golpe, perícia ou magia que acerta pode sair com o dano em dobro ("Você MASSACRA um lobo! Acerto crítico."): 5%, mais Destreza e classe; as criaturas têm 3%. Sem crítico, a palavra do golpe sai da fração da vida que ele tirou, de "arranha" a "MASSACRA", e muda com a arma. Cada raça e cada classe bate 10% mais forte num tipo de criatura (animais, goblins, gente, mortos-vivos, monstros), e `considerar` avisa. Os números ficam em `tables.yaml › crit` e `foeBonus`.

**Ofícios:** seis perícias de fora da luta, abertas a todas as classes, numa quarta lista, ensinadas por Hroda na Tenda do Urso: `acender fogueira` (gasta um feixe de lenha), `fatiar` (carne do corpo de um bicho de caça, com lâmina na mão), `cozinhar` (carne e peixe crus, diante de fogo; quem erra queima), `pescar` (vara na mão, em sala com peixe), `minerar` (picareta na mão, em sala com minério) e `cavar` (o que está enterrado; com pá rende o dobro), mais o comando `enterrar`. Nos dados: perícia com `craft`, objeto com `raw`, `fuel` ou `tool`, criatura com `meat`, sala com `fire`, `fish`, `ore` ou `buried`. O armazém vende lenha, vara, pá e picareta, e compra o que se pesca e se minera.

**Jogabilidade (rodada de dezembro):**

- **Saque automático:** o ouro e o que a criatura morta carregava vão sozinhos para quem deu o último golpe. `config` liga e desliga (`ouro`, `saque`, `breve`). `pegar tudo` esvazia também os corpos das criaturas.
- **Comandos novos:** `onde`, `espiar`, `hora`, `titulo`, `descricao`. `covardia` aceita até metade da vida.
- **Tela:** barra de experiência sob as de vida, mana e movimento.
- **Morte:** o acólito Teodric, no Templo da Fonte, cura quem falar com ele: de graça até o nível 5 e para quem acabou de morrer, depois 2 de ouro por nível (`heals.cost`, `heals.freeUpTo`).
- **Grupo:** o abate vale 50% a mais por companheiro. Dois recebem 75% cada, quatro 62% (`tables.yaml › group`).
- **Forja:** Odran vende uma peça de cada família de arma nos níveis 2, 6 e 11, armadura de nível 8 e a botica tem poção forte. `lista` mostra o que serve à classe e ao nível; `lista tudo`, a prateleira inteira.
- **Risco:** o ataque das criaturas cresce 1,6 por nível e o golpe 0,8 (`tables.yaml › mobAttack`, `mobDamage`). Uma luta contra criatura do mesmo nível custa uns 15% da vida a quem está bem equipado, e chefe não cai para um só. A vida e a mana voltam um pouco mais depressa (9% por minuto).
- **Missões:** sete novas, para os níveis 6, 8, 9, 10, 13 (duas) e 14. Duas passam pelos ofícios (cavar o cálice do oratório, minerar cobre para a forja). As missões agora pagam 128.170 dos 468.300 de experiência até o nível 15. Quem tem mais de uma missão oferece primeiro a do nível do personagem; falar de novo ouve a outra.
- **Pontos de atributo:** 1 a cada 3 níveis (`levelUp.attrEvery`), gastos com `melhorar <atributo>`, até 20. Personagem antigo recebe os pontos dos níveis que já subiu.
- **Alinhamento:** abater criatura má puxa para o bem; furtar morador, para o mal. Bom: ataque +2 contra criatura má e templo pela metade. Mau: templo pelo dobro (`tables.yaml › alignment`).
- **Contratos e renome:** `contrato` com o sargento Raddock dá de 4 a 7 abates de uma criatura do nível do personagem, pagos em ouro, experiência e renome. Chefe abatido paga renome +2. É o que há para fazer no nível 15. Os degraus do renome ficam em `tables.yaml › renown`.
- **Jeito de jogar:** `estilo` troca entre defensivo (defesa +3, dano −20%), padrão e agressivo (defesa −3, dano +20%), até no meio da luta. `areas` lista as regiões por nível, com o caminho de onde o personagem está. `dica` diz o próximo passo (comer, aprender, a missão em aberto, quem tem missão e a quantas salas); até o nível 5 ela sai sozinha para quem fica 90 segundos parado, e `config dicas` desliga. `config dano` mostra o dano de cada golpe em números. `rolar` joga um dado na sala. `dizer` vira "pergunta" ou "exclama" conforme a frase termina. Fugir não custa experiência, e dominar uma perícia (100%) paga 10% da experiência do nível.
- **Morte, abrigo e escola (12/2026):** quem morre percorre um caminho de mão única (`data/areas/passage.yaml`) e acorda no templo, ou no abrigo que escolheu com `abrigo aqui`, com o corpo ao lado (`pegar tudo corpo`). O arco da escola se passa uma vez só, e quem morre dentro dela acorda nela. Campos novos nas áreas: `oneWay`, `home` e `warn` nas saídas, `refuge` nas salas, `wake` e `once` na área. A escola passou de 15 para 8 salas, a cidade de 34 para 25, e as galerias de 6 para 20 (níveis 2 a 8). `walk.test.ts` anda por todas as saídas do mundo e experimenta tudo o que cada sala oferece.
- **Baú, charada e mascote:** No banco, `guardar <objeto>` põe no baú pessoal (20 lugares, a salvo da morte), `sacar <objeto>` tira e `bau` lista. Saídas podem ser escondidas (`hidden: true` no arquivo da área): não aparecem em lista, mapa, `espiar` nem dicas até o personagem passar por elas; e um passo de missão pode pedir `dig` numa sala. A missão **A Herança do Mão-Leve** (Bosque Velho, nível 4) usa os dois. `mascote`, com Tolen na Estrebaria do Portão, vende cão, gata-do-mato e furão (`pets` em `data/tables.yaml`): o bicho anda com o dono, ataca o que ele ataca, aparece na cena, ganha nome com `mascote nome` e não morre; o furão traz moedas dos corpos.
- **Prêmio de uma vez só:** o que o reset repõe como prêmio (o estilete e o barrilete da despensa da taverna, e os três tesouros enterrados) cada personagem acha uma única vez. Depois disso, para ele, não aparece mais. Fecha o ouro sem fim de pegar, vender e esperar o reset.
- **Imagem e mapa:** a sala é vista quase de frente, com o norte para cima como no mapa, maior na tela e com miniaturas 20% maiores; arrastar gira de reto até o lado, e o ângulo fica guardado. No mapa, cada sala mostra o que tem (loja, banco, templo, estalagem, mestre, contratos, animais, missão), as saídas para outras regiões levam o nome delas, e tocar numa sala oferece **Ir até lá**. Na tela do jogo não há barra de cima: o nome do jogo fica só na entrada e nos menus, a engrenagem das configurações fica sobre a imagem, embaixo do mapa pequeno, e a altura que sobrou foi para a sala (47% da tela no celular).
- **Repetir:** `repetir` (ou `!`) manda de novo o último comando; há botão para pôr na tela.

Com isso a fase 1 está completa e publicada: o jogo roda no EasyPanel do Rafael, a partir do ramo `main`, e grava no Supabase (conferido em 23/12/2026: contas e personagens criados no jogo publicado estão no banco). Como atualizar está na seção Publicar.

## Rodar no computador

Precisa do Node 22 ou mais novo.

```bash
npm install
```

```bash
npm run dev
```

Abra `http://localhost:5173`. Sem arquivo `.env` o servidor sobe em **modo de desenvolvimento**: qualquer e-mail entra, sem senha e sem mensagem de confirmação, e os personagens ficam em `.data/dev-store.json`. Esse modo se recusa a ligar em produção.

Para virar administrador no modo de desenvolvimento, crie um `.env` a partir do `.env.example` e ponha o seu e-mail em `ADMIN_EMAILS`. O administrador tem `ir <sala ou jogador>`, `criar criatura <id>`, `criar objeto <id>`, `recarregar` (lê os arquivos de área de novo, sem derrubar ninguém; se houver erro, nada muda), `avisar <texto>`, `desligar <minutos>` (ou `agora`, ou `cancelar`), `convidar <e-mail>` e `redefinir <e-mail>` (senha nova para quem esqueceu; só existe onde há senha, ou seja, em produção). `ajuda admin` mostra tudo.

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
| `npm run sim:areas [lutas] [área]` | Equilíbrio das áreas de caça, com as criaturas como estão nos arquivos: cada criatura contra as seis classes, cada chefe na sua sala contra um, dois e quatro personagens, as salas mais cheias de uma vez só, e uma conta das horas de caça do nível 1 ao 15 |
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

Produção usa o Supabase para o login e o banco, e o **EasyPanel** do servidor do Rafael para rodar o jogo (decidido em 20/12/2026, no lugar do Fly.io). O jogo é um contêiner só, feito pelo `Dockerfile` da raiz: ele serve a página e a conexão do jogo numa porta só (a que o painel informar em `PORT`; no EasyPanel, a 80).

### Supabase

1. Projeto criado em 19/12/2026: **Aurinor**, na organização Jogos (plano gratuito, região `ca-central-1`).
2. Tabelas criadas em 19/12/2026 com `supabase/migrations/20261219000000_init.sql` (migração `init`). Conferido: quem não está logado não lê nem grava nenhuma tabela.
3. **O plano gratuito não guarda cópia de segurança e pausa o projeto parado** (conferido em 23/12/2026 na documentação do Supabase). Sem uso do banco por cerca de uma semana, o projeto é pausado e ninguém entra no jogo até alguém apertar **Resume project** no painel; os dados voltam como estavam, e há um ano para retomar. Para não pausar, o servidor do jogo lê uma linha do banco a cada 6 horas enquanto está ligado (`store/keepAwake.ts`); se o próprio servidor ficar desligado por uma semana, a pausa volta a valer. Cópia diária só existe nos planos pagos: no gratuito, quem quiser cópia exporta por conta própria.
4. Nada a configurar em Authentication. O login é por **e-mail e senha**, sem mensagem de confirmação (decidido em 20/12/2026, no lugar do código por e-mail): não precisa de SMTP, de modelo de e-mail nem de Site URL.

### EasyPanel

1. **Serviço.** No projeto, criar um serviço do tipo App, com o nome `aurinor`.
2. **Código.** Enviar o zip do jogo e escolher a construção por Dockerfile. O zip sai com `npm run pack` (arquivo `aurinor-easypanel.zip`, com o `Dockerfile` na raiz). Quem preferir ligar o serviço ao GitHub aponta para `rafaelgavilanes/valinor`, ramo `main`, pasta `/`; como o repositório é privado, o EasyPanel precisa de um token do GitHub nas configurações dele.
3. **Variáveis de ambiente** (aba Environment). Só a chave secreta é segredo; ela fica em Supabase → Settings → API Keys (`sb_secret_...`) e é colada direto no painel, nunca no repositório nem em conversa:

```
AUTH_MODE=supabase
SUPABASE_URL=https://nbfzwjntmoyswfndqpdg.supabase.co
SUPABASE_PUBLISHABLE_KEY=sb_publishable_4quhTuxdx0hfDR46N7CMyw_y2trcSn7
SUPABASE_SECRET_KEY=cole-aqui-a-chave-secreta
ADMIN_EMAILS=seu-email
TRUST_PROXY=1
```

4. **Domínio** (aba Domains). Um domínio seu ou o que o EasyPanel oferece, com HTTPS ligado e apontando para a porta **80** (o EasyPanel define `PORT=80` no contêiner; se o seu definir outra, use a que aparece no log). A conexão do jogo (WebSocket) passa pelo mesmo endereço, sem configuração a mais.
5. **Uma cópia só.** Réplicas em 1. Se o painel tiver a opção de trocar de versão sem parada (zero downtime), deixar desligada: o mundo vive na memória do contêiner, e duas cópias ao mesmo tempo seriam dois mundos.
6. **Deploy.** O log deve terminar com `[aurinor] ouvindo em http://0.0.0.0:80 — login supabase, 125 salas`. `https://<domínio>/healthz` responde `ok`. Se alguma variável ficou com o texto de exemplo (a chave secreta ou o e-mail de `ADMIN_EMAILS`), o servidor não sobe e o log diz qual, numa linha que começa com `[aurinor] configuração:`.

**Quem entra.** Cada pessoa cria a própria conta na tela de entrada, em **Criar conta**, com e-mail e uma senha de pelo menos 8 caracteres. O servidor só cria a conta de quem pode entrar: os e-mails de `ADMIN_EMAILS` (que também são administradores) e os convidados com `convidar <e-mail>`, dentro do jogo. Para liberar a qualquer e-mail, acrescentar `OPEN_SIGNUP=1`.

**O e-mail não é conferido.** Como não há mensagem de confirmação, a conta é de quem a criar primeiro com aquele e-mail. Por isso: crie a sua conta de administrador logo depois do primeiro Deploy, e avise cada amigo para criar a dele assim que for convidado. Depois de criada, ninguém mais consegue criar outra com o mesmo e-mail.

**Trocar e apagar personagem.** `sair` (ou o botão **Trocar de personagem**, no pé das Configurações) salva e volta para a lista de personagens. Na lista, **Apagar personagem** pergunta qual e pede o nome escrito antes de apagar. O nome fica livre na hora. No banco a linha não some: fica marcada em `deleted_at`, com a chave do nome trocada pelo id, e quem tem acesso ao banco ainda consegue desfazer um engano.

**Senha esquecida.** Não existe "esqueci a senha" por e-mail. O administrador digita `redefinir <e-mail>` no jogo, recebe uma senha nova (só ele vê) e passa para a pessoa por fora. A senha antiga deixa de valer na hora. Se o próprio administrador esquecer a dele: Supabase → Authentication → Users → o usuário → trocar a senha.

**Atualizar.** Dar Deploy de novo (com o serviço ligado ao GitHub, ele pega o `main`; com zip, gerar o zip novo e enviar antes). O servidor salva todos os personagens ao receber a ordem de parar, e quem estava jogando reconecta sozinho em alguns segundos. Para avisar antes, `desligar 2` no jogo dá dois minutos de contagem (e `desligar cancelar` desfaz).

**Conferido em 20/12/2026**, com a imagem construída do `Dockerfile` e rodando em modo de produção: carrega as 122 salas, serve a página, responde ao `/healthz`, fica "healthy" no Docker, recusa o modo de desenvolvimento, recusa conexão vinda de outro endereço de página e sai limpo ao receber a ordem de parar. As colunas das tabelas no Supabase batem com o que o servidor grava. O login por senha foi conferido no celular simulado com o servidor em modo de produção e um substituto local do serviço de login do Supabase: criar conta de administrador, recusa de quem não tem convite, recusa de segundo cadastro com o mesmo e-mail, `convidar`, `redefinir`, senha antiga recusada, sessão mantida ao recarregar. **Não conferido:** a criação de conta contra o Supabase de verdade, que depende da chave secreta (ela só existe no painel).

## Segredos

Ficam em `.env` (local) e nas variáveis de ambiente do serviço no EasyPanel (produção). O `.env` está no `.gitignore`. A chave secreta do Supabase só existe no servidor; a página recebe apenas a chave publicável.
