import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { spawnSync } from "node:child_process";
import path from "node:path";

process.env.HORA_EXTRA_USER_CLAUDE = mkdtempSync(path.join(tmpdir(), "hx-int-user-"));
process.env.HORA_EXTRA_HOME = mkdtempSync(path.join(tmpdir(), "hx-int-home-"));
const { addIntegration, removeIntegration, catalogFor, configureIntegration, friendlyError, CATALOG } = await import("../src/integrations.mjs");
const cli = await import("../src/mcpcli.mjs");
const { saveBuilding, loadBuilding } = await import("../src/building.mjs");
const { writeAgent, readAgent } = await import("../src/hub.mjs");
const { installBlueprint } = await import("../src/blueprints.mjs");

function project() {
  const dir = mkdtempSync(path.join(tmpdir(), "hx-int-"));
  writeAgent(dir, { name: "triador", description: "Tria chamados", tools: ["Read", "Grep"] }, { create: true });
  writeAgent(dir, { name: "livre", description: "Herda tudo", tools: [] }, { create: true });
  saveBuilding(dir, { andares: [{ nome: "Suporte", salas: [{ nome: "N1", agents: ["triador", "livre"] }] }] });
  return dir;
}

test("recomenda integrações pelo nome do setor e não expõe segredos no catálogo", () => {
  const sup = catalogFor("Suporte N1").filter((c) => c.recomendada).map((c) => c.id);
  assert.ok(sup.includes("glpi") && sup.includes("trello"));
  const fin = catalogFor("Financeiro").filter((c) => c.recomendada).map((c) => c.id);
  assert.ok(fin.includes("microsoft365") && !fin.includes("glpi"));
  const mkt = catalogFor("Marketing").filter((c) => c.recomendada).map((c) => c.id);
  assert.ok(!mkt.includes("glpi"), "\"ti\" dentro de \"marketing\" não conta");
  assert.ok(catalogFor("TI e Infra").find((c) => c.id === "glpi").recomendada);
  const glpi = catalogFor("").find((c) => c.id === "glpi");
  assert.equal(glpi.tools, "mcp__glpi__*");
  assert.ok(glpi.form.some((f) => f.type === "password"));
  assert.equal(glpi.launch, undefined, "o comando do servidor fica só no servidor");
});

test("adicionar ao setor associa e libera os agents, sem gravar nada no projeto", () => {
  const dir = project();
  const r = addIntegration(dir, "suporte", "glpi");
  assert.deepEqual(r.liberados, ["triador"], "quem não tem lista de ferramentas já herda tudo");
  assert.deepEqual(readAgent(dir, "triador").tools, ["Read", "Grep", "mcp__glpi__*"]);
  assert.deepEqual(loadBuilding(dir).andares[0].integracoes, ["glpi"]);
  assert.ok(!existsSync(path.join(dir, ".mcp.json")));
  addIntegration(dir, "suporte", "glpi");
  assert.deepEqual(readAgent(dir, "triador").tools, ["Read", "Grep", "mcp__glpi__*"], "não duplica");
});

