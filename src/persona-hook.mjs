#!/usr/bin/env node
// Hook síncrono de UserPromptSubmit. Faz duas coisas, sem rede:
// 1. Se o prédio passou do limite de tokens e o bloqueio está ligado, barra o pedido.
// 2. Se o projeto tiver uma personalidade ligada para o Claude, devolve uma instrução
//    curta de tom como contexto adicional.
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import { personaContext } from "./personas.mjs";
import { tokensUsed, limitState, blockReason } from "./limits.mjs";

try {
  if ((process.env.HORA_EXTRA === "off" || process.env.ESCRITORIO === "off")) process.exit(0);
  let raw = "";
  for await (const chunk of process.stdin) raw += chunk;
  const input = JSON.parse(raw || "{}");
  if (input.prompt?.startsWith("<task-notification>")) process.exit(0);

  const HOME = process.env.HORA_EXTRA_HOME || path.join(homedir(), ".hora-extra");
  const cfg = JSON.parse(readFileSync(path.join(HOME, "config.json"), "utf8"));
  const project = path.resolve(process.env.CLAUDE_PROJECT_DIR || input.cwd || process.cwd());
  const pc = cfg.projects?.[project] ?? {};

  if (pc.limites?.bloquear && (pc.limites.tokensDia || pc.limites.tokensMes)) {
    let dias = {};
    try { dias = JSON.parse(readFileSync(path.join(HOME, "uso.json"), "utf8")).dias ?? {}; } catch {}
    const s = limitState(pc.limites, tokensUsed(dias, project));
    if (s.bloqueado) {
      process.stdout.write(JSON.stringify({ decision: "block", reason: blockReason(s) }));
      process.exit(0);
    }
  }

  if (!pc.personaInClaude) process.exit(0);
  const ctx = personaContext(pc.persona);
  if (ctx) {
    process.stdout.write(JSON.stringify({ hookSpecificOutput: { hookEventName: "UserPromptSubmit", additionalContext: ctx } }));
  }
} catch {}
process.exit(0);
