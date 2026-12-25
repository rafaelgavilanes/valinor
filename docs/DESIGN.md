# Aurinor — plano da fase 1

Versão 0.4 · 23/12/2026 · fase 1 entregue e publicada. O estado de cada marco está na seção 13.

Decidido em 19/12/2026: o jogo e o mundo se chamam **Aurinor** (o nome Pedravale saiu). Mundo, cidade e raças têm nome inventado; as classes usam os nomes clássicos do gênero; áreas e NPCs seguem em português.

Este documento diz o que vou construir na fase 1 (cerca de 30% do jogo) e como. As decisões que dependem de você estão na seção 1. O resto são escolhas minhas, que você pode mudar; depois do M1 mudar fica mais caro.

---

## 1. Decisões tomadas

Em 19/12/2026 o Rafael respondeu "pode seguir com as recomendações". Ficou assim:

| # | Assunto | Decisão | Situação |
|---|---|---|---|
| 1 | Servidor | EasyPanel no servidor do Rafael (decidido em 20/12/2026; antes, Fly.io em São Paulo) | `Dockerfile` pronto e testado. O Rafael cria o serviço no painel, cola as variáveis e dá Deploy (passo a passo no README) |
| 2 | Supabase | Projeto só do jogo, nunca dentro do projeto do Gestudo | Projeto **Aurinor** criado em 19/12/2026 na organização Jogos (plano gratuito, `ca-central-1`), com as tabelas da migração `init` |
| 3 | Login | E-mail e senha, sem mensagem de confirmação (decidido em 20/12/2026; antes, link e código por e-mail, que exigiam SMTP próprio) | Em uso. Não precisa de SMTP |
| 4 | Ritmo | Cerca de 12 a 15 horas por personagem até o nível 15, em grupo (seção 5.2) | Vale para as tabelas |
| 5 | Nomes | Cidade Valdoren. Raças: Humano, Anão, Elfo, Halfling e Meio-Elfo. Classes: Guerreiro, Mago, Clérigo, Ladino, Ranger e Druida (o mesmo elenco do MUD Valinor, pedido de 23/12/2026). Moradores com nomes de alta fantasia | Em uso |
| 6 | Repositório | Privado, na conta do Rafael | Em uso: `rafaelgavilanes/valinor`. O EasyPanel publica o ramo `main` |

Custo mensal previsto: cerca de US$ 14 (servidor + projeto Supabase). Nada foi contratado até agora.

---

## 2. O que aproveitei do protótipo

Li o protótipo no artefato "Pedravale — MUD ilustrado" (a pasta `prototipo/` não veio neste ambiente; copio o arquivo para o repositório no M1).

Fica como está:

- **Visual:** câmera ortográfica quase de frente (12 graus de lado, 36 de altura; o norte fica para cima, como no mapa), peças de caixa, cilindro e cone com sombreamento chapado, chão de 10 × 8, duas paredes ao fundo, miniaturas sobre base redonda, rótulos em HTML por cima do canvas, setas douradas nas saídas, fogo e tochas tremulando, arrastar para girar a cena até 40 graus.
- **Tela:** cena em cima (40% da altura), barra de estado, texto em fonte monoespaçada, 12 botões, campo de comando embaixo.
- **Tom:** segunda pessoa, frases curtas, humor leve, comandos destacados em MAIÚSCULAS dentro da descrição.
- **Vocabulário:** `norte/n`, `olhar/ol`, `matar/k`, `inventario/i`, `lista`, `comprar`, `falar`, com os apelidos em inglês da família Diku.
- **Personagens e lugares:** Dona Berta e a Taverna do Javali Dourado, Mestre Odran e a ferraria, o guarda Tobias, o Bosque Velho, a Clareira das Ervas, Grukk e a Caneca de Prata. Viram parte oficial do mundo. O nome Pedravale não: a vila do protótipo passa a ser a cidade de Valdoren.

Muda:

- Toda a regra sai do navegador e vai para o servidor. No protótipo cada jogador tem o seu próprio mundo e só troca presença.
- As 9 cenas escritas em código viram uma biblioteca de peças montada a partir do arquivo da área.
- Sai o nível por `nível × 60` de experiência, o dano por um número só e a morte que leva metade do ouro. Entram as tabelas da seção 5.

---

## 3. Mundo

**Aurinor** é o reino antigo que dá nome ao jogo. Dele sobraram estradas, ruínas e um punhado de cidades livres. A fase 1 se passa numa delas e nos arredores.

**O Vale da Pedra.** Um vale fechado por serras de granito, cortado pelo Rio Lajeado. No meio fica **Valdoren**, cidade murada erguida em volta de um poço que ninguém sabe quem cavou. A pedra do vale guarda uma luz antiga, o **lume**: aflora em veios, acende lampiões sem óleo e é a fonte de toda a magia. Quem aprende a puxar o lume da pedra é Mago. Quem pede a ele cura e proteção é Clérigo.

A cidade vive de cantaria e de comércio com as fazendas ao redor. De uns anos para cá o lume das minas velhas ao norte "azedou": os mortos não sossegam e os goblins, que viviam fundo na serra, subiram. Grukk se coroou rei numa cripta que não é dele. Esse é o pano de fundo da fase 1. A razão de o lume ter azedado fica para as fases seguintes.

Regra de conteúdo: o mundo, a cidade, as áreas e os moradores têm nomes inventados para este jogo. Raças, classes e criaturas usam os nomes genéricos do gênero (humano, elfo, anão, goblin, esqueleto, lobo). Nada de nomes, lugares, personagens ou textos de Tolkien nem de outros jogos. Material do MUD Valinor (regras, tabelas, ajuda, sociais) só entra se os autores autorizarem por escrito e enviarem; o que for de Tolkien fica fora mesmo assim.

### Raças

Base 10 em todos os atributos. Qualquer raça pode ser de qualquer classe.

Na criação, depois do nome, o jogo pergunta se deve falar do personagem como **ele** ou **ela**. Não muda nenhuma regra: só as palavras do texto (Elfo Mago ou Elfa Maga, sentado ou sentada, bem-vindo ou bem-vinda). Raças e classes têm as duas formas nos dados (`name` e `nameF`).

| Raça | Quem são | Atributos | Dom |
|---|---|---|---|
| **Humano** | O povo mais numeroso de Valdoren. Aprende de tudo um pouco | 2 pontos a mais para distribuir na criação | Uma prática a mais a cada 3 níveis |
| **Anão** | Povo baixo e largo das minas e pedreiras | FOR +1, CON +2, DES −1, INT −1 | Enxerga no escuro |
| **Elfo** | Povo esguio das matas antigas | INT +2, SAB +1, CON −2 | 10% a mais de mana |
| **Halfling** | Gente pequena e ligeira das colinas | DES +2, SAB +1, FOR −2 | Mais difícil de acertar; gasta menos movimento |
| **Meio-Elfo** | Filhos de dois povos, à vontade na cidade e na mata | DES +1, INT +1, CON −1; 1 ponto a mais na criação | 5% a mais de mana |

Em 23/12/2026, a pedido do Rafael, o elenco passou a ser o do MUD Valinor: cinco raças (Humano, Anão, Elfo, Halfling, Meio-Elfo) e seis classes (Guerreiro, Mago, Clérigo, Ladino, Ranger, Druida). Lá o Halfling se chama Hobbit e o Anão, Anano: esses dois nomes são de Tolkien e ficam de fora, pela regra de conteúdo.

Gnomo, Meio-Orc, Paladino e Bárbaro saíram do jogo no mesmo dia, com as oito perícias que só Paladino e Bárbaro tinham (imposição, golpe de fé, vigília, cabeçada, brado, couro grosso, ceifar e urro). Antes de apagar, o banco do jogo publicado foi conferido: nenhum personagem era de uma dessas raças ou classes. Ficaram no mundo, como moradores, Dom Averil na Capela da Vigília (dá a missão das Furnas) e Hroda na Tenda do Urso (mestra de ofícios), e os moradores gnomos e meio-orcs.

---

## 4. Classes

| Classe | Papel | Atributo | Vida por nível | Mana por nível | Guilda em Valdoren |
|---|---|---|---|---|---|
| **Guerreiro** | combatente | FOR | 10 a 14 | 1 a 2 | Quartel da Muralha |
| **Mago** | conjurador | INT | 5 a 7 | 6 a 10 | Torre do Lume |
| **Clérigo** | curandeiro | SAB | 6 a 9 | 5 a 8 | Claustro da Fonte |
| **Ladino** | furtivo | DES | 7 a 10 | 2 a 4 | Beco do Gato |
| **Ranger** | batedor | DES | 8 a 12 | 2 a 4 | Casa dos Batedores |
| **Druida** | guardião | SAB | 6 a 8 | 5 a 9 | sem casa própria na cidade |

A vida por nível soma o bônus de CON; a mana soma o do atributo principal. Todos começam com 20 de vida, 100 de mana e 100 de movimento.

### Perícias e magias (níveis 1 a 15)

63 ao todo, em `data/skills.yaml`: 57 das seis classes e 6 ofícios. O Ranger é a única classe que luta por perícia e também lança magia (pedido de 23/12/2026, para ficar como o Ranger do MUD Valinor: várias armas, magias em si e no inimigo, da cura leve à cegueira). A lista exata do Valinor não está mais publicada; o que entrou segue a descrição da ajuda de lá. O número é o nível em que a classe aprende.

| Classe | O que aprende |
|---|---|
| **Guerreiro** | 1 `chutar` · 3 `resgatar` · 5 `derrubar` · 7 `segundo ataque` (passiva) · 9 `desarmar` · 10 `aparar` (passiva) · 12 `fúria` · 14 `provocar` |
| **Mago** | 1 `centelha` · 2 `lume` · 3 `casca de pedra` · 5 `labareda` · 7 `torpor` · 9 `corisco` · 11 `quebranto` · 13 `chuva de pedras` |
| **Clérigo** | 1 `alívio` · 2 `castigo` · 3 `fartura` · 4 `bênção` · 5 `purificar` · 7 `cura` · 9 `ira da fonte` · 10 `palavra de retorno` · 12 `amparo` · 13 `roda de cura` |
| **Ladino** | 1 `apunhalar` · 2 `esgueirar` · 3 `estocada` · 4 `esconder` · 5 `gazua` · 7 `esquivar` (passiva) · 9 `rasteira` · 10 `furtar` · 10 `segundo ataque` (passiva) · 14 `envenenar` |
| **Ranger** | 1 `golpe certeiro` · 2 `forragear` · 3 `esgueirar` · 4 `cataplasma` · 5 `seiva` (magia: cura leve) · 6 `esquivar` (passiva) · 7 `cegueira` (magia: o inimigo erra mais e se defende pior) · 8 `segundo ataque` (passiva) · 9 `laço` · 10 `casca de carvalho` (magia: defesa) · 11 `marca do caçador` · 13 `golpe duplo` |
| **Druida** | 1 `espinhos` · 2 `seiva` · 3 `frutos do bosque` · 4 `casca de carvalho` · 5 `purificar` · 6 `raízes` · 8 `enxame` · 10 `renovo` · 12 `relâmpago` · 14 `tempestade` |

