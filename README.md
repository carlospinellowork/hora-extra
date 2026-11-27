<p align="center"><img src="docs/banner.png" alt="Hora Extra: seu time de agents do Claude Code trabalhando num escritório em pixel art, em tempo real"></p>

# Hora Extra

**Seu time de agents do Claude Code fazendo hora extra num escritório em pixel art, em tempo real.**

Cada agent do seu projeto vira um funcionário com mesa própria, as skills ficam na estante, o Claude
é o braço direito e **você é o chefe**. Cada pedido seu é entregue na mesa do Claude, ele distribui
para a equipe, e você vê quem está trabalhando, em quê, e quem está na copa tomando café.

![Escritório com o time trabalhando](docs/escritorio.png)

## O que tem

- **Tempo real**: cada ação do Claude Code aparece na hora. Quem é chamado sai da copa, anda até a
  mesa, senta, digita e o monitor acende. Ao terminar, entrega o trabalho e volta para a copa.
- **Seu time de verdade**: a equipe vem dos arquivos do seu projeto (`.claude/agents`). Agents
  nativos do Claude Code, como o `Explore` e o `general-purpose`, entram pela porta como visitantes.
- **Você é o chefe**: você leva cada pedido até a mesa do Claude, passa pelas mesas para ver o
  trabalho e ganha um "!" amarelo quando o Claude precisa da sua permissão.
- **Cara de jogo**: ficha de personagem com nível e XP, registro de eventos, caixa de diálogo de RPG
  com o último acontecimento e notificações de "missão cumprida".
- **5 temas**: Madeira, Corporativo, Noturno, Café e Estação espacial. A página tem modo noite e dia.
- **Personalize**: nome do escritório, seu visual de chefe, cor e apelido de cada agent.
- **Personalidade do chefe**: Calmo, Bravo, Arrogante, Engraçado, Dramático ou Motivador. Muda as
  falas do escritório e, se você quiser, o tom do Claude na conversa. A qualidade do trabalho não muda.
- **Vários projetos**: um escritório por projeto, com seletor no topo.
- **Leve e privado**: sem dependências, só Node 20 ou mais novo. O servidor só escuta em `localhost`
  e nada sai da sua máquina.

| Noturno | Café |
|---|---|
| ![Tema Noturno](docs/tema-noturno.png) | ![Tema Café](docs/tema-cafe.png) |
| **Estação espacial** | **Corporativo** |
| ![Tema Estação espacial](docs/tema-espacial.png) | ![Tema Corporativo](docs/tema-corporativo.png) |

<p align="center"><img src="docs/celular.png" alt="Escritório no celular" width="280"></p>

## Instalar