test("configurar GLPI valida o formulário antes de tocar no Claude Code", async () => {
  const dir = project();
  await assert.rejects(configureIntegration(dir, "glpi", { GLPI_URL: "https://glpi.x" }), /Preencha: Client ID/);
  await assert.rejects(configureIntegration(dir, "glpi", { GLPI_URL: "glpi.x", GLPI_CLIENT_ID: "a", GLPI_CLIENT_SECRET: "b", GLPI_USERNAME: "c", GLPI_PASSWORD: "d" }), /https:\/\//);
  await assert.rejects(configureIntegration(dir, "slack", {}), /não precisa de configuração/);
  assert.equal(cli.getLaunch(dir, "glpi"), null, "nada salvo quando a validação falha");
});

test("credenciais ficam no arquivo privado e o Claude Code só recebe o lançador", () => {
  const dir = project();
  cli.saveLaunch(dir, "glpi", { command: "uvx", args: ["glpi-mcp-server"], env: { GLPI_PASSWORD: "segredo" } });
  const cfg = cli.launcherConfig(dir, "glpi");
  assert.equal(cfg.type, "stdio");
  assert.deepEqual(cfg.args.slice(1), [dir, "glpi"]);
  assert.equal(cfg.env.HORA_EXTRA_HOME, process.env.HORA_EXTRA_HOME);
  assert.doesNotMatch(JSON.stringify(cfg), /segredo/);
  assert.match(readFileSync(path.join(process.env.HORA_EXTRA_HOME, "segredos.json"), "utf8"), /segredo/);
  cli.dropLaunch(dir, "glpi");
  assert.equal(cli.getLaunch(dir, "glpi"), null);
});

test("o lançador entrega as credenciais ao servidor de verdade", () => {
  const dir = project();
  const out = path.join(dir, "env.txt");
  cli.saveLaunch(dir, "teste", { command: process.execPath, args: ["-e", `require("fs").writeFileSync(${JSON.stringify(out)}, process.env.MINHA_SENHA)`], env: { MINHA_SENHA: "abc123" } });
  const r = spawnSync(process.execPath, [path.resolve("src/mcp-launcher.mjs"), dir, "teste"], { env: process.env, encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr);
  assert.equal(readFileSync(out, "utf8"), "abc123");
  const missing = spawnSync(process.execPath, [path.resolve("src/mcp-launcher.mjs"), dir, "nao-existe"], { env: process.env, encoding: "utf8" });
  assert.equal(missing.status, 1);
  assert.match(missing.stderr, /não está configurada/);
});

test("status do Claude Code vira um estado simples", () => {
  const cases = [
    ["glpi:\n  Scope: Local config\n  Status: ✔ Connected", "conectado"],
    ["claude.ai Slack:\n  Scope: claude.ai config\n  Status: ! Needs authentication", "precisa-login"],
    ["x:\n  Status: ✘ Failed to connect", "falhou"],
    ["x:\n  Status: ⏸ Pending approval (run `claude` to approve)", "pendente"],
    ["No MCP server named \"glpi\". Configured servers: ...", "nao-configurado"],
  ];
  for (const [out, estado] of cases) assert.equal(cli.parseStatus(out).estado, estado, out);
});

test("setor pronto de Suporte: agents com acesso ao GLPI e andar com a integração", () => {
  const dir = mkdtempSync(path.join(tmpdir(), "hx-int-sup-"));
  mkdirSync(path.join(dir, ".claude"), { recursive: true });
  const r = installBlueprint(dir, "suporte");
  assert.ok(r.written.includes(".claude/skills/triagem-de-chamados/SKILL.md"));
  const andar = loadBuilding(dir).andares[0];
  assert.equal(andar.nome, "Suporte");
  assert.deepEqual(andar.integracoes, ["glpi"]);
  assert.ok(readAgent(dir, "triador-de-chamados").tools.includes("mcp__glpi__*"));
  assert.ok(!existsSync(path.join(dir, ".mcp.json")), "nada de configuração com variáveis soltas no projeto");
});

test("remover do setor apaga .mcp.json antigo que o Hora Extra tinha gravado", async () => {
  const dir = project();
  writeFileSync(path.join(dir, ".mcp.json"), JSON.stringify({ mcpServers: { trello: { type: "http", url: CATALOG.trello.config.url }, outro: { command: "x" } } }));
  addIntegration(dir, "suporte", "slack");
  await removeIntegration(dir, "suporte", "slack");
  assert.ok(JSON.parse(readFileSync(path.join(dir, ".mcp.json"), "utf8")).mcpServers.trello, "conector não mexe no .mcp.json");
});

test("erros do teste de conexão viram mensagens claras", () => {
  assert.match(friendlyError("GLPI", "ConnectError: [Errno 11001] getaddrinfo failed"), /^Não encontrei o endereço do GLPI/);
  assert.match(friendlyError("GLPI", "HTTP 401 invalid_grant"), /recusou o acesso/);
  assert.match(friendlyError("GLPI", "coisa estranha"), /recusou: coisa estranha/);
});
