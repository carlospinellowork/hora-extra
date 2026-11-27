// O prédio de um projeto: cada andar é um setor e cada andar tem salas (equipes).
// É só organização visual. Os agents continuam sendo os arquivos normais do Claude Code
// em .claude/agents, e o layout fica num arquivo à parte, que pode ir para o git.
import { readFileSync, writeFileSync, mkdirSync, renameSync } from "node:fs";
import path from "node:path";

export const buildingFile = (dir) => path.join(dir, ".claude", "hora-extra", "predio.json");

export function slug(s) {
  return String(s ?? "")
    .normalize("NFD").replace(/[̀-ͯ]/g, "")
    .toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "")
    .slice(0, 40);
}

const text = (s, n) => (typeof s === "string" ? s.trim().slice(0, n) : "");
const list = (v) => (Array.isArray(v) ? v : []);

// Aceita qualquer coisa e devolve um prédio válido: ids únicos e cada agent em uma sala só.
export function sanitizeBuilding(raw) {
  const ids = new Set();
  const seen = new Set();
  const uid = (base, fallback) => {
    const id = slug(base) || fallback;
    let k = id;
    for (let i = 2; ids.has(k); i++) k = `${id}-${i}`;
    ids.add(k);
    return k;
  };
  const andares = list(raw?.andares).slice(0, 20).map((f, fi) => {
    const nome = text(f?.nome, 40) || `Andar ${fi + 1}`;
    const integracoes = [...new Set(list(f?.integracoes).filter((x) => typeof x === "string" && /^[a-z0-9_-]{1,40}$/.test(x)))].slice(0, 20);
    const andar = { id: uid(f?.id || nome, `andar-${fi + 1}`), nome, integracoes, salas: [] };
    for (const [ri, r] of list(f?.salas).slice(0, 12).entries()) {
      const rn = text(r?.nome, 40) || `Sala ${ri + 1}`;
      const agents = [];
      for (const a of list(r?.agents).slice(0, 60)) {
        const name = text(a, 80);
        if (!name || seen.has(name)) continue;
        seen.add(name);
        agents.push(name);
      }
      andar.salas.push({ id: uid(r?.id || rn, `sala-${fi + 1}-${ri + 1}`), nome: rn, agents });
    }
    return andar;
  });
  return { andares };
}

export function loadBuilding(dir) {
  try {
    return sanitizeBuilding(JSON.parse(readFileSync(buildingFile(dir), "utf8")));
  } catch {
    return { andares: [] };
  }
}

export function saveBuilding(dir, building) {
  const clean = sanitizeBuilding(building);
  const file = buildingFile(dir);
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file + ".tmp", JSON.stringify(clean, null, 2) + "\n");
  renameSync(file + ".tmp", file);
  return clean;
}

export function roomOf(building, name) {
  for (const f of building.andares) for (const r of f.salas) if (r.agents.includes(name)) return r.id;
  return null;
}

// Junta um pedaço de prédio (de um setor pronto) ao prédio atual. Andares e salas com o
// mesmo nome são reaproveitados; agents que vêm no pedaço saem da sala antiga.
export function mergeBuilding(base, extra) {
  const out = structuredClone(sanitizeBuilding(base));
  const add = sanitizeBuilding(extra);
  const moving = new Set(add.andares.flatMap((f) => f.salas.flatMap((r) => r.agents)));
  for (const f of out.andares) for (const r of f.salas) r.agents = r.agents.filter((a) => !moving.has(a));
  for (const f of add.andares) {
    let floor = out.andares.find((x) => slug(x.nome) === slug(f.nome));
    if (!floor) out.andares.push((floor = { ...f, salas: [] }));
    else floor.integracoes = [...new Set([...(floor.integracoes ?? []), ...f.integracoes])];
    for (const r of f.salas) {
      const room = floor.salas.find((x) => slug(x.nome) === slug(r.nome));
      if (room) room.agents.push(...r.agents);
      else floor.salas.push(r);
    }
  }
  return sanitizeBuilding(out);
}
