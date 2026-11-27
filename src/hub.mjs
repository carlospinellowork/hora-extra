// Hub de criação: lê e grava os arquivos de agent do projeto (.claude/agents/<nome>.md)
// no formato normal do Claude Code. Campos que o Hora Extra não conhece são mantidos.
import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import path from "node:path";

export const AGENT_NAME = /^[a-z0-9][a-z0-9-]{0,62}$/;
export const MODELS = ["inherit", "sonnet", "opus", "haiku"];
const TOOL = /^[\w*()\-:.]+$/;
const OURS = new Set(["name", "description", "tools", "model"]);

export function agentFile(dir, name) {
  if (!AGENT_NAME.test(name ?? "")) throw new Error("Nome inválido: use letras minúsculas, números e hífen (ex.: conferente-de-notas).");
  return path.join(dir, ".claude", "agents", `${name}.md`);
}

function split(text) {
  const m = text.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?/);
  return m ? { head: m[1].split(/\r?\n/), body: text.slice(m[0].length) } : { head: [], body: text };
}
const unquote = (s) => {
  s = s.trim();
  if (s.startsWith('"') && s.endsWith('"')) { try { return JSON.parse(s); } catch {} }
  return s.replace(/^["']|["']$/g, "");
};

export function readAgent(dir, name) {
  const file = agentFile(dir, name);
  if (!existsSync(file)) return null;
  const { head, body } = split(readFileSync(file, "utf8"));
  const fm = {};
  for (const line of head) {
    const kv = line.match(/^([\w-]+):\s*(.*)$/);
    if (kv) fm[kv[1]] = unquote(kv[2]);
  }
  return {
    name,
    description: fm.description || "",
    model: fm.model || "inherit",
    tools: (fm.tools || "").split(",").map((s) => s.trim()).filter(Boolean),
    prompt: body.trim(),
  };
}

// Grava o agent. Com create=true, recusa se já existir um com o mesmo nome.
export function writeAgent(dir, input, { create = false } = {}) {
  const name = String(input.name ?? "").trim();
  const file = agentFile(dir, name);
  if (create && existsSync(file)) throw new Error(`Já existe um agent chamado ${name}.`);
  const description = String(input.description ?? "").replace(/\s+/g, " ").trim().slice(0, 600);
  if (!description) throw new Error("Escreva uma descrição: é por ela que o Claude decide quando chamar o agent.");
  const model = MODELS.includes(input.model) ? input.model : "inherit";
  const tools = [...new Set((Array.isArray(input.tools) ? input.tools : []).map((t) => String(t).trim()).filter((t) => TOOL.test(t)))].slice(0, 40);
  const prompt = String(input.prompt ?? "").replace(/\r\n/g, "\n").trim().slice(0, 20_000);

  // Mantém os campos de frontmatter que não são nossos (e as linhas de continuação deles).
  let keep = [];
  if (existsSync(file)) {
    let skipping = false;
    for (const line of split(readFileSync(file, "utf8")).head) {
      const key = line.match(/^([\w-]+):/)?.[1];
      if (key) skipping = OURS.has(key);
      else if (!/^\s/.test(line)) skipping = false;
      if (!skipping) keep.push(line);
    }
  }
  const head = [`name: ${name}`, `description: ${JSON.stringify(description)}`];
  if (tools.length) head.push(`tools: ${tools.join(", ")}`);
  if (model !== "inherit") head.push(`model: ${model}`);
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, `---\n${[...head, ...keep].join("\n")}\n---\n\n${prompt}\n`);
  return { file, name };
}
