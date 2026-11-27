// Lê a equipe de um projeto: agents e skills do projeto e os pessoais (~/.claude).
import { readFileSync, readdirSync, existsSync, statSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";

const USER_CLAUDE = process.env.HORA_EXTRA_USER_CLAUDE || path.join(homedir(), ".claude");

export function frontmatter(file) {
  const out = {};
  let text;
  try {
    text = readFileSync(file, "utf8");
  } catch {
    return out;
  }
  const m = text.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  if (!m) return out;
  for (const line of m[1].split(/\r?\n/)) {
    const kv = line.match(/^([\w-]+):\s*(.*)$/);
    if (kv) out[kv[1]] = kv[2].replace(/^["']|["']$/g, "");
  }
  return out;
}

const isDir = (p) => {
  try {
    return statSync(p).isDirectory();
  } catch {
    return false;
  }
};

function readAgents(dir, source) {
  if (!isDir(dir)) return [];
  return readdirSync(dir)
    .filter((f) => f.endsWith(".md"))
    .sort()
    .map((f) => {
      const fm = frontmatter(path.join(dir, f));
      return {
        name: fm.name || f.replace(/\.md$/, ""),
        description: fm.description || "",
        tools: (fm.tools || "").split(",").map((s) => s.trim()).filter(Boolean),
        model: fm.model || null,
        source,
      };
    });
}

function readSkills(dir, source) {
  if (!isDir(dir)) return [];
  const out = [];
  for (const d of readdirSync(dir).sort()) {
    const file = path.join(dir, d, "SKILL.md");
    if (!existsSync(file)) continue;
    const fm = frontmatter(file);
    out.push({ name: fm.name || d, description: fm.description || "", hint: fm["argument-hint"] || "", source });
  }
  return out;
}

function readCommands(dir, source) {
  if (!isDir(dir)) return [];
  return readdirSync(dir)
    .filter((f) => f.endsWith(".md"))
    .sort()
    .map((f) => {
      const fm = frontmatter(path.join(dir, f));
      return { name: f.replace(/\.md$/, ""), description: fm.description || "", hint: fm["argument-hint"] || "", source };
    });
}

function uniqueByName(list) {
  const seen = new Set();
  return list.filter((x) => (seen.has(x.name) ? false : (seen.add(x.name), true)));
}

export function loadRoster(projectDir) {
  const proj = path.join(projectDir, ".claude");
  const agents = uniqueByName([
    ...readAgents(path.join(proj, "agents"), "projeto"),
    ...readAgents(path.join(USER_CLAUDE, "agents"), "pessoal"),
  ]);
  const skills = uniqueByName([
    ...readSkills(path.join(proj, "skills"), "projeto"),
    ...readCommands(path.join(proj, "commands"), "projeto"),
    ...readSkills(path.join(USER_CLAUDE, "skills"), "pessoal"),
    ...readCommands(path.join(USER_CLAUDE, "commands"), "pessoal"),
  ]);
  return { agents, skills };
}

export function watchDirs(projectDir) {
  return [
    path.join(projectDir, ".claude", "agents"),
    path.join(projectDir, ".claude", "skills"),
    path.join(projectDir, ".claude", "commands"),
    path.join(projectDir, ".claude", "hora-extra"),
  ].filter(isDir);
}
