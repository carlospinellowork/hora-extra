#!/usr/bin/env node
// Hook síncrono de UserPromptSubmit: se o projeto tiver uma personalidade ligada para o
// Claude, devolve uma instrução curta de tom como contexto adicional. Não faz rede.
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import { personaContext } from "./personas.mjs";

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
  if (!pc.personaInClaude) process.exit(0);

  const ctx = personaContext(pc.persona);
  if (ctx) {
    process.stdout.write(JSON.stringify({ hookSpecificOutput: { hookEventName: "UserPromptSubmit", additionalContext: ctx } }));
  }
} catch {}
process.exit(0);
