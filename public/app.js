import { THEMES, DEFAULT_THEME } from "./themes.js";
import { line } from "./lines.js";
import { drawLogo } from "./logo.js";
import { TEMPLATES } from "./templates.js";
import { customSelect, toAgentName } from "./ui.js";
import { SHIRTS, SKINS, HAIRS, PANTS, hash, shade, O, drawSprite } from "./sprites.js";

// ===================================================================
//  Mapa (tiles de 16px, 30 x 18). Igual em todos os temas.
// ===================================================================
const T = 16, MW = 30, MH = 18;
const LEAD = "claude", BOSS = "voce";
const cv = document.getElementById("cv");
const ctx = cv.getContext("2d");

const grid = Array.from({ length: MH }, () => Array(MW).fill("W"));
const fill = (c0, r0, c1, r1, v) => { for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) grid[r][c] = v; };
fill(1, 1, 8, 1, "F"); fill(10, 1, 22, 1, "F"); fill(24, 1, 28, 1, "F");
fill(1, 2, 8, 8, "L");                        // Diretoria
fill(1, 10, 8, 10, "F"); fill(1, 11, 8, 16, "C"); // Copa
fill(10, 2, 22, 16, "T");                     // Equipe
fill(24, 2, 28, 16, "B");                     // Skills
fill(9, 5, 9, 6, "L"); fill(6, 9, 7, 10, "L"); fill(9, 13, 9, 14, "C"); fill(23, 8, 23, 9, "T"); fill(15, 17, 16, 17, "T");
const FLOOR = new Set(["L", "C", "T", "B"]);
const FLOOR_KEY = { L: "lead", T: "team", C: "copa", B: "lib" };

const blocked = new Set();
const key = (c, r) => c + "," + r;
const block = (c0, r0, c1 = c0, r1 = r0) => { for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) blocked.add(key(c, r)); };

const BOSS_DESK = { c: 2, r: 4 }, LEAD_DESK = { c: 5, r: 4 };
const TEAM_DESKS = [];
for (const r of [3, 8, 13]) for (const c of [11, 14, 17, 20]) TEAM_DESKS.push({ c, r });
for (const d of [BOSS_DESK, LEAD_DESK, ...TEAM_DESKS]) { block(d.c, d.r, d.c + 1, d.r); block(d.c, d.r + 1); }
const BOSS_VISIT_LEAD = { c: 6, r: 5 };

const SOFA_TOP = { c: 2, r: 11 }, SOFA_BOT = { c: 2, r: 14 };
block(2, 11, 4, 11); block(2, 13, 4, 13); block(2, 14, 4, 14); block(7, 11, 8, 11); block(8, 16); block(1, 16);
const COPA_SPOTS = [
  { c: 2, r: 11, pose: "sitDown" }, { c: 3, r: 11, pose: "sitDown" }, { c: 4, r: 11, pose: "sitDown" },
  { c: 2, r: 14, pose: "sitUp" }, { c: 3, r: 14, pose: "sitUp" }, { c: 4, r: 14, pose: "sitUp" },
  { c: 6, r: 12, pose: "stand", face: "up" }, { c: 5, r: 13, pose: "stand", face: "left" },
  { c: 6, r: 15, pose: "stand", face: "down" }, { c: 3, r: 16, pose: "stand", face: "up" },
  { c: 5, r: 16, pose: "stand", face: "up" }, { c: 7, r: 14, pose: "stand", face: "left" },
];
block(1, 2); block(8, 2); block(1, 8);
block(10, 2); block(22, 2); block(22, 16); block(10, 16);
const SKILL_SPOTS = [];
for (let i = 0; i < 7; i++) SKILL_SPOTS.push({ c: 26, r: 3 + i * 2 });
SKILL_SPOTS.forEach((s) => block(s.c, s.r));
block(28, 3, 28, 15);
const ENTRANCE = { c: 15, r: 16 };

function walkable(c, r, target) {
  if (c < 0 || r < 0 || c >= MW || r >= MH || !FLOOR.has(grid[r][c])) return false;
  if (target && target.c === c && target.r === r) return true;
  return !blocked.has(key(c, r));
}
function findPath(from, to) {
  const prev = new Map([[key(from.c, from.r), null]]);
  const q = [from];
  while (q.length) {
    const cur = q.shift();
    if (cur.c === to.c && cur.r === to.r) {
      const path = []; let n = cur;
      while (n) { path.unshift(n); n = prev.get(key(n.c, n.r)); }
      return path.slice(1);
    }
    for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const c = cur.c + dc, r = cur.r + dr;
      if (prev.has(key(c, r)) || !walkable(c, r, to)) continue;
      prev.set(key(c, r), cur); q.push({ c, r });
    }
  }
  return null;
}

// ===================================================================
//  Cenário (desenhado uma vez por tema)
// ===================================================================
let TH = THEMES[DEFAULT_THEME];
const bg = document.createElement("canvas"); bg.width = MW * T; bg.height = MH * T;
const R = (g, x, y, w, h, c) => { g.fillStyle = c; g.fillRect(Math.round(x), Math.round(y), w, h); };

function drawFloor(g, c, r, f) {
  const x = c * T, y = r * T;
  if (f.kind === "wood") {
    R(g, x, y, T, T, f.base);
    for (const yy of [0, 8]) {
      R(g, x, y + yy, T, 1, f.hi); R(g, x, y + yy + 7, T, 1, f.dark);
      R(g, x + (((r * 2 + yy / 8) % 2) ? 4 : 12), y + yy, 1, 8, f.dark);
    }
  } else if (f.kind === "carpet") {
    R(g, x, y, T, T, f.base);
    for (let i = 0; i < T; i += 4) for (let k = 0; k < T; k += 4) if (((i + k) / 4) % 2 === 0) R(g, x + i + 1, y + k + 1, 1, 1, f.dot);
  } else if (f.kind === "tile") {
    R(g, x, y, T, T, f.base); R(g, x, y, T, 1, f.hi); R(g, x, y, 1, T, f.hi);
    R(g, x, y + T - 1, T, 1, f.line); R(g, x + T - 1, y, 1, T, f.line);
  } else if (f.kind === "checker") {
    for (let i = 0; i < 2; i++) for (let k = 0; k < 2; k++) R(g, x + i * 8, y + k * 8, 8, 8, (i + k + c + r) % 2 ? f.a : f.b);
  }
}
function drawWallTile(g, c, r, t) {
  const x = c * T, y = r * T, w = TH.wall;
  if (t === "W") { R(g, x, y, T, T, w.top); R(g, x, y, T, 1, w.lo); }
  if (t === "F") { R(g, x, y, T, T, w.face); R(g, x, y, T, 2, w.hi); R(g, x, y + 13, T, 3, w.lo); R(g, x + 7, y + 2, 1, 11, w.line); }
}
function desk(g, c, r, tone) {
  const x = c * T, y = r * T, d = TH.desk;
  R(g, x + 1, y + 3, 30, 10, tone || d.top); R(g, x + 1, y + 3, 30, 1, d.hi);
  R(g, x + 1, y + 13, 30, 3, d.front); R(g, x + 2, y + 16, 2, 3, d.leg); R(g, x + 28, y + 16, 2, 3, d.leg);
  R(g, x + 11, y + 9, 10, 3, "#e9e4d6"); R(g, x + 11, y + 11, 10, 1, "#b9b3a2");
  R(g, x + 24, y + 6, 3, 4, "#f1f1f1"); R(g, x + 24, y + 6, 3, 1, "#7a4f31");
  R(g, x + 3, y + 5, 6, 4, "#f6f1e3"); R(g, x + 4, y + 6, 4, 1, "#c9c1ab");
}
function chair(g, c, r, color) {
  const x = c * T + 8, y = r * T;
  R(g, x + 3, y + 7, 10, 6, color); R(g, x + 3, y + 7, 10, 1, "rgba(255,255,255,.25)");
  R(g, x + 3, y + 12, 10, 1, "rgba(0,0,0,.3)"); R(g, x + 7, y + 13, 2, 3, "#3b3b46");
}
function plant(g, c, r, big) {
  const x = c * T, y = r * T, p = TH.plant;
  R(g, x + 4, y + 9, 8, 6, p.pot); R(g, x + 4, y + 9, 8, 1, p.potHi); R(g, x + 5, y + 15, 6, 1, "rgba(0,0,0,.35)");
  const leaves = big ? [[2, -6, 3, 15], [6, -10, 3, 19], [10, -7, 3, 16], [0, -1, 3, 10], [12, -2, 3, 11], [4, -4, 2, 13], [9, -3, 2, 12]]
                     : [[3, 0, 3, 9], [7, -3, 3, 12], [10, 1, 3, 8], [5, 2, 2, 7]];
  for (const [lx, ly, w, h] of leaves) { R(g, x + lx, y + ly, w, h, p.leaf); R(g, x + lx, y + ly, 1, h - 2, p.hi); }
}
function shelf(g, x, y, w) {
  const [a, b, c2] = TH.shelf;
  R(g, x, y, w, 28, a); R(g, x + 1, y + 1, w - 2, 26, b);
  const cols = ["#c0392b", "#2f80ed", "#f2b705", "#1f9d6b", "#8e44ad", "#e2742b", "#ecf0f1"];
  for (const sy of [2, 15]) {
    let bx = x + 2, i = (x + sy) % 7;
    while (bx < x + w - 4) { const bw = 2 + ((bx * 7 + sy) % 2), bh = 9 + ((bx + sy) % 3); R(g, bx, y + sy + (11 - bh), bw, bh, cols[i++ % 7]); bx += bw + 1; }
    R(g, x + 1, y + sy + 11, w - 2, 2, c2);
  }
}
function frame(g, x, y, w, h, art) {
  R(g, x, y, w, h, "#2a1d12"); R(g, x + 1, y + 1, w - 2, h - 2, "#c69a5c"); R(g, x + 2, y + 2, w - 4, h - 4, art[0]);
  R(g, x + 2, y + h - 6, w - 4, 4, art[1]); R(g, x + w / 2 - 2, y + 4, 4, 4, art[2]);
}
function spaceWindow(g, x, y, w, h) {
  R(g, x, y, w, h, "#8a96ad"); R(g, x + 1, y + 1, w - 2, h - 2, "#050816");
  for (let i = 0; i < w * h / 40; i++) { const sx = (i * 37 + x * 7) % (w - 3), sy = (i * 23 + y * 11) % (h - 3); R(g, x + 1 + sx, y + 1 + sy, 1, 1, i % 4 ? "#ffffff" : "#7dd3fc"); }
  R(g, x + w - 8, y + 3, 4, 4, "#f2b705");
}
function clock(g, x, y) {
  R(g, x + 1, y, 8, 10, "#f3f3f3"); R(g, x, y + 1, 10, 8, "#f3f3f3"); R(g, x, y + 1, 10, 1, TH.accent);
  R(g, x + 4, y + 2, 1, 4, "#222"); R(g, x + 4, y + 5, 3, 1, "#222");
}
function whiteboard(g, x, y) {
  R(g, x, y, 60, 24, "#8c94a8"); R(g, x + 1, y + 1, 58, 21, "#eef2f5");
  R(g, x + 5, y + 5, 10, 5, "#6d3fd4"); R(g, x + 22, y + 5, 10, 5, "#2f80ed"); R(g, x + 39, y + 4, 14, 7, "#f2b705");
  R(g, x + 15, y + 7, 7, 1, "#555"); R(g, x + 32, y + 7, 7, 1, "#555"); R(g, x + 26, y + 10, 1, 5, "#555"); R(g, x + 22, y + 15, 10, 4, "#1f9d6b");
  R(g, x + 1, y + 22, 58, 2, "#6f7689"); R(g, x + 44, y + 21, 6, 1, "#d1435b");
}
function sofaTop(g) {
  const x = SOFA_TOP.c * T - 2, y = SOFA_TOP.r * T, s = TH.sofa;
  R(g, x, y - 2, 52, 8, s.back); R(g, x, y - 2, 52, 1, s.backHi);
  R(g, x + 2, y + 6, 48, 8, s.seat); R(g, x + 2, y + 6, 48, 1, s.seatHi);
  R(g, x, y + 2, 4, 12, s.back); R(g, x + 48, y + 2, 4, 12, s.back);
  R(g, x + 17, y + 7, 1, 7, s.seam); R(g, x + 33, y + 7, 1, 7, s.seam);
}
function sofaBotSeat(g) {
  const x = SOFA_BOT.c * T - 2, y = SOFA_BOT.r * T, s = TH.sofa;
  R(g, x + 2, y + 2, 48, 9, s.seat); R(g, x + 2, y + 2, 48, 1, s.seatHi);
  R(g, x + 17, y + 2, 1, 9, s.seam); R(g, x + 33, y + 2, 1, 9, s.seam);
}
function sofaBotBack(g) {
  const x = SOFA_BOT.c * T - 2, y = SOFA_BOT.r * T, s = TH.sofa;
  R(g, x, y + 10, 52, 7, s.back); R(g, x, y + 10, 52, 1, s.backHi);
  R(g, x, y + 1, 4, 12, s.back); R(g, x + 48, y + 1, 4, 12, s.back);
}
function table(g) {
  const x = 2 * T + 4, y = 13 * T - 1, d = TH.desk;
  R(g, x, y, 40, 13, d.top); R(g, x, y, 40, 1, d.hi); R(g, x, y + 13, 40, 3, d.front);
  R(g, x + 6, y + 4, 4, 5, "#f1f1f1"); R(g, x + 30, y + 4, 4, 5, "#f1f1f1"); R(g, x + 30, y + 4, 4, 1, "#7a4f31");
  R(g, x + 15, y + 3, 10, 7, "#f6f1e3"); R(g, x + 16, y + 5, 7, 1, "#bbb"); R(g, x + 16, y + 7, 5, 1, "#bbb");
}
function coffeeBar(g) {
  const x = 7 * T, y = 11 * T, d = TH.desk;
  R(g, x, y + 2, 32, 14, d.front); R(g, x, y, 32, 4, d.hi); R(g, x + 15, y + 6, 1, 9, d.leg);
  R(g, x + 3, y - 10, 11, 12, "#33343c"); R(g, x + 4, y - 9, 9, 3, "#4a4b55"); R(g, x + 11, y - 4, 1, 1, "#ff4d4d");
  R(g, x + 7, y - 3, 3, 4, "#f1f1f1"); R(g, x + 20, y - 4, 3, 4, "#f1f1f1"); R(g, x + 25, y - 4, 3, 4, TH.accent);
}
function rug(g, x, y, w, h, [a, b]) { R(g, x, y, w, h, a); R(g, x + 2, y + 2, w - 4, h - 4, b); R(g, x + 4, y + 4, w - 8, h - 8, a); }
function pedestal(g, s) {
  const x = s.c * T, y = s.r * T, [a, b, c2] = TH.shelf;
  R(g, x + 4, y + 6, 8, 9, a); R(g, x + 3, y + 14, 10, 2, c2); R(g, x + 2, y + 3, 12, 4, b);
  R(g, x + 2, y, 6, 5, "#f4ecd6"); R(g, x + 8, y, 6, 5, "#ece2c6"); R(g, x + 7, y, 2, 5, "#b9a782");
  R(g, x + 3, y + 1, 3, 1, "#a99a7c"); R(g, x + 10, y + 1, 3, 1, "#a99a7c"); R(g, x + 3, y + 3, 4, 1, "#a99a7c");
}

