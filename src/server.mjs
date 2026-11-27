// Servidor do Hora Extra: recebe eventos dos hooks, mantém um escritório por projeto
// e transmite tudo em tempo real (SSE) para a página.
import { createServer } from "node:http";
import { readFileSync, existsSync, watch } from "node:fs";
import path from "node:path";
import { homedir } from "node:os";
import { Office } from "./office.mjs";
import { watchDirs } from "./roster.mjs";
import { loadConfig, saveConfig, projectConfig, HOME } from "./config.mjs";
import { connect, disconnect, settingsFile, isConnected } from "./connect.mjs";
import { PERSONAS } from "./personas.mjs";
import { loadBuilding, saveBuilding } from "./building.mjs";
import { readAgent, writeAgent } from "./hub.mjs";
import { installBlueprint, installWizard, listBlueprints, BLUEPRINTS } from "./blueprints.mjs";
import { Usage } from "./usage.mjs";
import { buildId } from "./version.mjs";
import { PAGE_METRICS } from "./validacao.mjs";
import { catalogFor, addIntegration, removeIntegration, integrationStatus, configureIntegration, loginIntegration, CATALOG } from "./integrations.mjs";

const ROOT = path.resolve(import.meta.dirname, "..");
import { sanitizeLimits, tokensUsed, limitState } from "./limits.mjs";

const PUBLIC = path.resolve(import.meta.dirname, "..", "public");
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png" };

