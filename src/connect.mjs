// Liga e desliga projetos do escritório, editando os hooks do Claude Code.
//   local  -> <projeto>/.claude/settings.local.json  (só você; fica fora do git via .git/info/exclude)
//   shared -> <projeto>/.claude/settings.json        (todo o time que clonar o repo)
//   global -> ~/.claude/settings.json                 (todos os seus projetos)
import { readFileSync, writeFileSync, mkdirSync, copyFileSync, existsSync, statSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import { HOME, loadConfig, saveConfig, projectConfig } from "./config.mjs";

const HERE = import.meta.dirname;
const HOOK_SRC = path.join(HERE, "hook.mjs");
const HOOK_DST = path.join(HOME, "hook.mjs");
const PERSONA_DST = path.join(HOME, "persona-hook.mjs");
const MARK = "/.hora-extra/";
const LEGACY_MARK = "/.escritorio/"; // nome antigo do projeto

export const EVENTS = [
  "SessionStart", "UserPromptSubmit", "PreToolUse", "PostToolUse", "PostToolUseFailure",
  "SubagentStart", "SubagentStop", "Notification", "Stop", "SessionEnd",
];
const WITH_MATCHER = new Set(["PreToolUse", "PostToolUse", "PostToolUseFailure"]);

// Copia o hook para um lugar fixo (~/.hora-extra) e anota onde está o executável,
// para o hook conseguir subir o servidor sozinho.
export function ensureInstall() {
  mkdirSync(HOME, { recursive: true });
  copyFileSync(HOOK_SRC, HOOK_DST);
  copyFileSync(path.join(HERE, "persona-hook.mjs"), PERSONA_DST);
  copyFileSync(path.join(HERE, "personas.mjs"), path.join(HOME, "personas.mjs"));
  copyFileSync(path.join(HERE, "limits.mjs"), path.join(HOME, "limits.mjs"));
  copyFileSync(path.join(HERE, "version.mjs"), path.join(HOME, "version.mjs"));
  copyFileSync(path.join(HERE, "mcp-launcher.mjs"), path.join(HOME, "mcp-launcher.mjs"));
  writeFileSync(
    path.join(HOME, "install.json"),
    JSON.stringify({ bin: path.resolve(HERE, "..", "bin", "hora-extra.mjs"), version: 1 }, null, 2) + "\n",
  );
  const cfg = loadConfig();
  if (!existsSync(path.join(HOME, "config.json"))) saveConfig(cfg);
  return HOOK_DST;
}

export function settingsFile(dir, mode) {
  if (mode === "global") return path.join(homedir(), ".claude", "settings.json");
  return path.join(dir, ".claude", mode === "shared" ? "settings.json" : "settings.local.json");
}

function readSettings(file) {
  if (!existsSync(file)) return {};
  const text = readFileSync(file, "utf8");
  try {
    return JSON.parse(text || "{}");
  } catch {
    throw new Error(`Não consegui ler ${file}: o JSON está inválido. Corrija o arquivo e tente de novo.`);
  }
}

function writeSettings(file, data) {
  mkdirSync(path.dirname(file), { recursive: true });
  if (existsSync(file)) copyFileSync(file, file + ".bak-hora-extra");
  writeFileSync(file, JSON.stringify(data, null, 2) + "\n");
}

const isOurs = (entry) => {
  const s = JSON.stringify(entry);
  return s.includes(JSON.stringify(HOME).slice(1, -1)) || s.includes(MARK) || s.includes(LEGACY_MARK);
};

export function isConnected(file) {
  try {
    return Object.values(readSettings(file).hooks ?? {}).some((list) => list.some(isOurs));
  } catch {
    return false;
  }
}

export function validateProjectDir(dir) {
  if (!dir || !path.isAbsolute(dir)) throw new Error("Informe o caminho completo da pasta do projeto.");
  let st;
  try {
    st = statSync(dir);
  } catch {
    throw new Error(`A pasta ${dir} não existe.`);
  }
  if (!st.isDirectory()) throw new Error(`${dir} não é uma pasta.`);
  if (path.resolve(dir) === homedir()) throw new Error("Escolha a pasta de um projeto, não a sua pasta pessoal. Para todos os projetos, use o modo global.");
}

// Garante que o settings.local.json não vá para o repositório, sem mexer no .gitignore do time.
function excludeFromGit(dir) {
  const exclude = path.join(dir, ".git", "info", "exclude");
  if (!existsSync(path.join(dir, ".git"))) return;
  try {
    const cur = existsSync(exclude) ? readFileSync(exclude, "utf8") : "";
    if (cur.includes(".claude/settings.local.json")) return;
    mkdirSync(path.dirname(exclude), { recursive: true });
    writeFileSync(exclude, cur + (cur && !cur.endsWith("\n") ? "\n" : "") + ".claude/settings.local.json\n");
  } catch {}
}

export function connect(dir, mode = "local") {
  dir = path.resolve(dir);
  if (mode !== "global") validateProjectDir(dir);
  ensureInstall();
  const file = settingsFile(dir, mode);
  const settings = readSettings(file);
  settings.hooks ??= {};
  const command = `node "${HOOK_DST}"`;
  let added = 0;
  for (const ev of EVENTS) {
    // Troca os nossos hooks antigos (outro caminho ou nome antigo) pelos atuais.
    const list = (settings.hooks[ev] ??= []);
    const current = list.filter(isOurs).every((e) => JSON.stringify(e).includes(JSON.stringify(HOME).slice(1, -1)));
    if (list.some(isOurs) && current) continue;
    settings.hooks[ev] = list.filter((e) => !isOurs(e));
    const fresh = settings.hooks[ev];
    const hook = { type: "command", command, timeout: 5, async: true };
    fresh.push(WITH_MATCHER.has(ev) ? { matcher: "*", hooks: [hook] } : { hooks: [hook] });
    // Personalidade: precisa ser síncrono para o contexto chegar ao Claude.
    if (ev === "UserPromptSubmit") fresh.push({ hooks: [{ type: "command", command: `node "${PERSONA_DST}"`, timeout: 3 }] });
    added++;
  }
  writeSettings(file, settings);
  if (mode === "local") excludeFromGit(dir);
  if (mode !== "global") {
    const cfg = loadConfig();
    cfg.projects[dir] = { ...projectConfig(cfg, dir), connected: mode };
    saveConfig(cfg);
  } else {
    const cfg = loadConfig();
    cfg.global = true;
    saveConfig(cfg);
  }
  return { file, added, alreadyConnected: added === 0 };
}

export function disconnect(dir, mode) {
  dir = path.resolve(dir);
  const modes = mode ? [mode] : ["local", "shared"];
  const touched = [];
  for (const m of modes) {
    const file = settingsFile(dir, m);
    if (!existsSync(file)) continue;
    const settings = readSettings(file);
    if (!settings.hooks) continue;
    let removed = 0;
    for (const ev of Object.keys(settings.hooks)) {
      const before = settings.hooks[ev].length;
      settings.hooks[ev] = settings.hooks[ev].filter((e) => !isOurs(e));
      removed += before - settings.hooks[ev].length;
      if (!settings.hooks[ev].length) delete settings.hooks[ev];
    }
    if (!Object.keys(settings.hooks).length) delete settings.hooks;
    if (removed) {
      writeSettings(file, settings);
      touched.push(file);
    }
  }
  const cfg = loadConfig();
  if (mode === "global") cfg.global = false;
  else if (cfg.projects[dir]) cfg.projects[dir].connected = null;
  saveConfig(cfg);
  return touched;
}
