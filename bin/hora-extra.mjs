#!/usr/bin/env node
// Hora Extra: o time de agents do Claude Code trabalhando num escritório em pixel art.
import { spawn } from "node:child_process";
import path from "node:path";
import { loadConfig, saveConfig, CONFIG_FILE } from "../src/config.mjs";
import { connect, disconnect, ensureInstall, settingsFile } from "../src/connect.mjs";

const args = process.argv.slice(2);
const flag = (name) => args.includes(`--${name}`);
const opt = (name) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : undefined;
};
const positional = args.filter((a, i) => !a.startsWith("--") && !(i > 0 && args[i - 1].startsWith("--") && ["port", "speed"].includes(args[i - 1].slice(2))));
const cmd = positional[0] ?? "start";

const cfg = loadConfig();
const port = Number(opt("port") || process.env.HORA_EXTRA_PORT || cfg.port || 4747);
const URL_ = `http://localhost:${port}`;

async function health() {
  try {
    const r = await fetch(`http://127.0.0.1:${port}/api/health`, { signal: AbortSignal.timeout(800) });
    const j = await r.json();
    return j.app === "hora-extra" || j.app === "escritorio" ? j : null;
  } catch {
    return null;
  }
}
async function running() {
  return !!(await health());
}

// Servidor no ar com código antigo (antes de um git pull, por exemplo): pede para ele sair.
// Devolve true se ele saiu e a porta ficou livre.
async function stopIfOutdated() {
  const h = await health();
  if (!h) return false;
  const { buildId } = await import("../src/version.mjs");
  const want = buildId(path.resolve(import.meta.dirname, ".."));
  if (!h.build) {
    console.log("O Hora Extra no ar é de uma versão antiga, que não sabe se reiniciar sozinha. Feche-o (Ctrl+C ou o processo do node) e rode hx de novo.");
    return false;
  }
  if (h.build === want) return false;
  await fetch(`http://127.0.0.1:${port}/api/shutdown`, { method: "POST", headers: { "x-hora-extra": "1" }, body: "{}" }).catch(() => {});
  for (let i = 0; i < 20 && (await running()); i++) await new Promise((r) => setTimeout(r, 150));
  return !(await running());
}

function openBrowser(url) {
  if (flag("no-open")) return;
  const c = process.platform === "darwin" ? ["open", [url]] : process.platform === "win32" ? ["cmd", ["/c", "start", "", url]] : ["xdg-open", [url]];
  try {
    spawn(c[0], c[1], { detached: true, stdio: "ignore" }).on("error", () => {}).unref();
  } catch {}
}

async function serve({ quiet }) {
  const { startServer } = await import("../src/server.mjs");
  try {
    return await startServer({ port, quiet });
  } catch (err) {
    if (err.code === "EADDRINUSE") {
      if (await running()) return null;
      console.error(`A porta ${port} está ocupada por outro programa. Use --port 4848 (ou outra).`);
      process.exit(1);
    }
    throw err;
  }
}

function modeFromFlags() {
  return flag("global") ? "global" : flag("shared") ? "shared" : "local";
}

const help = `
  Hora Extra: seu time de agents do Claude Code fazendo hora extra num escritório em pixel art.

  Uso
    hora-extra                 abre o escritório (sobe o servidor se precisar). Atalho: hx
    hora-extra connect [pasta] liga um projeto (padrão: pasta atual)
        --shared               grava em .claude/settings.json (vale para todo o time)
        --global               liga todos os seus projetos (~/.claude/settings.json)
    hora-extra disconnect [pasta] [--global]
    hora-extra demo            abre uma empresa de exemplo trabalhando sozinha
    hora-extra exemplo [pasta] cria um setor Financeiro de verdade (contas a pagar) para testar
    hora-extra status          mostra se está no ar e os projetos ligados
    hora-extra validacao [dias] resumo do seu uso para mandar a quem conduz o teste

  Opções
    --port <n>                 porta (padrão 4747)
    --no-open                  não abre o navegador

  Configuração: ${CONFIG_FILE}
  Desligar os hooks sem desconectar: HORA_EXTRA=off
`;