Como se aprende, no padrão Diku:

- O personagem nasce com 3 **práticas** e ganha, a cada nível, 2 + bônus de SAB (o Humano ganha uma a mais de tempos em tempos).
- `praticar` diante de um mestre mostra a lista. `praticar <nome>` é a aula: o mestre ensina cada coisa uma vez só, e ela começa entre 25% (INT 10 ou menos) e 50% (INT 18 ou mais), um pouco a mais por ponto de Inteligência (pedido de 25/12/2026). A arma com que o personagem nasce segue a mesma conta.
- A aula custa práticas (1, mais 1 a cada 5 níveis da perícia) e ouro (5 por nível da perícia; na escola não custa ouro). Os números ficam em `tables.yaml › practice`.
- Há três coisas para aprender, cada uma com a sua lista e o seu mestre: perícias, magias e armas (a proficiência em cada família de arma). Em Valdoren, cada mestre ensina a todas as classes: armas com a capitã Maera (Quartel da Muralha), perícias com a batedora Lysa (Casa dos Batedores) e magias com Mestre Orvalen (Torre do Lume). As outras cinco casas de classe continuam na cidade, sem ensino.
- Mestre Aldric, na escola, ensina o começo das três coisas (níveis 1 e 2) a todas as classes. O mestre é uma criatura com `teaches: { subjects?: [skill, spell, weapon], classes?: [...], upTo? }` no arquivo da área; sem `subjects` ensina tudo, sem `classes` ensina a todas. O validador exige um mestre sem `upTo` para cada assunto de cada classe.
- Ofícios (`craft` em `skills.yaml`): perícias de fora da luta, abertas a todas as classes, numa lista própria, com mestra própria (Hroda, Tenda do Urso). Fogueira, fatiar, cozinhar, pescar, minerar e cavar; o que cada uma faz está em `engine/crafts.ts`, e o que o mundo oferece a elas está nos dados (`meat` na criatura, `raw`/`fuel`/`tool` no objeto, `fire`/`fish`/`ore`/`buried` na sala). Não entram na fileira de botões da luta.
- Depois da aula só o uso melhora, até 100%, e errar também ensina. Errar vale no máximo 1 ponto, e acertar até 2. Quem sabe K% ganha 2 pontos num acerto em (100 − K)% das vezes e 1 ponto em mais 25% delas; num erro, 1 ponto nas duas faixas juntas. Cada ponto de bônus de INT soma 2% à segunda faixa. A conta está em `rules.ts › lessonOfUse`, e os números em `tables.yaml › practice`.
- É a regra do SMAUG 1.4a, a base de onde o Valinor partiu (`learn_from_success` e `learn_from_failure`), com o bônus de INT por nossa conta. Lá a aula para perto de 19%; aqui começa em 25% a 50%, a pedido.
- Em lições, com INT 10: umas 50 para ir de 25% a 75%, e umas 105 até 100%. Arma e perícia passiva têm uma lição a cada golpe, certo ou errado, e só avisam de 5 em 5 pontos (`tellEvery`). Perícia com espera vale uma lição por rodada de espera, até 3 por uso (`waitMax`): no SMAUG o chute sai a cada rodada, aqui a cada três, e sem isso treinar levaria o triplo das lutas.
- A chance de dar certo é o quanto se sabe. Magia que falha gasta metade da mana. Perícia marcada com `contest` também depende da diferença de nível para o alvo.
- Perícia se usa pelo nome (`chutar rato`); magia, com `conjurar` (`conjurar centelha rato`, ou `cj cent rato`). Nome de mais de uma palavra não precisa de aspas.
- Depois de usar uma perícia ou magia, o personagem só age de novo na rodada seguinte. Algumas ainda têm recarga própria, em rodadas.
- Efeitos temporários duram em ticks e aparecem em `efeitos` e na barra do celular: bênção, casca de pedra, amparo, veneno, torpor, quebranto, fúria.

**Formato de uma perícia** em `data/skills.yaml`: `name`, `aliases`, `kind` (`skill`, `spell` ou `passive`), `classes` (classe → nível), `cost` (`mana` ou `move`), `cooldown` em rodadas, `target` (`enemy`, `self`, `friend`, `room`, `group`, `door`), `opener` (só abre a luta), `needs` (`weapon` ou `pierce`), `contest`, `desc`, `msg` (`you`, `victim`, `room`, `fail`, com `$n` para quem faz e `$N` para o alvo) e a lista de `effects`. O motor conhece estes efeitos: `damage`, `heal`, `affect` (modificadores, absorção de dano, dano por tick e as marcas `sleep`, `poison`, `light`, `sneak`, `hidden`, `venom`), `daze`, `create`, `cure`, `recall`, `rescue`, `taunt`, `steal`, `unlock`; e as passivas `second-attack`, `dodge`, `parry`. Perícia nova que combina efeitos existentes não exige código. O validador recusa perícia cujo nome começa com a palavra de um comando.

**Esconder e esgueirar.** Quem está escondido não aparece na sala, na lista nem na cena dos outros, e criatura agressiva não o ataca; andar, falar, atacar ou usar outra perícia revela. Quem se esgueira é notado por criatura agressiva só uma vez em quatro.

---|---|---|---|---|
| 1 | `chutar` | `apunhalar` (abre a luta com dano multiplicado) | `centelha` (dano) | `alívio` (cura leve) |
| 2 | | `esgueirar` (anda sem ser notado) | `lume` (cria luz) | |
| 3 | `resgatar` (toma para si o inimigo do amigo) | | `casca de pedra` (armadura mágica) | `fartura` (cria pão e água) |
| 4 | | `esconder` | | `bênção` (acerto e resistência) |
| 5 | `derrubar` (alvo perde a rodada) | `gazua` (abre fechadura) | `labareda` (dano) | `purificar` (tira veneno) |
| 7 | `segundo ataque` (passiva) | `esquivar` (passiva) | `torpor` (adormece) | `cura` |
| 9 | `desarmar` | `rasteira` | `corisco` (dano forte) | `castigo` (dano; dobra em morto-vivo) |
| 10 | `aparar` (passiva) | `furtar` (só de criaturas) | | `palavra de retorno` (volta ao templo) |
| 11 | | | `quebranto` (enfraquece) | |
| 12 | `fúria` (mais dano, menos defesa) | `segundo ataque` (passiva) | | `amparo` (reduz o dano recebido) |
| 13 | | | `chuva de pedras` (todos os inimigos da sala) | `roda de cura` (cura o grupo) |
| 14 | `provocar` (a criatura passa a atacar você) | `envenenar` (lâmina com veneno) | | |

Como se aprende, no padrão Diku:

- Cada nível dá **práticas**: 2 + bônus de SAB, mínimo 1.
- `praticar` diante de um mestre mostra a lista e paga a aula. Dali em diante só o uso melhora: os números estão na seção 4.
- Perícia ativa e magia têm custo (mana ou movimento) e recarga em rodadas. `conjurar 'casca de pedra' <alvo>` ou a forma curta `c casca`.
- Efeitos temporários duram em ticks e aparecem em `efeitos`: bênção, casca de pedra, amparo, veneno, torpor, quebranto, fúria.

As perícias ficam em `data/skills.yaml`. O motor conhece cerca de 15 tipos de efeito (dano, cura, modificador temporário, derrubar, invocar item…). Perícia nova que combina tipos existentes não exige código.

---

## 5. Regras e tabelas

Os números abaixo são o ponto de partida. No M3 e no M6 um simulador roda milhares de lutas e eu ajusto antes de você jogar.

### 5.1 Atributos

- Cinco atributos: força, inteligência, sabedoria, destreza, constituição.
- Criação: base 10, mais a raça, mais **10 pontos** para distribuir. Máximo 17 antes da raça.
- Bônus = (atributo − 10) ÷ 2, arredondado para baixo.
- FOR: dano e carga. DES: defesa e acerto com arma perfurante. CON: vida por nível e regeneração. INT: mana e velocidade de aprendizado. SAB: práticas por nível e mana do Clérigo.
- Alinhamento de −1000 a +1000. Começa em 0 e muda com o que você mata. Na fase 1 aparece na ficha, restringe alguns itens e muda o dano do `castigo`.

### 5.2 Níveis e experiência

Experiência para passar do nível n ao n+1: **30n³ + 120n² + 150n**. Criatura de nível L vale **25 + 20L + 5L²**. A conta resulta em 6 × n criaturas do seu nível para subir sozinho.

| Nível | Para o próximo | Acumulado | Criatura do nível vale | Vida da criatura | Abates para subir |
|---|---|---|---|---|---|
| 1 | 300 | 0 | 50 | 15 | 6 |
| 2 | 1.020 | 300 | 85 | 22 | 12 |
| 3 | 2.340 | 1.320 | 130 | 31 | 18 |
| 4 | 4.440 | 3.660 | 185 | 40 | 24 |
| 5 | 7.500 | 8.100 | 250 | 51 | 30 |
| 6 | 11.700 | 15.600 | 325 | 62 | 36 |
| 7 | 17.220 | 27.300 | 410 | 75 | 42 |
| 8 | 24.240 | 44.520 | 505 | 88 | 48 |
| 9 | 32.940 | 68.760 | 610 | 103 | 54 |
| 10 | 43.500 | 101.700 | 725 | 118 | 60 |
| 11 | 56.100 | 145.200 | 850 | 135 | 66 |
| 12 | 70.920 | 201.300 | 985 | 152 | 72 |
| 13 | 88.140 | 272.220 | 1.130 | 171 | 78 |
| 14 | 107.940 | 360.360 | 1.285 | 190 | 84 |
| 15 | 130.500 | 468.300 | 1.450 | 211 | 90 |
| 20 | 291.000 | 1.407.900 | 2.425 | 328 | 120 |
| 30 | 922.500 | 6.768.600 | 5.125 | 638 | 180 |
| 40 | 2.118.000 | 20.833.800 | 8.825 | 1.048 | 240 |
| 50 | — | 50.053.500 | 13.525 | 1.558 | — |

