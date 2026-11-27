// Modo demonstração: cria uma empresa de exemplo e simula o time trabalhando, sem
// precisar de nenhum projeto nem do Claude Code. Bom para conhecer e para testar temas.
import { mkdirSync, writeFileSync, existsSync } from "node:fs";
import path from "node:path";
import { HOME } from "./config.mjs";
import { buildingFile, saveBuilding } from "./building.mjs";
import { installBlueprint } from "./blueprints.mjs";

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
    writeFileSync(f, `---\nname: ${name}\ndescription: ${desc}\ntools: Read, Edit, Write, Bash\n---\n\nAgent de exemplo do Hora Extra.\n`);
  }
  for (const [name, desc] of Object.entries(SKILLS)) {
    const f = path.join(DEMO_DIR, ".claude", "skills", name, "SKILL.md");
    if (existsSync(f)) continue;
    mkdirSync(path.dirname(f), { recursive: true });
    writeFileSync(f, `---\nname: ${name}\ndescription: ${desc}\n---\n\nSkill de exemplo.\n`);
  }
  if (!existsSync(buildingFile(DEMO_DIR))) saveBuilding(DEMO_DIR, PREDIO);
  installBlueprint(DEMO_DIR, "contas-a-pagar");
  installBlueprint(DEMO_DIR, "suporte");
  return DEMO_DIR;
}

const PREDIO = {
  andares: [
    { nome: "Produto", salas: [
      { nome: "Engenharia", agents: ["backend-engineer", "frontend-engineer", "qa-tester", "security-reviewer"] },
      { nome: "Design", agents: ["designer"] },
    ] },
    { nome: "Marketing", salas: [
      { nome: "Growth", agents: ["growth-marketer"] },
      { nome: "Dados", agents: ["data-analyst"] },
    ] },
  ],
};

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
// Tokens inventados, para o painel do demo ter números.
const fakeUsage = (n) => ({ entrada: Math.round(n * (0.6 + Math.random())), saida: Math.round(n * 0.15 * (0.5 + Math.random())), cache: Math.round(n * 2 * Math.random()) });
const pick = (a) => a[Math.floor(Math.random() * a.length)];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function runDemo(port, { loops = Infinity, speed = 1 } = {}) {
  const project = ensureDemoProject();
  const send = (ev) =>
    fetch(`http://127.0.0.1:${port}/event`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-hora-extra": "1" },
      body: JSON.stringify({ project, session: "demo0001", t: Date.now(), ...ev }),
    }).catch(() => {});
  const wait = (ms) => sleep(ms / speed);
  let n = 0;
  await send({ event: "SessionStart" });
  for (let loop = 0; loop < loops; loop++) {
    if (loop % 3 === 1) { await (loop % 2 ? rotina : triagem)(send, wait, () => ++n); continue; }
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
      await send({ event: "SubagentStop", agentId: ag, usage: fakeUsage(18000) });
      await send({ event: "PostToolUse", tool: "Agent", toolUseId: tu });
      await wait(1200);
    }
    if (Math.random() < 0.4) await send({ event: "PreToolUse", tool: "Skill", input: { skill: pick(Object.keys(SKILLS)) } });
    await wait(1500);
    await send({ event: "Stop", usage: fakeUsage(9000) });
    await wait(6000);
  }
}

// A rotina de contas a pagar: um agent de cada vez, como na skill de verdade.
async function rotina(send, wait, next) {
  await send({ event: "UserPromptSubmit", prompt: "/rotina-contas-a-pagar" });
  await send({ event: "PreToolUse", tool: "Skill", input: { skill: "rotina-contas-a-pagar" } });
  await wait(1500);
  await send({ event: "PreToolUse", tool: "Glob", input: { pattern: "financeiro/entrada/*" } });
  await wait(1200);
  const steps = [
    ["leitor-de-documentos", "Ler os 6 documentos novos", [["Read", { file: "financeiro/entrada/boleto-energia-dez.txt" }], ["Read", { file: "financeiro/entrada/nota-grafica-rapida.txt" }], ["Read", { file: "financeiro/entrada/nota-papelaria.txt" }]]],
    ["conferente", "Conferir fornecedores, valores e duplicadas", [["Read", { file: "financeiro/fornecedores.csv" }], ["Grep", { pattern: "34191.79001" }], ["Read", { file: "financeiro/contas-a-pagar.csv" }]]],
    ["redator-financeiro", "Registrar e escrever o relatório do dia", [["Edit", { file: "financeiro/contas-a-pagar.csv" }], ["Write", { file: "financeiro/saida/relatorio-2026-12-01.md" }]]],
  ];
  for (const [agent, task, tools] of steps) {
    const k = next(), tu = `demo-tu-${k}`, ag = `demo-ag-${k}`;
    await send({ event: "PreToolUse", tool: "Agent", toolUseId: tu, input: { subagent: agent, description: task } });
    await send({ event: "SubagentStart", agentId: ag, agentType: agent });
    for (const [tool, input] of tools) {
      await wait(1600);
      await send({ event: "PreToolUse", agentId: ag, agentType: agent, tool, input });
    }
    await wait(1400);
    await send({ event: "SubagentStop", agentId: ag, usage: fakeUsage(18000) });
    await send({ event: "PostToolUse", tool: "Agent", toolUseId: tu });
    await wait(900);
  }
  await send({ event: "Stop", usage: fakeUsage(9000) });
  await wait(6000);
}

// A triagem do suporte: o triador e o pesquisador consultam o GLPI pela integração.
async function triagem(send, wait, next) {
  await send({ event: "UserPromptSubmit", prompt: "/triagem-de-chamados" });
  await send({ event: "PreToolUse", tool: "Skill", input: { skill: "triagem-de-chamados" } });
  await wait(1500);
  const steps = [
    ["triador-de-chamados", "Classificar os 9 chamados novos", [["mcp__glpi__glpi_search_itil", {}], ["mcp__glpi__glpi_get_itil", {}], ["mcp__glpi__glpi_get_itil", {}]]],
    ["pesquisador-de-solucoes", "Procurar solução para os 6 chamados N1", [["mcp__glpi__glpi_search_kb_articles", {}], ["mcp__glpi__glpi_get_kb_article", {}], ["mcp__glpi__glpi_search_itil", {}]]],
    ["redator-de-respostas", "Escrever as respostas e o relatório", [["Write", { file: "suporte/saida/triagem-2026-12-01.md" }]]],
  ];
  for (const [agent, task, tools] of steps) {
    const k = next(), tu = `demo-tu-${k}`, ag = `demo-ag-${k}`;
    await send({ event: "PreToolUse", tool: "Agent", toolUseId: tu, input: { subagent: agent, description: task } });
    await send({ event: "SubagentStart", agentId: ag, agentType: agent });
    for (const [tool, input] of tools) {
      await wait(1600);
      await send({ event: "PreToolUse", agentId: ag, agentType: agent, tool, input });
    }
    await wait(1400);
    await send({ event: "SubagentStop", agentId: ag, usage: fakeUsage(14000) });
    await send({ event: "PostToolUse", tool: "Agent", toolUseId: tu });
    await wait(900);
  }
  await send({ event: "Stop", usage: fakeUsage(6000) });
  await wait(6000);
}