switch (cmd) {
  case "help":
  case "ajuda":
    console.log(help);
    break;

  case "start":
  case "abrir": {
    ensureInstall();
    if (await stopIfOutdated()) console.log("Código novo encontrado: reiniciando o Hora Extra.");
    if (await running()) {
      console.log(`Hora Extra já está no ar: ${URL_}`);
      openBrowser(URL_);
      break;
    }
    const s = await serve({ quiet: false });
    if (!Object.keys(loadConfig().projects).length) {
      console.log("\nNenhum projeto ligado ainda. Na pasta do seu projeto, rode:  hora-extra connect");
      console.log("Ou veja uma empresa de exemplo:  hora-extra demo\n");
    }
    if (s) openBrowser(s.url);
    break;
  }

  case "serve": // usado pelo hook para subir em segundo plano
    ensureInstall(); // mantém o hook copiado em dia com esta versão
    await serve({ quiet: true });
    break;

  case "connect":
  case "conectar": {
    const mode = modeFromFlags();
    const dir = path.resolve(positional[1] ?? process.cwd());
    try {
      const r = connect(dir, mode);
      const where = mode === "global" ? "todos os seus projetos" : dir;
      console.log(r.alreadyConnected ? `Já estava ligado: ${where}` : `Ligado: ${where}`);
      console.log(`Hooks em ${r.file}`);
      if (mode === "local") console.log("Só para você (settings.local.json, fora do git). Para o time todo: hora-extra connect --shared");
      console.log(`\nAbra o escritório com:  hora-extra   (ou hx)\nE use o Claude Code nessa pasta. Sessões já abertas precisam ser reiniciadas.`);
    } catch (err) {
      console.error(err.message);
      process.exit(1);
    }
    break;
  }

  case "disconnect":
  case "desconectar": {
    const dir = path.resolve(positional[1] ?? process.cwd());
    const files = disconnect(dir, flag("global") ? "global" : undefined);
    console.log(files.length ? `Desligado. Hooks removidos de:\n  ${files.join("\n  ")}` : "Nada para desligar nessa pasta.");
    break;
  }

  case "demo": {
    ensureInstall();
    await stopIfOutdated();
    const up = await running();
    // Servidor em processo separado: se ele reiniciar (código atualizado), a simulação continua.
    if (!up) {
      spawn(process.execPath, [import.meta.filename, "serve", "--port", String(port)], { detached: true, stdio: "ignore", env: process.env }).unref();
      for (let i = 0; i < 40 && !(await running()); i++) await new Promise((r) => setTimeout(r, 150));
    }
    const { runDemo, ensureDemoProject } = await import("../src/demo.mjs");
    const dir = ensureDemoProject();
    const c = loadConfig();
    c.projects[dir] ??= { connected: null, agents: {} };
    saveConfig(c);
    console.log(`Empresa de exemplo trabalhando em ${URL_}  (Ctrl+C para parar)`);
    openBrowser(URL_);
    await runDemo(port, { speed: Number(opt("speed") || 1) });
    break;
  }

  case "exemplo": {
    const { mkdirSync } = await import("node:fs");
    const { installBlueprint } = await import("../src/blueprints.mjs");
    const dir = path.resolve(positional[1] ?? "exemplo-contas-a-pagar");
    mkdirSync(dir, { recursive: true });
    const r = installBlueprint(dir, "contas-a-pagar", { samples: true });
    connect(dir, "local");
    console.log(`Setor Financeiro (Contas a Pagar) pronto em ${dir}`);
    console.log(`  ${r.written.length} arquivos criados${r.skipped.length ? `, ${r.skipped.length} já existiam e ficaram como estavam` : ""}.`);
    console.log(`\nPara ver funcionando:\n  1. hx                          (abre o prédio)\n  2. cd "${dir}"\n  3. claude, e peça: /rotina-contas-a-pagar\n`);
    console.log(`Para rodar sozinho todo dia, veja ${path.join(dir, "financeiro", "LEIA-ME.md")}`);
    break;
  }

  case "validacao":
  case "validação": {
    const { readFileSync } = await import("node:fs");
    const { summarize } = await import("../src/validacao.mjs");
    const { HOME } = await import("../src/config.mjs");
    let raw = {};
    try { raw = JSON.parse(readFileSync(path.join(HOME, "uso.json"), "utf8")); } catch {}
    const days = Math.max(1, Math.min(120, Number(positional[1]) || 14));
    const demo = path.join(HOME, "demo") + path.sep;
    console.log(`\n${summarize(raw, days, (dir) => !dir.startsWith(demo)).text}\n`);
    console.log("Copie o texto acima e mande para quem está conduzindo o teste. Ele não tem nomes de projetos, de agents nem conversas.\n");
    break;
  }

  case "status": {
    const up = await running();
    console.log(up ? `No ar: ${URL_}` : "Fora do ar. Abra com: hora-extra");
    const c = loadConfig();
    if (c.global) console.log(`Ligado em todos os projetos (${settingsFile("", "global")})`);
    const list = Object.entries(c.projects);
    if (!list.length) console.log("Nenhum projeto ligado.");
    for (const [dir, p] of list) console.log(`  ${p.connected ? "ligado " : "        "} ${dir}${p.connected ? ` (${p.connected})` : ""}`);
    break;
  }

  default:
    console.log(`Comando desconhecido: ${cmd}`);
    console.log(help);
    process.exit(1);
}