- Do 1 ao 15 são 630 abates solo. A cerca de um minuto por abate (luta, descanso, caminho), dá umas 10 horas, mais escola e missões. As missões pagam entre um terço e meio nível cada.
- Criatura mais forte que você vale 10% a mais por nível de diferença, até +50%. Mais fraca vale 15% a menos por nível. Oito níveis abaixo não vale nada.
- **Grupo:** a experiência do abate ganha 50% por membro além do primeiro e é dividida em proporção ao nível de quem está na sala. Dois jogadores recebem 75% cada, quatro recebem 62%, e matam bem mais rápido e mais alto: andar junto rende mais que andar sozinho.
- O teto da fase 1 é o nível 15. A tabela e os dados já vão até o 50; liberar é mudar um número.

### 5.3 Combate

Rodada a cada 2 segundos. Quem está lutando ataca sozinho.

- **Ataque** = nível × fator da classe + bônus de FOR (ou DES, com arma perfurante) + acerto do equipamento e dos efeitos. Fator: Guerreiro 1,0 · Ranger e Ladino 0,85 · Clérigo 0,66 · Druida 0,6 · Mago 0,5. Criatura: 1 + 1,6 × nível, arredondado (`tables.yaml › mobAttack`).
- **Defesa** = soma da defesa das peças vestidas + bônus de DES + efeitos. Criatura: nível + 2.
- **Chance de acerto** = 60% + 3% × (ataque − defesa), entre 5% e 95%.
- **Dano** = dado da arma (exemplo: espada curta 2d4) + bônus de FOR (de DES, com arma perfurante) + dano do equipamento e dos efeitos. Mãos nuas: 1d3. Alvo dormindo é acertado sempre e leva o dobro; alvo derrubado perde as rodadas no chão.
- Ataques por rodada: 1, mais o de `segundo ataque` (65% de chance com a perícia em 100%). `esquivar` e `aparar` tiram 30% dos golpes cada, mais 1% por nível acima de quem ataca (ou menos 1% por nível abaixo); aparar exige arma na mão (`tables.yaml › passives`).
- **Risco:** o golpe da criatura é 1d(3 + nível) + 0,8 × nível. Contra criatura do mesmo nível, quem está com o melhor equipamento perde uns 15% da vida por luta, e quem está mal vestido bem mais: três ou quatro lutas pedem descanso. Chefe não cai para um personagem sozinho.
- **Palavra do golpe:** sai da fração da vida máxima que ele tirou, em sete degraus (4%, 8%, 14%, 22%, 30%, 40%), com palavras próprias para corte, ponta, pancada e criatura: arranha, corta, fere, rasga, retalha, DILACERA, MASSACRA (`rules.ts › blowTier`, `combat.ts › BLOW`). O acerto crítico diz sempre MASSACRA.
- **Luta largada no meio:** quem foge ou morre recebe pelos golpes que deu: metade da experiência da criatura, na proporção da vida que tirou (`unfinishedXp`). Cada criatura paga isso uma vida só, e o que pagou sai do que a morte dela vale (`group.ts › payBlows`).
- **Acerto crítico:** o golpe que acerta pode sair com o dano em dobro. Chance: 5%, mais 1% por ponto de bônus de DES (nas magias, do atributo da magia), mais o da classe (Ladino 5, Ranger 3, Guerreiro 2). Criatura: 3%. Vale para golpe comum, perícia e magia de dano; golpe próprio de criatura e mordida de mascote não têm crítico (`tables.yaml › crit`, `engine/strike.ts`).
- **Vantagem por tipo de criatura:** a raça e a classe batem 10% mais forte num tipo cada uma, no mínimo 1 ponto, e as duas somam quando o tipo é o mesmo (`foe` em `races.yaml` e `classes.yaml`, `tables.yaml › foeBonus`). Raças: Humano, gente; Anão e Halfling, animais; Elfo, monstros; Meio-Elfo, goblins. Classes: Guerreiro, goblins; Mago e Druida, monstros; Clérigo, mortos-vivos; Ladino, gente; Ranger, animais. O tipo da criatura vem do corpo da figura e da marca `undead`; `kind` no arquivo da área corrige o que a figura não conta (morcego, sapo). `considerar` e `atributos` mostram.
- `condição` e a barra do alvo mostram o estado do inimigo em faixas (em plena forma, arranhado, ferido, sangrando muito, quase morto).

**Comparação com o SMAUG 1.4a** (lido no código-fonte em 25/12/2026, só as regras; nenhum texto nem dado foi copiado):

| | SMAUG 1.4a | Aurinor |
|---|---|---|
| Acertar | dado de 20 lados contra THAC0 − armadura; 0 sempre erra, 19 sempre acerta | dado de 100, em passos de 3%; nunca menos de 5% nem mais de 95% |
| Rodada | 3 s | 2 s |
| Perícia | dado de 100 abaixo do que se sabe | igual, e algumas contam a diferença de nível |
| Magia que falha | metade da mana | igual |
| Arma treinada | de −3 a +5 no dado de 20 (15% a menos a 25% a mais de acerto), a partir do nível 6 | de −2 a +4 no ataque (6% a menos a 12% a mais), desde o nível 1 |
| Segundo ataque a 100% | 67% | 65% |
| Esquivar e aparar a 100% | 50% cada, mais a diferença de nível | 30% cada, mais a diferença de nível |
| Dormindo | dano em dobro | igual |
| Acerto crítico ao acaso | não tem | 5% ou mais, dano em dobro (pedido de 25/12/2026) |
| Tipo de criatura | resistência ou fraqueza a tipo de dano, 20% | raça e classe contra tipo de criatura, 10% cada |
| Estilo de luta | 10% ou 20% a mais, 15% ou 20% a menos | 20% a mais ou a menos, e 3 de defesa |
| Experiência | parte por golpe, parte pela morte | pela morte; por golpe quando a luta não termina |

Criaturas têm marcas no arquivo da área: `aggressive` (ataca quem entra), `assist` (ajuda as iguais), `wimpy` (foge com pouca vida), `wander` (anda entre salas da área), `sentinel` (não sai do lugar), `undead`, `boss`.

**Fugir:** `fugir` tem 60% de chance, mais DES, e leva você para uma saída ao acaso. Não custa experiência (`fleeXpLoss: 0`). `covardia <vida>` faz você fugir sozinho abaixo daquele valor; o limite é metade da vida máxima.

### 5.4 Morte

- Quem morre abre os olhos **do outro lado** (`data/areas/passage.yaml`, apontado por `tables.yaml › death.path`): quatro salas em fila, de mão única, sem criatura e sem custo de movimento. Só se anda para o norte, e a última saída (`home: true`) acorda o personagem com 1 de vida.
- **Onde se acorda:** no Templo da Fonte ou no **abrigo** escolhido (`abrigo aqui`, numa sala com `refuge: { cost }`, preço por nível do personagem): Cabana do Lenhador (Bosque Velho), Cabana do Eremita (Brejo) e o posto de guarda das Furnas. O pergaminho e a palavra de retorno levam sempre ao templo.
- O **corpo**, com tudo que se carregava e vestia e o ouro da bolsa, espera desde o instante da morte no lugar onde o personagem vai acordar: sair do jogo no meio do caminho não perde nada. O ouro do banco está seguro.
- **Na escola** não há caminho: quem cai acorda no pátio dela (`wake` da área), sem perder nada.
- Só o dono pega o que está no corpo (o grupo dele também, a partir do M5). O corpo dura 30 minutos de relógio e está gravado também na ficha do dono: sobrevive a reinício do servidor, sai do mundo quando o dono sai e volta com ele. Se o prazo vencer, tudo volta para a bolsa do dono, para ninguém perder tudo por um servidor caído.
- No escuro, o dono acha o próprio corpo pelo tato: a tocha pode ter ficado lá dentro.
- Perda: 10% da experiência do nível atual, sem descer de nível. Até o nível 3 e dentro da escola não se perde nada.

### 5.5 Tempo do servidor

| Laço | Intervalo | O que faz |
|---|---|---|
| Pulso | 100 ms | Lê a fila de comandos de cada jogador e conta as recargas |
| Rodada | 2 s | Combate |
| Movimento de criaturas | 8 s | Criaturas que vagam, caçam e fogem |
| Tick | 60 s | Regeneração, fome e sede, duração dos efeitos e das luzes, salvamento |
| Reset de área | 8 a 15 ticks (3 na escola) | Repõe criaturas e objetos conforme os resets do arquivo |

- Regeneração por tick: depende de nível, CON e posição. Dormindo recupera 3 vezes mais que em pé; descansando, 2 vezes. Quarto de estalagem dobra.
- **Fome e sede:** dois contadores que descem 1 a cada tick, de 40 até zero e depois até −10. Cada um tem cinco níveis, descritos em `data/tables.yaml` (`needs`), e o motor só lê a tabela. A fome pesa na volta da vida e no ataque; a sede, na volta da mana e do movimento e na defesa.

  | Contador | Fome | Sede | Efeito |
  |---|---|---|---|
  | 32 a 40 | bem alimentado | bem hidratado | recuperação 25% mais rápida |
  | 12 a 31 | sem fome | sem sede | nenhum |
  | 1 a 11 | com fome | com sede | recuperação 25% mais lenta |
  | 0 a −9 | faminto | sedento | recuperação pela metade; ataque −1 (fome) ou defesa −1 (sede) |
  | −10 | morrendo de fome | desidratado | não recupera; ataque ou defesa −2; perde 5% da vida máxima por tick |

  A perda de vida para em 1 ponto: fome e sede sozinhas não matam, mas deixam o personagem a um golpe da morte. Comer e beber partem do zero, e não do valor negativo: um pão tira qualquer um do pior nível. A ficha mostra os dois níveis e o que cada um faz; os três piores aparecem também na linha de avisos da tela.
- **Luz:** caverna e masmorra são salas escuras. Sem tocha, lampião, a magia `lume` ou olhos de anão, você não vê a descrição nem os objetos. A tocha dura um número de ticks.

### 5.6 Itens e economia