function buildBackground(target = bg) {
  const g = target.getContext("2d");
  g.clearRect(0, 0, target.width, target.height);
  for (let r = 0; r < MH; r++) for (let c = 0; c < MW; c++) {
    const t = grid[r][c];
    if (FLOOR.has(t)) drawFloor(g, c, r, TH.floors[FLOOR_KEY[t]]); else drawWallTile(g, c, r, t);
  }
  for (let r = 1; r < MH; r++) for (let c = 0; c < MW; c++) {
    if (FLOOR.has(grid[r][c]) && !FLOOR.has(grid[r - 1][c])) R(g, c * T, r * T, T, 3, "rgba(0,0,0,.18)");
    if (c > 0 && FLOOR.has(grid[r][c]) && !FLOOR.has(grid[r][c - 1])) R(g, c * T, r * T, 2, T, "rgba(0,0,0,.12)");
  }
  rug(g, 1 * T + 8, 3 * T + 4, 7 * T, 4 * T + 4, TH.rug);
  rug(g, 12 * T, 6 * T + 4, 10 * T, T - 6, TH.runner);
  shelf(g, 1 * T + 6, 2, 34); shelf(g, 6 * T + 2, 2, 34); clock(g, 4 * T + 11, 6);
  whiteboard(g, 13 * T + 6, 4);
  if (TH.stars) {
    spaceWindow(g, 10 * T + 6, 4, 28, 20); spaceWindow(g, 18 * T + 6, 4, 60, 20);
    spaceWindow(g, 2 * T, 10 * T + 2, 26, 12); spaceWindow(g, 5 * T, 10 * T + 2, 26, 12);
  } else {
    frame(g, 11 * T, 6, 14, 18, ["#6d3fd4", "#f2b705", "#ffffff"]);
    frame(g, 19 * T + 4, 6, 26, 18, ["#3e6c9f", "#1f9d6b", "#f2b705"]);
    frame(g, 2 * T + 4, 10 * T + 2, 14, 12, ["#f2b705", "#d1435b", "#ffffff"]);
    frame(g, 5 * T, 10 * T + 2, 18, 12, ["#2f80ed", "#1f9d6b", "#f2b705"]);
  }
  shelf(g, 24 * T + 2, 2, 76);
  const [sa, sb] = TH.shelf;
  for (let r = 3; r <= 15; r += 2) {
    R(g, 28 * T + 2, r * T, 13, 30, sa); R(g, 28 * T + 3, r * T + 2, 11, 26, sb);
    for (let k = 0; k < 4; k++) R(g, 28 * T + 4 + (k % 2) * 5, r * T + 4 + k * 6, 4, 4, ["#c0392b", "#2f80ed", "#f2b705", "#1f9d6b"][(k + r) % 4]);
  }
  desk(g, BOSS_DESK.c, BOSS_DESK.r, TH.bossDesk);
  R(g, BOSS_DESK.c * T + 2, BOSS_DESK.r * T + 4, 6, 3, "#f2b705");
  desk(g, LEAD_DESK.c, LEAD_DESK.r, TH.leadDesk);
  chair(g, LEAD_DESK.c, LEAD_DESK.r + 1, "#6d3fd4");
  TEAM_DESKS.forEach((d) => desk(g, d.c, d.r));
  plant(g, 1, 2, true); plant(g, 8, 2, true); plant(g, 1, 8, false);
  plant(g, 10, 2, true); plant(g, 22, 2, true); plant(g, 22, 16, false); plant(g, 10, 16, false);
  plant(g, 8, 16, true); plant(g, 1, 16, false);
  sofaTop(g); table(g); sofaBotSeat(g); coffeeBar(g);
  R(g, 15 * T + 1, 16 * T + 6, 30, 10, "#6b5a3f"); R(g, 15 * T + 3, 16 * T + 8, 26, 6, "#7d6a4c");
  SKILL_SPOTS.forEach((s) => pedestal(g, s));
}

// ===================================================================
//  Personagens
// ===================================================================
function looks(name, idx) {
  const h = hash(name);
  if (name === LEAD) return { shirt: "#6d3fd4", trim: "#f2b705", skin: SKINS[0], hair: "#2a1d17", pants: "#2b3150", style: 3 };
  if (name === BOSS) {
    const b = settings.boss ?? {};
    return { shirt: b.shirt || "#1d2440", trim: "#f2b705", skin: b.skin || SKINS[1], hair: b.hair || "#1a1a22", pants: "#151a2e", style: 0 };
  }
  const o = settings.agents?.[name] ?? {};
  return {
    shirt: o.shirt || SHIRTS[idx % SHIRTS.length], trim: null,
    skin: o.skin || SKINS[h % SKINS.length], hair: o.hair || HAIRS[(h >> 3) % HAIRS.length],
    pants: PANTS[(h >> 5) % PANTS.length], style: (h >> 7) % 4,
  };
}

function headIcon(g, kind, x, y, t) {
  y += 2; x += 11;
  if (kind === "typing") {
    R(g, x + 2, y - 9, 13, 7, "#fffdf5"); R(g, x + 1, y - 8, 15, 5, "#fffdf5"); R(g, x + 5, y - 2, 2, 1, "#fffdf5");
    for (let i = 0; i < 3; i++) R(g, x + 4 + i * 4, y - 6, 2, 2, Math.floor(t / 250) % 4 > i ? "#1a1424" : "#c9c4b6");
  } else if (kind === "wait") {
    const b = Math.floor(t / 300) % 2;
    R(g, x + 4, y - 12 - b, 8, 10, "#ffcb2e"); R(g, x + 3, y - 11 - b, 10, 8, "#ffcb2e");
    R(g, x + 7, y - 10 - b, 2, 4, "#1a1424"); R(g, x + 7, y - 5 - b, 2, 1, "#1a1424");
  } else if (kind === "done") {
    R(g, x + 3, y - 10, 10, 8, "#3fcf95"); R(g, x + 5, y - 7, 1, 2, "#fff"); R(g, x + 6, y - 6, 1, 2, "#fff");
    R(g, x + 7, y - 7, 1, 1, "#fff"); R(g, x + 8, y - 8, 1, 1, "#fff"); R(g, x + 9, y - 9, 1, 1, "#fff");
  }
}
function drawMonitor(g, d, on, color, t) {
  const x = d.c * T + 10, y = d.r * T - 7;
  R(g, x, y, 12, 10, TH.monitor); R(g, x, y, 12, 1, "rgba(255,255,255,.35)"); R(g, x + 1, y + 1, 10, 7, on ? shade(color, 0.45) : "#1f2a2c");
  R(g, x + 5, y + 10, 2, 1, "#a9a69a"); R(g, x + 3, y + 10, 6, 1, "#8f8c80");
  if (on) {
    g.fillStyle = "rgba(255,255,255,.08)"; g.fillRect(x - 3, y - 2, 18, 15);
    for (let i = 0; i < 3; i++) R(g, x + 2, y + 2 + i * 2, Math.min(8, 2 + ((Math.floor(t / 180) + i * 3) % 7)), 1, i === 1 ? "#ffd86b" : "rgba(255,255,255,.85)");
  }
}

// ===================================================================
//  Estado
// ===================================================================
let data = null, prevOffice = null, projectId = null, settings = {}, projects = [];
let selected = LEAD;
let people = new Map(), deskOf = new Map(), spotOwner = new Map(), effects = [], colorIdx = new Map();
const boss = { busyUntil: 0, nextRound: 0, deliverAt: 0, waitLine: null };
const off = () => data?.office;

function resetWorld() {
  people = new Map(); deskOf = new Map(); spotOwner = new Map(); effects = []; colorIdx = new Map();
  Object.assign(boss, { busyUntil: 0, nextRound: performance.now() + 12000, deliverAt: 0, waitLine: null });
  prevOffice = null; selected = LEAD;
}
const centerOf = (tile, dx = 0) => ({ x: tile.c * T + dx, y: tile.r * T });
function makePerson(name, start, idx) {
  const p = {
    name, idx, L: looks(name, idx), x: start.x, y: start.y, tile: { c: Math.round(start.x / T), r: Math.round(start.y / T) },
    path: [], goal: null, pose: "stand", face: "down", frame: 0, ft: 0, wanderAt: performance.now() + 8000 + Math.random() * 20000,
    status: "idle", leaving: false, doneUntil: 0, say: null, onArrive: null,
  };
  people.set(name, p);
  return p;
}
function say(p, text, ms = 2600, cls = "talk") { if (p && text) p.say = { text, until: performance.now() + ms, cls }; }
function sitAt(p, tile, pose, face, dx = 0) { Object.assign(p, { tile: { ...tile }, x: tile.c * T + dx, y: tile.r * T, pose, face, path: [], goal: null }); }
function goTo(p, tile, finalPose, finalFace, dx = 0) {
  const path = findPath(p.tile, tile);
  p.goal = { tile, pose: finalPose, face: finalFace, dx };
  if (!path || !path.length) {
    sitAt(p, tile, finalPose, finalFace, dx); p.goal = null;
    if (p.onArrive) { const f = p.onArrive; p.onArrive = null; setTimeout(f, 0); }
    return;
  }
  p.path = path; p.pose = "walk";
}
function freeSpot(name) {
  for (const [i, n] of spotOwner) if (n === name) spotOwner.delete(i);
  const free = COPA_SPOTS.map((_, i) => i).filter((i) => !spotOwner.has(i));
  const i = free.length ? free[Math.floor(Math.random() * free.length)] : Math.floor(Math.random() * COPA_SPOTS.length);
  spotOwner.set(i, name);
  return COPA_SPOTS[i];
}
const spotFace = (s) => s.face || (s.pose === "sitDown" ? "down" : "up");

// ---------- Prédio: andares (setores) e salas (equipes) ----------
// currentRoom: null = prédio inteiro, "recepcao" = quem não tem sala, ou o id de uma sala.
let currentRoom = null;
const building = () => data?.building ?? { andares: [] };
const allRoster = () => off()?.roster.agents.map((a) => a.name) ?? [];
function roomById(id) {
  for (const f of building().andares) for (const r of f.salas) if (r.id === id) return { ...r, andar: f };
  return null;
}
function roomIdOf(name) {
  for (const f of building().andares) for (const r of f.salas) if (r.agents.includes(name)) return r.id;
  return null;
}
function roomLabelOf(name) {
  const r = roomById(roomIdOf(name));
  return r ? `${r.andar.nome}, sala ${r.nome}` : "Recepção (sem sala)";
}
function members(id) {
  const all = allRoster();
  if (id == null) return all;
  if (id === "recepcao") { const placed = new Set(building().andares.flatMap((f) => f.salas.flatMap((r) => r.agents))); return all.filter((n) => !placed.has(n)); }
  const r = roomById(id);
  return r ? all.filter((n) => r.agents.includes(n)) : all;
}
// Agents nativos (visitantes) aparecem no prédio inteiro e na recepção.
const visible = (name) => (allRoster().includes(name) ? members(currentRoom).includes(name) : currentRoom == null || currentRoom === "recepcao");
const roomTitle = () => (currentRoom == null ? "Equipe" : currentRoom === "recepcao" ? "Recepção" : roomById(currentRoom)?.nome ?? "Equipe");
const rosterNames = () => members(currentRoom);
const homeOwner = (i) => rosterNames()[i] ?? null;
function occupantOf(i) { for (const [n, d] of deskOf) if (d === i) return n; return null; }
function claimDesk(name) {
  if (deskOf.has(name)) return deskOf.get(name);
  const roster = rosterNames(), ri = roster.indexOf(name), free = (i) => !occupantOf(i);
  let pick = -1;
  if (ri >= 0 && ri < TEAM_DESKS.length && free(ri)) pick = ri;
  if (pick < 0) for (let i = roster.length; i < TEAM_DESKS.length; i++) if (free(i)) { pick = i; break; }
  if (pick < 0) for (let i = 0; i < TEAM_DESKS.length; i++) { const h = homeOwner(i); if (free(i) && (!h || off().agents[h]?.status !== "working")) { pick = i; break; } }
  if (pick >= 0) deskOf.set(name, pick);
  return pick;
}
const deskPoint = (d) => ({ x: d.c * T + 16, y: d.r * T + 4 });
function skillNames() {
  const o = off(); if (!o) return [];
  const known = o.roster.skills.map((s) => s.name);
  return [...known, ...Object.keys(o.skills).filter((s) => !known.includes(s))];
}
const persona = () => settings.persona || "normal";

// O chefe
function bossDeliver() {
  const p = people.get(BOSS); if (!p) return;
  boss.busyUntil = performance.now() + 6000; boss.deliverAt = performance.now();
  const ln = line(persona(), "deliver");
  say(p, ln || off().boss.prompt, 3500, ln ? "talk" : "say");
  p.onArrive = () => {
    effects.push({ kind: "paper", from: { x: p.x + 4, y: p.y }, to: deskPoint(LEAD_DESK), t0: performance.now(), dur: 600 });
    setTimeout(bossBack, 1400);
  };
  goTo(p, BOSS_VISIT_LEAD, "stand", "left");
}
function bossBack() {
  const p = people.get(BOSS); if (!p) return;
  p.onArrive = null;
  goTo(p, { c: BOSS_DESK.c, r: BOSS_DESK.r + 1 }, "sitDesk", "up", 8);
}
function bossRound(now) {
  const p = people.get(BOSS), o = off();
  if (!p || !o || now < boss.busyUntil || now < boss.nextRound || p.path.length) return;
  boss.nextRound = now + 25000 + Math.random() * 25000;
  if (o.lead.status === "waiting") return;
  const busy = [...deskOf].filter(([n]) => o.agents[n]?.status === "working");
  if (!busy.length) return;
  const [name, di] = busy[Math.floor(Math.random() * busy.length)];
  const d = TEAM_DESKS[di];
  boss.busyUntil = now + 9000;
  p.onArrive = () => {
    say(p, line(persona(), "round"), 2600);
    if (persona() !== "normal") setTimeout(() => say(people.get(name), line(persona(), "ack"), 2200), 1200);
    setTimeout(bossBack, 3500);
  };
  goTo(p, { c: d.c + 1, r: d.r + 1 }, "stand", "up");
}

