// Configuração do usuário em ~/.hora-extra/config.json.
import { readFileSync, writeFileSync, mkdirSync, existsSync, renameSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";

export const HOME = process.env.HORA_EXTRA_HOME || path.join(homedir(), ".hora-extra");
export const CONFIG_FILE = path.join(HOME, "config.json");

export const DEFAULTS = {
  port: 4747,
  theme: "madeira",
  boss: { name: "Você", shirt: "#1d2440", hair: "#1a1a22", skin: "#e0a77f" },
  projects: {},
};

export const PROJECT_DEFAULTS = {
  name: null, // nome do escritório; null = nome da pasta
  theme: null, // null = tema padrão
  connected: null, // "local" | "shared" | "global"
  agents: {}, // nome -> { nickname, shirt, hair, skin }
  persona: "normal", // ver src/personas.mjs
  personaInClaude: false, // o Claude entra no clima na conversa
  limites: null, // ver src/limits.mjs
};

export function loadConfig() {
  let raw = {};
  try {
    raw = JSON.parse(readFileSync(CONFIG_FILE, "utf8"));
  } catch {
    // Primeira vez com o nome novo: aproveita a configuração do nome antigo (~/.escritorio).
    if (!process.env.HORA_EXTRA_HOME) {
      try { raw = JSON.parse(readFileSync(path.join(homedir(), ".escritorio", "config.json"), "utf8")); } catch {}
    }
  }
  return {
    ...DEFAULTS,
    ...raw,
    boss: { ...DEFAULTS.boss, ...raw.boss },
    projects: raw.projects ?? {},
  };
}

export function saveConfig(cfg) {
  mkdirSync(HOME, { recursive: true });
  const tmp = CONFIG_FILE + ".tmp";
  writeFileSync(tmp, JSON.stringify(cfg, null, 2) + "\n");
  renameSync(tmp, CONFIG_FILE);
}

export function projectConfig(cfg, dir) {
  return { ...PROJECT_DEFAULTS, ...cfg.projects[dir], agents: { ...cfg.projects[dir]?.agents } };
}

export function updateProject(dir, patch) {
  const cfg = loadConfig();
  cfg.projects[dir] = { ...projectConfig(cfg, dir), ...patch };
  saveConfig(cfg);
  return cfg;
}

export function hasHome() {
  return existsSync(HOME);
}
