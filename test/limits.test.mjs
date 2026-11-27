import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { sanitizeLimits, tokensUsed, limitState, blockReason } from "../src/limits.mjs";
import { dayKey } from "../src/usage.mjs";

const today = dayKey(), month = today.slice(0, 7);
const otherMonth = month === "2020-01" ? "2020-02-01" : "2020-01-15";

test("limites: aceita só números positivos e bloqueio explícito", () => {
  assert.deepEqual(sanitizeLimits({ tokensDia: "50000", tokensMes: -1, agents: 3.7, bloquear: "sim" }), { tokensDia: 50000, tokensMes: null, agents: 3, bloquear: false });
});

test("tokens usados: hoje e mês, só entrada + saída, só do projeto", () => {
  const dias = {
    [today]: { "/p": { entrada: 100, saida: 50, cache: 9999 }, "/q": { entrada: 7, saida: 7 } },
    [`${month}-01` === today ? `${month}-02` : `${month}-01`]: { "/p": { entrada: 1000, saida: 0 } },
    [otherMonth]: { "/p": { entrada: 5000, saida: 5000 } },
  };
  assert.deepEqual(tokensUsed(dias, "/p"), { hoje: 150, mes: 1150 });
});

test("estado: ok, alerta a partir de 80% e estourou com bloqueio", () => {
  const lim = { tokensDia: 1000, tokensMes: 10000, agents: 5, bloquear: true };
  assert.equal(limitState(lim, { hoje: 500, mes: 500 }, 2).dia.nivel, "ok");
  const a = limitState(lim, { hoje: 850, mes: 900 }, 5);
  assert.equal(a.alerta, true);
  assert.equal(a.agents.nivel, "estourou");
  assert.equal(a.bloqueado, false, "agents no limite não barra pedidos");
  const e = limitState(lim, { hoje: 1200, mes: 1200 }, 1);
  assert.equal(e.bloqueado, true);
  assert.match(blockReason(e), /limite de tokens do dia/);
  assert.equal(limitState({ ...lim, bloquear: false }, { hoje: 1200, mes: 0 }).bloqueado, false);
});

test("hook síncrono barra o pedido quando o prédio estourou e o bloqueio está ligado", () => {
  const home = mkdtempSync(path.join(tmpdir(), "hx-lim-"));
  const project = path.resolve(mkdtempSync(path.join(tmpdir(), "hx-proj-")));
  const run = (limites) => {
    writeFileSync(path.join(home, "config.json"), JSON.stringify({ projects: { [project]: { limites } } }));
    writeFileSync(path.join(home, "uso.json"), JSON.stringify({ dias: { [today]: { [project]: { entrada: 900, saida: 200 } } } }));
    const r = spawnSync(process.execPath, [path.resolve("src/persona-hook.mjs")], {
      input: JSON.stringify({ prompt: "faz algo", cwd: project }),
      env: { ...process.env, HORA_EXTRA_HOME: home, CLAUDE_PROJECT_DIR: project },
      encoding: "utf8",
    });
    return r.stdout ? JSON.parse(r.stdout) : null;
  };
  assert.equal(run({ tokensDia: 1000, bloquear: true }).decision, "block");
  assert.equal(run({ tokensDia: 1000, bloquear: false }), null, "sem bloqueio só avisa na tela");
  assert.equal(run({ tokensDia: 5000, bloquear: true }), null, "abaixo do limite passa");
});