function sync(first) {
  const o = off(); if (!o) return;
  const roster = rosterNames();
  roster.forEach((n, i) => colorIdx.set(n, i));

  if (!people.has(LEAD)) sitAt(makePerson(LEAD, centerOf(LEAD_DESK), 0), { c: LEAD_DESK.c, r: LEAD_DESK.r + 1 }, "sitDesk", "up", 8);
  people.get(LEAD).status = o.lead.status;
  if (!people.has(BOSS)) sitAt(makePerson(BOSS, centerOf(BOSS_DESK), 0), { c: BOSS_DESK.c, r: BOSS_DESK.r + 1 }, "sitDesk", "up", 8);
  const bp = people.get(BOSS);
  const waiting = o.lead.status === "waiting";
  if (waiting && bp.status !== "waiting") { boss.waitLine = line(persona(), "wait"); if (!first) toast(LEAD, "Precisa de você", o.lead.activity || "O Claude está esperando"); }
  bp.status = waiting ? "waiting" : "idle";
  if (!first && (o.boss?.lastPrompt ?? 0) > (prevOffice?.boss?.lastPrompt ?? 0)) bossDeliver();

  for (const p of people.values()) p.L = looks(p.name, colorIdx.get(p.name) ?? p.idx);

  const names = new Set([...roster, ...Object.keys(o.agents)]);
  for (const name of names) {
    if (!visible(name)) continue;
    const a = o.agents[name] ?? { status: "idle" };
    const isRoster = roster.includes(name), working = a.status === "working";
    if (!colorIdx.has(name)) colorIdx.set(name, colorIdx.size);
    let p = people.get(name);
    if (!p) {
      if (!isRoster && !working) continue;
      if (first || !working || isRoster) {
        const di = working ? claimDesk(name) : -1;
        if (di >= 0) {
          const d = TEAM_DESKS[di];
          p = makePerson(name, centerOf(d), colorIdx.get(name));
          sitAt(p, { c: d.c, r: d.r + 1 }, "sitDesk", "up", 8); p.status = "working";
        } else {
          const s = freeSpot(name);
          p = makePerson(name, centerOf(s), colorIdx.get(name));
          sitAt(p, s, s.pose, spotFace(s)); p.status = "idle";
        }
      } else {
        p = makePerson(name, centerOf(ENTRANCE), colorIdx.get(name)); p.tile = { ...ENTRANCE }; p.status = "idle";
      }
    }
    if (working && p.status !== "working") {
      const di = claimDesk(name);
      for (const [i, n] of spotOwner) if (n === name) spotOwner.delete(i);
      p.leaving = false;
      if (di >= 0) {
        const d = TEAM_DESKS[di];
        p.onArrive = () => say(p, line(persona(), "ack"), 2200);
        goTo(p, { c: d.c, r: d.r + 1 }, "sitDesk", "up", 8);
        if (!first) effects.push({ kind: "paper", from: deskPoint(LEAD_DESK), to: deskPoint(d), t0: performance.now(), dur: 900 });
      }
    }
    if (!working && p.status === "working") {
      p.doneUntil = performance.now() + 2500;
      say(p, line(persona(), "done"), 2500, "done");
      if (!first) toast(name, "Missão cumprida", `${label(name)} entregou o trabalho`);
      const di = deskOf.get(name);
      if (di != null) effects.push({ kind: "paper", from: deskPoint(TEAM_DESKS[di]), to: deskPoint(LEAD_DESK), t0: performance.now(), dur: 900, back: true });
      setTimeout(() => {
        if (p.status === "working") return;
        deskOf.delete(name);
        if (isRoster) { const s = freeSpot(name); goTo(p, { c: s.c, r: s.r }, s.pose, spotFace(s)); }
        else { p.leaving = true; goTo(p, ENTRANCE, "stand", "down"); }
      }, 1600);
    }
    p.status = a.status;
    p.activity = a.activity || a.task;
  }
  for (const [s, st] of Object.entries(o.skills)) {
    if (!first && st.uses > (prevOffice?.skills?.[s]?.uses ?? 0)) {
      const i = skillNames().indexOf(s);
      if (i >= 0 && i < SKILL_SPOTS.length) effects.push({ kind: "sparkle", at: SKILL_SPOTS[i], t0: performance.now(), dur: 2200 });
      toast(st.by === "voce" ? BOSS : st.by || LEAD, "Skill usada", `/${s}`);
    }
  }
}

// ===================================================================
//  Loop
// ===================================================================
const SPEED = 52;
let last = performance.now();
function step(now) {
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  for (const p of [...people.values()]) {
    p.ft += dt;
    if (p.path.length) {
      const n = p.path[0];
      const tx = n.c * T + (p.path.length === 1 && p.goal ? p.goal.dx : 0), ty = n.r * T;
      const dx = tx - p.x, dy = ty - p.y, dist = Math.hypot(dx, dy);
      if (Math.abs(dx) > Math.abs(dy)) p.face = dx > 0 ? "right" : "left"; else if (dist > 0.1) p.face = dy > 0 ? "down" : "up";
      const mv = SPEED * dt;
      if (dist <= mv) { p.x = tx; p.y = ty; p.tile = { c: n.c, r: n.r }; p.path.shift(); }
      else { p.x += (dx / dist) * mv; p.y += (dy / dist) * mv; }
      p.pose = "walk";
      if (p.ft > 0.13) { p.frame = (p.frame + 1) % 4; p.ft = 0; }
      if (!p.path.length && p.goal) {
        p.pose = p.goal.pose; p.face = p.goal.face; p.frame = 0; p.goal = null;
        if (p.leaving) people.delete(p.name);
        if (p.onArrive) { const f = p.onArrive; p.onArrive = null; f(); }
      }
    } else if (p.pose === "sitDesk" && (p.status === "working" || (p.name === LEAD && p.status !== "idle" && p.status !== "waiting"))) {
      if (p.ft > 0.12) { p.frame = (p.frame + 1) % 4; p.ft = 0; }
    } else {
      p.frame = 0;
      if (p.name !== LEAD && p.name !== BOSS && p.status !== "working" && !p.leaving && now > p.wanderAt && rosterNames().includes(p.name)) {
        p.wanderAt = now + 15000 + Math.random() * 30000;
        const s = freeSpot(p.name);
        goTo(p, { c: s.c, r: s.r }, s.pose, spotFace(s));
      }
    }
  }
  bossRound(now);
  draw(now);
  requestAnimationFrame(step);
}

function draw(now) {
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(bg, 0, 0);
  const o = off();
  const lights = [];
  if (o) {
    TEAM_DESKS.forEach((d, i) => {
      const home = homeOwner(i), occ = occupantOf(i), hp = home && people.get(home), op = occ && people.get(occ);
      chair(ctx, d.c, d.r + 1, hp ? hp.L.shirt : "#6a6f80");
      const on = !!(op && op.status === "working" && op.pose === "sitDesk" && op.tile.c === d.c && op.tile.r === d.r + 1);
      drawMonitor(ctx, d, on, op?.L.shirt ?? "#444", now);
      if (on) lights.push([d.c * T + 16, d.r * T, op.L.shirt]);
    });
    chair(ctx, BOSS_DESK.c, BOSS_DESK.r + 1, people.get(BOSS)?.L.shirt ?? "#1d2440");
    const lead = people.get(LEAD);
    drawMonitor(ctx, LEAD_DESK, lead && lead.status !== "idle", "#6d3fd4", now);
    drawMonitor(ctx, BOSS_DESK, true, "#1d2440", now);
    lights.push([LEAD_DESK.c * T + 16, LEAD_DESK.r * T, "#a98bff"], [BOSS_DESK.c * T + 16, BOSS_DESK.r * T, "#f2b705"]);
    skillNames().slice(0, SKILL_SPOTS.length).forEach((s, i) => {
      const st = o.skills[s], sp = SKILL_SPOTS[i];
      if (st && Date.now() - st.lastUsed < o.skillGlowMs) {
        const a = 0.25 + 0.15 * Math.sin(now / 200);
        const gr = ctx.createRadialGradient(sp.c * T + 8, sp.r * T + 4, 1, sp.c * T + 8, sp.r * T + 4, 18);
        gr.addColorStop(0, `rgba(255,214,70,${a + 0.3})`); gr.addColorStop(1, "rgba(255,214,70,0)");
        ctx.fillStyle = gr; ctx.fillRect(sp.c * T - 12, sp.r * T - 16, 40, 40);
        lights.push([sp.c * T + 8, sp.r * T + 4, "#ffd23a"]);
      }
    });
  }
  const list = [...people.values()].sort((a, b) => a.y - b.y);
  for (const p of list) {
    let sy = p.y - 8;
    if (p.pose === "sitDesk") sy += 2; else if (p.pose === "sitUp") sy -= 4; else if (p.pose === "sitDown") sy -= 2;
    drawSprite(ctx, p.L, p.pose, p.face, p.frame, Math.round(p.x), Math.round(sy));
    p.sx = p.x; p.sy = sy;
  }
  sofaBotBack(ctx);

  // Noite: escurece e acende as luzes das telas.
  if (TH.night) {
    ctx.fillStyle = "rgba(4, 3, 18, .5)"; ctx.fillRect(0, 0, cv.width, cv.height);
    ctx.globalCompositeOperation = "lighter";
    for (const [x, y, c] of lights) {
      const gr = ctx.createRadialGradient(x, y, 2, x, y, 34);
      gr.addColorStop(0, c + "66"); gr.addColorStop(1, c + "00");
      ctx.fillStyle = gr; ctx.fillRect(x - 34, y - 34, 68, 68);
    }
    ctx.globalCompositeOperation = "source-over";
  }

  for (const p of list) {
    const x = Math.round(p.sx), y = Math.round(p.sy);
    if ((p.name === LEAD || p.name === BOSS) && p.status === "waiting") headIcon(ctx, "wait", x, y, now);
    else if (now < p.doneUntil) headIcon(ctx, "done", x, y, now);
    else if (p.pose === "sitDesk" && (p.status === "working" || (p.name === LEAD && p.status !== "idle"))) headIcon(ctx, "typing", x, y, now);
  }
  for (let i = effects.length - 1; i >= 0; i--) {
    const e = effects[i], k = (now - e.t0) / e.dur;
    if (k >= 1) { effects.splice(i, 1); continue; }
    if (e.kind === "paper") {
      const x = e.from.x + (e.to.x - e.from.x) * k, y = e.from.y + (e.to.y - e.from.y) * k - Math.sin(k * Math.PI) * 28;
      R(ctx, x - 4, y - 3, 8, 6, e.back ? "#c9f5dd" : "#fffdf5"); R(ctx, x - 4, y - 3, 8, 1, O); R(ctx, x - 4, y + 2, 8, 1, O);
      R(ctx, x - 4, y - 3, 1, 6, O); R(ctx, x + 3, y - 3, 1, 6, O); R(ctx, x - 2, y - 1, 4, 1, "#9a92a8");
    } else if (e.kind === "sparkle") {
      for (let j = 0; j < 7; j++) {
        const ang = j * 0.9 + k * 2, rad = 4 + k * 20;
        R(ctx, e.at.c * T + 8 + Math.cos(ang) * rad, e.at.r * T + 2 + Math.sin(ang) * rad * 0.6 - k * 10, 2, 2, j % 2 ? "#ffd23a" : "#fffbe6");
      }
    }
  }
  placeOverlay(now);
}

// ===================================================================
//  Textos sobre o canvas
// ===================================================================
const overlay = document.getElementById("overlay");
const ov = new Map();
let scale = 2;
const shortName = (n) => n.replace(/-(engineer|specialist|strategist|reviewer|developer|agent)$/, "");
function label(name) {
  if (name === LEAD) return "Claude";
  if (name === BOSS) return settings.boss?.name || "Você";
  return settings.agents?.[name]?.nickname || name;
}
const tagLabel = (name) => settings.agents?.[name]?.nickname || shortName(name);
function ovEl(id, cls) {
  let n = ov.get(id);
  if (!n) { n = document.createElement("div"); overlay.append(n); ov.set(id, n); }
  n.className = cls; n.dataset.alive = "1"; return n;
}
const px = (v) => v * scale + "px";
function placeOverlay(now) {
  const o = off();
  for (const n of ov.values()) n.dataset.alive = "";
  if (o) {
    const clip = (s, n = 34) => (s && s.length > n ? s.slice(0, n - 1) + "…" : s || "");
    for (const [txt, x, y] of [["Diretoria", 1, 2], [roomTitle(), 10, 2], ["Copa", 1, 11], ["Skills", 24, 2]]) {
      const n = ovEl(`room:${x},${y}`, "tag room"); n.textContent = txt; n.style.left = px(x * T + 3); n.style.top = px(y * T + 2);
    }
    for (const [who, d] of [[LEAD, LEAD_DESK], [BOSS, BOSS_DESK]]) {
      const n = ovEl("tag:" + who, "tag" + (who === BOSS ? " boss" : "") + (selected === who ? " sel" : ""));
      n.textContent = label(who); n.style.left = px(d.c * T + 16); n.style.top = px((d.r + 2) * T + 1);
    }
    TEAM_DESKS.forEach((d, i) => {
      const occ = occupantOf(i), who = occ && o.agents[occ]?.status === "working" ? occ : homeOwner(i);
      if (!who) return;
      const many = o.agents[who]?.status === "working" ? o.agents[who].instances.length : 0;
      const n = ovEl("desk:" + i, "tag" + (selected === who ? " sel" : ""));
      n.textContent = tagLabel(who) + (many > 1 ? ` (${many})` : ""); n.style.left = px(d.c * T + 16); n.style.top = px((d.r + 2) * T + 1);
    });
    skillNames().slice(0, SKILL_SPOTS.length).forEach((s, i) => {
      const sp = SKILL_SPOTS[i], st = o.skills[s], lit = st && Date.now() - st.lastUsed < o.skillGlowMs;
      const n = ovEl("skill:" + s, "tag skill" + (lit ? " lit" : "") + (selected === "skill:" + s ? " sel" : ""));
      n.textContent = "/" + s; n.style.left = px(sp.c * T + 8); n.style.top = px(sp.r * T + 17);
    });
    for (const p of people.values()) {
      let text = null, cls = "say";
      if (p.say && now < p.say.until) { text = p.say.text; cls += " " + p.say.cls; }
      else if (p.name === BOSS && p.status === "waiting") { text = boss.waitLine || "O Claude precisa de mim"; cls += " wait"; }
      else if (p.name === LEAD && p.status !== "idle") { text = o.lead.activity; if (p.status === "waiting") cls += " wait"; }
      else if (p.name !== LEAD && p.name !== BOSS && p.status === "working" && p.pose === "sitDesk") text = p.activity;
      if (!text) continue;
      const n = ovEl("say:" + p.name, cls);
      n.textContent = clip(text, p.name === BOSS ? 28 : 34);
      n.style.left = px(p.sx + 8); n.style.top = px(p.sy - (p.name === BOSS ? 31 : 17));
    }
  }
  for (const [id, n] of ov) if (!n.dataset.alive) { n.remove(); ov.delete(id); }
}
function fit() {
  const stage = document.getElementById("stage");
  const s = (stage.clientWidth - 24) / (MW * T);
  scale = s >= 2 ? Math.floor(s * 2) / 2 : s;
  const sc = document.getElementById("screen");
  sc.style.width = MW * T * scale + "px"; sc.style.height = MH * T * scale + "px";
  // Textos sobre o mapa acompanham o tamanho dele.
  overlay.style.setProperty("--s", String(Math.max(0.6, Math.min(1, scale / 2))));
  overlay.classList.toggle("tiny", scale < 1.1);
}
addEventListener("resize", fit);

