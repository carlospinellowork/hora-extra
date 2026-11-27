// Integrações por setor. Três formas de ligar, todas guiadas pela tela:
//  - "credenciais" (GLPI): a pessoa preenche um formulário; os valores ficam em
//    ~/.hora-extra/segredos.json e o Claude Code recebe só o lançador do Hora Extra,
//    registrado no escopo local (privado neste projeto, fora do git).
//  - "login" (Trello): servidor remoto oficial com OAuth; o Hora Extra registra no escopo
//    local e abre o login no navegador.
//  - "conector" (Excel/Microsoft 365, Slack...): conector do Claude; só abre o login dele.
// Os agents do setor ganham acesso com `mcp__<servidor>__*` (forma documentada para subagents).
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import path from "node:path";
import { agentFile, readAgent, writeAgent } from "./hub.mjs";
import { loadBuilding, saveBuilding, slug } from "./building.mjs";
import * as cli from "./mcpcli.mjs";

const conector = (label, server, cliName, desc, setores) => ({ label, kind: "conector", oficial: true, server, cli: cliName, desc, setores });

export const CATALOG = {
  glpi: {
    label: "GLPI", kind: "credenciais", oficial: false, server: "glpi", cli: "glpi",
    desc: "Chamados, ativos e base de conhecimento do GLPI.",
    setores: ["suporte", "ti", "infra", "service", "atendimento"],
    launch: { command: "uvx", args: ["glpi-mcp-server"] },
    form: [
      { key: "GLPI_URL", label: "Endereço do GLPI", type: "url", placeholder: "https://glpi.suaempresa.com.br", required: true },
      { key: "GLPI_CLIENT_ID", label: "Client ID", placeholder: "do cliente OAuth criado no GLPI", required: true },
      { key: "GLPI_CLIENT_SECRET", label: "Client secret", type: "password", required: true },
      { key: "GLPI_USERNAME", label: "Usuário", placeholder: "de preferência um usuário só de leitura", required: true },
      { key: "GLPI_PASSWORD", label: "Senha", type: "password", required: true },
    ],
    toggle: { key: "READ_ONLY_MODE", label: "Somente leitura (recomendado)", hint: "Os agents leem chamados, mas não criam nem alteram nada.", default: true },
    passos: ["No GLPI, abra Configurar > Clientes OAuth e crie um cliente.", "Marque a concessão Password e os escopos api e user.", "Copie o Client ID e o Client secret para cá."],
    requisitos: [{ label: "uv instalado (roda o servidor do GLPI)", cmd: ["uvx", "--version"], fix: "Instale o uv. No Windows: winget install --id=astral-sh.uv -e. No Mac/Linux: veja docs.astral.sh/uv. Depois clique em Verificar de novo." }],
    probe: "glpi_whoami",
    nota: "Precisa do GLPI 11.0.6 ou mais novo. Servidor da comunidade (licença MIT).",
    fonte: "https://github.com/mhajder/glpi-mcp",
  },
  trello: {
    label: "Trello", kind: "login", oficial: true, server: "trello", cli: "trello",
    desc: "Quadros, listas, cartões e checklists. Servidor oficial da Atlassian.",
    setores: ["suporte", "projetos", "produto", "operacoes", "marketing"],
    config: { type: "http", url: "https://mcp.trello.com/v1" },
    passos: ["Clique em Entrar no Trello: o navegador abre a tela de permissão.", "Para começar sem risco, escolha só Leitura.", "Volte aqui e clique em Testar conexão."],
    fonte: "https://github.com/atlassian/trello-mcp-server",
  },
  microsoft365: conector("Microsoft 365 (Excel)", "claude_ai_Microsoft_365", "claude.ai Microsoft 365", "Excel, Outlook, Teams e OneDrive pela sua conta Microsoft.", ["financeiro", "administrativo", "rh", "comercial", "contabil"]),
  googlesheets: conector("Google Sheets", "claude_ai_Google_Sheets", "claude.ai Google Sheets", "Planilhas do Google: ler, filtrar e atualizar.", ["financeiro", "comercial", "operacoes", "administrativo", "marketing"]),
  googledrive: conector("Google Drive", "claude_ai_Google_Drive", "claude.ai Google Drive", "Arquivos e pastas do Google Drive.", ["administrativo", "rh", "juridico", "financeiro"]),
  atlassian: conector("Jira e Confluence", "claude_ai_Atlassian", "claude.ai Atlassian", "Chamados do Jira (inclusive Service Management) e páginas do Confluence.", ["suporte", "ti", "produto", "projetos", "engenharia"]),
  slack: conector("Slack", "claude_ai_Slack", "claude.ai Slack", "Ler canais e preparar mensagens no Slack.", ["suporte", "comercial", "marketing", "produto", "operacoes"]),
  hubspot: conector("HubSpot", "claude_ai_HubSpot", "claude.ai HubSpot", "Contatos, empresas e negócios do CRM.", ["comercial", "vendas", "marketing", "atendimento"]),
  intercom: conector("Intercom", "claude_ai_Intercom", "claude.ai Intercom", "Conversas e tickets de atendimento ao cliente.", ["suporte", "atendimento", "sucesso"]),
  notion: conector("Notion", "claude_ai_Notion", "claude.ai Notion", "Páginas e bases de dados do Notion.", ["produto", "projetos", "rh", "administrativo", "marketing"]),
  asana: conector("Asana", "claude_ai_Asana", "claude.ai Asana", "Projetos e tarefas do Asana.", ["projetos", "operacoes", "marketing", "produto"]),
  monday: conector("monday.com", "claude_ai_monday_com", "claude.ai monday.com", "Quadros e itens do monday.com.", ["projetos", "operacoes", "comercial", "marketing"]),
};

