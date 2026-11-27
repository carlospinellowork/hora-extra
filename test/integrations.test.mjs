import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

process.env.HORA_EXTRA_USER_CLAUDE = mkdtempSync(path.join(tmpdir(), "hx-int-user-"));
const { addIntegration, removeIntegration, catalogFor, CATALOG } = await import("../src/integrations.mjs");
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
const mcp = (dir) => JSON.parse(readFileSync(path.join(dir, ".mcp.json"), "utf8"));

test("recomenda integrações pelo nome do setor", () => {
  const sup = catalogFor("Suporte N1").filter((c) => c.recomendada).map((c) => c.id);
  assert.ok(sup.includes("glpi") && sup.includes("trello"));
  const fin = catalogFor("Financeiro").filter((c) => c.recomendada).map((c) => c.id);
  assert.ok(fin.includes("microsoft365") && !fin.includes("glpi"));
});

test("GLPI: grava o .mcp.json só com variáveis, em modo leitura, e libera os agents do setor", () => {
  const dir = project();
  const r = addIntegration(dir, "suporte", "glpi");
  assert.equal(r.mcp, "gravado");
  const s = mcp(dir).mcpServers.glpi;
  assert.equal(s.command, "uvx");
  assert.equal(s.env.READ_ONLY_MODE, "${GLPI_READ_ONLY:-true}");
  for (const v of Object.values(s.env)) assert.match(v, /^\$\{[A-Z_]+(:-true)?\}$/, "nenhum valor real de senha no arquivo");
  assert.deepEqual(r.liberados, ["triador"], "quem não tem lista de ferramentas já herda tudo");
  assert.deepEqual(readAgent(dir, "triador").tools, ["Read", "Grep", "mcp__glpi__*"]);
  assert.deepEqual(loadBuilding(dir).andares[0].integracoes, ["glpi"]);
  // de novo: não duplica nada
  addIntegration(dir, "suporte", "glpi");
  assert.deepEqual(readAgent(dir, "triador").tools, ["Read", "Grep", "mcp__glpi__*"]);
});

test("não sobrescreve servidor que o projeto já tinha no .mcp.json", () => {
  const dir = project();
  writeFileSync(path.join(dir, ".mcp.json"), JSON.stringify({ mcpServers: { trello: { type: "http", url: "https://meu-proxy/trello" }, outro: { command: "x" } } }));
  const r = addIntegration(dir, "suporte", "trello");
  assert.equal(r.mcp, "ja-existia");
  assert.equal(mcp(dir).mcpServers.trello.url, "https://meu-proxy/trello");
  assert.equal(mcp(dir).mcpServers.outro.command, "x");
  // e ao remover, não apaga o que não foi o Hora Extra que escreveu
  removeIntegration(dir, "suporte", "trello");
  assert.ok(mcp(dir).mcpServers.trello);
});

test("conector do Claude não grava nada no projeto; remover MCP do catálogo limpa o .mcp.json", () => {
  const dir = project();
  const r = addIntegration(dir, "suporte", "slack");
  assert.equal(r.mcp, "nenhum");
  assert.ok(!existsSync(path.join(dir, ".mcp.json")));
  assert.deepEqual(readAgent(dir, "triador").tools, ["Read", "Grep", `mcp__${CATALOG.slack.server}__*`]);
  addIntegration(dir, "suporte", "trello");
  const rm = removeIntegration(dir, "suporte", "trello");
  assert.equal(rm.mcpRemovido, true);
  assert.equal(mcp(dir).mcpServers.trello, undefined);
  assert.deepEqual(loadBuilding(dir).andares[0].integracoes, ["slack"]);
});

test("setor pronto de Suporte: agents, rotina, andar com GLPI e .mcp.json", () => {
  const dir = mkdtempSync(path.join(tmpdir(), "hx-int-sup-"));
  mkdirSync(path.join(dir, ".claude"), { recursive: true });
  const r = installBlueprint(dir, "suporte");
  assert.ok(r.written.includes(".claude/skills/triagem-de-chamados/SKILL.md"));
  assert.ok(mcp(dir).mcpServers.glpi);
  const andar = loadBuilding(dir).andares[0];
  assert.equal(andar.nome, "Suporte");
  assert.deepEqual(andar.integracoes, ["glpi"]);
  assert.ok(readAgent(dir, "triador-de-chamados").tools.includes("mcp__glpi__*"));
});