const tip = document.createElement("div"); tip.className = "tip"; overlay.append(tip);
function hit(ev) {
  const rect = cv.getBoundingClientRect();
  const x = ((ev.clientX - rect.left) / rect.width) * MW * T, y = ((ev.clientY - rect.top) / rect.height) * MH * T;
  for (const p of [...people.values()].sort((a, b) => b.y - a.y)) if (x >= p.sx && x <= p.sx + 16 && y >= p.sy - 2 && y <= p.sy + 24) return { id: p.name, x: p.sx + 8, y: p.sy };
  if (!off()) return null;
  const sk = skillNames();
  for (let i = 0; i < Math.min(sk.length, SKILL_SPOTS.length); i++) {
    const s = SKILL_SPOTS[i]; if (x >= s.c * T && x <= s.c * T + 16 && y >= s.r * T - 4 && y <= s.r * T + 26) return { id: "skill:" + sk[i], x: s.c * T + 8, y: s.r * T - 2 };
  }
  const desks = [[LEAD, LEAD_DESK], [BOSS, BOSS_DESK], ...TEAM_DESKS.map((d, i) => [occupantOf(i) ?? homeOwner(i), d])];
  for (const [n, d] of desks) if (n && x >= d.c * T && x <= d.c * T + 32 && y >= d.r * T - 8 && y <= d.r * T + 32) return { id: n, x: d.c * T + 16, y: d.r * T - 8 };
  return null;
}
cv.addEventListener("click", (e) => { const h = hit(e); if (h) { selected = h.id; renderDetail(); } });
cv.addEventListener("mousemove", (e) => {
  const h = hit(e);
  cv.style.cursor = h ? "pointer" : "default";
  if (!h) { tip.style.display = "none"; return; }
  tip.style.display = "block"; tip.textContent = h.id.startsWith("skill:") ? "/" + h.id.slice(6) : label(h.id);
  tip.style.left = px(h.x); tip.style.top = px(h.y - 4);
});
cv.addEventListener("mouseleave", () => { tip.style.display = "none"; });

// ===================================================================
//  Interface
// ===================================================================
const $ = (id) => document.getElementById(id);
function el(tag, attrs = {}, ...kids) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === "style") n.style.cssText = v; else if (k.startsWith("on")) n.addEventListener(k.slice(2), v); else n.setAttribute(k, v);
  }
  for (const k of kids.flat()) if (k != null) n.append(k);
  return n;
}
function colorOf(name) {
  if (name === LEAD) return "#7c4dff";
  if (name === BOSS) return "#ffcb2e";
  const p = people.get(name); return p ? p.L.shirt : SHIRTS[(colorIdx.get(name) ?? hash(name)) % SHIRTS.length];
}
function lookOf(name) { return people.get(name)?.L ?? looks(name, colorIdx.get(name) ?? hash(name)); }
function ago(t, now = Date.now()) {
  const s = Math.max(0, Math.round((now - t) / 1000));
  if (s < 60) return `${s}s`; const m = Math.floor(s / 60); if (m < 60) return `${m}min`; return `${Math.floor(m / 60)}h`;
}
const statusLabel = (s) => ({ idle: "livre", working: "trabalhando", thinking: "pensando", waiting: "esperando você" })[s] ?? s;

// Retrato: o personagem de frente, num canvas 16x24.
function portrait(canvas, L) {
  const g = canvas.getContext("2d");
  g.imageSmoothingEnabled = false;
  g.clearRect(0, 0, canvas.width, canvas.height);
  drawSprite(g, L, "stand", "down", 0, 0, 1);
  return canvas;
}
const portraitCanvas = (L) => portrait(el("canvas", { width: "16", height: "24" }), L);

function paintLogo() {
  const g = $("logo").getContext("2d");
  drawLogo((x, y, w, h, c) => { g.fillStyle = c; g.fillRect(x, y, w, h); });
}

// ---------- Registro ----------
let seenFeed = 0;
function renderFeed() {
  const ul = $("feed"), o = off();
  ul.innerHTML = "";
  const items = o ? o.feed.slice(-80).reverse() : [];
  $("log-count").textContent = o ? `${o.feed.length} eventos` : "";
  if (!items.length) { ul.append(el("li", { class: "empty", style: "display:block" }, "Nada por aqui ainda. Use o Claude Code no projeto e acompanhe.")); return; }
  for (const f of items) {
    const who = f.who === "voce" ? BOSS : f.who;
    const c = f.kind === "error" ? "var(--err)" : colorOf(who);
    ul.append(el("li", { class: f.t > seenFeed && seenFeed ? "new" : "" },
      el("span", { class: "k", style: `--c:${c}` }),
      el("span", { class: "txt" }, el("span", { class: "who", style: who === LEAD || who === BOSS ? `--c2:${c}` : "" }, label(who)), f.text),
      el("time", { "data-t": f.t }, ago(f.t))));
  }
  updateTextbox(o.feed[o.feed.length - 1]);
  seenFeed = o.feed.length ? o.feed[o.feed.length - 1].t : seenFeed || 1;
}

// ---------- Caixa de diálogo (último acontecimento, letra por letra) ----------
let tbKey = null, tbTimer = null;
function updateTextbox(f) {
  if (!f) return;
  const k = f.t + f.who + f.text;
  if (k === tbKey) return;
  tbKey = k;
  const who = f.who === "voce" ? BOSS : f.who;
  $("tb-who").textContent = label(who);
  $("tb-when").textContent = who === BOSS ? "chefe" : who === LEAD ? "braço direito" : (off()?.roster.agents.some((a) => a.name === who) ? "equipe" : "visitante");
  portrait($("tb-portrait"), lookOf(who));
  const line = $("tb-line"), text = f.text;
  clearInterval(tbTimer);
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) { line.textContent = text; return; }
  let i = 0;
  line.textContent = "";
  tbTimer = setInterval(() => { i += 2; line.textContent = text.slice(0, i); if (i >= text.length) clearInterval(tbTimer); }, 22);
}

// ---------- Notificações ----------
function toast(who, title, text) {
  const box = $("toasts");
  const t = el("div", { class: "toast frame" }, portraitCanvas(lookOf(who)), el("div", {}, el("b", {}, title), el("span", {}, text)));
  box.prepend(t);
  while (box.children.length > 3) box.lastChild.remove();
  setTimeout(() => { t.classList.add("out"); setTimeout(() => t.remove(), 320); }, 3800);
}

// ---------- Ficha ----------
function bar(labelText, value, max, color, right) {
  const pct = max ? Math.max(4, Math.min(100, (value / max) * 100)) : 0;
  return el("div", { class: "bar-row" }, el("span", {}, labelText),
    el("div", { class: "bar" }, el("i", { style: `width:calc(${pct}% - 4px);--c:${color}` })), el("span", {}, right ?? String(value)));
}
function sheetHead(who, name, role, badgeText, badgeCls) {
  return el("div", { class: "sheet-top" },
    el("div", { class: "portrait" }, portraitCanvas(lookOf(who))),
    el("div", { style: "min-width:0" }, el("h2", {}, name), el("div", { class: "role" }, role), el("span", { class: "badge " + (badgeCls || "") }, badgeText)));
}
function renderDetail() {
  const box = $("detail"), o = off();
  box.innerHTML = "";
  if (!o) { $("sheet-title").textContent = "Ficha"; box.append(el("p", {}, "Conecte um projeto para ver o seu time.")); return; }
  if (selected.startsWith("skill:")) {
    const name = selected.slice(6), meta = o.roster.skills.find((s) => s.name === name), st = o.skills[name];
    $("sheet-title").textContent = "Item: skill";
    box.append(el("h2", {}, "/" + name), el("div", { class: "role" }, meta?.source === "pessoal" ? "skill pessoal" : "skill do projeto"),
      el("p", {}, meta?.description || "Skill de fora do projeto."),
      el("div", { class: "bars" }, bar("Usos", st?.uses ?? 0, Math.max(5, st?.uses ?? 0), "var(--gold)")),
      el("div", { class: "now" }, el("b", {}, "Último uso"), st ? `há ${ago(st.lastUsed)}, por ${label(st.by === "voce" ? BOSS : st.by)}` : "Ainda na estante"));
    return;
  }
  if (selected === BOSS) {
    $("sheet-title").textContent = "Ficha: chefe";
    const waiting = o.lead.status === "waiting";
    box.append(sheetHead(BOSS, label(BOSS), "Diretoria", waiting ? "chamado" : (data.personas?.[persona()]?.label ?? "Normal"), waiting ? "waiting" : ""),
      el("p", {}, "Quem manda aqui. Cada pedido vai para o Claude, que distribui para a equipe."),
      el("div", { class: "now" }, el("b", {}, "Último pedido"), o.boss?.prompt || "Nenhum ainda"),
      el("div", { class: "bars" },
        bar("Pedidos", o.boss?.prompts ?? 0, Math.max(10, o.boss?.prompts ?? 0), "var(--gold)"),
        bar("Equipe", o.roster.agents.length, 12, "var(--brand)", `${o.roster.agents.length} agents`),
        bar("Skills", o.roster.skills.length, 7, "var(--ok)", `${o.roster.skills.length}`)));
    return;
  }
  if (selected === LEAD) {
    $("sheet-title").textContent = "Ficha: braço direito";
    const l = o.lead;
    box.append(sheetHead(LEAD, "Claude", "Diretoria", statusLabel(l.status), l.status === "waiting" ? "waiting" : l.status !== "idle" ? "working" : ""),
      el("p", {}, "Recebe seus pedidos e delega para a equipe."),
      el("div", { class: "now" }, el("b", {}, `Agora, há ${ago(l.since)}`), l.activity || "-"),
      el("div", { class: "bars" },
        bar("Delegações", o.stats.delegations, Math.max(10, o.stats.delegations), "var(--brand)"),
        bar("Ferramentas", o.stats.toolCalls, Math.max(50, o.stats.toolCalls), "var(--ok)")));
    return;
  }
  const a = o.agents[selected] ?? { status: "idle", runs: 0, tools: 0, history: [] };
  const meta = o.roster.agents.find((x) => x.name === selected);
  const level = 1 + Math.floor((a.runs || 0) / 3), xp = (a.runs || 0) % 3;
  const maxTools = Math.max(10, ...Object.values(o.agents).map((x) => x.tools || 0));
  $("sheet-title").textContent = meta ? "Ficha: equipe" : "Ficha: visitante";
  box.append(sheetHead(selected, label(selected), label(selected) !== selected ? selected : (meta ? `${meta.source === "pessoal" ? "agent pessoal" : "agent do projeto"}` : "agent nativo"),
      statusLabel(a.status), a.status === "working" ? "working" : ""),
    el("p", {}, meta?.description || "Agent nativo do Claude Code, sem arquivo em .claude/agents."),
    el("div", { class: "now" }, el("b", {}, a.status === "working" ? "Agora" : "Onde está"), a.status === "working" ? (a.activity || "-") : "Na copa, esperando trabalho"),
    el("div", { class: "bars" },
      bar(`Nível ${level}`, xp, 3, "var(--gold)", `${xp}/3 XP`),
      bar("Tarefas", a.runs || 0, Math.max(5, a.runs || 0), "var(--brand)"),
      bar("Ferramentas", a.tools || 0, maxTools, "var(--ok)")),
    meta ? el("div", { class: "now" }, el("b", {}, "Sala"), roomLabelOf(selected)) : null,
    meta?.tools?.length ? el("div", { class: "chips" }, meta.tools.map((t) => el("span", { class: "chip" }, t))) : null,
    a.history?.length ? el("ul", { class: "hist" }, a.history.slice(0, 5).map((x) => el("li", {}, `há ${ago(x.t)}: ${x.task}`))) : null,
    meta?.source === "projeto" ? el("div", { class: "actions" }, el("button", { type: "button", class: "pbtn small", onclick: () => openAgent(selected) }, "Editar agent")) : null);
}

function renderHeader() {
  const o = off();
  $("office-name").textContent = settings.name || "Hora Extra";
  document.title = settings.name ? `${settings.name} | Hora Extra` : "Hora Extra";
  $("office-sub").textContent = o ? `${building().andares.length} andares · ${o.roster.agents.length} agents · ${o.roster.skills.length} rotinas` : "seu time de agents";
  $("empty").classList.toggle("on", !o);
  if (!o) return;
  const active = Object.values(o.agents).filter((a) => a.status === "working").length + (o.lead.status !== "idle" ? 1 : 0);
  $("s-active").textContent = active; $("s-deleg").textContent = o.stats.delegations; $("s-tools").textContent = o.stats.toolCalls;
  $("s-skills").textContent = Object.values(o.skills).reduce((s, x) => s + x.uses, 0);
}
function renderProjects() {
  const sel = $("proj");
  sel.hidden = projects.length < 1;
  sel.innerHTML = "";
  for (const p of projects) {
    const extra = p.working ? ` (${p.working} trabalhando)` : p.demo ? " (exemplo)" : p.connected ? "" : " (desligado)";
    sel.append(el("option", { value: p.id }, p.title + extra));
  }
  if (projectId) sel.value = projectId;
  renderSideProjects();
}
setInterval(() => { const now = Date.now(); document.querySelectorAll(".feed time").forEach((t) => { t.textContent = ago(+t.dataset.t, now); }); }, 1000);

