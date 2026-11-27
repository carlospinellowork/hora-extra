// Estado de um escritório (um por projeto): quem está trabalhando, em quê, e o feed.
import path from "node:path";
import { loadRoster } from "./roster.mjs";

export const LEAD = "claude";
export const BOSS = "voce";
const FEED_MAX = 200;
export const SKILL_GLOW_MS = 12_000;
const STALE_MS = 10 * 60_000;

function describeTool(tool, i = {}) {
  switch (tool) {
    case "Read": return `Lendo ${i.file ?? "um arquivo"}`;
    case "Edit": case "MultiEdit": return `Editando ${i.file ?? "um arquivo"}`;
    case "Write": return `Escrevendo ${i.file ?? "um arquivo"}`;
    case "NotebookEdit": return `Editando notebook ${i.file ?? ""}`.trim();
    case "Bash": case "PowerShell": return i.description || `Terminal: ${i.command ?? ""}`;
    case "Grep": return `Procurando "${i.pattern ?? ""}"`;
    case "Glob": return `Listando ${i.pattern ?? "arquivos"}`;
    case "WebSearch": return `Pesquisando na web: ${i.query ?? ""}`;
    case "WebFetch": return `Lendo página ${i.url ?? ""}`;
    case "Agent": case "Task": return `Chamando ${i.subagent ?? "general-purpose"}${i.description ? `: ${i.description}` : ""}`;
    case "Skill": return `Abrindo a skill /${i.skill}`;
    case "TodoWrite": case "TaskCreate": case "TaskUpdate": return "Atualizando a lista de tarefas";
    case "TaskStop": return "Parando uma tarefa";
    case "AskUserQuestion": return "Fazendo uma pergunta para você";
    case "ToolSearch": return "Procurando ferramentas";
    default: return tool?.startsWith("mcp__") ? describeMcp(tool) : `Usando ${tool}`;
  }
}

// mcp__glpi__glpi_search_itil -> "Usando GLPI: search itil"; mcp__claude_ai_Slack__x -> "Usando Slack: x".
function describeMcp(tool) {
  const [, server = "", name = ""] = tool.split("__");
  const nice = server.replace(/^claude_ai_/, "").replace(/_/g, " ");
  const label = nice.length <= 4 ? nice.toUpperCase() : nice[0].toUpperCase() + nice.slice(1);
  const action = name.replace(new RegExp(`^${nice.replace(/ /g, "_")}_`, "i"), "").replace(/_/g, " ");
  return action ? `Usando ${label}: ${action}` : `Usando ${label}`;
}

// Avisos do Claude Code chegam em inglês.
function translate(msg) {
  if (!msg) return "Precisa de você";
  const perm = msg.match(/permission to use (.+)$/i);
  if (perm) return `Precisa da sua permissão para usar ${perm[1]}`;
  if (/waiting for your input/i.test(msg)) return "Esperando sua resposta";
  return msg;
}

export class Office {
  constructor(dir) {
    this.dir = dir;
    this.id = Office.idOf(dir);
    this.name = path.basename(dir) || dir;
    this.roster = loadRoster(dir);
    this.lead = { status: "idle", activity: "Esperando um pedido", since: Date.now(), session: null };
    this.boss = { lastPrompt: 0, prompt: null, prompts: 0 };
    this.agents = {};
    this.skills = {};
    this.feed = [];
    this.stats = { events: 0, toolCalls: 0, delegations: 0, startedAt: Date.now() };
    this.lastEvent = 0;
    this.instanceType = new Map(); // tool_use_id ou agent_id -> nome do agent
    this.pendingByType = new Map(); // nome -> [tool_use_id] ainda sem agent_id
    this.boundToolUse = new Set();
    for (const a of this.roster.agents) this.agent(a.name);
  }

  static idOf(dir) {
    let h = 5381;
    for (const c of dir) h = ((h << 5) + h + c.charCodeAt(0)) | 0;
    return (h >>> 0).toString(36);
  }

