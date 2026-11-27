import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

process.env.HORA_EXTRA_HOME = mkdtempSync(path.join(tmpdir(), "hx-val-"));
const { Usage, dayKey } = await import("../src/usage.mjs");
const { summarize } = await import("../src/validacao.mjs");
const { buildId } = await import("../src/version.mjs");

const fresh = () => new Usage(path.join(mkdtempSync(path.join(tmpdir(), "hx-val-uso-")), "uso.json"));

test("conta métricas de validação por dia", () => {
  const u = fresh();
  u.count("agentCriadoHub"); u.count("agentCriadoHub"); u.count("paginaAberta");
  assert.deepEqual(u.validacao[dayKey()], { agentCriadoHub: 2, paginaAberta: 1 });
});

test("/montar-predio digitado e a skill logo depois contam uma vez só", () => {
  const u = fresh();
  u.record("/p", { event: "UserPromptSubmit", prompt: "/montar-predio uma clínica" });
  u.record("/p", { event: "PreToolUse", tool: "Skill", input: { skill: "montar-predio" } });
  assert.equal(u.validacao[dayKey()].montarUsado, 1);
});

test("resumo: dias com uso, aberturas, criados pela tela e fora, sem o demo", () => {
  const today = dayKey(), yesterday = dayKey(Date.now() - 86_400_000);
  const raw = {
    dias: {
      [today]: { "/a": { pedidos: 3, delegacoes: 5, skills: 1, entrada: 1000, saida: 500 }, "/demo/x": { pedidos: 99, delegacoes: 99 } },
      [yesterday]: { "/a": { pedidos: 1, delegacoes: 0 } },
    },
    validacao: { [today]: { paginaAberta: 2, agentCriadoHub: 1, agentCriadoFora: 2, montarUsado: 1 }, [yesterday]: { paginaAberta: 1 } },
  };
  const r = summarize(raw, 14, (d) => !d.startsWith("/demo"));
  assert.equal(r.diasComUso, 2);
  assert.equal(r.diasAbriu, 2);
  assert.equal(r.uso.pedidos, 4);
  assert.equal(r.uso.tokens, 1500);
  assert.match(r.text, /Agents criados pela tela: 1 · fora da tela \(à mão ou pelo Claude\): 2/);
  assert.match(r.text, /Abriu a tela do Hora Extra: 3 vezes, em 2 dias/);
  assert.doesNotMatch(r.text, /\/a|demo/, "o resumo não leva caminhos de projeto");
});

test("versão do código muda quando um arquivo muda", async () => {
  const { mkdirSync, writeFileSync, utimesSync } = await import("node:fs");
  const root = mkdtempSync(path.join(tmpdir(), "hx-ver-"));
  mkdirSync(path.join(root, "src"));
  writeFileSync(path.join(root, "package.json"), '{"version":"1.2.3"}');
  writeFileSync(path.join(root, "src", "a.mjs"), "x");
  utimesSync(path.join(root, "src", "a.mjs"), 1000, 1000);
  const a = buildId(root);
  assert.match(a, /^1\.2\.3-/);
  utimesSync(path.join(root, "src", "a.mjs"), 2000, 2000);
  assert.notEqual(buildId(root), a);
});