- Tipos: arma, armadura, recipiente, comida, bebida (com odre que se enche na fonte), poção, pergaminho, luz, chave, tesouro, item de missão.
- **Veneno e antídoto:** uma poção pode tirar efeitos (`use: { cure: [poison] }`). O frasco de antídoto é vendido na botica de Valdoren e pelo eremita do brejo, e às vezes fica no corpo de aranhas e cobras. `TOMAR ANTIDOTO` tira o veneno na hora.
- **Socorro de aprendiz:** na escola, a curandeira (Mestra Naeve, no Pátio Central) cura vida e veneno de quem FALA com ela, de graça, até o nível 5; a cozinheira (Maelis, no Pátio Central) entrega um pão a quem não tem nenhum. São os campos `heals` e `gives` da criatura, no arquivo da área.
- Posições do corpo (15): luz, cabeça, pescoço, tronco, costas, braços, mãos, dedo (2), cintura, pernas, pés, escudo, empunhado, segurado.
- Cada item tem peso, valor, nível mínimo e, às vezes, classes que não podem usar. Carga máxima: 20 + 5 × FOR.
- **Prêmio de uma vez só:** o reset da área repõe o que os arquivos deixam no chão e o que enterram, para o próximo personagem achar. Sem freio, bastaria esperar o reset, pegar de novo e vender. Por isso um reset de objeto pode levar `once: true`, e tudo o que é enterrado (`buried`) vale como `once`: cada personagem acha esse prêmio uma única vez (`found` no personagem, `engine/once.ts`). Para quem já achou, o objeto reposto não existe: não aparece na cena nem no texto, não se pega e não se desenterra. A exceção é uma missão em andamento que pede aquele objeto e o personagem não o tem mais. Hoje são `once` o estilete e o barrilete da despensa do Javali Dourado; ervas e o pão do refeitório continuam renováveis.
- **Portas:** a saída de uma sala pode ter `door: true`, `locked: true` e `key: <objeto>`. Começam fechadas, os dois lados andam juntos e o reset da área fecha e tranca de novo quando não há ninguém por perto. `abrir`, `fechar`, `trancar`, `destrancar`; quem carrega a chave abre direto, e o Ladino tem a `gazua`. Porta fechada segura jogador, criatura que vaga e quem foge.
- Moeda única: moedas de ouro. A loja vende pelo preço cheio e compra por 40%; só compra os tipos que o arquivo da área lista. O dono da loja é um NPC. No M3 o estoque não acaba.
- **Banco** (Cofre do Vale): `depositar`, `sacar`, `saldo`.
- **Estalagem** (Javali Dourado): `alugar` um quarto recupera tudo em poucos ticks, por um preço que sobe com o nível.

---

## 6. O mundo da fase 1 (125 salas)

| Área | Salas | Níveis | O que tem |
|---|---|---|---|
| **Pátio dos Aprendizes** | 8 | 1 a 2 | Escola. Cada sala ensina uma coisa: andar, comer, beber e descansar no pátio; vestir na despensa; lutar no terreiro e no porão; comprar na lojinha; praticar no salão. Termina no arco da formatura, por onde se passa **uma vez só** (`oneWay`): quem sai não volta, e quem sai sem se formar é avisado antes. Missão que ficou pela metade lá dentro sai do diário |
| **Valdoren** | 45 | 2 a 8 nas galerias | **25 salas na cidade**, cada uma com um uso: templo, claustro, capela, praça com o mural, taverna e quartos, armazém, ferraria, botica, padaria, pergaminhos, banco, estrebaria (bichos), os mestres e as casas de classe, os portões Sul e Leste. Por uma grade na Travessa, as **Galerias do Poço**, 20 salas em dois andares. Em cima (níveis 2 a 6): ratazanas, grilos, lesmas, besouros, lacraias, limos e Dente-Torto, o Rei dos Ratos (nível 6, com dois guardas). Embaixo, depois da comporta (níveis 5 a 8): enguias, bichos-de-conta, contrabandistas e a contramestra Zulmira, a guarda velha, vultos d'água e a Borra (nível 8, para grupo) |
| **Bosque Velho** | 20 | 1 a 5 | Sai do Portão Sul. Raposas, cervos, lobos, javalis, aranhas que envenenam, caçadores furtivos e batedores goblins na Boca da Caverna. Cabana do lenhador Edrun (loja, sala segura), Clareira das Ervas, e a Loba Velha na Toca da Alcateia (nível 6, para dois) |
| **Brejo da Garoa** | 22 | 5 a 10 | Sai do Portão Leste. Sapos-boi, mutucas, jararacas (veneno), sanguessugas que se curam, caranguejos, fogo-fátuo, vultos de lama. A cabana do eremita Olmar (loja, sala segura), erva-da-lua no chão de quatro salas, e o acampamento dos bandoleiros com Rasco Meia-Orelha (nível 10, para dois ou mais) |
| **Furnas de Grukk** | 25 | 10 a 15 | Entrada pela Boca da Caverna, no fundo do Bosque Velho. Caverna, masmorra tomada e cripta, quase tudo no escuro. Morcegos, lobos de guerra, goblins, xamãs, esqueletos, carniçais. Um posto de guarda abandonado serve de sala segura. Dois chefes menores (Brugo, o Capataz, nível 14; o Castelão Sem Descanso, nível 15), o Veio Azedo e, no fim, o Trono de Grukk |

**A planta de Valdoren** segue o desenho clássico das cidades do gênero (pedido de 21/12/2026): a **Praça do Poço** no centro, o **Templo da Fonte** ao norte dela (onde se renasce), e uma rua saindo da praça para cada um dos outros lados. As lojas são portas que dão para as ruas; não se atravessa loja para chegar a outra rua.

```
Pena e Pergaminho          Capela
        |                    |
   Torre do Lume ——————— Claustro
                             |
     Padaria              Templo                 Cofre do Vale
        |                    |                         |
Quartel — Travessa — Beco    |      Ferraria           |
              |        |     |         |               |
          Taverna — Mercado — PRAÇA — Ofícios — Portão Leste → Brejo
                       |     |         |               |
                  Armazém    |      Botica         Estrebaria
                             |
                       Rua do Portão
                             |
             Batedores — Portão Sul — Tenda do Urso
                             |
                        Bosque Velho
```

O arco da escola dá no Templo e se fecha atrás de quem passa. Da Taverna sobem os quartos, e a porta de serviço dá na Travessa da Grade. O alçapão do depósito fica no Beco do Gato e a grade das Galerias do Poço, na Travessa. As galerias ficam por baixo da cidade:

```
em cima (níveis 2 a 6)

Viveiro — Boca (grade)
   |        |
 Ramal — Mercado — Tonéis — Fundo do Poço — Túnel das Raízes
            |        |            |
        Canteiro — Adega       Cisterna — Corte de Dente-Torto
                                  |
                               Comporta (desce)

embaixo (níveis 5 a 8)

Capela Alagada — Guarda Velha                          Nascente da Borra
       |               |                                       |
Cofre de Tijolo — Galeria Comprida — Pé da Escada — Toca — Canal Leitoso
```

**O chefe.** Grukk, o Rei Goblin, nível 17, cerca de 1.600 de vida, sala própria que não deixa fugir nos primeiros instantes. Chama dois guardas a cada quarto da vida, dá um berro que derruba quem está na frente e bate mais forte no fim. Foi feito para quatro jogadores de nível 13 a 15, com alguém resgatando e alguém curando. Sozinho no nível 15 não passa.

No simulador (`npm run sim:areas`), com personagens bem equipados e jogando certo: sozinho ou em dupla no nível 15, Grukk vence sempre; quatro no nível 13 também perdem; quatro no nível 15 vencem nove em cada dez, chegando ao fim com dois terços da vida. Uma criatura comum do mesmo nível quase não tira vida de quem está bem equipado, mas uma sala com três delas derruba um em cada quatro que entram sozinhos. Caçando só, do nível 1 ao 15 são cerca de 9 a 10 horas de luta e caminhada; com missões, compras, mortes e conversa, a conta fecha nas 12 a 15 horas planejadas.

### Missões

As principais (o jogo tem 24; a lista completa está em `quests:` de cada área):

| Quem dá | Missão | Nível | Passos |
|---|---|---|---|
| Halrik, porteiro da escola | **Formatura** | 1 | derrubar um espantalho, matar 2 ratazanas, falar com o Mestre Aldric, apresentar-se à Mestra Ilvara |
| Sargento Raddock, Portão Sul | **Ronda da Cidade** | 1 | pisar no Portão Leste, na Torre do Lume e no Quartel, e voltar |
| Maevra, boticária | **Unguento para o Jorren** | 1 | levar o pote ao caça-ratos e voltar |
| Maevra | **Encomenda da Botica** (depois do unguento) | 2 | entregar 3 peles de ratazana-do-poço, depois 2 carapaças de besouro |
| Jorren, caça-ratos | **Limpeza das Galerias** | 2 | matar 6 ratazanas-do-poço, matar 3 besouros, voltar |
| Jorren | **O Rei dos Ratos** (depois da limpeza), em grupo | 4 | derrubar os 2 guardas, derrubar Dente-Torto, contar ao sargento |
| Sacerdote-mor Caldren | **Água Inquieta** | 3 | chegar ao Fundo do Poço, matar 2 limos, voltar |
| Sargento Raddock | **Carga sem Dono** | 5 | abater 3 contrabandistas nas Galerias de Baixo, derrubar Zulmira, voltar |
| Caldren | **Água Inquieta — a nascente** (depois da Água Inquieta), em grupo | 6 | chegar à Nascente da Borra, acabar com a Borra, voltar |
| Mestre Odran, ferreiro | **Presas e peles** | 2 | entregar 4 presas de lobo, depois 3 peles de javali (Bosque Velho) |
| Sargento Raddock | **Olhos na trilha** | 3 | chegar à Boca da Caverna, abater 5 batedores goblins, voltar |
| Maevra | **Erva-da-lua** | 5 | colher 4 ramos no Brejo da Garoa, onde as jararacas moram, e entregar |
| Sacerdote-mor Caldren | **O Sino Rachado — o recado** | 5 | levar a carta do templo ao eremita Olmar, no brejo, e trazer a resposta |
| Caldren | **O Sino Rachado — o badalo** (depois do recado), em grupo | 7 | derrubar Rasco Meia-Orelha, o chefe dos bandoleiros, e voltar |
| Caldren | **O Sino Rachado — o veio** (depois do badalo), em grupo | 11 | descer ao Veio Azedo, nas Furnas, dar descanso aos 2 vultos do lume, e voltar. Paga a medalha da Fonte |
| A taverneira do Javali Dourado | **A Caneca de Prata**, em grupo | 12 | derrubar Grukk e contar na taverna |

Quando um morador tem mais de uma missão para o personagem, oferece a de nível mais baixo primeiro.

Missão é dado, não código (formato na seção 8.1). Objetivos: falar com alguém, matar N criaturas, entregar N objetos, pisar numa sala. Recompensas: experiência, ouro, práticas, objetos.

