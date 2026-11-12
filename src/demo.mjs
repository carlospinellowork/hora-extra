// Modo demonstração: cria uma empresa de exemplo e simula o time trabalhando, sem
// precisar de nenhum projeto nem do Claude Code. Bom para conhecer e para testar temas.
import { mkdirSync, writeFileSync, existsSync } from "node:fs";
import path from "node:path";
import { HOME } from "./config.mjs";

export const DEMO_DIR = path.join(HOME, "demo", "Startup Exemplo");

const AGENTS = {
  "backend-engineer": "Cria APIs, banco de dados e integrações.",
  "frontend-engineer": "Monta telas e componentes.",
  "designer": "Desenha interfaces e cuida da marca.",
  "qa-tester": "Escreve testes e caça bugs.",
  "security-reviewer": "Revisa segurança antes de publicar.",
  "growth-marketer": "Planeja campanhas e conteúdo.",
  "data-analyst": "Analisa métricas e monta relatórios.",
};
const SKILLS = { revisar: "Revisão completa antes do merge.", deploy: "Publica a versão nova.", "nova-feature": "Conduz uma feature de ponta a ponta." };

export function ensureDemoProject() {
  for (const [name, desc] of Object.entries(AGENTS)) {
    const f = path.join(DEMO_DIR, ".claude", "agents", `${name}.md`);
    if (existsSync(f)) continue;
    mkdirSync(path.dirname(f), { recursive: true });
    writeFileSync(f, `---\nname: ${name}\ndescription: ${desc}\ntools: Read, Edit, Write, Bash\n---\n\nAgent de exemplo do Escritório.\n`);
  }
  for (const [name, desc] of Object.entries(SKILLS)) {
    const f = path.join(DEMO_DIR, ".claude", "skills", name, "SKILL.md");
    if (existsSync(f)) continue;
    mkdirSync(path.dirname(f), { recursive: true });
    writeFileSync(f, `---\nname: ${name}\ndescription: ${desc}\n---\n\nSkill de exemplo.\n`);
  }
  return DEMO_DIR;
}

const PROMPTS = [
  "Cria a tela de cadastro com login pelo Google",
  "/nova-feature exportar relatório em planilha",
  "Revisa a segurança da API de pagamentos",
  "Monta a campanha de lançamento da versão 2",
  "Por que as vendas caíram em outubro?",
];
const TOOLS = [
  ["Read", { file: "src/api/users.ts" }], ["Edit", { file: "src/pages/Signup.tsx" }], ["Grep", { pattern: "workspaceId" }],
  ["Bash", { description: "Rodando os testes" }], ["WebSearch", { query: "melhores práticas de onboarding" }],
  ["Write", { file: "docs/campanha-v2.md" }], ["Read", { file: "data/vendas-2026.csv" }], ["Edit", { file: "src/styles/theme.css" }],
];
const pick = (a) => a[Math.floor(Math.random() * a.length)];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function runDemo(port, { loops = Infinity, speed = 1 } = {}) {
  const project = ensureDemoProject();
  const send = (ev) =>
    fetch(`http://127.0.0.1:${port}/event`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-escritorio": "1" },
      body: JSON.stringify({ project, session: "demo0001", t: Date.now(), ...ev }),
    }).catch(() => {});
  const wait = (ms) => sleep(ms / speed);
  let n = 0;
  await send({ event: "SessionStart" });
  for (let loop = 0; loop < loops; loop++) {
    await send({ event: "UserPromptSubmit", prompt: PROMPTS[loop % PROMPTS.length] });
    if (PROMPTS[loop % PROMPTS.length].startsWith("/")) await send({ event: "PreToolUse", tool: "Skill", input: { skill: "nova-feature" } });
    await wait(2500);
    await send({ event: "PreToolUse", tool: "Read", input: { file: "CLAUDE.md" } });
    await wait(1500);
    const team = Object.keys(AGENTS).sort(() => Math.random() - 0.5).slice(0, 2 + Math.floor(Math.random() * 3));
    const ids = [];
    for (const t of team) {
      const tu = `demo-tu-${++n}`, ag = `demo-ag-${n}`;
      ids.push([tu, ag, t]);
      await send({ event: "PreToolUse", tool: "Agent", toolUseId: tu, input: { subagent: t, description: `Parte de ${t.split("-")[0]}` } });
      await send({ event: "SubagentStart", agentId: ag, agentType: t });
      await wait(700);
    }
    for (let k = 0; k < 6; k++) {
      const [, ag, t] = pick(ids);
      const [tool, input] = pick(TOOLS);
      await send({ event: "PreToolUse", agentId: ag, agentType: t, tool, input });
      await wait(1400);
    }
    if (Math.random() < 0.5) {
      await send({ event: "Notification", message: "Claude needs your permission to use Bash" });
      await wait(4000);
      await send({ event: "PreToolUse", tool: "Bash", input: { description: "Rodando o build" } });
    }
    for (const [tu, ag] of ids) {
      await send({ event: "SubagentStop", agentId: ag });
      await send({ event: "PostToolUse", tool: "Agent", toolUseId: tu });
      await wait(1200);
    }
    if (Math.random() < 0.4) await send({ event: "PreToolUse", tool: "Skill", input: { skill: pick(Object.keys(SKILLS)) } });
    await wait(1500);
    await send({ event: "Stop" });
    await wait(6000);
  }
}
