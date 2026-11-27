// Integrações por setor. Dois tipos:
//  - "mcp": servidor MCP do projeto, gravado no .mcp.json (formato oficial do Claude Code).
//    Senhas e chaves entram como ${VARIAVEL}; nunca são escritas no arquivo.
//  - "conector": conector do Claude (claude.ai). Não grava nada no projeto: a pessoa conecta
//    uma vez na conta dela e o Hora Extra só associa o conector ao setor.
// Os agents do setor ganham acesso com `mcp__<servidor>__*` (forma documentada para subagents).
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import path from "node:path";
import { agentFile, readAgent, writeAgent } from "./hub.mjs";
import { loadBuilding, saveBuilding, slug } from "./building.mjs";

export const CATALOG = {
  glpi: {
    label: "GLPI", kind: "mcp", oficial: false,
    desc: "Chamados, ativos e base de conhecimento do GLPI. Começa em modo somente leitura.",
    setores: ["suporte", "ti", "infra", "service", "atendimento"],
    server: "glpi",
    config: {
      type: "stdio", command: "uvx", args: ["glpi-mcp-server"],
      env: {
        GLPI_URL: "${GLPI_URL}", GLPI_CLIENT_ID: "${GLPI_CLIENT_ID}", GLPI_CLIENT_SECRET: "${GLPI_CLIENT_SECRET}",
        GLPI_USERNAME: "${GLPI_USERNAME}", GLPI_PASSWORD: "${GLPI_PASSWORD}", READ_ONLY_MODE: "${GLPI_READ_ONLY:-true}",
      },
    },
    env: ["GLPI_URL", "GLPI_CLIENT_ID", "GLPI_CLIENT_SECRET", "GLPI_USERNAME", "GLPI_PASSWORD"],
    requisitos: "GLPI 11.0.6 ou mais novo, um cliente OAuth no GLPI (Configurar > Clientes OAuth, concessão Password, escopos api e user) e o uv instalado (uvx).",
    fonte: "https://github.com/mhajder/glpi-mcp",
    aviso: "Servidor da comunidade (MIT). Para liberar escrita (criar e atualizar chamados), defina GLPI_READ_ONLY=false.",
  },
  trello: {
    label: "Trello", kind: "mcp", oficial: true,
    desc: "Quadros, listas, cartões e checklists do Trello. Servidor oficial da Atlassian.",
    setores: ["suporte", "projetos", "produto", "operacoes", "marketing"],
    server: "trello",
    config: { type: "http", url: "https://mcp.trello.com/v1" },
    env: [],
    requisitos: "Na primeira vez, o Claude Code abre o login do Trello (OAuth). Para começar sem risco, escolha só Leitura na tela de permissão.",
    fonte: "https://github.com/atlassian/trello-mcp-server",
  },
  microsoft365: {
    label: "Microsoft 365 (Excel)", kind: "conector", oficial: true, server: "claude_ai_Microsoft_365",
    desc: "Excel, Outlook, Teams e OneDrive pela sua conta Microsoft.",
    setores: ["financeiro", "administrativo", "rh", "comercial", "contabil"],
  },
  googlesheets: {
    label: "Google Sheets", kind: "conector", oficial: true, server: "claude_ai_Google_Sheets",
    desc: "Planilhas do Google: ler, filtrar e atualizar.",
    setores: ["financeiro", "comercial", "operacoes", "administrativo", "marketing"],
  },
  googledrive: {
    label: "Google Drive", kind: "conector", oficial: true, server: "claude_ai_Google_Drive",
    desc: "Arquivos e pastas do Google Drive.",
    setores: ["administrativo", "rh", "juridico", "financeiro"],
  },
  atlassian: {
    label: "Jira e Confluence", kind: "conector", oficial: true, server: "claude_ai_Atlassian",
    desc: "Chamados do Jira (inclusive Service Management) e páginas do Confluence.",
    setores: ["suporte", "ti", "produto", "projetos", "engenharia"],
  },
  slack: {
    label: "Slack", kind: "conector", oficial: true, server: "claude_ai_Slack",
    desc: "Ler canais e preparar mensagens no Slack.",
    setores: ["suporte", "comercial", "marketing", "produto", "operacoes"],
  },
  hubspot: {
    label: "HubSpot", kind: "conector", oficial: true, server: "claude_ai_HubSpot",
    desc: "Contatos, empresas e negócios do CRM.",
    setores: ["comercial", "vendas", "marketing", "atendimento"],
  },
  intercom: {
    label: "Intercom", kind: "conector", oficial: true, server: "claude_ai_Intercom",
    desc: "Conversas e tickets de atendimento ao cliente.",
    setores: ["suporte", "atendimento", "sucesso"],
  },
  notion: {
    label: "Notion", kind: "conector", oficial: true, server: "claude_ai_Notion",
    desc: "Páginas e bases de dados do Notion.",
    setores: ["produto", "projetos", "rh", "administrativo", "marketing"],
  },
  asana: {
    label: "Asana", kind: "conector", oficial: true, server: "claude_ai_Asana",
    desc: "Projetos e tarefas do Asana.",
    setores: ["projetos", "operacoes", "marketing", "produto"],
  },
  monday: {
    label: "monday.com", kind: "conector", oficial: true, server: "claude_ai_monday_com",
    desc: "Quadros e itens do monday.com.",
    setores: ["projetos", "operacoes", "comercial", "marketing"],
  },
};

