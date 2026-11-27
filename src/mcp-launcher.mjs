#!/usr/bin/env node
// Lançador de servidores MCP do Hora Extra. O Claude Code chama:
//   node ~/.hora-extra/mcp-launcher.mjs <pasta-do-projeto> <integração>
// Ele lê o comando e as credenciais em ~/.hora-extra/segredos.json e inicia o servidor de
// verdade com elas, ligando entrada e saída direto ao Claude Code. Assim nenhuma senha fica
// no .mcp.json, nas configurações do Claude Code ou na linha de comando.
import { readFileSync } from "node:fs";
import { spawn } from "node:child_process";
import { homedir } from "node:os";
import path from "node:path";

const HOME = process.env.HORA_EXTRA_HOME || path.join(homedir(), ".hora-extra");
const [dir, id] = process.argv.slice(2);
let launch;
try { launch = JSON.parse(readFileSync(path.join(HOME, "segredos.json"), "utf8"))[dir]?.[id]; } catch {}
if (!launch?.command) {
  process.stderr.write(`Hora Extra: a integração "${id}" não está configurada para ${dir}. Configure em Organizar prédio > Integrações.\n`);
  process.exit(1);
}
const child = spawn(launch.command, launch.args ?? [], { stdio: "inherit", env: { ...process.env, ...launch.env }, windowsHide: true });
child.on("error", (e) => {
  process.stderr.write(e.code === "ENOENT" ? `Hora Extra: não encontrei o comando "${launch.command}". Instale os requisitos da integração.\n` : `Hora Extra: ${e.message}\n`);
  process.exit(1);
});
child.on("exit", (code, signal) => process.exit(signal ? 1 : code ?? 0));
for (const s of ["SIGINT", "SIGTERM"]) process.on(s, () => child.kill(s));