// ---------- Tema ----------
let themeKey = null;
function applyTheme(k) {
  if (!THEMES[k]) k = DEFAULT_THEME;
  if (k === themeKey) return;
  themeKey = k; TH = THEMES[k];
  $("stage").style.setProperty("--stage", TH.stage);
  buildBackground();
}
function themePreview(k) {
  const c = el("canvas", { width: String(MW * T), height: String(MH * T) });
  const save = TH; TH = THEMES[k]; buildBackground(c); TH = save;
  return c;
}

// ---------- Tempo real ----------
let es = null;
function setLive(on, text) { $("live").classList.toggle("on", on); $("conn").textContent = text; }
function connectStream() {
  if (es) es.close();
  resetWorld();
  es = new EventSource("/events" + (projectId ? `?p=${encodeURIComponent(projectId)}` : ""));
  es.onopen = () => setLive(true, "Ao vivo");
  es.onmessage = (e) => {
    const next = JSON.parse(e.data);
    if (!next.office && next.projects?.length && projectId !== next.projects[0].id) { projectId = next.projects[0].id; connectStream(); return; }
    const first = !data || !data.office || data.office.id !== next.office?.id;
    prevOffice = data?.office ?? null;
    data = next; settings = next.settings ?? {}; projects = next.projects ?? projects;
    if (next.office && !projectId) { projectId = next.office.id; try { localStorage.setItem("hx-projeto", projectId); } catch {} }
    applyTheme(settings.theme);
    if (first) {
      resetWorld();
      currentRoom = null;
      try { currentRoom = localStorage.getItem("hx-sala:" + next.office?.id) || null; } catch {}
      if (currentRoom && currentRoom !== "recepcao" && !roomById(currentRoom)) currentRoom = null;
    }
    sync(first); renderHeader(); renderProjects(); renderBuilding(); renderFeed(); renderDetail(); renderViews(); loadUso(first);
  };
  es.addEventListener("projects", (e) => {
    projects = JSON.parse(e.data); renderProjects();
    if (!off() && projects.length) { projectId = projects[0].id; connectStream(); }
  });
  es.onerror = () => setLive(false, "Reconectando");
}
$("proj").addEventListener("change", (e) => {
  projectId = e.target.value;
  try { localStorage.setItem("hx-projeto", projectId); } catch {}
  data = null; connectStream();
});
async function api(path, body) {
  const r = await fetch(path, { method: "POST", headers: { "content-type": "application/json", "x-hora-extra": "1" }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || "Não deu certo");
  return j;
}

// ---------- Menu Personalizar ----------
const dlgS = $("dlg-settings");
let draft = null;
function selectTab(id) {
  dlgS.querySelectorAll(".tab").forEach((t) => t.setAttribute("aria-selected", String(t.dataset.pane === id)));
  dlgS.querySelectorAll(".pane").forEach((p) => { p.hidden = p.id !== id; });
}
dlgS.querySelectorAll(".tab").forEach((t) => t.addEventListener("click", () => selectTab(t.dataset.pane)));
function bossLook() { return { shirt: $("f-boss-shirt").value, trim: "#f2b705", skin: $("f-boss-skin").value, hair: $("f-boss-hair").value, pants: "#151a2e", style: 0 }; }
for (const id of ["f-boss-shirt", "f-boss-hair", "f-boss-skin"]) $(id).addEventListener("input", () => portrait($("boss-preview"), bossLook()));
function openSettings() {
  const o = off();
  if (!o) { openConnect(); return; }
  draft = {
    name: settings.name || "", theme: settings.theme || DEFAULT_THEME, persona: persona(), personaInClaude: !!settings.personaInClaude,
    boss: { name: "Você", shirt: "#1d2440", hair: "#1a1a22", skin: "#e0a77f", ...settings.boss },
    agents: structuredClone(settings.agents || {}),
  };
  $("f-name").value = draft.name;
  $("f-default-theme").checked = false;
  $("f-persona-claude").checked = draft.personaInClaude;
  $("f-boss-name").value = draft.boss.name; $("f-boss-shirt").value = draft.boss.shirt; $("f-boss-hair").value = draft.boss.hair; $("f-boss-skin").value = draft.boss.skin;
  portrait($("boss-preview"), bossLook());
  renderThemeCards(); renderPersonaCards(); renderTeamRows(); selectTab("p-office");
  dlgS.showModal();
}
const previews = new Map();
function renderThemeCards() {
  const box = $("f-themes"); box.innerHTML = "";
  for (const [k, t] of Object.entries(THEMES)) {
    if (!previews.has(k)) previews.set(k, themePreview(k));
    const c = el("canvas", { width: String(MW * T), height: String(MH * T) });
    c.getContext("2d").drawImage(previews.get(k), 0, 0);
    box.append(el("button", { type: "button", class: "opt", "aria-pressed": String(draft.theme === k), onclick: () => { draft.theme = k; applyTheme(k); renderThemeCards(); } },
      c, el("b", {}, t.label), el("small", {}, t.desc)));
  }
}
function renderPersonaCards() {
  const box = $("f-personas"); box.innerHTML = "";
  for (const [k, p] of Object.entries(data.personas || {})) {
    box.append(el("button", { type: "button", class: "opt", "aria-pressed": String(draft.persona === k), onclick: () => { draft.persona = k; renderPersonaCards(); } },
      el("b", {}, p.label), el("small", {}, p.desc), el("small", { style: "color:var(--gold)" }, line(k, "deliver") || "Sem bordões")));
  }
}
function renderTeamRows() {
  const box = $("f-team"); box.innerHTML = "";
  const o = off();
  if (!o.roster.agents.length) { box.append(el("p", { class: "hint" }, "Nenhum agent nesse projeto ainda.")); return; }
  o.roster.agents.forEach((a, i) => {
    const cur = draft.agents[a.name] ?? {};
    const base = looks(a.name, i);
    const mini = el("canvas", { class: "mini-portrait", width: "16", height: "24" });
    const paint = () => portrait(mini, { ...base, shirt: draft.agents[a.name]?.shirt || base.shirt });
    paint();
    const color = el("input", { type: "color", value: cur.shirt || base.shirt, "aria-label": `Cor de ${a.name}` });
    color.addEventListener("input", () => { (draft.agents[a.name] ??= {}).shirt = color.value; paint(); });
    const nick = el("input", { class: "pinput nick", type: "text", maxlength: "24", placeholder: "Apelido", value: cur.nickname || "", "aria-label": `Apelido de ${a.name}` });
    nick.addEventListener("input", () => { (draft.agents[a.name] ??= {}).nickname = nick.value; });
    box.append(el("div", { class: "team-row" }, mini, el("label", { class: "color" }, color), el("div", { class: "nm" }, a.name, el("small", {}, a.source)), nick));
  });
}
$("open-settings").onclick = openSettings;
dlgS.addEventListener("close", async () => {
  if (dlgS.returnValue !== "save" || !draft) { applyTheme(settings.theme); return; }
  draft.name = $("f-name").value; draft.personaInClaude = $("f-persona-claude").checked;
  draft.boss = { name: $("f-boss-name").value, shirt: $("f-boss-shirt").value, hair: $("f-boss-hair").value, skin: $("f-boss-skin").value };
  const body = { ...draft };
  if ($("f-default-theme").checked) body.defaultTheme = draft.theme;
  try { await api(`/api/projects/${projectId}/settings`, body); toast(BOSS, "Salvo", "Escritório personalizado"); } catch (e) { toast(LEAD, "Não deu certo", e.message); }
});

// ---------- Conectar projeto ----------
const dlgC = $("dlg-connect");
function openConnect() { $("c-msg").className = "msg"; dlgC.showModal(); setTimeout(() => $("c-dir").focus(), 50); }
$("open-connect").onclick = openConnect;
$("empty-connect").onclick = openConnect;
$("do-connect").addEventListener("click", async (e) => {
  e.preventDefault();
  const msg = $("c-msg");
  try {
    const r = await api("/api/connect", { dir: $("c-dir").value.trim(), mode: dlgC.querySelector("input[name=mode]:checked").value });
    msg.className = "msg ok";
    msg.textContent = r.alreadyConnected ? "Esse projeto já estava ligado." : "Pronto! Abra o Claude Code nessa pasta e o time aparece aqui.";
    projectId = r.id;
    try { localStorage.setItem("hx-projeto", projectId); } catch {}
    data = null; connectStream();
  } catch (err) {
    msg.className = "msg err"; msg.textContent = err.message;
  }
});

// ---------- Prédio ----------
function setRoom(id) {
  currentRoom = id;
  try { if (id) localStorage.setItem("hx-sala:" + projectId, id); else localStorage.removeItem("hx-sala:" + projectId); } catch {}
  resetWorld(); sync(true); renderBuilding(); renderDetail();
}
$("room-all").onclick = () => setRoom(null);
function renderBuilding() {
  const box = $("floors"), o = off();
  $("building").hidden = !o;
  box.innerHTML = "";
  if (!o) return;
  if (currentRoom && currentRoom !== "recepcao" && !roomById(currentRoom)) { setRoom(null); return; }
  const all = allRoster();
  const working = (n) => o.agents[n]?.status === "working";
  const roomBtn = (id, nome, names) => {
    const busy = names.filter(working).length;
    return el("button", { type: "button", class: "room", "aria-pressed": String(currentRoom === id), title: names.map(label).join(", ") || "Sala vazia", onclick: () => { if (currentRoom !== id) metrica("salaAberta"); setRoom(currentRoom === id ? null : id); } },
      el("b", {}, nome),
      el("div", { class: "windows" }, names.length ? names.map((n) => el("span", { class: "win" + (working(n) ? " lit" : ""), style: `--c:${colorOf(n)}` })) : el("span", { class: "win empty" })),
      el("small", { class: busy ? "on" : "" }, busy ? `${busy} trabalhando` : names.length ? `${names.length} agent${names.length > 1 ? "s" : ""}` : "sala vazia"));
  };
  const floors = building().andares;
  floors.slice().reverse().forEach((f, i) => {
    box.append(el("div", { class: "floor" },
      el("div", { class: "floor-label" }, el("span", {}, `${floors.length - i}º andar`), el("b", { title: f.nome }, f.nome),
        f.integracoes?.length ? el("div", { class: "floor-integ" }, f.integracoes.map((id) => el("span", { title: "Integração do setor" }, catalogo.get(id)?.label ?? id))) : null),
      el("div", { class: "rooms" }, f.salas.length ? f.salas.map((r) => roomBtn(r.id, r.nome, r.agents.filter((n) => all.includes(n)))) : el("small", { class: "hint" }, "Andar sem salas"))));
  });
  const visitors = Object.entries(o.agents).filter(([n, a]) => !all.includes(n) && a.status === "working").map(([n]) => n);
  box.append(el("div", { class: "floor ground" },
    el("div", { class: "floor-label" }, el("span", {}, "Térreo"), el("b", {}, "Recepção")),
    el("div", { class: "rooms" }, roomBtn("recepcao", "Recepção", [...members("recepcao"), ...visitors]),
      floors.length ? null : el("small", { class: "hint", style: "align-self:center" }, "Ainda não tem andares. Clique em Organizar prédio ou instale um setor pronto."))));
  renderLimitBadge();
  const r = roomById(currentRoom);
  $("room-now").textContent = currentRoom == null ? "Vendo o prédio inteiro" : currentRoom === "recepcao" ? "Vendo a recepção" : `Vendo ${r.andar.nome}, sala ${r.nome}`;
  $("room-all").hidden = currentRoom == null;
}

// Aviso de limite de tokens no topo do prédio, e uma notificação quando muda de nível.
const pct = (x) => `${Math.floor(x.pct * 100)}%`;
let limitLevel = new Map();
function limitText(e) {
  const worst = [e.dia && ["do dia", e.dia], e.mes && ["do mês", e.mes]].filter(Boolean).sort((a, b) => b[1].pct - a[1].pct)[0];
  if (!worst) return null;
  return e.estourou ? `Passou do limite ${worst[0]}${e.bloqueado ? ": pedidos barrados" : ""}` : `${pct(worst[1])} do limite ${worst[0]}`;
}
function renderLimitBadge() {
  const e = data?.limits?.estado, b = $("limit-badge");
  const level = !e ? "ok" : e.estourou ? "estourou" : e.alerta ? "alerta" : "ok";
  b.hidden = level === "ok";
  if (level !== "ok") { b.textContent = limitText(e); b.className = "limit-badge " + level; }
  const prev = limitLevel.get(projectId);
  if (prev && prev !== level && level !== "ok") toast(LEAD, level === "estourou" ? "Limite estourado" : "Perto do limite", limitText(e));
  limitLevel.set(projectId, level);
}

function selectPane(dlg, id) {
  dlg.querySelectorAll(".tab").forEach((t) => t.setAttribute("aria-selected", String(t.dataset.pane === id)));
  dlg.querySelectorAll(".pane").forEach((p) => { p.hidden = p.id !== id; });
}
function roomOptions(sel, value) {
  sel.innerHTML = "";
  sel.append(el("option", { value: "" }, "Recepção (sem sala)"));
  for (const f of building().andares) for (const r of f.salas) sel.append(el("option", { value: r.id }, `${f.nome}: ${r.nome}`));
  sel.value = value ?? "";
}

// ---------- Hub: contratar e editar agent ----------
const dlgA = $("dlg-agent");
let editing = null, aTools = new Set(), aModel = "inherit", aTemplate = "branco";
const TOOL_GROUPS = [
  { label: "Ler arquivos", tools: ["Read", "Grep", "Glob"] },
  { label: "Criar e editar arquivos", tools: ["Edit", "Write"] },
  { label: "Terminal", tools: ["Bash"] },
  { label: "Pesquisar na web", tools: ["WebSearch", "WebFetch"] },
  { label: "Chamar outros agents", tools: ["Agent"] },
];
const MODEL_CARDS = [
  { v: "inherit", t: "Padrão", d: "O mesmo da conversa", speed: 0 },
  { v: "haiku", t: "Rápido", d: "Haiku: tarefas simples e baratas", speed: 3 },
  { v: "sonnet", t: "Equilibrado", d: "Sonnet: bom para quase tudo", speed: 2 },
  { v: "opus", t: "Profundo", d: "Opus: raciocínio difícil", speed: 1 },
];

// Sala: seletor personalizado com os andares como grupos.
const aRoom = customSelect({ label: "Sala do agent", search: true, onChange: () => renderToolToggles() });
$("a-room").append(aRoom.el);
function roomChoices() {
  const opts = [{ value: "", label: "Recepção", group: "Térreo", hint: "sem sala" }];
  for (const f of building().andares) for (const r of f.salas) opts.push({ value: r.id, label: r.nome, group: f.nome, hint: `${r.agents.length} agent${r.agents.length === 1 ? "" : "s"}${f.integracoes?.length ? " · " + f.integracoes.map((i) => catalogo.get(i)?.label ?? i).join(", ") : ""}` });
  return opts;
}

function renderModelCards() {
  const box = $("a-model"); box.innerHTML = "";
  for (const m of MODEL_CARDS) {
    box.append(el("button", { type: "button", class: "seg-card", role: "radio", "aria-checked": String(aModel === m.v), onclick: () => { aModel = m.v; renderModelCards(); } },
      el("span", { class: "speed", "aria-hidden": "true" }, m.speed ? [1, 2, 3].map((k) => el("i", { class: k <= m.speed ? "on" : "" })) : null),
      el("b", {}, m.t), el("small", {}, m.d)));
  }
}

// Ferramentas em grupos simples, mais as integrações do setor da sala escolhida.
function renderToolToggles() {
  const box = $("a-tools"); box.innerHTML = "";
  const all = $("a-all-tools").checked;
  box.classList.toggle("off", all);
  const toggle = (label, tools, extra = {}) => {
    const on = tools.every((t) => aTools.has(t));
    box.append(el("button", { type: "button", class: "toggle" + (extra.integ ? " integ" : ""), "aria-pressed": String(on), title: tools.join(", "),
      onclick: () => { for (const t of tools) on ? aTools.delete(t) : aTools.add(t); renderToolToggles(); } },
      el("span", { class: "dot", "aria-hidden": "true" }, on ? "✓" : ""), label, extra.tag ? el("small", {}, extra.tag) : null));
  };
  for (const g of TOOL_GROUPS) toggle(g.label, g.tools);
  const floor = building().andares.find((f) => f.salas.some((r) => r.id === aRoom.value));
  const integ = (floor?.integracoes ?? []).map((id) => catalogo.get(id)).filter(Boolean);
  for (const c of integ) toggle(c.label, [c.tools], { integ: true, tag: "integração" });
  const known = new Set([...TOOL_GROUPS.flatMap((g) => g.tools), ...integ.map((c) => c.tools)]);
  for (const t of [...aTools].filter((t) => !known.has(t))) toggle(t, [t], { tag: "outra" });
  $("a-tools-hint").textContent = all
    ? "Com \"Todas\" ligado, o agent herda todas as ferramentas da conversa, inclusive as integrações."
    : integ.length ? "As integrações do setor aparecem com borda tracejada." : "Dê só o que o agent precisa: fica mais seguro e mais barato.";
}
$("a-all-tools").addEventListener("change", renderToolToggles);

function renderTemplatePills() {
  const box = $("a-templates"); box.innerHTML = "";
  for (const t of TEMPLATES) {
    box.append(el("button", { type: "button", class: "pill", "aria-pressed": String(t.id === aTemplate), onclick: () => { aTemplate = t.id; fillAgent(t, true); renderTemplatePills(); } }, t.label));
  }
}

let nameTouched = false;
function paintIdentity() {
  const slug = editing || toAgentName($("a-name").value);
  $("a-file").textContent = slug ? `Arquivo: .claude/agents/${slug}.md` : "Escreva um nome. O arquivo é criado a partir dele.";
  portrait($("a-avatar"), looks(slug || "novo-agent", colorIdx.get(slug) ?? rosterNames().length));
  const n = $("a-desc").value.length;
  $("a-desc-count").textContent = n ? `${n}/600` : "";
}
$("a-name").addEventListener("input", () => { nameTouched = true; paintIdentity(); });
$("a-desc").addEventListener("input", paintIdentity);

function fillAgent(a, fromTemplate) {
  if (!fromTemplate || !nameTouched || !$("a-name").value) { $("a-name").value = a.name ? (TEMPLATES.find((t) => t.name === a.name)?.label ?? a.name) : ""; nameTouched = false; }
  $("a-desc").value = a.description || "";
  $("a-prompt").value = a.prompt || "";
  aModel = MODEL_CARDS.some((m) => m.v === a.model) ? a.model : "inherit";
  aTools = new Set(a.tools || []);
  $("a-all-tools").checked = !a.tools?.length;
  $("a-adv").open = !!editing || (!fromTemplate && !a.prompt);
  renderModelCards(); renderToolToggles(); paintIdentity();
}

async function openAgent(name) {
  if (!off()) { openConnect(); return; }
  $("a-msg").className = "msg";
  editing = name || null;
  aRoom.setOptions(roomChoices(), editing ? roomIdOf(name) ?? "" : currentRoom && currentRoom !== "recepcao" ? currentRoom : "");
  if (editing) {
    const r = await fetch(`/api/projects/${projectId}/agents/${encodeURIComponent(name)}`);
    const a = await r.json().catch(() => ({}));
    if (!r.ok) { toast(LEAD, "Não deu certo", a.error || "Não consegui abrir o agent"); return; }
    fillAgent(a);
    $("a-name").value = settings.agents?.[name]?.nickname || name;
  } else {
    aTemplate = "branco"; nameTouched = false;
    fillAgent(TEMPLATES[0]);
    renderTemplatePills();
  }
  $("agent-title").textContent = editing ? `Editar ${label(editing)}` : "Contratar agent";
  $("a-sub").textContent = editing ? `Arquivo .claude/agents/${editing}.md` : "Um novo funcionário para o seu prédio. Vira um arquivo normal do Claude Code.";
  $("a-templates-wrap").hidden = !!editing;
  $("a-name").disabled = false;
  $("a-save").textContent = editing ? "Salvar" : "Contratar";
  paintIdentity();
  dlgA.showModal();
  setTimeout(() => $("a-name").focus(), 50);
}
$("a-close").onclick = () => dlgA.close("cancel");
$("open-hire").onclick = () => openAgent(null);
$("a-save").addEventListener("click", async (e) => {
  e.preventDefault();
  const typed = $("a-name").value.trim();
  const slug = editing || toAgentName(typed);
  const msg = $("a-msg");
  if (!slug) { msg.className = "msg err"; msg.textContent = "Dê um nome ao agent."; $("a-name").focus(); return; }
  if (!$("a-desc").value.trim()) { msg.className = "msg err"; msg.textContent = "Escreva o que ele faz: é por isso que o Claude decide quando chamar."; $("a-desc").focus(); return; }
  const tools = $("a-all-tools").checked ? [] : [...aTools];
  const room = aRoom.value;
  try {
    const r = await api(`/api/projects/${projectId}/agents`, { name: slug, description: $("a-desc").value, model: aModel, tools, prompt: $("a-prompt").value, room, create: !editing });
    // O nome bonito ("Conferente de notas") vira o apelido do agent no prédio.
    const nick = typed && typed !== slug ? typed.slice(0, 24) : "";
    if ((settings.agents?.[slug]?.nickname || "") !== nick) {
      const agents = structuredClone(settings.agents || {});
      agents[slug] = { ...agents[slug], nickname: nick };
      await api(`/api/projects/${projectId}/settings`, { agents }).catch(() => {});
    }
    dlgA.close("done");
    const where = room ? roomById(room)?.nome : "a recepção";
    toast(r.name, editing ? "Agent atualizado" : "Contratado!", editing ? `${typed || r.name} foi salvo` : `${typed || r.name} chegou em ${where}`);
    if (!editing) setRoom(room || "recepcao");
  } catch (err) {
    msg.className = "msg err"; msg.textContent = err.message;
  }
});

// ---------- Organizar prédio ----------
// ---------- Integrações por setor ----------
let catalogo = new Map();
fetch("/api/integracoes").then((r) => r.json()).then((list) => { catalogo = new Map(list.map((c) => [c.id, c])); renderBuilding(); }).catch(() => {});

const ESTADOS = {
  conectado: "Conectada", "precisa-login": "Falta entrar", pendente: "Aguardando aprovação", "nao-configurado": "Não configurada",
  falhou: "Não conectou", "sem-claude": "Claude Code não encontrado", desconhecido: "Verificar", verificando: "Verificando…",
};
const LOGO_COLORS = ["#2f80ed", "#1f9d6b", "#e2742b", "#d1435b", "#0f9fb3", "#7c4dff", "#b8860b", "#c2185b"];
function integLogo(c) {
  const initials = c.label.replace(/\(.*\)/, "").trim().split(/[\s.]+/).map((w) => w[0]).join("").slice(0, 2).toUpperCase();
  return el("span", { class: "ig-logo", style: `--c:${LOGO_COLORS[hash(c.id) % LOGO_COLORS.length]}`, "aria-hidden": "true" }, initials);
}
const pill = (estado) => el("span", { class: "ig-pill " + estado }, ESTADOS[estado] ?? estado);
const statusCache = new Map(); // `${projeto}:${id}` -> status

async function fetchStatus(id) {
  const r = await fetch(`/api/projects/${projectId}/integracoes/${id}`);
  const s = await r.json().catch(() => ({ estado: "desconhecido" }));
  statusCache.set(`${projectId}:${id}`, s);
  return s;
}

// Aba Integrações: cartões por setor, com status ao vivo e as recomendadas para adicionar.
async function renderIntegEditor() {
  const box = $("pp-integ-list");
  box.innerHTML = "";
  const floors = building().andares;
  if (!floors.length) { box.append(el("p", { class: "hint" }, "Crie um andar (setor) e salve o prédio antes de adicionar integrações.")); return; }
  const pending = [];
  for (const f of floors) {
    const cat = await fetch(`/api/integracoes?setor=${encodeURIComponent(f.nome)}`).then((r) => r.json()).catch(() => []);
    const grid = el("div", { class: "ig-grid" });
    for (const id of f.integracoes ?? []) {
      const c = cat.find((x) => x.id === id) ?? catalogo.get(id);
      if (!c) continue;
      const cached = statusCache.get(`${projectId}:${id}`);
      const st = el("span", {}, pill(cached?.estado ?? "verificando"));
      grid.append(el("button", { type: "button", class: "ig-card", title: "Abrir e conectar", onclick: () => openInteg(f, c) },
        integLogo(c), el("span", { class: "t" }, el("b", {}, c.label), st)));
      pending.push(fetchStatus(id).then((s) => st.replaceChildren(pill(s.estado))).catch(() => {}));
    }
    const livres = cat.filter((c) => !f.integracoes?.includes(c.id));
    for (const c of livres.filter((x) => x.recomendada).slice(0, 4)) {
      grid.append(el("button", { type: "button", class: "ig-card add", title: c.desc, onclick: () => addInteg(f, c) },
        integLogo(c), el("span", { class: "t" }, el("b", {}, "+ " + c.label), el("small", {}, c.kind === "conector" ? "conector do Claude" : c.oficial ? "oficial" : "comunidade"))));
    }
    const others = livres.filter((x) => !x.recomendada || livres.filter((y) => y.recomendada).indexOf(x) >= 4);
    const more = customSelect({ placeholder: "Outras integrações…", label: `Outras integrações para ${f.nome}`, search: true,
      options: others.map((c) => ({ value: c.id, label: c.label, hint: c.desc })), value: "",
      onChange: (v) => { const c = cat.find((x) => x.id === v); if (c) addInteg(f, c); } });
    box.append(el("div", { class: "ig-floor" },
      el("h4", {}, f.nome, el("small", {}, (f.integracoes ?? []).length ? `${f.integracoes.length} integração(ões)` : "nenhuma ainda")),
      grid, others.length ? el("div", { class: "ig-more" }, more.el) : null));
  }
  await Promise.all(pending);
}

async function addInteg(f, c) {
  try {
    const r = await api(`/api/projects/${projectId}/integracoes`, { andar: f.id, id: c.id, op: "add" });
    if (r.liberados?.length) toast(LEAD, "Acesso liberado", `${c.label} para ${r.liberados.length} agent(s) de ${f.nome}`);
    statusCache.delete(`${projectId}:${c.id}`);
    setTimeout(() => renderIntegEditor(), 300);
    openInteg(f, c);
  } catch (err) { toast(LEAD, "Não deu certo", err.message); }
}

// ---------- Janela de conexão ----------
const dlgI = $("dlg-integ");
let igCtx = null;
$("ig-close").onclick = () => dlgI.close();
dlgI.addEventListener("close", () => { if (!dlgP.open) return; renderIntegEditor(); });

function igResult(kind, text) {
  const box = $("ig-result");
  if (!box) return;
  box.replaceChildren(pill(kind), el("span", {}, text));
}
async function igRefresh() {
  const { c } = igCtx;
  $("ig-status").replaceWith(Object.assign(pill("verificando"), { id: "ig-status" }));
  const s = await fetchStatus(c.id).catch(() => ({ estado: "desconhecido", detalhe: "Não consegui verificar." }));
  $("ig-status").replaceWith(Object.assign(pill(s.estado), { id: "ig-status" }));
  return s;
}

async function openInteg(f, c) {
  igCtx = { f, c };
  $("ig-logo").replaceWith(Object.assign(integLogo(c), { id: "ig-logo" }));
  $("ig-title").textContent = c.label;
  $("ig-sub").textContent = `${c.desc} Setor: ${f.nome}.`;
  const body = $("ig-body");
  body.replaceChildren(el("p", { class: "hint" }, "Verificando…"));
  $("ig-main").textContent = c.kind === "credenciais" ? "Salvar e conectar" : `Entrar no ${c.label.replace(/\s*\(.*\)/, "")}`;
  dlgI.showModal();
  const s = await igRefresh();

  const parts = [];
  if (s.requisitos?.length) {
    parts.push(el("div", { class: "ig-sec" }, el("h3", {}, "Antes de começar"),
      s.requisitos.map((r) => el("div", { class: "ig-req" + (r.ok ? "" : " bad") }, el("span", { class: "mark", "aria-hidden": "true" }, r.ok ? "✓" : "!"),
        el("div", {}, r.label, r.ok ? null : el("small", {}, r.fix)))),
      s.requisitos.some((r) => !r.ok) ? el("button", { type: "button", class: "pbtn small", onclick: () => openInteg(f, c) }, "Verificar de novo") : null));
  }
  parts.push(el("div", { class: "ig-sec" }, el("h3", {}, "Passo a passo"), el("ol", { class: "ig-steps" }, (c.passos ?? []).map((p) => el("li", {}, p)))));
  if (c.kind === "credenciais") {
    const fields = c.form.map((fd) => {
      const saved = s.senhasSalvas?.includes(fd.key);
      const input = el("input", { class: "pinput", id: "ig-f-" + fd.key, type: fd.type === "password" ? "password" : fd.type === "url" ? "url" : "text",
        placeholder: saved ? "Salva. Deixe em branco para manter" : fd.placeholder ?? "", autocomplete: fd.type === "password" ? "new-password" : "off", spellcheck: "false" });
      input.value = s.valores?.[fd.key] ?? "";
      return el("div", { class: "field" + (fd.type === "url" ? " wide" : "") }, el("label", { for: "ig-f-" + fd.key }, fd.label + (fd.required ? "" : " (opcional)")), input);
    });
    const tg = c.toggle ? el("label", { class: "switch", style: "margin-top:4px" }, Object.assign(el("input", { type: "checkbox", id: "ig-toggle" }), { checked: s.valores?.[c.toggle.key] !== false }), el("span", { class: "track", "aria-hidden": "true" }), c.toggle.label) : null;
    parts.push(el("div", { class: "ig-sec" }, el("h3", {}, "Acesso"), el("div", { class: "ig-form" }, fields),
      tg, c.toggle ? el("p", { class: "hint", style: "margin:4px 0 0" }, c.toggle.hint) : null,
      el("p", { class: "ig-note" }, "As credenciais ficam só neste computador, num arquivo privado do Hora Extra (~/.hora-extra). O Claude Code recebe apenas um lançador, sem senhas.")));
  }
  parts.push(el("div", { class: "ig-result", id: "ig-result" }, pill(s.estado), el("span", {}, s.detalhe ?? "")));
  if (c.nota || c.fonte) parts.push(el("p", { class: "ig-note" }, c.nota ?? "", c.fonte ? [" ", el("a", { href: c.fonte, target: "_blank", rel: "noopener" }, "Ver o projeto")] : null));
  body.replaceChildren(...parts);
}

$("ig-test").onclick = async () => {
  igResult("verificando", "Testando com o Claude Code… pode levar alguns segundos.");
  const s = await igRefresh();
  igResult(s.estado, s.detalhe ?? "");
};
$("ig-main").onclick = async () => {
  const { c } = igCtx;
  const btn = $("ig-main");
  btn.disabled = true;
  try {
    if (c.kind === "credenciais") {
      const valores = {};
      for (const fd of c.form) valores[fd.key] = $("ig-f-" + fd.key).value;
      if (c.toggle) valores[c.toggle.key] = $("ig-toggle").checked;
      igResult("verificando", "Salvando e testando a conexão…");
      await api(`/api/projects/${projectId}/integracoes/${c.id}/configurar`, { valores });
      const s = await igRefresh();
      igResult(s.estado, s.estado === "conectado" ? "Pronto! Os agents do setor já podem usar." : s.detalhe ?? "");
    } else {
      await api(`/api/projects/${projectId}/integracoes/${c.id}/login`, {});
      igResult("precisa-login", "Abri o login no seu navegador. Depois de autorizar, clique em Testar conexão.");
    }
  } catch (err) { igResult("falhou", err.message); }
  btn.disabled = false;
};
$("ig-remove").onclick = async () => {
  const { f, c } = igCtx;
  try {
    const r = await api(`/api/projects/${projectId}/integracoes`, { andar: f.id, id: c.id, op: "remove" });
    statusCache.delete(`${projectId}:${c.id}`);
    dlgI.close();
    toast(LEAD, "Integração removida", `${c.label} saiu de ${f.nome}${r.desconfigurada ? " e a configuração foi apagada" : ""}`);
  } catch (err) { igResult("falhou", err.message); }
};

const dlgP = $("dlg-predio");
let pdraft = null;
dlgP.querySelectorAll(".tab").forEach((t) => t.addEventListener("click", () => { selectPane(dlgP, t.dataset.pane); renderPredioEditor(); }));
const newId = (p) => `${p}-${Date.now().toString(36)}${Math.floor(Math.random() * 1e4)}`;
function renderPredioEditor() {
  if (!$("pp-integ").hidden) renderIntegEditor();
  const fl = $("pp-floor-list"); fl.innerHTML = "";
  const again = () => renderPredioEditor();
  pdraft.andares.forEach((f, fi) => {
    const name = el("input", { class: "pinput", type: "text", maxlength: "40", value: f.nome, "aria-label": `Nome do ${fi + 1}º andar` });
    name.addEventListener("input", () => { f.nome = name.value; });
    const rooms = f.salas.map((r, ri) => {
      const rn = el("input", { class: "pinput", type: "text", maxlength: "40", value: r.nome, "aria-label": `Nome da sala ${ri + 1} de ${f.nome}` });
      rn.addEventListener("input", () => { r.nome = rn.value; });
      return el("div", { class: "ed-row" }, el("span", { class: "ed-tag" }, "Sala"), rn, el("span", { class: "ed-tag" }, `${r.agents.length} agents`),
        el("button", { type: "button", class: "pbtn small", title: "Quem está nela vai para a recepção", onclick: () => { f.salas.splice(ri, 1); again(); } }, "Remover"));
    });
    fl.append(el("div", { class: "ed-floor" },
      el("div", { class: "ed-row" }, el("span", { class: "ed-tag" }, `${fi + 1}º andar`), name,
        el("button", { type: "button", class: "pbtn small", title: "Remove o andar e as salas dele. Os agents vão para a recepção.", onclick: () => { pdraft.andares.splice(fi, 1); again(); } }, "Remover")),
      el("div", { class: "ed-rooms" }, rooms,
        el("button", { type: "button", class: "pbtn small", onclick: () => { f.salas.push({ id: newId("sala"), nome: `Sala ${f.salas.length + 1}`, agents: [] }); again(); } }, "+ Sala"))));
  });

  const pl = $("pp-people-list"); pl.innerHTML = "";
  const all = allRoster();
  if (!all.length) pl.append(el("p", { class: "hint" }, "Nenhum agent no projeto ainda. Use Contratar agent."));
  for (const n of all) {
    const opts = [{ value: "", label: "Recepção", group: "Térreo", hint: "sem sala" }];
    let cur = "";
    for (const f of pdraft.andares) for (const r of f.salas) {
      opts.push({ value: r.id, label: r.nome || "Sala", group: f.nome || "Andar" });
      if (r.agents.includes(n)) cur = r.id;
    }
    const pick = customSelect({ options: opts, value: cur, label: `Sala de ${n}`, search: opts.length > 8, onChange: (v) => {
      for (const f of pdraft.andares) for (const r of f.salas) r.agents = r.agents.filter((x) => x !== n);
      for (const f of pdraft.andares) for (const r of f.salas) if (r.id === v) r.agents.push(n);
    } });
    const sel = pick.el;
    pl.append(el("div", { class: "team-row", style: "grid-template-columns:52px minmax(0,1fr) minmax(0,1.4fr)" },
      el("canvas", { class: "mini-portrait", width: "16", height: "24" }), el("div", { class: "nm" }, label(n), el("small", {}, n)), sel));
    portrait(pl.lastChild.firstChild, lookOf(n));
  }

  const bp = $("pp-blueprints"); bp.innerHTML = "";
  for (const b of data.blueprints || []) {
    bp.append(el("div", { class: "bp" }, el("div", {}, el("b", {}, b.label), el("small", {}, b.desc)),
      el("button", { type: "button", class: "pbtn gold small", onclick: () => installSetor(b) }, "Instalar")));
  }
}
$("pp-add-floor").onclick = () => { pdraft.andares.push({ id: newId("andar"), nome: "Novo setor", salas: [{ id: newId("sala"), nome: "Sala 1", agents: [] }] }); renderPredioEditor(); };
async function installSetor(b) {
  try {
    const r = await api(`/api/projects/${projectId}/setor`, { id: b.id });
    dlgP.close("done");
    toast(LEAD, "Setor instalado", `${b.label}: ${r.written.length} arquivos novos${r.skipped.length ? `, ${r.skipped.length} já existiam` : ""}`);
  } catch (err) { $("pp-msg").className = "msg err"; $("pp-msg").textContent = err.message; }
}
$("pp-wizard").onclick = async () => {
  const msg = $("pp-msg");
  try {
    const r = await api(`/api/projects/${projectId}/montar`, {});
    msg.className = "msg ok";
    msg.textContent = (r.written.length ? "Pronto! " : "Já estava instalada. ") + "No Claude Code, neste projeto, peça: /montar-predio e descreva o que a equipe deve fazer. Ele propõe antes de criar e vai pedir permissão para gravar em .claude/: é só aprovar.";
  } catch (err) { msg.className = "msg err"; msg.textContent = err.message; }
};
function openPredio() {
  if (!off()) { openConnect(); return; }
  pdraft = structuredClone(building());
  $("pp-msg").className = "msg";
  const { limites = {}, usado = { hoje: 0, mes: 0 } } = data.limits ?? {};
  $("l-dia").value = limites.tokensDia ?? ""; $("l-mes").value = limites.tokensMes ?? ""; $("l-agents").value = limites.agents ?? "";
  $("l-block").checked = !!limites.bloquear;
  $("l-dia-now").textContent = `Hoje: ${fmt.format(usado.hoje)} tokens`;
  $("l-mes-now").textContent = `Este mês: ${fmt.format(usado.mes)} tokens`;
  $("l-agents-now").textContent = `Agora: ${off().roster.agents.filter((a) => a.source === "projeto").length} agents do projeto`;
  renderPredioEditor(); selectPane(dlgP, "pp-floors");
  dlgP.showModal();
}
$("open-predio").onclick = openPredio;
dlgP.addEventListener("close", async () => {
  if (dlgP.returnValue !== "save" || !pdraft) return;
  const num = (id) => (Number($(id).value) > 0 ? Number($(id).value) : null);
  const limites = { tokensDia: num("l-dia"), tokensMes: num("l-mes"), agents: num("l-agents"), bloquear: $("l-block").checked };
  try {
    await api(`/api/projects/${projectId}/settings`, { limites });
    // Integrações são gravadas na hora pela aba Integrações: mantém as atuais de cada andar.
    for (const f of pdraft.andares) f.integracoes = building().andares.find((x) => x.id === f.id)?.integracoes ?? f.integracoes ?? [];
    await api(`/api/projects/${projectId}/predio`, { building: pdraft });
    toast(BOSS, "Prédio salvo", `${pdraft.andares.length} andares`);
    loadUso(true);
  }
  catch (err) { toast(LEAD, "Não deu certo", err.message); }
});

// Métrica de validação: só o nome da tela aberta, guardado na sua máquina.
const metrica = (kind) => fetch("/api/metrica", { method: "POST", headers: { "content-type": "application/json", "x-hora-extra": "1" }, body: JSON.stringify({ kind }) }).catch(() => {});

// ---------- Navegação: Prédio, Agents e Rotinas ----------
let view = "predio";
try { view = localStorage.getItem("hx-view") || view; } catch {}
function setView(v) {
  view = ["predio", "agents", "rotinas"].includes(v) ? v : "predio";
  try { localStorage.setItem("hx-view", view); } catch {}
  for (const b of $("nav").querySelectorAll("[data-view]")) {
    if (b.dataset.view === view) b.setAttribute("aria-current", "page"); else b.removeAttribute("aria-current");
  }
  for (const s of ["predio", "agents", "rotinas"]) $("view-" + s).hidden = s !== view;
  if (view === "predio") fit();
  renderViews();
}
$("nav").addEventListener("click", (e) => {
  const b = e.target.closest("[data-view]");
  if (!b) return;
  setView(b.dataset.view);
  if (b.dataset.view !== "predio") metrica(b.dataset.view + "Aberta");
});
$("nav-uso").onclick = () => setHub(true);
$("open-hire-2").onclick = () => openAgent(null);
$("open-ready").onclick = () => { openPredio(); renderPredioEditor(); selectPane(dlgP, "pp-ready"); };
function renderViews() {
  const o = off();
  $("nav-agents").textContent = o ? o.roster.agents.length : "";
  $("nav-rotinas").textContent = o ? o.roster.skills.length : "";
  if (view === "agents") renderAgentsView();
  if (view === "rotinas") renderRotinasView();
}

function goProject(id) {
  if (id === projectId) return;
  projectId = id;
  try { localStorage.setItem("hx-projeto", projectId); } catch {}
  data = null; connectStream();
}
function renderSideProjects() {
  const box = $("side-projects"); box.innerHTML = "";
  if (!projects.length) { box.append(el("p", { class: "hint", style: "padding:0 10px;margin:0" }, "Nenhum ainda.")); return; }
  for (const p of projects) {
    box.append(el("button", { type: "button", class: "proj-btn", "aria-current": String(p.id === projectId), title: p.title, onclick: () => goProject(p.id) },
      el("i", { class: p.working ? "on" : "" }), el("span", {}, p.title),
      el("small", {}, p.working ? `${p.working}` : p.demo ? "exemplo" : p.connected ? "" : "desligado")));
  }
}

// Página de agents: a equipe do prédio em tabela, com busca e filtro por sala.
let agentsFilter = { q: "", room: "" };
$("agents-search").addEventListener("input", (e) => { agentsFilter.q = e.target.value.trim().toLowerCase(); renderAgentsView(); });
const agentsRoom = customSelect({ label: "Filtrar por sala", search: true, onChange: (v) => { agentsFilter.room = v; renderAgentsView(); } });
$("agents-room").append(agentsRoom.el);
function renderAgentsView() {
  const o = off(), table = $("agents-table");
  table.innerHTML = "";
  if (!o) return;
  const roomOpts = [{ value: "", label: "Todas as salas" }, { value: "recepcao", label: "Recepção", group: "Térreo" }];
  for (const f of building().andares) for (const r of f.salas) roomOpts.push({ value: r.id, label: r.nome, group: f.nome });
  agentsRoom.setOptions(roomOpts, agentsFilter.room);
  const inRoom = new Set(agentsFilter.room ? members(agentsFilter.room) : allRoster());
  const rows = o.roster.agents.filter((a) => inRoom.has(a.name)).filter((a) => {
    const q = agentsFilter.q;
    return !q || [a.name, a.description, roomLabelOf(a.name), ...a.tools].join(" ").toLowerCase().includes(q);
  });
  table.append(el("thead", {}, el("tr", {}, ["Agent", "Sala", "Modelo", "Ferramentas", "Status", "Tarefas", ""].map((h) => el("th", {}, h)))));
  const tb = el("tbody");
  if (!rows.length) tb.append(el("tr", {}, el("td", { colspan: "7" }, el("div", { class: "empty-block" }, el("b", {}, o.roster.agents.length ? "Nenhum agent encontrado" : "Nenhum agent ainda"), o.roster.agents.length ? "Tente outra busca ou outra sala." : "Contrate o primeiro pelo botão acima."))));
  for (const a of rows) {
    const st = o.agents[a.name] ?? { status: "idle", runs: 0 };
    tb.append(el("tr", {},
      el("td", {}, el("div", { class: "who-cell" }, portraitCanvas(lookOf(a.name)), el("div", { style: "min-width:0" }, el("b", {}, label(a.name)), el("small", { title: a.description }, a.description || "Sem descrição")))),
      el("td", { class: "nowrap" }, roomLabelOf(a.name).replace(", sala ", " › ")),
      el("td", {}, a.model || "padrão"),
      el("td", { class: "nowrap", title: a.tools.join(", ") }, a.tools.length ? `${a.tools.length} ferramentas` : "todas"),
      el("td", {}, el("span", { class: "status-dot " + (st.status === "working" ? "working" : "") }, statusLabel(st.status))),
      el("td", {}, String(st.runs || 0)),
      el("td", { style: "text-align:right" }, a.source === "projeto"
        ? el("button", { type: "button", class: "pbtn small", onclick: () => openAgent(a.name) }, "Editar")
        : el("span", { class: "tag-src", title: "Fica em ~/.claude/agents e vale para todos os projetos" }, "pessoal"))));
  }
  table.append(tb);
}

// Página de rotinas: as skills do projeto e as pessoais, com o uso de cada uma.
function renderRotinasView() {
  const o = off(), box = $("rotinas-list");
  box.innerHTML = "";
  if (!o) return;
  if (!o.roster.skills.length) { box.append(el("div", { class: "empty-block" }, el("b", {}, "Nenhuma rotina ainda"), "Instale um setor pronto ou crie uma skill em .claude/skills.")); return; }
  const icon = () => { const s = document.createElementNS("http://www.w3.org/2000/svg", "svg"); s.setAttribute("viewBox", "0 0 20 20"); s.innerHTML = '<path d="M16 10a6 6 0 1 1-1.8-4.3M16 3.5V6h-2.5" fill="none" stroke="currentColor" stroke-width="1.6"/>'; return s; };
  for (const s of o.roster.skills) {
    const st = o.skills[s.name];
    box.append(el("div", { class: "routine" }, el("div", { class: "ico" }, icon()),
      el("div", { style: "min-width:0" }, el("b", {}, "/" + s.name + (s.hint ? ` ${s.hint}` : "")), el("small", {}, s.description || "Sem descrição")),
      el("div", { class: "meta" }, st ? `${st.uses} uso${st.uses === 1 ? "" : "s"}, há ${ago(st.lastUsed)}` : "ainda não usada", el("br"), s.source === "pessoal" ? "pessoal" : "do projeto")));
  }
}

// ---------- Painel de uso (flutuante) ----------
const hub = $("hub");
let uso = null, hubMetric = "delegacoes", hubTimer = null, hubLast = 0;
try { hubMetric = localStorage.getItem("hx-painel-metrica") || hubMetric; } catch {}
const fmt = new Intl.NumberFormat("pt-BR");
const fmtK = new Intl.NumberFormat("pt-BR", { notation: "compact", maximumFractionDigits: 1 });
const tokensOf = (x) => (x.entrada || 0) + (x.saida || 0);
const METRICS = {
  pedidos: { label: "Pedidos", get: (x) => x.pedidos, f: fmt.format },
  delegacoes: { label: "Delegações", get: (x) => x.delegacoes, f: fmt.format },
  ferramentas: { label: "Ferramentas", get: (x) => x.ferramentas, f: fmt.format },
  tokens: { label: "Tokens", get: tokensOf, f: fmtK.format },
};
const dayLabel = (d, long) => {
  const [y, m, dd] = d.split("-").map(Number);
  const dt = new Date(y, m - 1, dd);
  return long ? dt.toLocaleDateString("pt-BR", { weekday: "short", day: "2-digit", month: "2-digit" }) : String(dd);
};

async function loadUso(force) {
  if (hub.hidden || (!force && Date.now() - hubLast < 3000)) return;
  hubLast = Date.now();
  const demo = projects.find((p) => p.id === projectId)?.demo ? "1" : "0";
  $("hub-body").classList.add("loading");
  try {
    const r = await fetch(`/api/uso?demo=${demo}`);
    if (r.ok) { uso = await r.json(); renderHub(); }
  } catch {}
  $("hub-body").classList.remove("loading");
}

function renderHub() {
  if (!uso) return;
  const days = uso.porDia, today = days[days.length - 1], yday = days[days.length - 2];
  $("hub-when").textContent = new Date().toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });

  // Números de hoje, com ontem embaixo para comparar.
  const tiles = $("hub-tiles"); tiles.innerHTML = "";
  for (const k of ["pedidos", "delegacoes", "ferramentas", "tokens"]) {
    const m = METRICS[k];
    tiles.append(el("div", { class: "tile", title: k === "tokens" ? `${fmt.format(today.entrada)} de entrada, ${fmt.format(today.saida)} de saída e ${fmt.format(today.cache)} lidos do cache` : "" },
      el("b", {}, m.f(m.get(today))), el("span", {}, m.label), el("small", {}, `ontem ${m.f(m.get(yday))}`)));
  }

  // Gráfico de barras dos 14 dias (uma série só; o título diz qual).
  $("hub-metric").querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.m === hubMetric)));
  const m = METRICS[hubMetric], vals = days.map(m.get), max = Math.max(1, ...vals);
  const chart = $("hub-chart"); chart.innerHTML = "";
  chart.setAttribute("role", "img");
  chart.setAttribute("aria-label", `${m.label} por dia nos últimos 14 dias. Hoje: ${m.f(vals[vals.length - 1])}. Maior dia: ${m.f(max)}.`);
  chart.append(el("div", { class: "grid" }), el("span", { class: "gmax" }, m.f(max)));
  const tip = el("div", { class: "ctip", hidden: "" });
  days.forEach((d, i) => {
    const v = vals[i], last = i === days.length - 1;
    const col = el("div", { class: "col" + (v ? "" : " zero") + (last ? " today" : ""), tabindex: "0", "aria-label": `${dayLabel(d.dia, true)}: ${m.f(v)} ${m.label.toLowerCase()}` },
      el("i", { style: `height:${v ? Math.max(3, (v / max) * 100) : 0}%` }),
      el("em", {}, last ? "hoje" : i % 2 === days.length % 2 ? dayLabel(d.dia) : ""));
    const show = () => {
      tip.hidden = false;
      tip.replaceChildren(el("b", {}, m.f(v)), el("span", {}, `${m.label.toLowerCase()}, ${dayLabel(d.dia, true)}`));
      const bar = col.firstChild;
      tip.style.left = `${col.offsetLeft + col.offsetWidth / 2}px`;
      tip.style.top = `${Math.min(bar.offsetTop, col.offsetHeight - 4) + 8}px`;
    };
    col.addEventListener("pointerenter", show); col.addEventListener("focus", show);
    col.addEventListener("pointerleave", () => (tip.hidden = true)); col.addEventListener("blur", () => (tip.hidden = true));
    chart.append(col);
  });
  chart.append(tip);

  // A mesma informação em tabela.
  const tb = $("hub-table"); tb.innerHTML = "";
  tb.append(el("table", { class: "htable" },
    el("thead", {}, el("tr", {}, ["Dia", "Pedidos", "Delegações", "Ferramentas", "Tokens"].map((h) => el("th", {}, h)))),
    el("tbody", {}, days.slice().reverse().map((d) => el("tr", {},
      el("td", {}, dayLabel(d.dia, true)), el("td", {}, fmt.format(d.pedidos)), el("td", {}, fmt.format(d.delegacoes)),
      el("td", {}, fmt.format(d.ferramentas)), el("td", {}, fmtK.format(tokensOf(d))))))));

  // Prédios: tamanho de cada um e o uso de hoje.
  const pb = $("hub-predios"); pb.innerHTML = "";
  const maxDel = Math.max(1, ...uso.predios.map((p) => p.hoje.delegacoes));
  if (!uso.predios.length) pb.append(el("p", { class: "hint" }, "Nenhum prédio ainda. Conecte um projeto."));
  for (const p of uso.predios) {
    const h = p.hoje;
    pb.append(el("button", { type: "button", class: "prow", "aria-current": String(p.id === projectId), title: "Abrir este prédio", onclick: () => { if (p.id !== projectId) { projectId = p.id; try { localStorage.setItem("hx-projeto", projectId); } catch {} data = null; connectStream(); } } },
      el("div", { class: "top" }, el("b", {}, p.title + (p.demo ? " (exemplo)" : "")), p.working ? el("small", { class: "on" }, `${p.working} trabalhando`) : el("small", {}, `${fmt.format(p.semana.delegacoes)} delegações na semana`)),
      el("small", {}, `${p.andares} andar${p.andares === 1 ? "" : "es"}, ${p.salas} sala${p.salas === 1 ? "" : "s"}, ${p.agents} agent${p.agents === 1 ? "" : "s"}`),
      el("small", {}, `Hoje: ${fmt.format(h.pedidos)} pedidos, ${fmt.format(h.delegacoes)} delegações, ${fmtK.format(tokensOf(h))} tokens`),
      ...limitRows(p, maxDel)));
  }

  // Agents que mais trabalharam hoje.
  const ab = $("hub-agents"); ab.innerHTML = "";
  if (!uso.agentsHoje.length) ab.append(el("p", { class: "hint", style: "margin:0" }, "Ninguém trabalhou hoje ainda."));
  for (const a of uso.agentsHoje) {
    ab.append(el("div", { class: "arow" }, portraitCanvas(lookOf(a.name)),
      el("div", { style: "min-width:0" }, el("div", {}, label(a.name)), el("small", {}, a.predio)),
      el("div", { class: "n" }, `${fmt.format(a.tarefas)} tarefa${a.tarefas === 1 ? "" : "s"}`, el("small", {}, a.tokens ? `${fmtK.format(a.tokens)} tokens` : ""))));
  }
}