const CONECTOR_PASSOS = "Conecte uma vez em claude.ai > Configurações > Conectores, com a mesma conta usada no Claude Code. Depois disso ele aparece sozinho no Claude Code.";

// Catálogo para a tela, com as recomendadas para o nome do setor.
export function catalogFor(setor = "") {
  const s = slug(setor);
  return Object.entries(CATALOG).map(([id, c]) => ({
    id, label: c.label, kind: c.kind, oficial: c.oficial, desc: c.desc, env: c.env ?? [],
    requisitos: c.kind === "conector" ? CONECTOR_PASSOS : c.requisitos, fonte: c.fonte ?? null, aviso: c.aviso ?? null,
    recomendada: !!s && c.setores.some((k) => s.includes(k)),
  }));
}

const toolsPattern = (c) => `mcp__${c.server}__*`;
const mcpFile = (dir) => path.join(dir, ".mcp.json");
function readMcp(dir) {
  try { return JSON.parse(readFileSync(mcpFile(dir), "utf8")); } catch (e) {
    if (existsSync(mcpFile(dir))) throw new Error("O .mcp.json do projeto está com JSON inválido. Corrija antes de adicionar integrações.");
    return {};
  }
}
const writeMcp = (dir, cfg) => writeFileSync(mcpFile(dir), JSON.stringify(cfg, null, 2) + "\n");

// Adiciona a integração ao andar. Grava o .mcp.json se for servidor MCP (sem sobrescrever
// uma configuração que já exista) e dá acesso aos agents das salas do andar que têm lista de
// ferramentas (quem não tem lista já herda tudo).
export function addIntegration(dir, andarId, id, { agents = true } = {}) {
  const c = CATALOG[id];
  if (!c) throw new Error("Integração não encontrada no catálogo.");
  const b = loadBuilding(dir);
  const andar = b.andares.find((f) => f.id === andarId);
  if (!andar) throw new Error("Andar não encontrado.");
  let mcp = "nenhum";
  if (c.kind === "mcp") {
    const cfg = readMcp(dir);
    cfg.mcpServers ??= {};
    if (cfg.mcpServers[c.server]) mcp = "ja-existia";
    else { cfg.mcpServers[c.server] = structuredClone(c.config); writeMcp(dir, cfg); mcp = "gravado"; }
  }
  if (!andar.integracoes.includes(id)) andar.integracoes.push(id);
  saveBuilding(dir, b);
  const liberados = agents ? grantTools(dir, andar, c) : [];
  return {
    id, label: c.label, kind: c.kind, mcp, liberados, env: c.env ?? [],
    passos: c.kind === "conector" ? CONECTOR_PASSOS : c.requisitos, aviso: c.aviso ?? null,
  };
}

function grantTools(dir, andar, c) {
  const pattern = toolsPattern(c), changed = [];
  for (const name of andar.salas.flatMap((s) => s.agents)) {
    let a;
    try { if (!existsSync(agentFile(dir, name))) continue; a = readAgent(dir, name); } catch { continue; }
    if (!a || !a.tools.length || a.tools.includes(pattern)) continue;
    writeAgent(dir, { ...a, tools: [...a.tools, pattern] });
    changed.push(name);
  }
  return changed;
}

// Tira a integração do andar. Se nenhum outro andar usa e a entrada do .mcp.json é a do
// catálogo, remove também de lá. O acesso dado aos agents fica (é inofensivo sem o servidor).
export function removeIntegration(dir, andarId, id) {
  const c = CATALOG[id];
  const b = loadBuilding(dir);
  const andar = b.andares.find((f) => f.id === andarId);
  if (!andar || !c) throw new Error("Integração ou andar não encontrado.");
  andar.integracoes = andar.integracoes.filter((x) => x !== id);
  saveBuilding(dir, b);
  let mcpRemovido = false;
  if (c.kind === "mcp" && !b.andares.some((f) => f.integracoes.includes(id))) {
    const cfg = readMcp(dir);
    if (cfg.mcpServers?.[c.server] && JSON.stringify(cfg.mcpServers[c.server]) === JSON.stringify(c.config)) {
      delete cfg.mcpServers[c.server];
      writeMcp(dir, cfg);
      mcpRemovido = true;
    }
  }
  return { id, mcpRemovido };
}