- Quem tem missão para o personagem mostra **!** na cena; quem espera por ele num passo mostra **?**. `falar` traz a oferta, `aceitar` pega, `missoes` mostra o diário, `abandonar <missão>` desiste.
- Abate do grupo conta para todos os companheiros na sala. Entrega e conversa são de cada um.
- Criatura abatida antes da hora conta: se um passo mais adiante pede besouros e o grupo já matou dois no caminho, o passo começa em 2 de 3.
- O validador recusa missão que pede criatura que nenhum reset põe no mundo, ou objeto que ninguém entrega, larga ou vende.

### Grupo

- `seguir <nome>` segue; `agrupar <nome>` (ou `agrupar tudo`) põe no grupo quem já segue o líder. Chamar quem ainda não segue vale como convite: basta a pessoa seguir. Até 6 no grupo.
- Quem segue anda junto com o líder, se estiver de pé e fora de luta.
- **Experiência:** a do abate cresce 50% por companheiro presente além do primeiro (até 250%) e é dividida pelo nível de cada um; depois vale o ajuste de nível de sempre. Só conta quem está na sala.
- **Ouro** de corpo de criatura e de moedas no chão é dividido em partes iguais entre os presentes; a sobra fica com quem pegou. `dividir <ouro>` reparte o que está na bolsa.
- Quem está no grupo entra sozinho na luta do companheiro na rodada seguinte (`autoajuda` desliga; `ajudar <nome>` faz na mão).
- Companheiro pode abrir o corpo de quem caiu.
- `gconversa` (`gc`, `;`) fala só com o grupo, de qualquer sala. `grupo` mostra vida e mana de todos.
- Sair do jogo, parar de seguir o líder ou ficar com um só desfaz o grupo.
- Magias de alvo `group` (roda de cura, bênçãos) valem para os companheiros na sala.

### Gestos

`data/socials.yaml`, um por entrada: palavras em português e em inglês, o texto para quem faz, para o alvo e para a sala, sozinho e com alvo (`$n` quem faz, `$N` o alvo, `$o` vira "o" ou "a" conforme quem faz). São 36. Gesto não pode ter nome de comando nem de perícia, e nome de personagem não pode ser palavra de gesto.

---

## 7. Comandos

Tudo aceita abreviação pelo começo (`ol`, `inv`), com uma ordem de prioridade fixa para os casos ambíguos (`n` é sempre norte). Acentos são opcionais. Artigos e preposições são ignorados (`pegar a espada do corpo`). `2.lobo` escolhe o segundo lobo; `tudo` e `tudo.pele` funcionam.

| Grupo | Comandos |
|---|---|
| Andar | `norte sul leste oeste cima baixo` (`n s l o c b`), `saidas`, `abrir fechar trancar destrancar`, `seguir` |
| Ver | `olhar`, `examinar`, `ficha`, `inventario`, `equipamento`, `efeitos`, `pericias`, `quem`, `onde`, `espiar`, `missoes`, `contrato`, `hora`, `titulo`, `descricao`, `melhorar`, `areas`, `dica`, `estilo`, `rolar`, `mascote`, `bau` (o mapa é o botão da cena) |
| Posição | `sentar`, `descansar`, `dormir`, `acordar`, `levantar` |
| Luta | `matar`, `fugir`, `covardia`, `considerar`, `conjurar`, e cada perícia pelo nome |
| Itens | `pegar`, `largar`, `colocar`, `dar`, `vestir`, `empunhar`, `segurar`, `remover`, `comer`, `beber`, `encher`, `tomar` (poção), `recitar` (pergaminho) |
| Comércio | `lista`, `comprar`, `vender`, `avaliar`, `depositar`, `sacar`, `saldo`, `alugar` |
| Guilda | `praticar` (`treinar`, `aprender`), `pericias` (`magias`) |
| Gente | `dizer` (`'`), `gritar`, `sussurrar <jogador>`, `responder`, `conversa` (global, `.`), `gconversa` (grupo, `gc`, `;`), `emote` (`:`), 36 gestos (`sorrir`, `acenar`, `abraçar`…; `sociais` lista todos) |
| Grupo | `seguir`, `agrupar`, `grupo`, `desagrupar`, `dividir <ouro>`, `ajudar`, `autoajuda`, `resgatar` |
| Missões | `falar`, `aceitar`, `missoes` (`diario`), `abandonar` |
| Conta | `alias`, `repetir` (`!`), `prompt`, `config`, `ajuda <tema>`, `salvar`, `sair` |
| Admin | `ir <sala ou jogador>`, `criar criatura\|objeto <id>`, `recarregar`, `avisar <texto>`, `desligar <minutos>\|agora\|cancelar`, `convidar <e-mail>`, `redefinir <e-mail>` |

Sinônimos e apelidos em inglês (`k`, `get`, `flee`, `who`) entram como no protótipo. Todo comando tem `ajuda`; um teste automático falha se algum comando ficar sem texto de ajuda.

**Prompt:** `prompt ligar` usa `<%h/%Hpv %m/%Mmn %v/%Vmv>`; `prompt <texto>` aceita `%h %H %m %M %v %V %x %g`; `prompt desligar` tira. No celular as barras já mostram isso, então o prompt em texto vem desligado.

---

## 8. Arquitetura

```
aurinor/
  packages/
    shared/     tipos, protocolo, constantes (sem dependências)
    server/     Node 22, ws, zod, yaml, supabase-js
    client/     Vite, three, supabase-js
  data/
    areas/      school.yaml  valdoren.yaml  old-woods.yaml  drizzle-marsh.yaml  grukk-caves.yaml
    races.yaml  classes.yaml  skills.yaml  socials.yaml  tables.yaml  help.yaml
  supabase/migrations/
  scripts/      validate-areas.ts  sim-two-players.ts  sim-combat.ts
  docs/  prototipo/
```

- TypeScript em modo estrito, workspaces do npm, Vitest.
- O servidor é **um processo só**, com o mundo em memória. É o modelo Diku e basta para dezenas de jogadores. Um endereço serve o jogo (arquivos do cliente) e o WebSocket, com um deploy só.
- O cliente **não contém regra nem dados do mundo**. Ele recebe a sala atual, com a cena, pelo protocolo. Assim não dá para ler o mapa no código do navegador, e recarregar uma área não exige publicar o cliente de novo.
- Persistência atrás de uma interface com duas implementações: Supabase (produção) e arquivo local (desenvolvimento, testes e o script dos dois jogadores). O login tem um modo de desenvolvimento que só liga com variável de ambiente, nunca em produção.
- Segredos em `.env` (com `.env.example` no repositório). A chave de serviço do Supabase existe só no servidor.

### 8.1 Arquivo de área

Um YAML por área, validado por schema na carga. Identificadores em inglês, texto em português.

```yaml
id: old-woods
name: Bosque Velho
levels: [1, 5]
reset: { everyTicks: 10 }

rooms:
  trail:
    name: Trilha do Bosque Velho
    desc: >
      Pinheiros altos fecham o céu. A trilha se divide: a leste a mata se abre
      numa clareira; ao sul, o chão vira pedra e sobe até uma boca escura.
    exits:
      north: valdoren:south-gate
      east: clearing
      south: { to: cave-mouth, door: false }
    scene:
      kind: forest
      seed: 977
      paths: [north, east, south]
      props:
        - { piece: rock, at: [-1.9, 2.9], scale: 1.1 }
        - { piece: sign, at: [1.8, 1.4], rot: -20, tap: olhar placa }
    extras:
      - keywords: [placa]
        text: '"Valdoren ao norte. Lobos em toda parte."'

mobs:
  grey-wolf:
    name: um lobo cinzento
    keywords: [lobo, cinzento]
    room: Um lobo cinzento fareja o chão, de orelhas em pé.   # linha que aparece na sala
    desc: Magro, de pelo falhado. Não tira os olhos de você.  # resposta a OLHAR LOBO
    level: 2
    flags: [wander]            # npc, sentinel, wander, aggressive, assist, wimpy, passive, nocorpse, undead, boss, banker, innkeeper
    gold: [0, 3]               # moedas que carrega, entre o mínimo e o máximo
    mini: { body: quadruped, color: '#8a8f99', scale: 1.1 }
    talk: []                   # falas que FALAR percorre, uma por vez (NPCs)
    # heals: { upTo: 5, say: '...', tooStrong: '...' }   # FALAR cura vida e veneno, de graça, até o nível upTo
    # gives: { item: bread, upTo: 5, say: '...' }         # FALAR entrega um objeto a quem não carrega nenhum igual
    loot: [{ item: wolf-fang, chance: 70 }]   # o que pode ficar no corpo, em %

objects:
  wolf-fang: { name: uma presa de lobo, keywords: [presa, lobo], type: treasure, weight: 0.2, value: 10 }
  hunting-knife:
    name: uma faca de caça
    keywords: [faca, caca]
    type: weapon               # weapon, armor, container, food, drink, potion, scroll, light, key, treasure, quest, other
    wear: wield                # posição do corpo; arma é sempre wield
    weapon: { dice: [1, 6], kind: pierce }   # slash, pierce (usa DES) ou blunt
    level: 2                   # nível mínimo para usar
    notFor: [mage]             # classes que não usam
    mods: { hit: 1 }           # hit, dam, armor, hp, mana, move, str, int, wis, dex, con
    weight: 1
    value: 25
    held: dagger               # o que a miniatura mostra na mão
    icon: weapon               # como aparece no chão da cena

  # Dentro de uma criatura (em mobs:), golpes próprios e comportamento de chefe:
  #   attacks:                 # um golpe próprio toma o lugar do golpe comum naquela rodada
  #     - name: mordida venenosa
  #       chance: 25           # por rodada (padrão 20)
  #       cooldown: 4          # rodadas até poder repetir (padrão 3)
  #       target: enemy        # enemy, all (todos os que lutam com ela) ou self
  #       below: 50            # só quando a vida dela está abaixo deste percentual (opcional)
  #       effects:             # damage (dice, perLevel), heal, affect, daze: os mesmos das perícias
  #         - { type: damage, dice: [1, 6] }
  #         - { type: affect, name: veneno de jararaca, ticks: 3, dot: 4, mods: { hit: -1 }, flags: [poison] }
  #       msg: { room: "$n crava as presas em $N.", victim: "$n crava as presas em você!" }
  #   boss:
  #     noFlee: 3              # rodadas em que ninguém foge nem usa retorno
  #     summon: { mob: guard, count: 2, at: [75, 50, 25], text: "$n chama a guarda!" }
  #     enrage: { below: 25, damage: 1.5, text: "$n urra de raiva!" }

resets:
  - { mob: grey-wolf, room: trail, max: 2 }
  - { object: wolf-fang, room: trail, max: 1 }   # objeto que reaparece no chão
  - { object: old-dagger, room: cellar, once: true }   # prêmio: reaparece, mas cada personagem leva uma vez só

shops:                         # a loja é um NPC da área que vende objetos de qualquer área
  - { keeper: hunter, sells: [hunting-knife, school:torch], buys: [weapon, treasure] }
quests:                        # missões: quem dá, o que pede em cada passo e o que paga
  wolf-pelts:
    name: Peles para o inverno
    giver: hunter
    level: 2                   # nível mínimo (padrão 1)
    after: first-hunt          # só depois de outra missão (opcional; aceita "área:id")
    intro: Preciso de três peles de lobo antes da primeira geada.
    steps:
      - text: Mate três lobos no Bosque Velho.      # a linha do diário
        goal: { kill: wolf, count: 3 }               # ou talk: <npc> · deliver: <objeto>, count, to: <npc> · visit: <sala>
        done: O último lobo cai.                     # o que se lê ao cumprir (dito pelo NPC em talk e deliver)
        gives: [school:torch]                        # objetos postos na mão quando o passo começa (opcional)
      - text: Leve três peles ao caçador.
        goal: { deliver: wolf-pelt, count: 3, to: hunter }
    reward: { xp: 300, gold: 40, practices: 0, items: [hunting-knife] }
```