// Com limite, a barra mostra o uso de tokens contra o limite (o pior entre dia e mês);
// sem limite, as delegações de hoje comparadas com os outros prédios.
function limitRows(p, maxDel) {
  const e = p.estado ?? {}, rows = [];
  const lims = [["dia", "hoje"], ["mes", "no mês"]].filter(([k]) => e[k]);
  for (const [k, when] of lims) {
    const x = e[k];
    rows.push(el("small", { class: "lim " + x.nivel }, `${x.nivel === "ok" ? "" : x.nivel === "alerta" ? "Atenção: " : "Passou: "}${fmtK.format(x.usado)} de ${fmtK.format(x.max)} tokens ${when} (${pct(x)})${k === "dia" && e.bloqueado ? ", pedidos barrados" : ""}`));
  }
  if (e.agents) rows.push(el("small", { class: "lim " + e.agents.nivel }, `${e.agents.usado} de ${e.agents.max} agents permitidos`));
  const worst = lims.map(([k]) => e[k]).sort((a, b) => b.pct - a.pct)[0];
  rows.push(worst
    ? el("div", { class: "meter " + worst.nivel, "aria-hidden": "true" }, el("i", { style: `width:${Math.min(100, worst.pct * 100)}%` }))
    : el("div", { class: "meter", "aria-hidden": "true" }, el("i", { style: `width:${(p.hoje.delegacoes / maxDel) * 100}%` })));
  return rows;
}