  reloadRoster() {
    const before = JSON.stringify(this.roster);
    this.roster = loadRoster(this.dir);
    for (const a of this.roster.agents) this.agent(a.name).visitor = false;
    if (JSON.stringify(this.roster) !== before) this.push(LEAD, "session", "A equipe foi atualizada");
  }

  agent(name) {
    if (!this.agents[name]) {
      const known = this.roster.agents.some((a) => a.name === name);
      this.agents[name] = {
        status: "idle", task: null, activity: null, since: Date.now(), lastEvent: 0,
        runs: 0, tools: 0, instances: [], visitor: !known, history: [],
      };
    }
    return this.agents[name];
  }

  push(who, kind, text) {
    this.feed.push({ t: Date.now(), who, kind, text });
    if (this.feed.length > FEED_MAX) this.feed.splice(0, this.feed.length - FEED_MAX);
  }

  setLead(status, activity) {
    Object.assign(this.lead, { status, activity, since: Date.now() });
  }

  useSkill(name, by) {
    const s = (this.skills[name] ??= { uses: 0, lastUsed: 0, by: null });
    // "/skill" digitado e a ferramenta Skill logo em seguida são o mesmo uso.
    if (Date.now() - s.lastUsed < 5_000) return;
    s.uses += 1;
    s.lastUsed = Date.now();
    s.by = by;
    this.push(by, "skill", `Usou a skill /${name}`);
  }

  start(name, key, task) {
    const a = this.agent(name);
    if (!a.instances.includes(key)) a.instances.push(key);
    this.instanceType.set(key, name);
    a.status = "working";
    a.since = a.lastEvent = Date.now();
    a.runs += 1;
    if (task) {
      a.task = task;
      a.history.unshift({ t: Date.now(), task });
      a.history.splice(8);
    }
    a.activity = "Lendo o pedido";
    this.stats.delegations += 1;
    this.push(name, "start", task ? `Começou: ${task}` : "Começou a trabalhar");
  }

  end(key, failed) {
    const name = this.instanceType.get(key);
    if (!name) return;
    this.instanceType.delete(key);
    const a = this.agent(name);
    a.instances = a.instances.filter((k) => k !== key);
    if (a.instances.length === 0) {
      a.status = "idle";
      a.activity = null;
      a.since = Date.now();
    }
    this.push(name, failed ? "error" : "done", failed ? "Parou com erro" : "Entregou o trabalho");
  }

  actorOf(ev) {
    if (ev.agentId) return this.instanceType.get(ev.agentId) ?? ev.agentType ?? LEAD;
    return LEAD;
  }

