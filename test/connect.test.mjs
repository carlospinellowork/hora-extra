import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

process.env.HORA_EXTRA_HOME = mkdtempSync(path.join(tmpdir(), "esc-home-"));
const { connect, disconnect, isConnected, settingsFile, EVENTS } = await import("../src/connect.mjs");
const { personaContext } = await import("../src/personas.mjs");

const read = (f) => JSON.parse(readFileSync(f, "utf8"));
function project(withGit = true) {
  const dir = mkdtempSync(path.join(tmpdir(), "esc-proj-"));
  if (withGit) mkdirSync(path.join(dir, ".git", "info"), { recursive: true });
  return dir;
}

test("connect local grava os hooks, sem duplicar, e tira o arquivo do git", () => {
  const dir = project();
  const r1 = connect(dir, "local");
  const r2 = connect(dir, "local");
  assert.equal(r1.alreadyConnected, false);
  assert.equal(r2.alreadyConnected, true);
  const s = read(settingsFile(dir, "local"));
  for (const ev of EVENTS) assert.ok(s.hooks[ev]?.length, `faltou ${ev}`);
  assert.equal(s.hooks.UserPromptSubmit.length, 2, "evento + personalidade");
  assert.equal(s.hooks.PreToolUse.length, 1);
  assert.match(readFileSync(path.join(dir, ".git", "info", "exclude"), "utf8"), /settings\.local\.json/);
  assert.ok(isConnected(settingsFile(dir, "local")));
});

test("connect preserva hooks e configurações que já existiam", () => {
  const dir = project();
  const file = settingsFile(dir, "shared");
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, JSON.stringify({ permissions: { allow: ["Bash(npm test)"] }, hooks: { Stop: [{ hooks: [{ type: "command", command: "echo meu" }] }] } }));
  connect(dir, "shared");
  const s = read(file);
  assert.deepEqual(s.permissions.allow, ["Bash(npm test)"]);
  assert.equal(s.hooks.Stop.length, 2);
  assert.ok(existsSync(file + ".bak-hora-extra"), "faz backup antes de mexer");
  disconnect(dir, "shared");
  const after = read(file);
  assert.equal(after.hooks.Stop.length, 1);
  assert.equal(after.hooks.Stop[0].hooks[0].command, "echo meu");
  assert.equal(after.hooks.PreToolUse, undefined);
});

test("connect recusa pasta que não existe e JSON quebrado", () => {
  assert.throws(() => connect("/nao/existe/mesmo", "local"), /não existe/);
  const dir = project(false);
  mkdirSync(path.join(dir, ".claude"));
  writeFileSync(settingsFile(dir, "local"), "{ quebrado");
  assert.throws(() => connect(dir, "local"), /JSON está inválido/);
});

test("personalidade gera contexto com as regras de seriedade", () => {
  assert.equal(personaContext("normal"), null);
  const ctx = personaContext("bravo");
  assert.match(ctx, /Nunca em código/);
  assert.match(ctx, /qualidade/);
});

test("connect troca hooks do nome antigo (~/.escritorio) pelos novos, sem duplicar", () => {
  const dir = project();
  const file = settingsFile(dir, "local");
  mkdirSync(path.dirname(file), { recursive: true });
  const old = { type: "command", command: 'node "/home/x/.escritorio/hook.mjs"', async: true };
  writeFileSync(file, JSON.stringify({ hooks: { Stop: [{ hooks: [old] }, { hooks: [{ type: "command", command: "echo meu" }] }] } }));
  const r = connect(dir, "local");
  assert.equal(r.alreadyConnected, false);
  const s = read(file);
  assert.equal(s.hooks.Stop.length, 2);
  assert.ok(!JSON.stringify(s).includes(".escritorio/"), "hook antigo removido");
  assert.ok(JSON.stringify(s).includes("echo meu"), "hook do usuário preservado");
});
