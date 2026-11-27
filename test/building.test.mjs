import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

process.env.HORA_EXTRA_USER_CLAUDE = mkdtempSync(path.join(tmpdir(), "hx-user-"));
const { sanitizeBuilding, mergeBuilding, loadBuilding, saveBuilding, roomOf } = await import("../src/building.mjs");
const { writeAgent, readAgent } = await import("../src/hub.mjs");
const { installBlueprint } = await import("../src/blueprints.mjs");
const { loadRoster } = await import("../src/roster.mjs");

const tmp = () => mkdtempSync(path.join(tmpdir(), "hx-proj-"));

test("prédio: ids únicos, nomes padrão e cada agent em uma sala só", () => {
  const b = sanitizeBuilding({
    andares: [
      { nome: "Financeiro", salas: [{ nome: "Contas a Pagar", agents: ["a", "b"] }, { nome: "Contas a Pagar", agents: ["a", "c"] }] },
      { salas: [{ agents: [" ", 3, "d"] }] },
      "lixo",
    ],
  });
  assert.equal(b.andares[0].id, "financeiro");
  assert.deepEqual(b.andares[0].salas.map((s) => s.id), ["contas-a-pagar", "contas-a-pagar-2"]);
  assert.deepEqual(b.andares[0].salas[1].agents, ["c"]);
  assert.equal(b.andares[1].nome, "Andar 2");
  assert.deepEqual(b.andares[1].salas[0].agents, ["d"]);
  assert.equal(roomOf(b, "c"), "contas-a-pagar-2");
  assert.equal(roomOf(b, "x"), null);
});

test("prédio: salvar e ler de volta; arquivo ausente vira prédio vazio", () => {
  const dir = tmp();
  assert.deepEqual(loadBuilding(dir), { andares: [] });
  saveBuilding(dir, { andares: [{ nome: "Produto", salas: [{ nome: "Engenharia", agents: ["dev"] }] }] });
  assert.equal(loadBuilding(dir).andares[0].salas[0].agents[0], "dev");
});

test("prédio: juntar setor pronto reaproveita andar e tira o agent da sala antiga", () => {
  const base = { andares: [{ nome: "Financeiro", salas: [{ nome: "Tesouraria", agents: ["conferente"] }] }] };
  const m = mergeBuilding(base, { andares: [{ nome: "financeiro", salas: [{ nome: "Contas a Pagar", agents: ["conferente"] }] }] });
  assert.equal(m.andares.length, 1);
  assert.deepEqual(m.andares[0].salas.map((s) => [s.nome, s.agents]), [["Tesouraria", []], ["Contas a Pagar", ["conferente"]]]);
});

test("hub: cria agent no formato do Claude Code e o roster enxerga", () => {
  const dir = tmp();
  writeAgent(dir, { name: "conferente", description: "Confere: notas e boletos", model: "haiku", tools: ["Read", "Grep", "rm -rf"], prompt: "Seja breve." }, { create: true });
  const text = readFileSync(path.join(dir, ".claude", "agents", "conferente.md"), "utf8");
  assert.match(text, /^---\nname: conferente\ndescription: "Confere: notas e boletos"\ntools: Read, Grep\nmodel: haiku\n---\n\nSeja breve.\n$/);
  assert.equal(loadRoster(dir).agents[0].name, "conferente");
  assert.deepEqual(readAgent(dir, "conferente"), { name: "conferente", description: "Confere: notas e boletos", model: "haiku", tools: ["Read", "Grep"], prompt: "Seja breve." });
  assert.throws(() => writeAgent(dir, { name: "conferente", description: "x" }, { create: true }), /Já existe/);
});

test("hub: recusa nome que sai da pasta e descrição vazia", () => {
  const dir = tmp();
  assert.throws(() => writeAgent(dir, { name: "../fora", description: "x" }), /Nome inválido/);
  assert.throws(() => writeAgent(dir, { name: "ok", description: "  " }), /descrição/);
});

test("hub: editar mantém campos de frontmatter que não são do Hora Extra", () => {
  const dir = tmp();
  mkdirSync(path.join(dir, ".claude", "agents"), { recursive: true });
  writeFileSync(path.join(dir, ".claude", "agents", "rev.md"), "---\nname: rev\ndescription: |\n  linha um\n  linha dois\ncolor: blue\ntools: Read\n---\nAntigo\n");
  writeAgent(dir, { name: "rev", description: "Nova", model: "inherit", tools: [], prompt: "Novo" });
  const text = readFileSync(path.join(dir, ".claude", "agents", "rev.md"), "utf8");
  assert.equal(text, '---\nname: rev\ndescription: "Nova"\ncolor: blue\n---\n\nNovo\n');
});

test("setor pronto: contas a pagar instala agents, rotina e prédio sem sobrescrever", () => {
  const dir = tmp();
  mkdirSync(path.join(dir, ".claude", "agents"), { recursive: true });
  writeFileSync(path.join(dir, ".claude", "agents", "conferente.md"), "---\nname: conferente\ndescription: meu\n---\nmeu\n");
  const r = installBlueprint(dir, "contas-a-pagar", { samples: true });
  assert.ok(r.skipped.includes(".claude/agents/conferente.md"));
  assert.match(readFileSync(path.join(dir, ".claude", "agents", "conferente.md"), "utf8"), /meu/);
  assert.ok(existsSync(path.join(dir, ".claude", "skills", "rotina-contas-a-pagar", "SKILL.md")));
  assert.ok(existsSync(path.join(dir, "financeiro", "entrada", "nota-grafica-rapida.txt")));
  const names = loadRoster(dir).agents.map((a) => a.name);
  assert.deepEqual(names, ["conferente", "leitor-de-documentos", "redator-financeiro"]);
  const sala = loadBuilding(dir).andares[0].salas[0];
  assert.equal(sala.nome, "Contas a Pagar");
  assert.equal(sala.agents.length, 3);
  // Instalar de novo não duplica nada.
  const again = installBlueprint(dir, "contas-a-pagar", { samples: true });
  assert.equal(again.written.length, 0);
  assert.equal(loadBuilding(dir).andares.length, 1);
});