- Vida, dano, defesa e experiência da criatura saem do nível, pelas tabelas. O arquivo só escreve o que foge do padrão.
- `recarregar` lê todos os arquivos de novo, valida e troca o mundo em memória sem derrubar ninguém: os jogadores ficam onde estão, e as criaturas e os objetos do chão voltam aos seus lugares. Se algum arquivo tiver erro, nada muda e os erros aparecem para o administrador.
- Os guardas que um chefe chama não fazem parte de nenhum reset: vão embora no tick seguinte ao fim da luta, e um chefe que voltou à vida cheia pode chamá-los de novo.
- **Validador** (`npm run validate`): roda na carga do servidor, nos testes e antes de cada publicação.
  - Erros (impedem a carga): saída para sala inexistente, sala sem cena, peça ou cenário desconhecido, peça fora do chão, reset com criatura, objeto ou sala inexistente, sala inicial inexistente, comando sem ajuda, arma sem dado, armadura ou luz sem posição, recipiente sem capacidade, comida, bebida, poção ou pergaminho sem efeito, saque ou loja com objeto inexistente, item de loja sem preço.
  - Avisos: saída sem volta, sala inalcançável, criatura que nenhum reset coloca no mundo, duas salas no mesmo ponto do minimapa, peça em cima da seta de uma saída ou do lugar do jogador, duas salas da área com a mesma cena.
  - Missões (M5): quem dá, criaturas, objetos, salas e missão anterior têm de existir; criatura de missão tem de nascer em alguma sala; objeto pedido tem de vir de saque, loja, chão ou do próprio passo. Gestos: uma palavra para cada um, e nenhuma igual a comando ou perícia.

### 8.2 Cena 3D

- `scene.kind` escolhe o cenário base, que monta chão, paredes ou borda, luz e fundo, e espalha as miudezas dele (30):
  - **fechados:** `tavern`, `shop`, `house`, `guild`, `temple`, `hall` (salão com pilares e passadeira), `vault` (porão de tijolo com arcos), `tent` (dentro de uma tenda), `dungeon`, `crypt`, `cave`, `mine` (escoras e veios de minério), `grotto` (gruta com água parada e cristais);
  - **abertos:** `street`, `square`, `gate`, `rampart` (o passeio no alto da muralha), `road`, `field` (plantação), `garden`, `graveyard`, `ruins`, `forest`, `clearing`, `marsh`, `shore`, `bridge`, `dock`, `camp`, `cliff`.
- O mesmo cenário muda de cara com os campos opcionais da cena, e é isso que faz duas salas do mesmo tipo não se parecerem:
  - `mood`: a hora e o céu (`day`, `dawn`, `dusk`, `night`, `overcast`, `mist`). Muda a cor e a direção do sol, o fundo e, à noite, põe estrelas. Em sala fechada entra só pela metade, pelas janelas.
  - `floor`: o piso (`wood`, `planks`, `cobble`, `slab`, `pale`, `tiles`, `brick`, `grass`, `moss`, `rock`, `mud`, `dirt`, `sand`, `straw`).
  - `walls`: a parede dos fechados (`plaster`, `stone`, `brick`, `timber`, `log`, `marble`, `dark`, `canvas`, `cave`).
  - `rim`: o que fica nas duas bordas do fundo dos abertos (`none`, `trees`, `cliff`, `wall`, `palisade`, `hedge`, `fence`, `houses`, `ruin`, `water`, `reeds`).
  - `trees`: a árvore que o cenário planta (`pine`, `oak`, `birch`, `willow`, `dead`, `autumn`, `mixed`, `none`).
  - `tint`: uma cor para a superfície principal do cenário (parede, pedra do portão, plantação, passadeira).
  - `growth` (0 a 2): quanto o cenário espalha por conta própria. `air` (até 3): o que anda no ar (`fireflies`, `dust`, `mist`, `leaves`, `embers`, `spores`, `snow`, `rain`, `smoke`).
- `scene.props` acrescenta peças da biblioteca (119). Cada peça tem posição `at: [x, z]` no chão de 10 × 8 e, se quiser, `scale`, `rot` (graus), `color` e `tap` (o comando que um toque nela executa, como `olhar placa`).
  - **primeiras (36):** `table`, `bench`, `barrel`, `crate`, `counter`, `fireplace`, `torch`, `campfire`, `forge`, `anvil`, `weapon-rack`, `target`, `well`, `fountain`, `stall`, `lamp-post`, `sign`, `banner`, `bell`, `rug`, `bookshelf`, `bed`, `chest`, `altar`, `tree`, `bush`, `rock`, `log`, `pond`, `reeds`, `tent`, `stalagmite`, `bones`, `sarcophagus`, `throne`, `bars`;
  - **cidade e interiores (22):** `chair`, `stool`, `shelf`, `cupboard`, `cauldron`, `oven`, `keg-rack`, `bunk`, `desk`, `lectern`, `candles`, `brazier`, `pew`, `sacks`, `tapestry`, `window`, `shield`, `armor-stand`, `dummy`, `statue`, `pillar`, `cart`;
  - **mato, roça e água (23):** `oak`, `pine`, `birch`, `willow`, `dead-tree`, `stump`, `fallen-tree`, `boulder`, `flowers`, `tall-grass`, `mushrooms`, `giant-mushroom`, `fern`, `lilypads`, `boardwalk`, `boat`, `fence`, `hedge`, `haystack`, `wheat`, `scarecrow`, `standing-stone`, `hut`;
  - **cavernas, ruínas e covis (26):** `tombstone`, `grave`, `obelisk`, `broken-pillar`, `rubble`, `web`, `cocoon`, `nest`, `crystal`, `ore-vein`, `minecart`, `rails`, `support-beam`, `pit`, `spikes`, `drum`, `spit-roast`, `skull-pole`, `idol`, `cage`, `chains`, `palisade`, `bedroll`, `loot-pile`, `urn`, `coffin`;
  - **pedidas pelas salas (12):** `arch`, `ladder`, `circle`, `long-table`, `cushions`, `flagpole`, `trough`, `bucket`, `grate`, `cave-mouth`, `woodpile`, `hides`. Vieram da regra abaixo: quando o texto precisava apontar para uma coisa e não havia peça, a peça foi feita. `pond` aceita `color` (lama, limo, água preta).
