# Aurinor

MUD ilustrado: RPG de texto on-line, na tradição Diku/Merc/SMAUG, com um diorama 3D de cada sala acima do texto. Mundo original, em português do Brasil, feito para jogar no celular com os amigos.

O plano completo da fase 1 está em [`docs/DESIGN.md`](docs/DESIGN.md).

## Em que ponto está

**M1 entregue:** servidor com os laços de tempo, protocolo, login, criação de personagem (4 raças, 4 classes, 5 atributos), interpretador de comandos em português com abreviações e apelidos, 6 salas de teste em Valdoren, conversa entre jogadores, salvamento e reconexão.

Ainda sem diorama 3D (M2), combate, itens e lojas (M3), perícias e magias (M4), cidade completa, grupo e missões (M5), áreas de caça e chefe (M6).

## Rodar no computador

Precisa do Node 22 ou mais novo.

```bash
npm install
```

```bash
npm run dev
```

Abra `http://localhost:5173`. Sem arquivo `.env` o servidor sobe em **modo de desenvolvimento**: qualquer e-mail entra, sem senha e sem mensagem de confirmação, e os personagens ficam em `.data/dev-store.json`. Esse modo se recusa a ligar em produção.

Para virar administrador no modo de desenvolvimento, crie um `.env` a partir do `.env.example` e ponha o seu e-mail em `ADMIN_EMAILS`.

## Testar no celular (mesma rede Wi-Fi)

1. Com `npm run dev` rodando, veja no terminal a linha `Network: http://192.168.x.x:5173/`.
2. No celular, ligado ao mesmo Wi-Fi, abra esse endereço no navegador.
3. Entre com um e-mail qualquer e crie o personagem. Num segundo celular, use outro e-mail.

Se a página não abrir, o firewall do computador está barrando as portas 5173 e 8080.

Para testar de fora de casa, o jogo precisa estar publicado (seção abaixo).

## Conferências

| Comando | O que faz |
|---|---|
| `npm run check` | Tipos, validador de áreas e testes automáticos |
| `npm run validate` | Só o validador: saída para sala que não existe, sala sem cena, sala inalcançável, ajuda duplicada |
| `npm test` | Testes do interpretador, da criação de personagem, dos dados e do jogo |
| `npm run sim` | Sobe um servidor de verdade e conecta dois jogadores: criam personagem, andam, conversam, caem, voltam e saem |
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

**Área nova** é um arquivo novo em `data/areas/`, sem mexer no motor. Rode `npm run validate` depois de editar.

## Publicar

Produção usa o Supabase para o login e o banco, e o Fly.io para o servidor. Nada disso está criado ainda.

### Supabase

1. Criar um projeto só do jogo, na região `sa-east-1`.
2. Aplicar `supabase/migrations/20261219000000_init.sql`.
3. Em Authentication → Emails, configurar o SMTP próprio. O envio embutido só entrega para membros da organização.
4. No modelo de e-mail "Magic Link", incluir o código além do link: `{{ .Token }}`.
5. Em Authentication → URL Configuration, pôr o endereço do jogo em Site URL.

### Fly.io

1. Criar a conta e o aplicativo (`fly apps create aurinor`; se o nome estiver ocupado, trocar também em `fly.toml`).
2. Guardar os segredos no Fly, nunca no repositório:

```bash
fly secrets set SUPABASE_URL=... SUPABASE_PUBLISHABLE_KEY=... SUPABASE_SECRET_KEY=... ADMIN_EMAILS=...
```

3. Gerar um token de publicação (`fly tokens create deploy`) e salvá-lo no GitHub em Settings → Secrets → Actions, com o nome `FLY_API_TOKEN`.

A partir daí, cada envio para a `main` que passa nas conferências é publicado sozinho. Enquanto o segredo não existir, o fluxo de publicação termina sem fazer nada.

O servidor é uma máquina só, de propósito: o mundo vive na memória dela. Ela dorme quando não há ninguém conectado e acorda na primeira visita.

## Segredos

Ficam em `.env` (local) e nos segredos do Fly e do GitHub (produção). O `.env` está no `.gitignore`. A chave secreta do Supabase só existe no servidor; a página recebe apenas a chave publicável.
