// Uso diário por projeto, guardado em ~/.hora-extra/uso.json (fica só na sua máquina).
// Conta pedidos, delegações, ferramentas e skills pelos eventos dos hooks, e tokens pelos
// números de uso que o Claude Code grava no transcript. Nunca lê o conteúdo das mensagens.
import { readFileSync, writeFileSync, mkdirSync, renameSync, openSync, readSync, closeSync, statSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import { HOME } from "./config.mjs";

const FILE = () => path.join(HOME, "uso.json");
const KEEP_DAYS = 120;

export const dayKey = (t = Date.now()) => {
  const d = new Date(t);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

const blank = () => ({ pedidos: 0, delegacoes: 0, ferramentas: 0, skills: 0, erros: 0, entrada: 0, saida: 0, cache: 0, agents: {} });

export class Usage {
  constructor(file = FILE()) {
    this.file = file;
    let raw = {};
    try { raw = JSON.parse(readFileSync(file, "utf8")); } catch {}
    this.dias = raw.dias ?? {};
    this.lidos = raw.lidos ?? {}; // transcript -> { offset, ids, t }
    this.validacao = raw.validacao ?? {}; // dia -> { métrica: contagem }, para a validação da ideia
    this.timer = null;
  }

  bucket(dir, t) {
    const d = (this.dias[dayKey(t)] ??= {});
    return (d[dir] ??= blank());
  }

  // Uma métrica de validação (ver src/validacao.mjs).
  count(kind, n = 1) {
    const d = (this.validacao[dayKey()] ??= {});
    d[kind] = (d[kind] || 0) + n;
    this.save();
  }

  // "/montar-predio" digitado e a ferramenta Skill logo depois são o mesmo uso.
  montar() {
    if (Date.now() - (this.lastMontar || 0) < 15_000) return;
    this.lastMontar = Date.now();
    this.count("montarUsado");
  }

  // Um evento do hook. `agentName` é o agent que fez a ação (ou null para o Claude principal).
  record(dir, ev, agentName = null) {
    const b = this.bucket(dir, ev.t || Date.now());
    switch (ev.event) {
      case "UserPromptSubmit":
        if (!ev.prompt?.startsWith("<task-notification>")) b.pedidos += 1;
        if ((ev.prompt || "").startsWith("/montar-predio")) this.montar();
        break;
      case "PreToolUse":
        b.ferramentas += 1;
        if (ev.tool === "Agent" || ev.tool === "Task") {
          b.delegacoes += 1;
          const a = (b.agents[ev.input?.subagent || "general-purpose"] ??= { tarefas: 0, tokens: 0 });
          a.tarefas += 1;
        }
        if (ev.tool === "Skill") b.skills += 1;
        if (ev.tool === "Skill" && ev.input?.skill === "montar-predio") this.montar();
        break;
      case "PostToolUseFailure":
        b.erros += 1;
        break;
      case "Stop":
        if (ev.transcript) this.readTokens(dir, ev.transcript, null);
        break;
      case "SubagentStop":
        if (ev.agentTranscript) this.readTokens(dir, ev.agentTranscript, agentName || ev.agentType || "general-purpose");
        break;
    }
    // Uso já somado (só o modo demonstração manda assim).
    if (ev.usage && (ev.event === "Stop" || ev.event === "SubagentStop")) {
      const n = (v) => Math.max(0, Math.min(1e7, Number(v) || 0));
      b.entrada += n(ev.usage.entrada); b.saida += n(ev.usage.saida); b.cache += n(ev.usage.cache);
      if (agentName) (b.agents[agentName] ??= { tarefas: 0, tokens: 0 }).tokens += n(ev.usage.entrada) + n(ev.usage.saida);
    }
    this.save();
  }

  // Lê só o que foi acrescentado ao transcript desde a última vez e soma o uso de tokens.
  readTokens(dir, file, agentName) {
    file = path.resolve(String(file));
    if (!allowedTranscript(file)) return;
    let size;
    try { size = statSync(file).size; } catch { return; }
    const seen = this.lidos[file] ?? { offset: 0, ids: [] };
    if (size < seen.offset) seen.offset = 0;
    if (size === seen.offset) return;
    const len = Math.min(size - seen.offset, 64 * 1024 * 1024);
    const buf = Buffer.alloc(len);
    const fd = openSync(file, "r");
    try { readSync(fd, buf, 0, len, seen.offset); } finally { closeSync(fd); }
    const text = buf.toString("utf8");
    const end = text.lastIndexOf("\n");
    if (end < 0) return;
    const ids = new Set(seen.ids);
    for (const line of text.slice(0, end).split("\n")) {
      if (!line.includes('"usage"')) continue;
      let e;
      try { e = JSON.parse(line); } catch { continue; }
      const u = e?.message?.usage;
      if (e?.type !== "assistant" || !u) continue;
      // Uma resposta com vários blocos aparece em várias linhas com o mesmo id e o mesmo uso.
      const id = e.message.id || e.uuid;
      if (id) { if (ids.has(id)) continue; ids.add(id); }
      const b = this.bucket(dir, Date.parse(e.timestamp) || Date.now());
      const entrada = (u.input_tokens || 0) + (u.cache_creation_input_tokens || 0);
      b.entrada += entrada;
      b.saida += u.output_tokens || 0;
      b.cache += u.cache_read_input_tokens || 0;
      if (agentName) {
        const a = (b.agents[agentName] ??= { tarefas: 0, tokens: 0 });
        a.tokens += entrada + (u.output_tokens || 0);
      }
    }
    this.lidos[file] = { offset: seen.offset + Buffer.byteLength(text.slice(0, end + 1)), ids: [...ids].slice(-200), t: Date.now() };
  }

  save() {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.flush(), 1500);
  }

  flush() {
    clearTimeout(this.timer);
    const cutoff = dayKey(Date.now() - KEEP_DAYS * 86_400_000);
    for (const d of Object.keys(this.dias)) if (d < cutoff) delete this.dias[d];
    for (const d of Object.keys(this.validacao)) if (d < cutoff) delete this.validacao[d];
    const old = Date.now() - 14 * 86_400_000;
    for (const [f, v] of Object.entries(this.lidos)) if (v.t < old) delete this.lidos[f];
    try {
      mkdirSync(path.dirname(this.file), { recursive: true });
      writeFileSync(this.file + ".tmp", JSON.stringify({ dias: this.dias, lidos: this.lidos, validacao: this.validacao }) + "\n");
      renameSync(this.file + ".tmp", this.file);
    } catch {}
  }

  // Resumo para o painel: últimos `days` dias, só dos projetos aceitos por `keep(dir)`.
  report(days = 14, keep = () => true) {
    const sum = (a, b) => {
      for (const k of ["pedidos", "delegacoes", "ferramentas", "skills", "erros", "entrada", "saida", "cache"]) a[k] += b[k] || 0;
      return a;
    };
    const porDia = [];
    for (let i = days - 1; i >= 0; i--) {
      const dia = dayKey(Date.now() - i * 86_400_000);
      const tot = blank();
      for (const [dir, b] of Object.entries(this.dias[dia] ?? {})) if (keep(dir)) sum(tot, b);
      delete tot.agents;
      porDia.push({ dia, ...tot });
    }
    const agentsHoje = [];
    for (const [dir, b] of Object.entries(this.dias[dayKey()] ?? {})) {
      if (!keep(dir)) continue;
      for (const [name, a] of Object.entries(b.agents)) agentsHoje.push({ dir, name, ...a });
    }
    agentsHoje.sort((a, b) => b.tarefas - a.tarefas || b.tokens - a.tokens);
    return { porDia, agentsHoje: agentsHoje.slice(0, 8) };
  }

  // Soma de um projeto nos últimos `days` dias (1 = hoje).
  totals(dir, days = 1) {
    const tot = blank();
    for (let i = 0; i < days; i++) {
      const b = this.dias[dayKey(Date.now() - i * 86_400_000)]?.[dir];
      if (b) for (const k of Object.keys(tot)) if (k !== "agents") tot[k] += b[k] || 0;
    }
    delete tot.agents;
    return tot;
  }
}

// Só lê transcripts do próprio Claude Code (~/.claude ou CLAUDE_CONFIG_DIR).
function allowedTranscript(file) {
  if (!file.endsWith(".jsonl")) return false;
  const roots = [path.join(homedir(), ".claude"), process.env.CLAUDE_CONFIG_DIR].filter(Boolean).map((r) => path.resolve(r) + path.sep);
  const f = process.platform === "win32" ? file.toLowerCase() : file;
  return roots.some((r) => f.startsWith(process.platform === "win32" ? r.toLowerCase() : r));
}