- O chão vai de x −5 a 5 e de z −4 a 4. Norte é o fundo (z negativo), oeste é a esquerda. As setas das saídas têm lugar fixo (`EXIT_SPOTS` no pacote `shared`) e o meio da sala é das miniaturas. Coisa alta vai no fundo e à esquerda, para não tapar a sala.
- `seed` espalha árvores, pedras e flores sempre do mesmo jeito para a mesma sala.
- **O que se vê tem de estar escrito, e o que está escrito tem de se ver.** A descrição da sala e a cena saem da mesma ideia: o que o texto aponta está na cena como peça ou como parte do cenário, e o que é grande na cena (uma estátua, a névoa, a noite) está no texto. O validador avisa quando duas salas da mesma área seriam desenhadas iguais.
- **Como a cena é desenhada** (`scene/`): `ground.ts` faz a base em camadas (tampo, terra ou alicerce, pedra bruta por baixo) e a superfície de cada piso; `kinds.ts` tem os cenários, as paredes e as bordas; `flora.ts`, as árvores e plantas; `pieces*.ts`, as peças; `air.ts`, o que anda no ar. Depois de montada, tudo que não se mexe é fundido em poucas malhas com cor por vértice (`fuse` em `build.ts`), com um degradê que escurece o pé de cada bloco e uma variação pequena de tom entre blocos. Uma sala custa de 20 a 80 chamadas de desenho e até uns 25 mil triângulos (em média, 37 chamadas e 10 mil triângulos). Ninguém fica parado em cima da seta de uma saída: o toque ali quer dizer "andar". Copas de árvore, capim e panos balançam; água e brilhos cintilam.
- **Luz:** sol com sombra suave, luz de céu e uma luz de enchimento do lado oposto. Sala fechada tem uma lâmpada no meio, que deixa os cantos na penumbra. **Sala escura vista com luz na mão** (`gloom` na mensagem da sala) é desenhada à luz de tocha: quase sem luz geral e uma luz quente que tremula junto do jogador. Sem luz na mão, continua preta.
- Saídas, portas, corpos, objetos no chão e miniaturas não se escrevem na cena: o cliente desenha a partir do estado que o servidor manda.
- **Miniaturas:** corpo por tipo (`humanoid`, `quadruped`, `goblin`, `skeleton`, `spider`, `serpent`, `blob`, `wisp`) com cores e acessórios vindos dos dados. A do jogador muda com a raça (altura e largura), a classe (roupa e chapéu) e a arma empunhada (espada, maça, adaga, cajado, escudo).
- **Animações:** no M2, entrada e saída pela borda da saída usada, fogo que tremula, setas que flutuam e as posições sentado, descansando e dormindo. No M3 e M4: golpe (investida curta), dano (pulo e clarão vermelho), morte (tomba e some), magia (anel de partículas na cor da escola).
- **Toque:** vale na figura, na plaquinha do nome ou perto dela. Saída executa a direção; peça com `tap` executa o comando dela. Quem tem uma ação só a executa direto; quem tem mais abre um balão com as opções. NPC abre `falar` e `olhar` (com missão, `falar` vira **Missão**); criatura, `matar` e as perícias; lojista, `lista`; objeto, `pegar` e `abrir`; outro jogador, `olhar`, **Seguir**, **Pôr no grupo** ou **Chamar para o grupo**, **Ajudar na luta** e **Acenar**. Sobre a cena ficam a linha da missão em curso (toque abre o diário) e o painel do grupo, com vida e mana de cada companheiro.
- **Girar:** arrastar para o lado anda com a câmera em volta da sala, de reto (0 graus) até quase o lado leste (80 graus); as duas paredes ficam ao norte e a oeste, então a câmera nunca passa por trás de uma. O ângulo em que o jogador deixou fica guardado no aparelho e vale para todas as salas. O enquadramento acompanha o ângulo: a sala ocupa a largura inteira da imagem. As miniaturas são desenhadas 20% maiores que a escala do cenário, e sala que não pede nada no ar ganha poeira na luz (dentro) ou vaga-lumes (fora, à noite).
- **Minimapa:** o servidor manda as salas já visitadas da área, com posição em grade calculada pelas saídas. O cliente desenha em 2D e marca onde você está. Um toque abre o **mapa grande**: dá para arrastar, ampliar (dois dedos, roda do mouse ou + e −) e, a partir de certo tamanho, cada sala mostra o nome; um toque numa sala diz qual é. Cada sala do mapa traz o que tem (`marks`: loja L, banco B, templo T, estalagem E, mestre M, contratos C, animais A, tirados dos moradores fixos da sala), a marca de missão (`quest`: "!" para oferecer, "?" para continuar), para onde cada saída leva entre as salas já visitadas (`to`) e o nome da região vizinha nas saídas que deixam a área (`gate`). No mapa grande, tocar numa sala mostra o que há nela e o botão **Ir até lá**, que anda o caminho conhecido passo a passo (porta fechada ou luta interrompem).
- **Tamanhos de tela:** no celular em pé, uma coluna (cena, barras, texto, botões, campo de comando). Em tela larga (a partir de 900 px, ou celular deitado), duas colunas: a cena à esquerda e o texto à direita. A altura da página é medida no próprio navegador (`viewport.ts`), porque `100dvh` sozinho deixa o campo de comando debaixo do teclado no iOS. Com o teclado aberto, a cena encolhe e os botões saem. O jogador pode recolher as duas fileiras de botões pelo botão ao lado do campo de comando; a escolha fica guardada no aparelho.
- **Missão na cena:** um "?" que abre e recolhe a linha do que fazer agora; pulsa quando há passo novo e a nota está recolhida. Um toque no texto abre o diário.
- **Textos longos:** ficha, perícias, diário de missões, quem está on-line e efeitos são **texto** no registro, como em todo MUD, mas alinhado e colorido. O servidor manda a linha em pedaços (`r`), cada um com uma classe de cor: título, rótulo, valor, apagado, vida, mana, movimento, experiência, ouro, bom, ruim, comando. Colunas são feitas com espaços, em letra de largura fixa, e cabem em 390 px. As barras de vida, mana, movimento e experiência são desenhadas com █ e ░ (`text/rich.ts`). Nas falas do jogo, o que está escrito como COMANDO vira destaque dourado e `<lacuna>` vira azul; fala de jogador nunca é realçada. O cliente escreve tudo com `textContent`.
- **Ajuda nas configurações:** `ajuda` (digitado, pelo botão ou por toque) abre a aba **Ajuda** da tela de configurações, e não escreve nada no registro. A página de ajuda é o único texto que chega como cartão (`card.ts`): lista de temas para tocar, texto do tema, e os comandos como botões que fecham a ajuda e começam a digitar. A ajuda não entra na repetição de linhas depois de uma queda.
- **Configurações em três abas:** **Botões** (a lista de botões), **Ajuda** e **Aparelho** (som, vibração e como pôr o jogo na tela inicial).
- **Som e vibração:** sons curtos feitos no próprio aparelho (WebAudio, sem arquivo de áudio) para golpe recebido, cura, sussurro, subir de nível e morte, com vibração junto onde o navegador permite (o Safari do iPhone não permite). Cada um se desliga na aba Aparelho. O som só toca depois do primeiro toque na tela, como o navegador exige.
- **Lista de personagens:** além de entrar e criar, a lista tem **Apagar personagem**: escolhe-se qual (com um só, vai direto) e escreve-se o nome dele para confirmar; nome errado ou Voltar não apagam nada. O servidor só apaga personagem da própria conta (`Store.deleteCharacter(id, conta)`), tira-o do mundo antes se ainda estiver lá, e libera o nome. No Supabase é uma marca em `deleted_at`, não a remoção da linha. Dentro do jogo, o pé das Configurações tem **Trocar de personagem**, que manda `sair`.
- **Tela inicial:** o jogo tem ícones PNG, manifesto e um service worker que não guarda nada (`sw.js`: todo pedido continua indo à rede), para ser instalado em qualquer navegador. No Chrome e no Edge (Android e computador), a aba Aparelho mostra o botão **Instalar o jogo**, que chama a pergunta do próprio navegador (`install.ts`). No iPhone, tanto no Safari quanto no Chrome, o caminho é Compartilhar → "Adicionar à Tela de Início", e a aba mostra as instruções com as palavras do navegador em uso. Instalado, abre em tela cheia, sem as barras do navegador.

- **Botões de comando:** o jogador escolhe quais aparecem (até 12, mais a fileira de direções) na tela de configurações, a engrenagem no topo. Pode usar os prontos ou escrever o próprio comando. Um botão pode mandar vários comandos em sequência, separados por ponto e vírgula (`abrir porta; norte; fechar porta`), ou um caminho escrito com as letras das direções (`n n l b s`, `3n 2l`); o caminho curto vale também no campo de digitação. São no máximo 16 comandos por toque, enviados um a um com uma pausa curta, dentro do limite de comandos por segundo do servidor. **Um caminho para no primeiro passo que não andou** (porta fechada, sem saída, sem fôlego, luta): cada passo de andar vai marcado com `step`, o servidor responde se o personagem mudou de sala, e quando não mudou o cliente desiste do resto e escreve o que ficou sem fazer. Sem isso, os passos seguintes sairiam da sala errada.

- **Botão OK e teclado:** no celular, o OK não tira o foco do campo. O toque envia o comando e o teclado continua aberto para o próximo. Quando o campo perde o foco, a tela espera um instante antes de se rearrumar, para o toque que fechou o teclado ainda acertar o botão. Um botão só digita o que o jogador poderia digitar.
- **Ajustes guardados com o personagem:** a lista de botões, botões recolhidos ou não, a nota da missão aberta ou não, som e vibração são guardados no aparelho e também no personagem (`prefs`), então valem no outro celular e depois de limpar o navegador. Ao entrar, o servidor manda o que tem guardado; se não tem nada, o cliente manda o que está no aparelho. O servidor limpa e limita o que recebe (até 12 botões, rótulo de 9 e comando de 160 caracteres) e nunca executa nada disso: só guarda e devolve.
- O código 3D é carregado à parte, depois do login. Em aparelho sem WebGL o jogo continua funcionando com texto e botões para saídas e presentes.

---

## 9. Protocolo

JSON sobre WebSocket, com versão. Uma mensagem por quadro. Todo texto é puro; o cliente escreve com `textContent` e nunca interpreta HTML.

**Cliente → servidor**

| Tipo | Campos | Uso |
|---|---|---|
| `hello` | `protocol`, `token` | Primeiro quadro. `token` é o JWT do Supabase |
| `cmd` | `text` (até 300 caracteres), `step?` | Um comando digitado ou tocado. `step` é um número que o cliente põe nos passos de um caminho, para receber a resposta `step` |
| `prefs` | `prefs` | Os ajustes de tela do personagem (botões, recolhidos, som, vibração). Só vale com o personagem já no mundo |
| `ping` | `ts` | Medir latência e manter a conexão |

**Servidor → cliente**

| Tipo | Conteúdo |
|---|---|
| `welcome` | versão do protocolo, nome do jogo e papel da conta |
| `menu` | pergunta com opções (escolha de personagem, raça, classe, atributos). Cada opção diz o comando que ela envia, e a resposta volta como `cmd` |
| `text` | linhas com classe de estilo: `{ c: 'room' \| 'desc' \| 'exits' \| 'say' \| 'system'…, s, a?, r? }`. `a` são os comandos de toque da linha (item da bolsa, item da loja, perícia). `r` são os pedaços coloridos da linha (`{ c, s }`), cujo texto somado é igual a `s`; quem só lê texto usa `s`. Uma página de ajuda vem numa linha com `card` (título, subtítulo e partes `head`, `text`, `rows`, `chips`, `note`) e vai para a tela de configurações. Vem marcado como `replay` quando é a repetição das últimas linhas depois de uma queda |
| `room` | sala atual: id, nome, área, cena, saídas (com estado das portas), claridade |
| `entities` | quem e o que está na sala: jogadores, NPCs, criaturas, objetos, corpos. Cada um com id, nome curto, miniatura, estado, os comandos de toque, a marca de missão (`quest: 'offer' \| 'step'`) e a de companheiro de grupo (`grouped`) |
| `entity` | mudança de um só: entrou, saiu (com direção), mudou de posição, de arma ou de faixa de vida |
| `vitals` | vida, mana, movimento, experiência, ouro, posição, alvo e a faixa de vida dele, efeitos ativos com os minutos que faltam |
| `skills` | o que o personagem já sabe usar: nome, comando, tipo, custo, alvo e rodadas até ficar pronta de novo. É a barra de botões do celular |
| `group` | o grupo do personagem: nome, nível, vida e mana em porcentagem de cada um, quem lidera e quem está na sala. Lista vazia quando não há grupo |
| `quests` | as missões em curso: nome, o passo atual e a contagem (`2/6`) |
| `fx` | animação: `{ fx: 'hit' \| 'miss' \| 'die' \| 'heal' \| 'level' \| 'cast', id, by? }`. `id` é quem sofre, `by` é quem causa |
| `map` | salas visitadas da área e a sala atual |
| `prefs` | os ajustes guardados com o personagem, ou `null` se ele ainda não tem nenhum |
| `step` | resposta a um `cmd` que veio com `step`: `{ n, moved }`, se o comando levou o personagem a outra sala. Sai depois do texto do mesmo comando |
| `who` | contagem de jogadores on-line |
| `pong` | resposta ao `ping` |
| `bye` | motivo do desligamento (expulso, servidor reiniciando, login em outro aparelho) |

