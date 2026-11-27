#!/usr/bin/env node
// Hook do Hora Extra. O `hora-extra connect` copia este arquivo para ~/.hora-extra/hook.mjs
// e o registra nos hooks do Claude Code. Ele manda um resumo de cada evento para o
// servidor local. Nunca bloqueia nem falha: sem servidor no ar, o evento é descartado.
// Desligar: HORA_EXTRA=off.
import { spawn } from "node:child_process";
import { readFileSync, existsSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";

if ((process.env.HORA_EXTRA === "off" || process.env.ESCRITORIO === "off")) process.exit(0);

const HOME = process.env.HORA_EXTRA_HOME || path.join(homedir(), ".hora-extra");
const readJson = (f) => { try { return JSON.parse(readFileSync(f, "utf8")); } catch { return {}; } };
const cfg = readJson(path.join(HOME, "config.json"));
const install = readJson(path.join(HOME, "install.json"));
const PORT = Number(process.env.HORA_EXTRA_PORT || cfg.port || 4747);

let raw = "";
for await (const chunk of process.stdin) raw += chunk;
let input = {};
try { input = JSON.parse(raw || "{}"); } catch {}

const project = path.resolve(process.env.CLAUDE_PROJECT_DIR || input.cwd || process.cwd());
const clip = (s, n = 140) => (typeof s === "string" ? (s.length > n ? s.slice(0, n - 1) + "…" : s) : undefined);
const rel = (p) => {
  if (typeof p !== "string") return undefined;
  const r = path.relative(project, p);
  return r && !r.startsWith("..") ? r : path.basename(p);
};

// Só o resumo do evento: nada de conteúdo de arquivo nem saída de comando.
const ti = input.tool_input ?? {};
const isAgentTool = input.tool_name === "Agent" || input.tool_name === "Task";
const event = {
  project,
  event: input.hook_event_name,
  session: input.session_id,
  agentId: input.agent_id,
  agentType: input.agent_type,
  tool: input.tool_name,
  toolUseId: input.tool_use_id,
  input: input.tool_name
    ? {
        file: rel(ti.file_path ?? ti.notebook_path ?? ti.path),
        command: clip(ti.command, 100),
        description: clip(ti.description, 120),
        pattern: clip(ti.pattern, 60),
        query: clip(ti.query, 80),
        url: clip(ti.url, 80),
        skill: ti.skill,
        subagent: ti.subagent_type,
        taskId: ti.task_id ?? ti.shell_id,
        prompt: isAgentTool ? clip(ti.prompt, 160) : undefined,
      }
    : undefined,
  failed: input.hook_event_name === "PostToolUseFailure" || undefined,
  prompt: clip(input.prompt, 300),
  message: clip(input.message, 140),
  // Só o caminho: o servidor lê dali apenas os números de uso de tokens.
  transcript: input.hook_event_name === "Stop" ? input.transcript_path : undefined,
  agentTranscript: input.hook_event_name === "SubagentStop" ? input.agent_transcript_path : undefined,
  t: Date.now(),
};

async function post() {
  const res = await fetch(`http://127.0.0.1:${PORT}/event`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-hora-extra": "1" },
    body: JSON.stringify(event),
    signal: AbortSignal.timeout(600),
  });
  return res.ok;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const canServe = install.bin && existsSync(install.bin);
const startServer = () => spawn(process.execPath, [install.bin, "serve"], { detached: true, stdio: "ignore", env: process.env }).unref();

// No início da sessão: se o servidor no ar é de uma versão anterior do código, reinicia.
if (event.event === "SessionStart" && canServe) {
  try {
    const { buildId } = await import("./version.mjs");
    const want = buildId(path.resolve(path.dirname(install.bin), ".."));
    const h = await (await fetch(`http://127.0.0.1:${PORT}/api/health`, { signal: AbortSignal.timeout(600) })).json();
    if (h.app === "hora-extra" && h.build && h.build !== want) {
      await fetch(`http://127.0.0.1:${PORT}/api/shutdown`, { method: "POST", headers: { "x-hora-extra": "1" }, body: "{}", signal: AbortSignal.timeout(800) }).catch(() => {});
      await sleep(400);
      startServer();
      await sleep(700);
    }
  } catch {}
}

try {
  await post();
} catch {
  // Servidor fora do ar: no início da sessão ou num pedido, sobe ele em segundo plano.
  if ((event.event === "SessionStart" || event.event === "UserPromptSubmit") && canServe) {
    startServer();
    await sleep(500);
    await post().catch(() => {});
  }
}
process.exit(0);