Precisa do [Node.js](https://nodejs.org) 20 ou mais novo e do [Claude Code](https://docs.anthropic.com/en/docs/claude-code).

```bash
git clone https://github.com/carlospinellowork/hora-extra.git
cd hora-extra
npm install -g .
```

Isso instala o comando `hora-extra` e o atalho `hx`. Para conferir, rode `hx help`.

Quer ver antes de ligar algum projeto? Rode `hora-extra demo`: abre uma empresa de exemplo trabalhando sozinha.

## Ligar nos seus projetos

Em cada projeto que você quer ver no escritório:

```bash
cd ~/projetos/minha-api
hora-extra connect
```

Depois:

1. Abra o escritório: `hx` (abre o navegador em http://localhost:4747).
2. Abra o Claude Code nessa pasta e peça alguma coisa. Sessões que já estavam abertas precisam ser reiniciadas.

Pronto. Daí em diante o servidor sobe sozinho sempre que você abre o Claude Code num projeto ligado.
Ligue quantos projetos quiser e troque entre eles pelo seletor no topo da página.

Também dá para ligar pela própria página: botão **Conectar projeto**, colando o caminho da pasta.

### Onde os hooks ficam

| Comando | Onde grava | Para quem |
|---|---|---|
| `hora-extra connect` | `.claude/settings.local.json` (fora do git) | Só você |
| `hora-extra connect --shared` | `.claude/settings.json` (vai para o repositório) | Todo o time que tiver o Hora Extra instalado |
| `hora-extra connect --global` | `~/.claude/settings.json` | Todos os seus projetos |
| `hora-extra disconnect` | Remove os hooks do Hora Extra e mantém os seus | |

Antes de mexer em qualquer arquivo, o `connect` faz um backup (`.bak-hora-extra`) e preserva tudo o
que já existia.

### Montando a equipe

O escritório mostra o que o projeto já tem:

- **Agents**: arquivos em `.claude/agents/*.md` do projeto e em `~/.claude/agents/`. Cada um ganha
  uma mesa (até 12).
- **Skills**: `.claude/skills/<nome>/SKILL.md` e comandos em `.claude/commands/*.md`. Ficam na
  estante e brilham quando são usadas.

Exemplo de agent (`.claude/agents/backend.md`):

```markdown
---
name: backend
description: Cria endpoints, banco de dados e integrações.
tools: Read, Edit, Write, Bash
---

Você é o engenheiro backend do projeto...
```

O escritório atualiza sozinho quando esses arquivos mudam.

## O prédio

Cada projeto é um prédio: **cada andar é um setor** (Financeiro, Produto, Marketing) e **cada sala é
uma equipe** (Contas a Pagar, Engenharia). As janelas de cada sala acendem quando um agent de lá está
trabalhando. Clique numa sala para ver só a equipe dela no escritório. Quem não tem sala fica na
recepção, no térreo.

É só organização visual: os agents continuam sendo os arquivos normais do Claude Code. O layout fica
em `.claude/hora-extra/predio.json`, que pode ir para o git para o time inteiro ver o mesmo prédio.

- **Contratar agent**: cria `.claude/agents/<nome>.md` pela tela, a partir de um modelo (Pesquisador,
  Revisor, Redator, Analista, QA) ou do zero, já escolhendo a sala. O botão **Editar agent** fica na ficha.
- **Organizar prédio**: cria andares e salas e define quem fica onde.
- **Setores prontos**: instala um setor inteiro, com os agents e a rotina dele.
- **Montar com o Claude**: instala a skill `/montar-predio`. No Claude Code, você descreve o que a
  equipe deve fazer e o Claude propõe e cria andares, salas e agents.

### Integrações por setor

Em **Organizar prédio > Integrações**, cada setor mostra as integrações dele como cartões, com o status
ao vivo (Conectada, Falta entrar, Não conectou) e as recomendadas para o nome do setor (Suporte: GLPI,
Trello, Jira; Financeiro: Excel, Google Sheets...). Os agents das salas do setor ganham acesso
automaticamente. No prédio 3D, cada integração vira um rack aceso.

Clicar numa integração abre um passo a passo:

| Tipo | Exemplos | Como conecta |
|---|---|---|
| Com credenciais | GLPI | Formulário na própria tela. As credenciais ficam só neste computador, em `~/.hora-extra/segredos.json`; o Claude Code recebe apenas um lançador do Hora Extra (escopo local, fora do git). Começa em somente leitura. |
| Login no navegador | Trello (oficial da Atlassian) | Botão **Entrar**: abre o login do serviço. |
| Conector do Claude | Microsoft 365 (Excel), Google Sheets e Drive, Jira e Confluence, Slack, HubSpot, Intercom, Notion, Asana, monday | Botão **Entrar**: abre o login pela sua conta do Claude. |

**Testar conexão** faz um teste de verdade: além de ver se o servidor sobe, chama uma consulta só de
leitura (no GLPI, "quem sou eu") e mostra o erro em português quando algo está errado (endereço, senha,
certificado).

O setor pronto **Suporte: Atendimento N1** traz o GLPI no setor e a rotina `/triagem-de-chamados`:
lê os chamados novos, classifica prioridade e nível, procura a solução na base de conhecimento e em
chamados parecidos, e prepara as respostas. Nada é alterado no GLPI: um técnico revisa e envia.

### Exemplo: Contas a Pagar com rotina automática

```bash
hora-extra exemplo minha-pasta
```

Cria um setor Financeiro de verdade, com dados fictícios: 3 agents (leitor de documentos, conferente e
redator), a skill `/rotina-contas-a-pagar` e boletos e notas de exemplo, alguns com problemas de
propósito. A rotina lê o que chegou em `financeiro/entrada`, confere com os fornecedores, aponta
duplicadas, valores fora do padrão e vencimentos, e escreve o relatório do dia. Os scripts
`rotina-contas-a-pagar.ps1` e `.sh` rodam a rotina sem abrir o Claude Code, para você agendar.
Os detalhes estão em `financeiro/LEIA-ME.md`.

### Prédio 3D (protótipo)

Em **Prédio 3D**, no menu lateral (ou em `http://localhost:4747/3d`), o mesmo prédio aparece em 3D,
no estilo HD-2D: cenário com luz, sombra e câmera, e os personagens em pixel art. Arraste para girar,
role para aproximar e clique num andar para a câmera entrar nele. Quem está trabalhando vai até a mesa
e o monitor acende. Tem modo dia e noite. Os dados são os mesmos do escritório 2D, ao vivo.

## Painel de uso

O botão **Painel**, no canto da tela, abre um painel flutuante que você pode arrastar. Ele mostra:

- **Hoje, em todos os prédios**: pedidos, delegações, ferramentas e tokens, com o número de ontem ao lado.
- **Últimos 14 dias**: um gráfico de pedidos, delegações, ferramentas ou tokens, que também pode ser visto em tabela.
- **Prédios**: andares, salas e agents de cada projeto, o uso de hoje e quem está trabalhando agora. Clique num prédio para abrir.
- **Quem mais trabalhou hoje**: os agents com mais tarefas, e quantos tokens cada um usou.

### Limites por prédio

Em **Organizar prédio > Limites** você define, para cada prédio:

- **Tokens por dia** e **tokens por mês**: o painel avisa a partir de 80% e fica vermelho ao passar.
  Se você ligar **Barrar pedidos novos**, o Claude Code recusa os próximos pedidos nesse projeto com
  um aviso até o dia (ou o mês) virar.
- **Máximo de agents**: o hub não contrata nem instala setor além desse número.

Os limites contam entrada + saída; leitura de cache não entra.

Os tokens vêm dos números de uso que o Claude Code grava no transcript da sessão. O Hora Extra lê só
esses números, nunca o texto das conversas. Tudo fica em `~/.hora-extra/uso.json`, só na sua máquina.

## Atualizar

Depois de um `git pull`, não precisa fazer nada: na próxima sessão do Claude Code (ou ao rodar `hx`),
o Hora Extra percebe que o código mudou e reinicia o servidor sozinho. Só a primeira atualização para
esta versão precisa de um reinício manual, porque a versão antiga não sabe se reiniciar.

## Teste da ideia (validação)

O Hora Extra conta, só na sua máquina, o que você faz com ele: quantas vezes abriu a tela, agents
criados pela tela ou fora dela, reorganizações do prédio, setores instalados, usos do `/montar-predio`
e quais telas usou. Para mandar a quem conduz o teste:

```bash
hora-extra validacao      # últimos 14 dias; ou: hora-extra validacao 30
```

O resumo não tem nomes de projetos, de agents nem conteúdo de conversas.

## Personalizar

Clique em **Personalizar** no topo:

| Aba | O que muda |
|---|---|
| Escritório | Nome que aparece na placa |
| Tema | Madeira, Corporativo, Noturno, Café ou Estação espacial, com prévia |
| Personalidade | O jeito do chefe e da equipe. Marque "o Claude entra no clima" para o Claude falar no personagem |
| Chefe | Seu nome, roupa, cabelo e pele |
| Equipe | Cor e apelido de cada agent |

As escolhas valem por projeto e ficam em `~/.hora-extra/config.json`.

Sobre a personalidade no Claude: ele fala no personagem **só no papo**. Código, commits, PRs, arquivos
e documentação continuam sérios, e a qualidade do trabalho não muda. Se você estiver com pressa,
frustrado ou pedir seriedade, ele larga o personagem.

## Comandos

| Comando | O que faz |
|---|---|
| `hora-extra` ou `hx` | Abre o escritório (sobe o servidor se precisar) |
| `hora-extra connect [pasta]` | Liga um projeto (padrão: pasta atual) |
| `hora-extra disconnect [pasta]` | Desliga um projeto |
| `hora-extra demo` | Empresa de exemplo trabalhando sozinha |
| `hora-extra exemplo [pasta]` | Cria um setor Financeiro (contas a pagar) de verdade para testar |
| `hora-extra status` | Mostra se está no ar e os projetos ligados |
| `hora-extra validacao [dias]` | Resumo do seu uso para mandar a quem conduz o teste da ideia |
| `hora-extra help` | Ajuda |

Opções: `--port <n>` (padrão 4747), `--no-open` (não abre o navegador).
Para desligar os hooks sem desconectar: `HORA_EXTRA=off`.
Para fixar a aparência da página num link: `http://localhost:4747/?pele=noite` ou `?pele=dia`.

## Como funciona

```
Claude Code ── hooks (em segundo plano) ──> ~/.hora-extra/hook.mjs ── POST localhost ──> servidor
                                                                                       │
navegador <────────────────────────── tempo real (SSE) ───────────────────────────────┘
```

- O `connect` copia o hook para `~/.hora-extra/` e registra 10 eventos do Claude Code:
  `SessionStart`, `UserPromptSubmit`, `PreToolUse`, `PostToolUse`, `PostToolUseFailure`,
  `SubagentStart`, `SubagentStop`, `Notification`, `Stop` e `SessionEnd`.
- Os hooks rodam em segundo plano e nunca atrasam nem bloqueiam o Claude. Sem servidor no ar, o evento é descartado.
- O hook manda **só um resumo** de cada ação: nome da ferramenta, caminho do arquivo e descrição do
  comando. Nunca o conteúdo dos arquivos nem a saída dos comandos.
- A personalidade usa um segundo hook, em `UserPromptSubmit`, que só age se você ligar
  "o Claude entra no clima" naquele projeto.

## Problemas comuns

- **O time não aparece**: a sessão do Claude Code precisa ter sido aberta depois do `connect`. Reinicie a sessão.
- **Página fora do ar**: rode `hx`. Para ver o estado, `hora-extra status`.
- **Porta ocupada**: `hx --port 4848`.
- **Agent preso trabalhando**: o escritório encerra sozinho quem fica 10 minutos sem nenhum sinal.

## Desenvolvimento

```bash
npm test          # testes (node --test)
npm run demo      # demonstração
```

| Arquivo | Conteúdo |
|---|---|
| `bin/hora-extra.mjs` | Linha de comando (`hora-extra` e `hx`) |
| `src/server.mjs` | Servidor HTTP e SSE, um escritório por projeto |
| `src/office.mjs` | Estado do escritório: quem trabalha, em quê, registro |
| `src/connect.mjs` | Liga e desliga projetos nos hooks do Claude Code |
| `src/hook.mjs`, `src/persona-hook.mjs` | Hooks copiados para `~/.hora-extra` |
| `public/app.js` | Mapa, personagens, movimentação e interface |
| `public/themes.js` | Temas. Para criar um, copie um existente e troque as cores |
| `public/lines.js` | Falas de cada personalidade |
| `public/logo.js` | Logo em pixel art (gere os SVGs com `npm run brand`) |

Toda a arte é desenhada por código, em pixel art original. Até a logo. Contribuições são bem-vindas, principalmente temas novos e falas novas.

## Licença

[MIT](LICENSE)