O `cmd` é o único caminho de entrada do jogo. Botão, toque na cena e opção de menu mandam o mesmo texto que o jogador digitaria. Isso mantém o cliente simples e permite jogar por qualquer cliente de texto no futuro.

**Reconexão.** Queda de conexão não tira o personagem do mundo: ele fica "sem conexão" por 3 minutos, e a luta continua, como na família Diku. Ao voltar, o servidor reconhece a conta pelo login, devolve o personagem que ficou no mundo e reenvia sala, estado e as últimas 50 linhas. Não há token de retomada separado: a identidade é a conta. Login em outro aparelho assume a sessão e derruba a antiga.

Versão atual do protocolo: **6** (cenas novas: cenários, peças e campos de cena que o cliente antigo não sabe desenhar, mais `gloom` na sala). Existem `hello`, `cmd`, `prefs`, `ping` e, do servidor, `welcome`, `menu`, `text`, `room`, `entities`, `entity`, `vitals`, `skills`, `group`, `quests`, `fx`, `map`, `prefs`, `step`, `who`, `pong` e `bye`. Os pedaços coloridos (`r`), o `prefs` e o `step` entraram sem mudar a versão: cliente antigo ignora o que não conhece. Conversa de grupo e notícias de missão vêm no `text` com as classes `gchat` e `quest`. A linha de prompt vem no `text` com a classe `prompt`. Cliente e servidor de versões diferentes não conversam: o cliente antigo recebe o aviso para recarregar a página.

---

## 10. Dados e login (Supabase)

Tabelas no schema `public` de um projeto usado só pelo jogo (`supabase/migrations/`). A chave secreta fica só no servidor. O navegador usa o Supabase apenas para o login.

| Tabela | Colunas principais | Acesso pelo navegador (RLS) |
|---|---|---|
| `accounts` | `id` (igual a `auth.users.id`), `role` (`player`, `admin`), `created_at`, `last_seen_at`, `banned_at` | lê só a própria linha |
| `characters` | `id`, `account_id`, `name` (único, sem diferenciar maiúsculas), `race`, `class`, `level`, `data` (jsonb), `schema_version`, `updated_at`, `deleted_at` | lê só os próprios; não escreve |
| `invites` | `email`, `invited_by`, `created_at` | nenhum |
| `world_state` | `key`, `value` (jsonb): corpos de jogadores, estado das missões do mundo | nenhum |
| `admin_log` | `account_id`, `character_name`, `command`, `created_at` | nenhum |

- `characters.data` guarda atributos, vida, mana, sala, perícias, efeitos, inventário e equipamento (instâncias de itens), missões, apelidos, prompt, saldo no banco e salas visitadas. `schema_version` permite migrar personagem antigo quando o formato mudar.
- Até 3 personagens por conta. Nome com 3 a 12 letras, sem número nem espaço; nomes de NPCs ficam reservados.
- **Salvamento:** a cada tick para quem mudou, e na hora em eventos importantes (nível, morte, compra, saída). Em caso de desligamento, salva todos antes de fechar.
- **Login:** e-mail e senha (8 a 72 caracteres), pelo Supabase Auth. A sessão fica guardada no aparelho, então a senha só é pedida de novo depois de semanas.
- **Criar conta:** a página pede ao servidor do jogo (`POST /auth/signup`), nunca direto ao Supabase. O servidor confere se o e-mail pode entrar (administrador, convidado ou cadastro aberto), limita as tentativas (5 por endereço e 40 no total a cada 10 minutos) e cria o login já confirmado com a chave secreta. Nenhuma mensagem é enviada, então não há SMTP para manter. O preço: o e-mail não é conferido, e a conta é de quem a criar primeiro.
- **Convites:** só cria conta quem está na tabela `invites` (ou em `ADMIN_EMAILS`). Você convida de dentro do jogo com `convidar <e-mail>`.
- **Senha esquecida:** `redefinir <e-mail>`, do administrador, troca a senha por uma aleatória e mostra só a ele. Não há troca de senha pelo próprio jogador nesta fase.

---

## 11. Segurança

- O servidor confere o JWT do Supabase no `hello` e de novo quando ele expira.
- Limite de 8 comandos por segundo por conexão, fila de 20; acima disso, descarta e avisa. Limite de conexões por IP e por conta.
- Tamanho máximo de quadro de 4 KB (a lista de botões do jogador precisa caber). Mensagem malformada fecha a conexão.
- Texto de jogador passa por limpeza de caracteres de controle e limite de tamanho. Nunca vira HTML nem entra em consulta montada à mão.
- Comando de administrador confere o `role` no servidor a cada uso e fica registrado em `admin_log`.
- O servidor só aceita WebSocket vindo do endereço do próprio jogo.

---

## 12. Hospedagem

O jogo precisa de um processo Node ligado o tempo todo, com WebSocket e HTTPS. Para quatro amigos, 256 MB de memória bastam.

| | **A. Fly.io (São Paulo)** | **B. Railway** |
|---|---|---|
| Preço | Cerca de US$ 3,50 a 4 por mês pela máquina de 256 MB em São Paulo. Sem plano gratuito; cobra pelo uso | US$ 5 por mês no plano Hobby, que já inclui US$ 5 de uso. O jogo deve caber nisso |
| Onde roda | São Paulo, a mesma região do seu Supabase | Estados Unidos ou Europa. Não tem Brasil |
| Latência | Cerca de 20 ms | Cerca de 130 a 150 ms. Num jogo com rodada de 2 segundos, não se nota |
| Publicação | Um `Dockerfile` e um fluxo no GitHub Actions que publica a cada envio para a `main` | Liga no repositório do GitHub e publica sozinho a cada envio |
| Trabalho para você | Criar a conta, cadastrar o cartão e gerar um token, que você mesmo guarda como segredo no GitHub (`FLY_API_TOKEN`) | Criar a conta, cadastrar o cartão e autorizar o repositório |
| Risco | Configuração um pouco mais manual | Banco e servidor em continentes diferentes: cada salvamento cruza o oceano. Funciona, mas é mais lento e mais sujeito a falha |

A A foi escolhida em 19/12/2026. **Em 20/12/2026 o Rafael trocou as duas pelo EasyPanel do servidor que ele já tem**: sem conta nova e sem custo a mais. O jogo roda lá como um contêiner só, feito pelo `Dockerfile` da raiz, atrás do proxy do painel (HTTPS e WebSocket no mesmo endereço). O arquivo `fly.toml` e o fluxo de publicação no Fly.io saíram do repositório. O mundo é remontado dos arquivos a cada início, e os personagens vêm do banco.

Descartei: Render gratuito (dorme depois de 15 minutos parado e derruba o mundo), Oracle gratuito (custo zero, mas cadastro difícil e servidor para você manter) e VPS comum (mais barato por recurso, mas sem publicação automática).

Os preços são de pesquisa feita hoje em páginas de terceiros, que divergem em centavos. Confirmo na calculadora oficial antes de você cadastrar o cartão.

---

## 13. Marcos

Cada marco termina rodando de ponta a ponta, com commit, com instruções de teste no celular e com a lista do que ficou pendente.

| Marco | Entrega | Como você confere |
|---|---|---|
| **M1** ✔ | Monorepo, servidor com os laços de tempo, protocolo, login por e-mail, criação de personagem, interpretador com abreviações, 6 salas de teste, `dizer`, `gritar`, `quem`, salvamento, reconexão, publicação automática preparada | Dois celulares entram, criam personagem, andam e conversam |
| **M2** ✔ | Formato de área, validador, biblioteca de peças, cenários, miniaturas, toque na cena, minimapa, Pátio dos Aprendizes sem combate (15 salas, 13 moradores, `falar`, posições) | Percorrer a escola vendo e tocando cada sala |
| **M3** ✔ | Combate, criaturas com suas marcas, itens e equipamento, peso, luz, fome e sede, lojas, banco, estalagem, morte e corpo, simulador de combate | Lutar no espantalho da escola, comprar, morrer e buscar o corpo |
| **M4** ✔ | Raças e classes completas, perícias, magias, efeitos, guildas e prática, níveis 1 a 15, alias e prompt | Um personagem de cada classe usando as perícias dele |
| **M5** ✔ | Valdoren inteira com as Galerias do Poço, canais, 36 gestos, grupo com divisão de experiência e ouro, resgate, missões como dado, diário e marcas na cena | Dois ou mais jogadores agrupados fazendo as missões da cidade e derrubando o Rei dos Ratos |
| **M6** ✔ (publicado em 12/2026) | Bosque Velho, Brejo da Garoa, Furnas de Grukk, o chefe, golpes próprios de criatura, comandos de administrador, testes, script dos dois jogadores, simulador de equilíbrio das áreas. Publicado no EasyPanel do Rafael, com o Supabase | O critério de pronto: quatro amigos da escola até Grukk |

Testes automáticos desde o M1: interpretador (abreviação, ambiguidade, alvo numerado), fórmulas (acerto, dano, experiência, divisão de grupo), validador e, no M6, o script que conecta dois jogadores e percorre criação, escola, compra, grupo, luta, morte e missão.

---

## 14. Fora da fase 1, com a porta aberta

| Depois | O que já deixo pronto |
|---|---|
| Níveis 16 a 50 | Tabelas até o 50; o teto é um número em `tables.yaml` |
| Novas áreas | Um arquivo por área, sem mexer no motor |
| Clãs e combate entre jogadores | Sala com marca `safe`; o cálculo de dano não distingue jogador de criatura, só a permissão de atacar |
| Ofícios | Itens são instâncias com dados próprios, então item fabricado cabe no modelo |
| Casas | Recipientes e `world_state` persistente |
| Montarias e mascotes | "Seguir" e "lutar ao lado" valem para qualquer criatura, não só jogador |
| Editor de áreas no jogo | A área em memória tem a mesma forma do YAML, e a recarga é a quente |
| Dia, noite e clima | Relógio do mundo no tick e `hora`; a cena recebe a claridade pelo protocolo |
| Som | Os eventos `fx` já dizem o que aconteceu e quando |
| Eventos | Resets e criaturas criados por comando de administrador |

---

## 15. O que ainda não sei

- Resolvido em 23/12/2026: a criação de conta e a gravação no Supabase funcionam de ponta a ponta no jogo publicado (contas e personagens criados lá estão no banco).
- Cópia de segurança dos personagens: o plano gratuito do Supabase não faz nenhuma, e o jogo ainda não tem nada para isso. A pausa do projeto parado (cerca de uma semana sem uso do banco) está coberta: o servidor lê uma linha a cada 6 horas.
- Os valores de equilíbrio. A seção 5 é ponto de partida, e só o simulador e vocês jogando dizem se o ritmo está bom.
