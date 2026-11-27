// Ponte com o Claude Code para as integrações: registra servidores no escopo "local"
// (privado para você neste projeto, fora do git), consulta o status e abre o login.
// As credenciais nunca passam pelo Claude Code: ficam em ~/.hora-extra/segredos.json e o
// lançador (mcp-launcher.mjs) as entrega ao servidor só na hora de iniciar.
import { execFile, spawn } from "node:child_process";
import { readFileSync, writeFileSync, mkdirSync, renameSync, chmodSync } from "node:fs";
import path from "node:path";
import { HOME } from "./config.mjs";

const SECRETS = () => path.join(HOME, "segredos.json");
export const LAUNCHER = () => path.join(HOME, "mcp-launcher.mjs");

export function run(cmd, args, { cwd, timeout = 60_000 } = {}) {
  return new Promise((resolve) => {
    execFile(cmd, args, { cwd, timeout, windowsHide: true, maxBuffer: 1 << 20 }, (err, stdout = "", stderr = "") => {
      resolve({ ok: !err, missing: err?.code === "ENOENT", out: `${stdout}${stderr}`.trim() });
    });
  });
}

// ---------- credenciais ----------
function readSecrets() {
  try { return JSON.parse(readFileSync(SECRETS(), "utf8")); } catch { return {}; }
}
function writeSecrets(all) {
  mkdirSync(HOME, { recursive: true });
  const tmp = SECRETS() + ".tmp";
  writeFileSync(tmp, JSON.stringify(all, null, 2) + "\n", { mode: 0o600 });
  renameSync(tmp, SECRETS());
  try { chmodSync(SECRETS(), 0o600); } catch {}
}
export function getLaunch(dir, id) { return readSecrets()[dir]?.[id] ?? null; }
export function saveLaunch(dir, id, launch) {
  const all = readSecrets();
  (all[dir] ??= {})[id] = launch;
  writeSecrets(all);
}
export function dropLaunch(dir, id) {
  const all = readSecrets();
  if (all[dir]) { delete all[dir][id]; if (!Object.keys(all[dir]).length) delete all[dir]; writeSecrets(all); }
}

// ---------- Claude Code ----------
// Servidor stdio com credenciais: o Claude Code só conhece o lançador e o id.
// Leva junto onde fica a pasta do Hora Extra (não é segredo), para o lançador achar as credenciais.
export const launcherConfig = (dir, id) => ({ type: "stdio", command: process.execPath, args: [LAUNCHER(), dir, id], env: { HORA_EXTRA_HOME: HOME } });

export async function addLocal(dir, server, config) {
  await run("claude", ["mcp", "remove", server, "-s", "local"], { cwd: dir });
  const r = await run("claude", ["mcp", "add-json", server, JSON.stringify(config), "-s", "local"], { cwd: dir });
  if (r.missing) throw new Error("Não encontrei o Claude Code (comando claude) neste computador.");
  if (!r.ok) throw new Error(`O Claude Code não aceitou a configuração: ${r.out.split("\n")[0]}`);
  return r;
}
export const removeLocal = (dir, server) => run("claude", ["mcp", "remove", server, "-s", "local"], { cwd: dir });

// Status pelo próprio Claude Code (ele testa a conexão de verdade).
export async function status(dir, cliName) {
  const r = await run("claude", ["mcp", "get", cliName], { cwd: dir, timeout: 45_000 });
  if (r.missing) return { estado: "sem-claude", detalhe: "Não encontrei o Claude Code (comando claude) neste computador." };
  return parseStatus(r.out);
}

// Interpreta a saída de `claude mcp get` num estado simples para a tela.
export function parseStatus(out) {
  const r = { out };
  const line = r.out.split("\n").find((l) => /^\s*Status:/i.test(l)) ?? "";
  const scope = r.out.split("\n").find((l) => /^\s*Scope:/i.test(l))?.replace(/^\s*Scope:\s*/i, "") ?? "";
  if (/No MCP server named/i.test(r.out)) return { estado: "nao-configurado", detalhe: "Ainda não configurada neste projeto." };
  if (/connected/i.test(line) && !/fail|not/i.test(line)) return { estado: "conectado", detalhe: "Conectada e respondendo.", scope };
  if (/auth/i.test(line)) return { estado: "precisa-login", detalhe: "Falta entrar com a sua conta.", scope };
  if (/pending|approv/i.test(line)) return { estado: "pendente", detalhe: "Aguardando você aprovar o servidor na próxima sessão do Claude Code.", scope };
  if (/fail|error|✘|✗/i.test(line)) return { estado: "falhou", detalhe: "Não conectou. Confira o endereço e as credenciais.", scope };
  return { estado: "desconhecido", detalhe: line.replace(/^\s*Status:\s*/i, "") || r.out.split("\n")[0], scope };
}

// Abre o login no navegador (OAuth do serviço ou do conector do Claude).
export function login(dir, cliName) {
  const p = spawn("claude", ["mcp", "login", cliName], { cwd: dir, detached: true, stdio: "ignore", windowsHide: true });
  p.on("error", () => {});
  p.unref();
}

// Teste de verdade: inicia o servidor pelo lançador e chama uma ferramenta só de leitura
// (ex.: glpi_whoami). Mostra se o endereço e as credenciais funcionam, não só se o servidor sobe.
export function probeTool(dir, id, tool, { timeout = 90_000 } = {}) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [LAUNCHER(), dir, id], { env: { ...process.env, HORA_EXTRA_HOME: HOME }, windowsHide: true });
    let buf = "", errText = "", done = false;
    const finish = (r) => { if (done) return; done = true; clearTimeout(timer); try { child.kill(); } catch {} resolve(r); };
    const timer = setTimeout(() => finish({ ok: false, detalhe: "O servidor demorou demais para responder. Na primeira vez ele baixa os pacotes: tente de novo em instantes." }), timeout);
    const send = (m) => { try { child.stdin.write(JSON.stringify(m) + "\n"); } catch {} };
    child.on("error", (e) => finish({ ok: false, detalhe: e.message }));
    child.on("exit", () => finish({ ok: false, detalhe: (errText.trim().split("\n").filter((l) => /error|erro|fail|not/i.test(l)).pop() || "O servidor fechou sem responder.").slice(0, 300) }));
    child.stderr.on("data", (c) => { errText = (errText + c).slice(-4000); });
    child.stdout.on("data", (c) => {
      buf += c;
      let i;
      while ((i = buf.indexOf("\n")) >= 0) {
        const line = buf.slice(0, i); buf = buf.slice(i + 1);
        let m; try { m = JSON.parse(line); } catch { continue; }
        if (m.id === 1) { send({ jsonrpc: "2.0", method: "notifications/initialized" }); send({ jsonrpc: "2.0", id: 2, method: "tools/call", params: { name: tool, arguments: {} } }); }
        if (m.id === 2) {
          const text = (m.result?.content ?? []).map((x) => x.text ?? "").join(" ").replace(/\s+/g, " ").trim();
          if (m.error || m.result?.isError) finish({ ok: false, detalhe: (m.error?.message || text || "A ferramenta respondeu com erro.").slice(0, 300) });
          else finish({ ok: true, detalhe: text.slice(0, 200) });
        }
      }
    });
    send({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "hora-extra", version: "1" } } });
  });
}