const CONECTOR_PASSOS = ["Clique em Entrar: o navegador abre o login do serviço pela sua conta do Claude.", "Autorize o acesso.", "Volte aqui e clique em Testar conexão."];
const toolsPattern = (c) => `mcp__${c.server}__*`;

// Catálogo para a tela, com as recomendadas para o nome do setor. Sem segredos.
export function catalogFor(setor = "") {
  const words = slug(setor).split("-").filter(Boolean);
  return Object.entries(CATALOG).map(([id, c]) => ({
    id, label: c.label, kind: c.kind, oficial: c.oficial, desc: c.desc, tools: toolsPattern(c),
    form: c.form ?? [], toggle: c.toggle ?? null, passos: c.passos ?? CONECTOR_PASSOS, nota: c.nota ?? null, fonte: c.fonte ?? null,
    recomendada: words.some((w) => c.setores.some((k) => w === k || (k.length > 3 && w.startsWith(k)))),
  }));
}

// ---------- associação ao setor ----------
export function addIntegration(dir, andarId, id, { agents = true } = {}) {
  const c = CATALOG[id];
  if (!c) throw new Error("Integração não encontrada no catálogo.");
  const b = loadBuilding(dir);
  const andar = b.andares.find((f) => f.id === andarId);
  if (!andar) throw new Error("Andar não encontrado.");
  if (!andar.integracoes.includes(id)) andar.integracoes.push(id);
  saveBuilding(dir, b);
  const liberados = agents ? grantTools(dir, andar, c) : [];
  return { id, label: c.label, kind: c.kind, liberados };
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

// Tira do setor. Se nenhum outro setor usa, desfaz a configuração local e apaga as
// credenciais. Entradas antigas do .mcp.json iguais às do catálogo também saem.
export async function removeIntegration(dir, andarId, id) {
  const c = CATALOG[id];
  const b = loadBuilding(dir);
  const andar = b.andares.find((f) => f.id === andarId);
  if (!andar || !c) throw new Error("Integração ou andar não encontrado.");
  andar.integracoes = andar.integracoes.filter((x) => x !== id);
  saveBuilding(dir, b);
  let desconfigurada = false;
  if (c.kind !== "conector" && !b.andares.some((f) => f.integracoes.includes(id))) {
    if (cli.getLaunch(dir, id) || c.kind === "login") { await cli.removeLocal(dir, c.server); cli.dropLaunch(dir, id); desconfigurada = true; }
    removeLegacyMcpJson(dir, c);
  }
  return { id, desconfigurada };
}
function removeLegacyMcpJson(dir, c) {
  const file = path.join(dir, ".mcp.json");
  let cfg;
  try { cfg = JSON.parse(readFileSync(file, "utf8")); } catch { return; }
  const cur = cfg.mcpServers?.[c.server];
  const legacy = cur && ((c.kind === "login" && cur.url === c.config.url) || (c.kind === "credenciais" && cur.command === "uvx" && JSON.stringify(cur.args) === JSON.stringify(c.launch.args)));
  if (legacy) { delete cfg.mcpServers[c.server]; writeFileSync(file, JSON.stringify(cfg, null, 2) + "\n"); }
}

// ---------- configurar, testar e entrar ----------
export async function checkRequirements(id) {
  const c = CATALOG[id];
  const out = [];
  for (const r of c?.requisitos ?? []) {
    const res = await cli.run(r.cmd[0], r.cmd.slice(1), { timeout: 15_000 });
    out.push({ label: r.label, ok: res.ok, fix: res.ok ? null : r.fix });
  }
  return out;
}

export async function configureIntegration(dir, id, values = {}) {
  const c = CATALOG[id];
  if (!c || c.kind === "conector") throw new Error("Essa integração não precisa de configuração: é só entrar com a sua conta.");
  // Entrada antiga no .mcp.json (versão anterior do Hora Extra) deixaria o servidor
  // "aguardando aprovação": a configuração local substitui.
  removeLegacyMcpJson(dir, c);
  if (c.kind === "login") {
    await cli.addLocal(dir, c.server, c.config);
    return { ok: true };
  }
  const env = {};
  const prev = cli.getLaunch(dir, id)?.env ?? {};
  for (const f of c.form) {
    const v = String(values[f.key] ?? "").trim();
    // senha em branco numa reconfiguração mantém a que já estava salva
    if (f.required && !v && !(f.type === "password" && prev[f.key])) throw new Error(`Preencha: ${f.label}.`);
    if (f.type === "url" && v && !/^https?:\/\/[^\s]+$/i.test(v)) throw new Error(`${f.label}: use um endereço completo, começando com https://`);
    if (v) env[f.key] = v.slice(0, 2000);
  }
  for (const f of c.form) if (!env[f.key] && f.type === "password" && prev[f.key]) env[f.key] = prev[f.key];
  for (const f of c.form) if (f.required && !env[f.key]) throw new Error(`Preencha: ${f.label}.`);
  if (c.toggle) env[c.toggle.key] = values[c.toggle.key] === false ? "false" : "true";
  cli.saveLaunch(dir, id, { command: c.launch.command, args: c.launch.args, env });
  await cli.addLocal(dir, c.server, cli.launcherConfig(dir, id));
  return { ok: true };
}

export async function integrationStatus(dir, id) {
  const c = CATALOG[id];
  if (!c) throw new Error("Integração não encontrada.");
  const requisitos = await checkRequirements(id);
  const saved = cli.getLaunch(dir, id);
  let st = await cli.status(dir, c.cli);
  // "Conectada" do Claude Code só diz que o servidor subiu: com credenciais, testa de verdade.
  if ((st.estado === "conectado" || st.estado === "falhou") && c.probe && saved) {
    const p = await cli.probeTool(dir, id, c.probe);
    st = p.ok ? { ...st, detalhe: `Conectada. O ${c.label} respondeu: ${p.detalhe || "ok"}` } : { ...st, estado: "falhou", detalhe: friendlyError(c.label, p.detalhe) };
  }
  // valores já salvos para preencher o formulário (senhas nunca voltam para a tela)
  const valores = {};
  for (const f of c.form ?? []) if (saved?.env?.[f.key] && f.type !== "password") valores[f.key] = saved.env[f.key];
  const senhasSalvas = (c.form ?? []).filter((f) => f.type === "password" && saved?.env?.[f.key]).map((f) => f.key);
  if (c.toggle) valores[c.toggle.key] = saved ? saved.env?.[c.toggle.key] !== "false" : c.toggle.default;
  return { id, ...st, requisitos, valores, senhasSalvas };
}

// Erros comuns em português, com o original no fim para quem quiser detalhes.
export function friendlyError(label, raw = "") {
  const map = [
    [/getaddrinfo|ENOTFOUND|Name or service not known|nodename nor servname/i, `Não encontrei o endereço do ${label}. Confira a URL.`],
    [/401|invalid_grant|invalid_client|unauthori[sz]ed|forbidden|403/i, `O ${label} recusou o acesso. Confira Client ID, secret, usuário e senha.`],
    [/SSL|certificate|CERT_/i, `Problema com o certificado HTTPS do ${label}. Se for um certificado interno, fale com a TI.`],
    [/timed? ?out|ETIMEDOUT|demorou demais/i, `O ${label} não respondeu a tempo. Confira se ele está acessível desta rede.`],
    [/ECONNREFUSED|connection refused/i, `O ${label} recusou a conexão. Confira o endereço e a porta.`],
    [/404|not found/i, `O endereço respondeu, mas não parece ser a API do ${label} (versão 11.0.6 ou mais nova).`],
  ];
  const hit = map.find(([re]) => re.test(raw));
  return hit ? `${hit[1]} (${raw.slice(0, 140)})` : `O servidor subiu, mas o ${label} recusou: ${raw}`;
}

export function loginIntegration(dir, id) {
  const c = CATALOG[id];
  if (!c || c.kind === "credenciais") throw new Error("Essa integração usa usuário e senha, não login pelo navegador.");
  cli.login(dir, c.cli);
  return { ok: true };
}
