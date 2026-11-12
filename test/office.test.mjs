import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

process.env.HORA_EXTRA_USER_CLAUDE = mkdtempSync(path.join(tmpdir(), "esc-user-"));
const { Office } = await import("../src/office.mjs");

function project() {
  const dir = mkdtempSync(path.join(tmpdir(), "esc-proj-"));
  mkdirSync(path.join(dir, ".claude", "agents"), { recursive: true });
  writeFileSync(path.join(dir, ".claude", "agents", "backend.md"), "---\nname: backend\ndescription: API\n---\n");
  mkdirSync(path.join(dir, ".claude", "skills", "deploy"), { recursive: true });
  writeFileSync(path.join(dir, ".claude", "skills", "deploy", "SKILL.md"), "---\nname: deploy\ndescription: Publica\n---\n");
  return dir;
}

test("lê agents e skills do projeto", () => {
  const o = new Office(project());
  assert.deepEqual(o.roster.agents.map((a) => a.name), ["backend"]);
  assert.deepEqual(o.roster.skills.map((s) => s.name), ["deploy"]);
});

test("delegação: começa no PreToolUse do Agent e termina no PostToolUse", () => {
  const o = new Office(project());
  o.handle({ event: "PreToolUse", tool: "Agent", toolUseId: "t1", input: { subagent: "backend", description: "Rota nova" } });
  assert.equal(o.agents.backend.status, "working");
  o.handle({ event: "PostToolUse", tool: "Agent", toolUseId: "t1" });
  assert.equal(o.agents.backend.status, "idle");
});

test("agent em segundo plano só termina no SubagentStop", () => {
  const o = new Office(project());
  o.handle({ event: "PreToolUse", tool: "Agent", toolUseId: "t1", input: { subagent: "backend" } });
  o.handle({ event: "SubagentStart", agentId: "a1", agentType: "backend" });
  o.handle({ event: "PostToolUse", tool: "Agent", toolUseId: "t1" });
  assert.equal(o.agents.backend.status, "working");
  o.handle({ event: "PreToolUse", agentId: "a1", tool: "Read", input: { file: "x.ts" } });
  assert.equal(o.agents.backend.activity, "Lendo x.ts");
  o.handle({ event: "SubagentStop", agentId: "a1" });
  assert.equal(o.agents.backend.status, "idle");
});

test("TaskStop e aviso de tarefa encerram agents em segundo plano", () => {
  const o = new Office(project());
  for (const n of [1, 2]) {
    o.handle({ event: "PreToolUse", tool: "Agent", toolUseId: `t${n}`, input: { subagent: "general-purpose" } });
    o.handle({ event: "SubagentStart", agentId: `a${n}`, agentType: "general-purpose" });
  }
  assert.equal(o.agents["general-purpose"].instances.length, 2);
  o.handle({ event: "PreToolUse", tool: "TaskStop", input: { taskId: "a1" } });
  o.handle({ event: "UserPromptSubmit", prompt: "<task-notification>\n<task-id>a2</task-id>\n</task-notification>" });
  assert.equal(o.agents["general-purpose"].status, "idle");
  assert.equal(o.boss.prompts, 0, "aviso de tarefa não conta como pedido do chefe");
});

test("pedido do chefe, skill por barra e aviso de permissão traduzido", () => {
  const o = new Office(project());
  o.handle({ event: "UserPromptSubmit", prompt: "/deploy agora" });
  assert.equal(o.boss.prompts, 1);
  assert.equal(o.skills.deploy.uses, 1);
  o.handle({ event: "PreToolUse", tool: "Skill", input: { skill: "deploy" } });
  assert.equal(o.skills.deploy.uses, 1, "barra + ferramenta Skill contam uma vez");
  o.handle({ event: "Notification", message: "Claude needs your permission to use Bash" });
  assert.equal(o.lead.status, "waiting");
  assert.equal(o.lead.activity, "Precisa da sua permissão para usar Bash");
});

test("snapshot não vaza estruturas internas", () => {
  const o = new Office(project());
  const s = o.snapshot();
  assert.equal(s.instanceType, undefined);
  assert.ok(JSON.stringify(s));
});