$("hub-metric").addEventListener("click", (e) => {
  const k = e.target.closest("button")?.dataset.m;
  if (!k) return;
  hubMetric = k;
  try { localStorage.setItem("hx-painel-metrica", k); } catch {}
  renderHub();
});
$("hub-table-toggle").onclick = (e) => {
  const t = $("hub-table"); t.hidden = !t.hidden;
  e.target.textContent = t.hidden ? "Ver em tabela" : "Esconder tabela";
  e.target.setAttribute("aria-expanded", String(!t.hidden));
};
function setHub(open, focus = true) {
  hub.hidden = !open;
  $("hub-open").setAttribute("aria-expanded", String(open));
  try { localStorage.setItem("hx-painel", open ? "1" : "0"); } catch {}
  clearInterval(hubTimer);
  if (open) { loadUso(true); hubTimer = setInterval(() => loadUso(true), 15000); placeHub(); if (focus) { $("hub-close").focus(); metrica("painelAberto"); } }
  else if (focus) $("hub-open").focus();
}
$("hub-open").onclick = () => setHub(true);
$("hub-close").onclick = () => setHub(false);
hub.addEventListener("keydown", (e) => { if (e.key === "Escape") setHub(false); });

// Arrastar pela barra de título; a posição fica salva.
function placeHub(pos) {
  if (innerWidth <= 640) return;
  try { pos ??= JSON.parse(localStorage.getItem("hx-painel-pos") || "null"); } catch {}
  if (!pos) return;
  const w = hub.offsetWidth, h = hub.offsetHeight;
  const x = Math.max(8, Math.min(innerWidth - w - 8, pos.x)), y = Math.max(8, Math.min(innerHeight - Math.min(h, 120), pos.y));
  Object.assign(hub.style, { left: x + "px", top: y + "px", right: "auto", bottom: "auto" });
}
$("hub-drag").addEventListener("pointerdown", (e) => {
  if (e.target.closest("button") || innerWidth <= 640) return;
  const r = hub.getBoundingClientRect(), dx = e.clientX - r.left, dy = e.clientY - r.top;
  const move = (ev) => placeHub({ x: ev.clientX - dx, y: ev.clientY - dy });
  const up = (ev) => {
    removeEventListener("pointermove", move); removeEventListener("pointerup", up);
    try { localStorage.setItem("hx-painel-pos", JSON.stringify({ x: ev.clientX - dx, y: ev.clientY - dy })); } catch {}
  };
  addEventListener("pointermove", move); addEventListener("pointerup", up);
});
addEventListener("resize", () => { if (!hub.hidden) placeHub(); });
try { if (localStorage.getItem("hx-painel") === "1") setTimeout(() => setHub(true, false), 0); } catch {}

// ---------- Noite ou pergaminho ----------
const root = document.documentElement;
try { const t = localStorage.getItem("hx-pagina"); if (t) root.dataset.theme = t; } catch {}
const pele = new URLSearchParams(location.search).get("pele");
if (pele === "noite" || pele === "dia") root.dataset.theme = pele === "noite" ? "dark" : "light";
$("theme-toggle").onclick = () => {
  const cur = root.dataset.theme || (matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark");
  root.dataset.theme = cur === "dark" ? "light" : "dark";
  try { localStorage.setItem("hx-pagina", root.dataset.theme); } catch {}
};

try { projectId = localStorage.getItem("hx-projeto"); } catch {}
paintLogo();
portrait($("tb-portrait"), looks(LEAD, 0));
applyTheme(DEFAULT_THEME);
fit();
setView(view);
metrica("paginaAberta");
connectStream();
requestAnimationFrame(step);
