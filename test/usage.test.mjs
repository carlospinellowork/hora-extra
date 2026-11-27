import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, appendFileSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const claudeDir = mkdtempSync(path.join(tmpdir(), "hx-claude-"));
process.env.CLAUDE_CONFIG_DIR = claudeDir;
process.env.HORA_EXTRA_HOME = mkdtempSync(path.join(tmpdir(), "hx-home-"));
const { Usage, dayKey } = await import("../src/usage.mjs");

const fresh = () => new Usage(path.join(mkdtempSync(path.join(tmpdir(), "hx-uso-")), "uso.json"));
const line = (id, u) => JSON.stringify({ type: "assistant", timestamp: new Date().toISOString(), message: { id, usage: u, content: [{ type: "text", text: "segredo" }] } }) + "\n";

test("conta pedidos, delegações por agent, ferramentas, skills e erros", () => {
  const u = fresh();
  u.record("/p", { event: "UserPromptSubmit", prompt: "faz x" });
  u.record("/p", { event: "UserPromptSubmit", prompt: "<task-notification>..." });
  u.record("/p", { event: "PreToolUse", tool: "Agent", input: { subagent: "conferente" } });
  u.record("/p", { event: "PreToolUse", tool: "Skill", input: { skill: "rotina" } });
  u.record("/p", { event: "PreToolUse", tool: "Read" });
  u.record("/p", { event: "PostToolUseFailure", tool: "Read" });
  const t = u.totals("/p");
  assert.deepEqual([t.pedidos, t.delegacoes, t.ferramentas, t.skills, t.erros], [1, 1, 3, 1, 1]);
  assert.equal(u.dias[dayKey()]["/p"].agents.conferente.tarefas, 1);
});

test("tokens: lê só o que é novo no transcript e não conta duas vezes a mesma resposta", () => {
  const u = fresh();
  const dir = path.join(claudeDir, "projects", "x");
  mkdirSync(dir, { recursive: true });
  const main = path.join(dir, "sessao.jsonl");
  const use = { input_tokens: 10, cache_creation_input_tokens: 5, cache_read_input_tokens: 100, output_tokens: 20 };
  writeFileSync(main, JSON.stringify({ type: "user", message: { content: "oi" } }) + "\n" + line("m1", use) + line("m1", use));
  u.record("/p", { event: "Stop", transcript: main });
  let t = u.totals("/p");
  assert.deepEqual([t.entrada, t.saida, t.cache], [15, 20, 100]);
  u.record("/p", { event: "Stop", transcript: main });
  assert.equal(u.totals("/p").entrada, 15, "nada novo, nada somado");
  appendFileSync(main, line("m2", { input_tokens: 1, output_tokens: 2 }));
  u.record("/p", { event: "Stop", transcript: main });
  t = u.totals("/p");
  assert.deepEqual([t.entrada, t.saida], [16, 22]);
});

test("tokens de subagent vão para o agent; arquivo fora do ~/.claude é ignorado", () => {
  const u = fresh();
  const sub = path.join(claudeDir, "projects", "x", "agent-1.jsonl");
  writeFileSync(sub, line("s1", { input_tokens: 100, output_tokens: 50 }));
  u.record("/p", { event: "SubagentStop", agentTranscript: sub }, "conferente");
  assert.equal(u.dias[dayKey()]["/p"].agents.conferente.tokens, 150);
  const outside = path.join(mkdtempSync(path.join(tmpdir(), "hx-fora-")), "x.jsonl");
  writeFileSync(outside, line("o1", { input_tokens: 999, output_tokens: 999 }));
  u.record("/q", { event: "Stop", transcript: outside });
  assert.equal(u.totals("/q").entrada, 0);
});

test("relatório: 14 dias, hoje por último, e filtro de projetos", () => {
  const u = fresh();
  u.record("/a", { event: "PreToolUse", tool: "Agent", input: { subagent: "x" } });
  u.record("/demo", { event: "PreToolUse", tool: "Agent", input: { subagent: "y" } });
  const r = u.report(14, (d) => d !== "/demo");
  assert.equal(r.porDia.length, 14);
  assert.equal(r.porDia[13].dia, dayKey());
  assert.equal(r.porDia[13].delegacoes, 1);
  assert.deepEqual(r.agentsHoje.map((a) => a.name), ["x"]);
});