export function startServer({ port, quiet = false } = {}) {
  let cfg = loadConfig();
  port = Number(port || cfg.port || 4747);

  const offices = new Map(); // id -> Office
  const watchers = new Map();
  const usage = new Usage();
  const BUILD = buildId(ROOT);
  const isDemo = (dir) => dir.startsWith(path.join(HOME, "demo") + path.sep);
  // Limites do prédio e como está o uso em relação a eles.
  const projectAgents = (o) => o.roster.agents.filter((a) => a.source === "projeto").length;
  function limitsOf(o) {
    const limites = sanitizeLimits(projectConfig(loadConfig(), o.dir).limites ?? {});
    const usado = tokensUsed(usage.dias, o.dir);
    return { limites, usado, estado: limitState(limites, usado, projectAgents(o)) };
  }
  function checkAgentRoom(o, novos) {
    const { limites } = limitsOf(o);
    if (limites.agents && projectAgents(o) + novos > limites.agents) {
      throw new Error(`Este prédio já está no limite de ${limites.agents} agents. Aumente em Organizar prédio > Limites.`);
    }
  }

  function officeFor(dir) {
    dir = path.resolve(dir);
    const id = Office.idOf(dir);
    let o = offices.get(id);
    if (!o) {
      o = new Office(dir);
      offices.set(id, o);
      watchRoster(o);
      if (!cfg.projects[dir]) {
        cfg = loadConfig();
        cfg.projects[dir] = projectConfig(cfg, dir);
        saveConfig(cfg);
      }
      broadcastProjects();
    }
    return o;
  }

  function watchRoster(o) {
    for (const w of watchers.get(o.id) ?? []) try { w.close(); } catch {}
    let t;
    const list = [];
    for (const d of watchDirs(o.dir)) {
      try {
        list.push(watch(d, { recursive: true }, () => {
          clearTimeout(t);
          t = setTimeout(() => { reload(o); broadcast(o); }, 250);
        }));
      } catch {}
    }
    watchers.set(o.id, list);
  }


  function projectsList() {
    cfg = loadConfig();
    return [...offices.values()]
      .map((o) => {
        const pc = projectConfig(cfg, o.dir);
        const connected = isConnected(settingsFile(o.dir, "local")) || isConnected(settingsFile(o.dir, "shared")) || !!cfg.global;
        const demo = o.dir.startsWith(path.join(HOME, "demo") + path.sep);
        return { ...o.summary(), title: pc.name || o.name, theme: pc.theme || cfg.theme, connected, demo };
      })
      .sort((a, b) => b.lastEvent - a.lastEvent || a.title.localeCompare(b.title));
  }

  function payload(o) {
    cfg = loadConfig();
    const pc = projectConfig(cfg, o.dir);
    return JSON.stringify({
      office: o.snapshot(),
      settings: { name: pc.name || o.name, theme: pc.theme || cfg.theme, agents: pc.agents, boss: cfg.boss, persona: pc.persona, personaInClaude: pc.personaInClaude },
      personas: Object.fromEntries(Object.entries(PERSONAS).map(([k, v]) => [k, { label: v.label, desc: v.desc }])),
      projects: projectsList(),
      building: loadBuilding(o.dir),
      limits: limitsOf(o),
      blueprints: listBlueprints(),
    });
  }

  // Depois de gravar arquivos pelo hub: relê a equipe e passa a vigiar pastas novas.
  // Relê a equipe. Agent novo que não veio do hub foi criado à mão ou pelo Claude:
  // conta para a validação (o exemplo do demo fica de fora).
  const fromHub = new Map(); // nome -> quando o hub gravou
  function reload(o) {
    const before = new Set(o.roster.agents.map((a) => a.name));
    o.reloadRoster();
    if (isDemo(o.dir)) return;
    for (const a of o.roster.agents) {
      if (before.has(a.name) || a.source !== "projeto") continue;
      if (Date.now() - (fromHub.get(a.name) || 0) > 30_000) usage.count("agentCriadoFora");
    }
  }
  const metric = (o, kind) => { if (!isDemo(o.dir)) usage.count(kind); };

  function refresh(o) {
    reload(o);
    watchRoster(o);
    broadcast(o);
  }

  // ---------- SSE ----------
  const clients = new Map(); // res -> project id (ou null)
  const pending = new Map();

  function send(res, id) {
    const o = id && offices.get(id);
    if (o) res.write(`data: ${payload(o)}\n\n`);
    else res.write(`data: ${JSON.stringify({ office: null, projects: projectsList(), settings: { theme: cfg.theme, boss: cfg.boss } })}\n\n`);
  }

  function broadcast(o) {
    if (pending.has(o.id)) return;
    pending.set(o.id, setTimeout(() => {
      pending.delete(o.id);
      for (const [res, id] of clients) if (id === o.id) send(res, id);
    }, 60));
  }

  let projTimer = null;
  function broadcastProjects() {
    clearTimeout(projTimer);
    projTimer = setTimeout(() => {
      const data = `event: projects\ndata: ${JSON.stringify(projectsList())}\n\n`;
      for (const res of clients.keys()) res.write(data);
    }, 300);
  }

  setInterval(() => {
    for (const res of clients.keys()) res.write(": ping\n\n");
    for (const o of offices.values()) if (o.sweep()) broadcast(o);
  }, 20_000);

  // Projetos conhecidos da configuração aparecem mesmo antes do primeiro evento.
  for (const dir of Object.keys(cfg.projects)) if (existsSync(dir)) officeFor(dir);

  // ---------- HTTP ----------
  const json = (res, code, data) => res.writeHead(code, { "content-type": "application/json" }).end(JSON.stringify(data));

  function readBody(req) {
    return new Promise((resolve, reject) => {
      let body = "";
      req.on("data", (c) => {
        body += c;
        if (body.length > 64_000) { reject(new Error("grande demais")); req.destroy(); }
      });
      req.on("end", () => { try { resolve(JSON.parse(body || "{}")); } catch (e) { reject(e); } });
    });
  }

  // Só aceita escrita vinda do próprio escritório (cabeçalho próprio força preflight
  // em outros sites, que nunca é respondido).
  const trusted = (req) => req.headers["x-hora-extra"] === "1" || req.headers["x-escritorio"] === "1"; // o segundo é do nome antigo

  const server = createServer(async (req, res) => {
    const url = new URL(req.url, "http://localhost");
    const p = url.pathname;

    try {
      if (req.method === "POST") {
        if (!trusted(req)) return json(res, 403, { error: "Origem não permitida" });
        const body = await readBody(req);

        // Pedido do hook ou do `hx` quando o código em disco mudou: grava o uso e sai.
        if (p === "/api/shutdown") {
          json(res, 200, { ok: true });
          usage.flush();
          setTimeout(() => { server.close(); process.exit(0); }, 150);
          return;
        }

        // Telas abertas, para a validação. Só nomes da lista; nada de conteúdo.
        if (p === "/api/metrica") {
          if (PAGE_METRICS.includes(body.kind)) usage.count(body.kind);
          return res.writeHead(204).end();
        }

        if (p === "/event") {
          if (!body.project) return json(res, 400, { error: "Evento sem projeto" });
          const o = officeFor(body.project);
          // Antes do handle: no SubagentStop o office ainda sabe qual agent era.
          usage.record(o.dir, body, body.agentId ? o.instanceType.get(body.agentId) ?? body.agentType : null);
          o.handle(body);
          broadcast(o);
          broadcastProjects();
          return res.writeHead(204).end();
        }

        if (p === "/api/connect") {
          const dir = String(body.dir ?? "").trim().replace(/^~(?=\/|$)/, homedir());
          if (!path.isAbsolute(dir)) return json(res, 400, { error: "Use o caminho completo da pasta, começando com / (ou ~/)." });
          if (!["local", "shared"].includes(body.mode ?? "local")) return json(res, 400, { error: "Modo inválido." });
          const r = connect(dir, body.mode || "local");
          const o = officeFor(dir);
          broadcastProjects();
          return json(res, 200, { ...r, id: o.id });
        }

        if (p === "/api/disconnect") {
          const files = disconnect(body.dir, body.mode);
          broadcastProjects();
          return json(res, 200, { files });
        }

        // Configurar (credenciais ou registro do servidor) e entrar (login no navegador).
        const ic = p.match(/^\/api\/projects\/(\w+)\/integracoes\/([\w-]+)\/(configurar|login)$/);
        if (ic) {
          const o = offices.get(ic[1]);
          if (!o) return json(res, 404, { error: "Projeto não encontrado" });
          if (ic[3] === "configurar") { await configureIntegration(o.dir, ic[2], body.valores ?? {}); metric(o, "integracaoConfigurada"); return json(res, 200, { ok: true }); }
          if (CATALOG[ic[2]]?.kind === "login") await configureIntegration(o.dir, ic[2]);
          return json(res, 200, loginIntegration(o.dir, ic[2]));
        }

        const hub = p.match(/^\/api\/projects\/(\w+)\/(agents|predio|setor|montar|integracoes)$/);
        if (hub) {
          const o = offices.get(hub[1]);
          if (!o) return json(res, 404, { error: "Projeto não encontrado" });
          if (hub[2] === "agents") {
            if (body.create) checkAgentRoom(o, 1);
            fromHub.set(String(body.name ?? "").trim(), Date.now());
            const r = writeAgent(o.dir, body, { create: !!body.create });
            if (body.room !== undefined) {
              const b = loadBuilding(o.dir);
              for (const f of b.andares) for (const s of f.salas) s.agents = s.agents.filter((a) => a !== r.name);
              const room = b.andares.flatMap((f) => f.salas).find((s) => s.id === body.room);
              if (room) room.agents.push(r.name);
              saveBuilding(o.dir, b);
            }
            refresh(o);
            metric(o, body.create ? "agentCriadoHub" : "agentEditadoHub");
            return json(res, 200, { ok: true, name: r.name });
          }
          if (hub[2] === "predio") {
            const b = saveBuilding(o.dir, body.building);
            refresh(o);
            metric(o, "predioSalvo");
            return json(res, 200, { ok: true, building: b });
          }
          if (hub[2] === "setor") {
            const bp = BLUEPRINTS[String(body.id ?? "")];
            if (bp) {
              const novos = Object.keys(bp.files).filter((f) => f.startsWith(".claude/agents/") && !existsSync(path.join(o.dir, f))).length;
              checkAgentRoom(o, novos);
            }
            const r = installBlueprint(o.dir, String(body.id ?? ""));
            refresh(o);
            if (r.written.length) metric(o, "setorInstalado");
            return json(res, 200, { ok: true, written: r.written, skipped: r.skipped });
          }
          if (hub[2] === "integracoes") {
            const andar = String(body.andar ?? ""), id = String(body.id ?? "");
            const r = body.op === "remove" ? await removeIntegration(o.dir, andar, id) : addIntegration(o.dir, andar, id, { agents: body.agents !== false });
            if (body.op !== "remove") metric(o, "integracaoAdicionada");
            refresh(o);
            return json(res, 200, { ok: true, ...r });
          }
          const r = installWizard(o.dir);
          if (r.written.length) metric(o, "montarInstalado");
          refresh(o);
          return json(res, 200, { ok: true, ...r });
        }

        const m = p.match(/^\/api\/projects\/([\w]+)\/settings$/);
        if (m) {
          const o = offices.get(m[1]);
          if (!o) return json(res, 404, { error: "Projeto não encontrado" });
          cfg = loadConfig();
          const pc = projectConfig(cfg, o.dir);
          if (typeof body.name === "string") pc.name = body.name.trim().slice(0, 40) || null;
          if (typeof body.theme === "string") pc.theme = body.theme;
          if (body.agents && typeof body.agents === "object") pc.agents = sanitizeAgents(body.agents);
          if (typeof body.persona === "string" && PERSONAS[body.persona]) pc.persona = body.persona;
          if (typeof body.personaInClaude === "boolean") pc.personaInClaude = body.personaInClaude;
          if (body.limites && typeof body.limites === "object") pc.limites = sanitizeLimits(body.limites);
          cfg.projects[o.dir] = pc;
          if (body.boss && typeof body.boss === "object") cfg.boss = sanitizeLook({ ...cfg.boss, ...body.boss }, true);
          if (body.defaultTheme && typeof body.defaultTheme === "string") cfg.theme = body.defaultTheme;
          saveConfig(cfg);
          for (const [r2, id] of clients) send(r2, id);
          return json(res, 200, { ok: true });
        }
        return json(res, 404, { error: "Rota não encontrada" });
      }

      if (p === "/events") {
        const id = url.searchParams.get("p") || projectsList()[0]?.id || null;
        res.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-cache", connection: "keep-alive" });
        clients.set(res, id);
        send(res, id);
        req.on("close", () => clients.delete(res));
        return;
      }
      if (p === "/api/projects") return json(res, 200, projectsList());
      if (p === "/api/integracoes") return json(res, 200, catalogFor(url.searchParams.get("setor") || ""));
      const is = p.match(/^\/api\/projects\/(\w+)\/integracoes\/([\w-]+)$/);
      if (is) {
        const o = offices.get(is[1]);
        if (!o) return json(res, 404, { error: "Projeto não encontrado" });
        return json(res, 200, await integrationStatus(o.dir, is[2]));
      }
      if (p === "/api/uso") {
        // O exemplo só entra nas contas quando é ele que está na tela.
        const keep = (dir) => url.searchParams.get("demo") === "1" || !isDemo(dir);
        const list = projectsList().filter((x) => keep(x.dir));
        const r = usage.report(14, keep);
        const title = new Map(list.map((x) => [x.dir, x.title]));
        const predios = list.map((x) => {
          const b = loadBuilding(x.dir);
          return {
            id: x.id, title: x.title, demo: x.demo, working: x.working,
            andares: b.andares.length, salas: b.andares.reduce((s, f) => s + f.salas.length, 0),
            agents: offices.get(x.id)?.roster.agents.length ?? 0,
            ...(offices.get(x.id) ? limitsOf(offices.get(x.id)) : {}),
            hoje: usage.totals(x.dir, 1), semana: usage.totals(x.dir, 7),
          };
        });
        const agentsHoje = r.agentsHoje.map(({ dir, ...a }) => ({ ...a, predio: title.get(dir) ?? path.basename(dir) }));
        return json(res, 200, { porDia: r.porDia, agentsHoje, predios });
      }
      const ag = p.match(/^\/api\/projects\/(\w+)\/agents\/([\w-]+)$/);
      if (ag) {
        const o = offices.get(ag[1]);
        const a = o && readAgent(o.dir, ag[2]);
        return a ? json(res, 200, a) : json(res, 404, { error: "Esse agent não é um arquivo do projeto." });
      }
      if (p === "/api/health") return json(res, 200, { ok: true, app: "hora-extra", projects: offices.size, build: BUILD });

      // Arquivos da página
      const file = path.join(PUBLIC, p === "/" ? "index.html" : p === "/3d" ? "3d.html" : p);
      if (!file.startsWith(PUBLIC + path.sep) || !existsSync(file)) return res.writeHead(404).end("Não encontrado");
      res.writeHead(200, { "content-type": TYPES[path.extname(file)] || "application/octet-stream", "cache-control": "no-cache" });
      res.end(readFileSync(file));
    } catch (err) {
      json(res, 400, { error: err.message || "Erro" });
    }
  });

  return new Promise((resolve, reject) => {
    server.on("error", reject);
    // Só no localhost: os eventos descrevem o que o Claude faz no seu código.
    server.listen(port, "127.0.0.1", () => {
      if (!quiet) console.log(`Hora Extra no ar em http://localhost:${port}`);
      resolve({ server, port, url: `http://localhost:${port}` });
    });
  });
}

const HEX = /^#[0-9a-f]{6}$/i;
function sanitizeLook(l, withName) {
  const out = {};
  for (const k of ["shirt", "hair", "skin"]) if (HEX.test(l[k] ?? "")) out[k] = l[k];
  if (withName && typeof l.name === "string") out.name = l.name.trim().slice(0, 24) || "Você";
  if (typeof l.nickname === "string" && l.nickname.trim()) out.nickname = l.nickname.trim().slice(0, 24);
  return out;
}
function sanitizeAgents(agents) {
  const out = {};
  for (const [name, look] of Object.entries(agents).slice(0, 100)) if (look && typeof look === "object") out[name.slice(0, 80)] = sanitizeLook(look, false);
  return out;
}