  handle(ev) {
    this.stats.events += 1;
    this.lastEvent = Date.now();
    const who = this.actorOf(ev);
    const i = ev.input ?? {};
    if (ev.session && who === LEAD) this.lead.session = ev.session.slice(0, 8);

    switch (ev.event) {
      case "SessionStart":
        this.setLead("idle", "Sessão aberta, esperando um pedido");
        this.push(LEAD, "session", "Abriu uma sessão");
        break;

      case "UserPromptSubmit": {
        // Resultado de tarefa em segundo plano: encerra a instância e não vira pedido.
        if (ev.prompt?.startsWith("<task-notification>")) {
          const id = ev.prompt.match(/<task-id>([^<]+)<\/task-id>/)?.[1];
          const name = id && this.instanceType.get(id);
          if (name) this.end(id, false);
          this.setLead("thinking", "Lendo o resultado de uma tarefa");
          this.push(LEAD, "done", name ? `Recebeu o resultado de ${name}` : "Recebeu o resultado de uma tarefa");
          break;
        }
        const slash = ev.prompt?.match(/^\/([\w:-]+)/);
        if (slash) this.useSkill(slash[1], BOSS);
        this.setLead("thinking", "Lendo seu pedido");
        Object.assign(this.boss, { lastPrompt: Date.now(), prompt: ev.prompt || "Novo pedido", prompts: this.boss.prompts + 1 });
        this.push(BOSS, "prompt", ev.prompt || "Novo pedido");
        break;
      }

      case "PreToolUse": {
        this.stats.toolCalls += 1;
        const text = describeTool(ev.tool, i);
        if (ev.tool === "Agent" || ev.tool === "Task") {
          const target = i.subagent || "general-purpose";
          const key = ev.toolUseId || `tu-${Date.now()}`;
          const q = this.pendingByType.get(target) ?? [];
          q.push(key);
          this.pendingByType.set(target, q);
          this.start(target, key, i.description || i.prompt);
        }
        if (ev.tool === "Skill" && i.skill) this.useSkill(i.skill, who);
        if (ev.tool === "TaskStop" && i.taskId && this.instanceType.has(i.taskId)) this.end(i.taskId, false);
        if (ev.tool === "AskUserQuestion" && who === LEAD) this.setLead("waiting", text);
        else if (who === LEAD) this.setLead("working", text);
        else {
          const a = this.agent(who);
          a.activity = text;
          a.tools += 1;
          a.lastEvent = Date.now();
          if (a.status !== "working") { a.status = "working"; a.since = Date.now(); }
        }
        this.push(who, "tool", text);
        break;
      }

      case "PostToolUse":
      case "PostToolUseFailure": {
        if ((ev.tool === "Agent" || ev.tool === "Task") && ev.toolUseId) {
          const target = this.instanceType.get(ev.toolUseId);
          if (target) this.pendingByType.set(target, (this.pendingByType.get(target) ?? []).filter((k) => k !== ev.toolUseId));
          // Com SubagentStart já visto, o fim vem no SubagentStop (agents em segundo plano retornam antes).
          if (!this.boundToolUse.has(ev.toolUseId)) this.end(ev.toolUseId, ev.failed);
        }
        if (ev.failed) this.push(who, "error", `Falhou: ${describeTool(ev.tool, i)}`);
        if (who === LEAD && this.lead.status !== "waiting") this.setLead("thinking", "Pensando no próximo passo");
        break;
      }

      case "SubagentStart": {
        const type = ev.agentType || "general-purpose";
        const q = this.pendingByType.get(type) ?? [];
        const toolUseId = q.find((k) => !this.boundToolUse.has(k));
        if (toolUseId) {
          this.boundToolUse.add(toolUseId);
          this.pendingByType.set(type, q.filter((k) => k !== toolUseId));
          const a = this.agent(type);
          a.instances = a.instances.map((k) => (k === toolUseId ? ev.agentId : k));
          this.instanceType.delete(toolUseId);
          this.instanceType.set(ev.agentId, type);
        } else if (ev.agentId && !this.instanceType.has(ev.agentId)) {
          this.start(type, ev.agentId, null);
        }
        break;
      }

      case "SubagentStop":
        if (ev.agentId) this.end(ev.agentId, false);
        break;

      case "Notification": {
        const msg = translate(ev.message);
        this.setLead("waiting", msg);
        this.push(LEAD, "wait", msg);
        break;
      }

      case "Stop":
        this.setLead("idle", "Terminou, esperando o próximo pedido");
        this.push(LEAD, "done", "Terminou o turno");
        break;

      case "SessionEnd":
        this.setLead("idle", "Sessão encerrada");
        for (const key of [...this.instanceType.keys()]) this.end(key, false);
        this.push(LEAD, "session", "Encerrou a sessão");
        break;
    }
  }

  // Agent sem nenhum evento há 10 minutos: perdeu o aviso de fim.
  sweep() {
    let changed = false;
    const now = Date.now();
    for (const a of Object.values(this.agents)) {
      if (a.status !== "working" || now - (a.lastEvent || a.since) < STALE_MS) continue;
      for (const key of [...a.instances]) this.end(key, false);
      Object.assign(a, { instances: [], status: "idle", activity: null });
      changed = true;
    }
    return changed;
  }

  snapshot() {
    const { instanceType, pendingByType, boundToolUse, ...data } = this;
    return { ...data, now: Date.now(), skillGlowMs: SKILL_GLOW_MS };
  }

  summary() {
    const working = Object.values(this.agents).filter((a) => a.status === "working").length;
    return { id: this.id, dir: this.dir, name: this.name, lastEvent: this.lastEvent, working, lead: this.lead.status };
  }
}
