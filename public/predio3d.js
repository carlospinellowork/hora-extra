// Prédio 3D (protótipo HD-2D): cenário em 3D com luz e sombra, personagens em pixel art 2D
// sempre virados para a câmera. Lê os mesmos dados ao vivo do servidor do Hora Extra.
import * as THREE from "./vendor/three.module.min.js";
import { SHIRTS, SKINS, HAIRS, PANTS, hash, drawSprite } from "./sprites.js";
import { drawLogo } from "./logo.js";

const LEAD = "claude", BOSS = "voce";
const FH = 3.6, SLAB = 0.3, D = 7.5, WALL = 0.2; // altura do andar, laje, profundidade, parede
const $ = (id) => document.getElementById(id);

// ===================================================================
//  Cena, luz e câmera
// ===================================================================
const host = $("world");
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.outputColorSpace = THREE.SRGBColorSpace;
host.append(renderer.domElement);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 400);
const hemi = new THREE.HemisphereLight(0xdfe8ff, 0x5a4a3a, 1.1);
const sun = new THREE.DirectionalLight(0xfff1dc, 2.4);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.bias = -0.0004;
sun.shadow.normalBias = 0.03;
scene.add(hemi, sun, sun.target);

// Pool fixo de luzes para as mesas com gente trabalhando (evita recompilar shaders).
const deskLights = Array.from({ length: 8 }, () => {
  const l = new THREE.PointLight(0x9fd0ff, 0, 3.2, 2);
  scene.add(l);
  return l;
});

// ===================================================================
//  Texturas pixel geradas em canvas
// ===================================================================
function pixelTex(w, h, paint, repeat = [1, 1]) {
  const c = document.createElement("canvas"); c.width = w; c.height = h;
  paint(c.getContext("2d"), w, h);
  const t = new THREE.CanvasTexture(c);
  t.magFilter = THREE.NearestFilter; t.minFilter = THREE.NearestMipmapLinearFilter;
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(...repeat);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
const box = (g, x, y, w, h, c) => { g.fillStyle = c; g.fillRect(x, y, w, h); };
const TEX = {
  wood: () => pixelTex(16, 16, (g) => { box(g, 0, 0, 16, 16, "#9a6b43"); for (const y of [0, 8]) { box(g, 0, y, 16, 1, "#b98457"); box(g, 0, y + 7, 16, 1, "#7a5232"); box(g, (y ? 4 : 12), y, 1, 8, "#7a5232"); } }),
  carpet: (a, b) => pixelTex(8, 8, (g) => { box(g, 0, 0, 8, 8, a); for (let i = 0; i < 8; i += 4) for (let k = 0; k < 8; k += 4) if (((i + k) / 4) % 2 === 0) box(g, i + 1, k + 1, 1, 1, b); }),
  wall: (base, line) => pixelTex(16, 16, (g) => { box(g, 0, 0, 16, 16, base); box(g, 7, 0, 1, 16, line); box(g, 0, 15, 16, 1, line); }),
  grass: () => pixelTex(16, 16, (g) => { box(g, 0, 0, 16, 16, "#4f8f3a"); for (let i = 0; i < 22; i++) box(g, (i * 7) % 16, (i * 11) % 16, 1, 2, i % 3 ? "#5fa547" : "#3f7a2e"); }),
  concrete: () => pixelTex(16, 16, (g) => { box(g, 0, 0, 16, 16, "#a9a7b3"); box(g, 0, 0, 16, 1, "#c4c2cc"); box(g, 0, 15, 16, 1, "#8b8996"); box(g, 15, 0, 1, 16, "#8b8996"); }),
  desk: () => pixelTex(16, 8, (g) => { box(g, 0, 0, 16, 8, "#c89b6d"); box(g, 0, 0, 16, 1, "#e0b98d"); box(g, 3, 2, 5, 3, "#f6f1e3"); box(g, 11, 3, 2, 2, "#f1f1f1"); }),
};
const mat = (map, extra = {}) => new THREE.MeshStandardMaterial({ map, roughness: 0.9, metalness: 0, ...extra });

// ===================================================================
//  Personagens: o mesmo desenho do escritório 2D, como sprite 3D
// ===================================================================
let settings = {}, roster = [];
function looks(name) {
  if (name === LEAD) return { shirt: "#6d3fd4", trim: "#f2b705", skin: SKINS[0], hair: "#2a1d17", pants: "#2b3150", style: 3 };
  if (name === BOSS) { const b = settings.boss ?? {}; return { shirt: b.shirt || "#1d2440", trim: "#f2b705", skin: b.skin || SKINS[1], hair: b.hair || "#1a1a22", pants: "#151a2e", style: 0 }; }
  const h = hash(name), o = settings.agents?.[name] ?? {}, idx = Math.max(0, roster.indexOf(name));
  return { shirt: o.shirt || SHIRTS[idx % SHIRTS.length], trim: null, skin: o.skin || SKINS[h % SKINS.length], hair: o.hair || HAIRS[(h >> 3) % HAIRS.length], pants: PANTS[(h >> 5) % PANTS.length], style: (h >> 7) % 4 };
}
const spriteCache = new Map();
function spriteTex(name, pose, face, frame) {
  const L = looks(name), key = `${name}|${L.shirt}|${pose}|${face}|${frame}`;
  let t = spriteCache.get(key);
  if (!t) {
    const c = document.createElement("canvas"); c.width = 16; c.height = 26;
    drawSprite(c.getContext("2d"), L, pose, face, frame, 0, 2);
    t = new THREE.CanvasTexture(c);
    t.magFilter = THREE.NearestFilter; t.minFilter = THREE.NearestFilter; t.colorSpace = THREE.SRGBColorSpace;
    spriteCache.set(key, t);
  }
  return t;
}
const blobTex = pixelTex(32, 32, (g) => { const gr = g.createRadialGradient(16, 16, 2, 16, 16, 15); gr.addColorStop(0, "rgba(0,0,0,.55)"); gr.addColorStop(1, "rgba(0,0,0,0)"); g.fillStyle = gr; g.fillRect(0, 0, 32, 32); });
blobTex.magFilter = THREE.LinearFilter;

function makeChar(name) {
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: spriteTex(name, "stand", "down", 0), alphaTest: 0.5 }));
  sprite.center.set(0.5, 0);
  sprite.scale.set(0.95, 1.55, 1);
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.5), new THREE.MeshBasicMaterial({ map: blobTex, transparent: true, depthWrite: false }));
  shadow.rotation.x = -Math.PI / 2;
  const g = new THREE.Group();
  g.add(shadow, sprite);
  return { name, group: g, sprite, x: 0, z: 0, tx: 0, tz: 0, frame: 0, ft: 0, face: "down", wanderAt: 0, status: "idle", activity: null };
}

// ===================================================================
//  Montagem do prédio a partir dos dados
// ===================================================================
let world = null; // { group, floors: [{ y, hit, rooms: [...] }], width, height }
let chars = new Map(), structureKey = "";

function floorPlan(data) {
  const o = data.office, b = data.building ?? { andares: [] };
  const names = o.roster.agents.map((a) => a.name);
  const placed = new Set(b.andares.flatMap((f) => f.salas.flatMap((r) => r.agents)));
  const visitors = Object.entries(o.agents).filter(([n, a]) => !names.includes(n) && a.status === "working").map(([n]) => n);
  const ground = {
    nome: "Térreo", rotulo: "Térreo",
    salas: [
      { nome: "Diretoria", agents: [BOSS, LEAD], diretoria: true },
      { nome: "Recepção", agents: [...names.filter((n) => !placed.has(n)), ...visitors] },
    ],
  };
  const floors = [ground, ...b.andares.map((f, i) => ({ nome: f.nome, rotulo: `${i + 1}º andar`, salas: f.salas.map((r) => ({ nome: r.nome, agents: r.agents.filter((n) => names.includes(n)) })) }))];
  return floors.map((f) => ({ ...f, salas: f.salas.length ? f.salas : [{ nome: "Sem salas", agents: [] }] }));
}

function build(data) {
  if (world) { scene.remove(world.group); world.group.traverse((m) => { m.geometry?.dispose(); }); }
  for (const c of chars.values()) c.label?.remove(), c.say?.remove();
  chars = new Map();
  labels.innerHTML = "";

  const floors = floorPlan(data);
  const roomW = (r) => Math.max(6, Math.ceil(Math.max(1, r.agents.length) / 2) * 2.4 + 2.6);
  const width = Math.max(...floors.map((f) => f.salas.reduce((s, r) => s + roomW(r), 0)), 14);
  const group = new THREE.Group();
  const wallMat = mat(TEX.wall("#d9cdb8", "#c4b69c"));
  const sideMat = mat(TEX.wall("#8c7fb0", "#7a6d9e"));
  const slabMat = mat(TEX.concrete(), { color: 0xdedbe6 });
  const deskMat = mat(TEX.desk());
  const legMat = new THREE.MeshStandardMaterial({ color: 0x6b4a2e, roughness: 0.8 });
  const monitorMat = new THREE.MeshStandardMaterial({ color: 0x2a2f3a, roughness: 0.5 });
  const add = (geo, m, x, y, z, cast = true) => { const mesh = new THREE.Mesh(geo, m); mesh.position.set(x, y, z); mesh.castShadow = cast; mesh.receiveShadow = true; group.add(mesh); return mesh; };

  const builtFloors = floors.map((f, fi) => {
    const y = fi * FH;
    // laje, parede do fundo e laterais (a frente fica aberta, como casa de bonecas)
    add(new THREE.BoxGeometry(width + WALL * 2, SLAB, D + 0.6), slabMat, 0, y - SLAB / 2, 0.3, false);
    add(new THREE.BoxGeometry(width, FH - SLAB, WALL), wallMat, 0, y + (FH - SLAB) / 2, -D / 2, false);
    for (const sx of [-1, 1]) add(new THREE.BoxGeometry(WALL, FH, D), sideMat, sx * (width / 2 + WALL / 2), y + FH / 2 - SLAB / 2, 0, true);

    const total = f.salas.reduce((s, r) => s + roomW(r), 0);
    let cursor = -width / 2;
    const rooms = f.salas.map((r, ri) => {
      const w = (roomW(r) / total) * width, x0 = cursor, cx = x0 + w / 2;
      cursor += w;
      // piso de cada sala com um carpete diferente
      const tones = [["#5b6fa6", "#6d82bb"], ["#4f8a74", "#61a089"], ["#9a5f6e", "#ad7383"], ["#7a6a9e", "#8c7cb0"]];
      const [ca, cb] = r.diretoria ? ["#6d3fd4", "#7f55e0"] : tones[(fi + ri) % tones.length];
      const ft = r.diretoria ? TEX.wood() : TEX.carpet(ca, cb);
      ft.repeat.set(w / 1.2, D / 1.2);
      add(new THREE.BoxGeometry(w - 0.05, 0.04, D - 0.1), mat(ft), cx, y + 0.02, 0, false);
      if (ri > 0) add(new THREE.BoxGeometry(WALL * 0.8, FH - SLAB, D * 0.62), wallMat, x0, y + (FH - SLAB) / 2, -D / 2 + D * 0.31, true);
      // mesas: duas fileiras viradas para a frente
      const seats = [];
      const n = Math.max(r.agents.length, r.diretoria ? 2 : 2);
      const cols = Math.ceil(n / 2);
      for (let i = 0; i < n; i++) {
        const col = i % cols, row = Math.floor(i / cols);
        const dx = x0 + (w / (cols + 1)) * (col + 1), dz = row === 0 ? -1.9 : 0.4;
        add(new THREE.BoxGeometry(1.5, 0.08, 0.75), deskMat, dx, y + 0.78, dz);
        for (const lx of [-0.65, 0.65]) add(new THREE.BoxGeometry(0.07, 0.76, 0.07), legMat, dx + lx, y + 0.38, dz - 0.25, false);
        const screen = new THREE.MeshStandardMaterial({ color: 0x1b2330, emissive: 0x6fc3ff, emissiveIntensity: 0, roughness: 0.4 });
        add(new THREE.BoxGeometry(0.62, 0.42, 0.05), monitorMat, dx, y + 1.08, dz + 0.05);
        const scr = add(new THREE.BoxGeometry(0.56, 0.36, 0.01), screen, dx, y + 1.08, dz + 0.02, false);
        seats.push({ x: dx, z: dz - 0.6, screen: scr });
      }
      // vaso de planta pixel no canto
      addTree(group, x0 + 0.5, y, D / 2 - 0.6, 0.7);
      return { ...r, x0, w, cx, y, seats };
    });

    // caixa invisível para clicar no andar
    const hit = new THREE.Mesh(new THREE.BoxGeometry(width, FH, D), new THREE.MeshBasicMaterial({ visible: false }));
    hit.position.set(0, y + FH / 2 - SLAB / 2, 0);
    hit.userData.floor = fi;
    group.add(hit);
    return { ...f, y, hit, rooms };
  });

  // telhado com a placa do prédio
  const topY = floors.length * FH;
  add(new THREE.BoxGeometry(width + 0.8, SLAB * 1.5, D + 1), slabMat, 0, topY - SLAB / 2, 0.3, true);
  const sign = signMesh(data.settings?.name || data.office.name);
  sign.position.set(0, topY + 0.75, -D / 2 + 0.4);
  group.add(sign);

  // chão: grama, calçada e árvores em pixel art
  const gt = TEX.grass(); gt.repeat.set(40, 40);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(120, 120), mat(gt));
  ground.rotation.x = -Math.PI / 2; ground.position.y = -SLAB - 0.01; ground.receiveShadow = true;
  group.add(ground);
  const st = TEX.concrete(); st.repeat.set((width + 8) / 1.5, 3);
  add(new THREE.BoxGeometry(width + 8, 0.06, 4), mat(st), 0, -SLAB, D / 2 + 2.4, false);
  for (const [tx, tz, s] of [[-width / 2 - 3, 1, 1.6], [width / 2 + 3.2, -1, 1.8], [-width / 2 - 4.5, -3, 1.3], [width / 2 + 5, 3, 1.4]]) addTree(group, tx, -SLAB, tz, s);

  scene.add(group);
  world = { group, floors: builtFloors, width, height: topY };

  // rótulos de andar e de sala
  for (const f of builtFloors) {
    f.label = lbl("floorname", `<small>${esc(f.rotulo)}</small>${esc(f.nome)}`);
    for (const r of f.rooms) r.label = lbl("roomname", esc(r.nome));
  }

  // personagens
  for (const f of builtFloors) for (const r of f.rooms) r.agents.forEach((name, i) => {
    const c = makeChar(name);
    c.room = r; c.seat = r.seats[i] ?? r.seats[0];
    c.home = { x: r.x0 + 0.8 + ((i * 1.3) % Math.max(1, r.w - 1.6)), z: 2.2 + (i % 2) * 0.7 };
    Object.assign(c, { x: c.home.x, z: c.home.z, tx: c.home.x, tz: c.home.z });
    c.group.position.set(c.x, r.y, c.z);
    c.label = lbl(name === LEAD ? "lead" : name === BOSS ? "boss" : "", esc(nick(name)));
    c.say = lbl("say", "");
    group.add(c.group);
    chars.set(name, c);
  });

  sun.position.set(width * 0.6, topY + 18, 22);
  sun.target.position.set(0, topY / 3, 0);
  const s = Math.max(width, topY) * 0.9 + 6;
  Object.assign(sun.shadow.camera, { left: -s, right: s, top: s, bottom: -s, near: 1, far: 120 });
  sun.shadow.camera.updateProjectionMatrix();
  if (focus == null) aimAll(true);
}

function addTree(group, x, y, z, s) {
  const c = document.createElement("canvas"); c.width = 16; c.height = 24;
  const g = c.getContext("2d");
  box(g, 7, 15, 2, 9, "#6b4a2e"); box(g, 8, 15, 1, 9, "#7d5a3a");
  for (const [lx, ly, w, h, col] of [[3, 3, 10, 10, "#2f7a3a"], [1, 7, 14, 7, "#2f7a3a"], [4, 1, 8, 4, "#3f9a4a"], [2, 6, 5, 4, "#4fae58"], [9, 9, 4, 3, "#256b30"]]) box(g, lx, ly, w, h, col);
  const t = new THREE.CanvasTexture(c); t.magFilter = THREE.NearestFilter; t.minFilter = THREE.NearestFilter; t.colorSpace = THREE.SRGBColorSpace;
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, alphaTest: 0.5 }));
  sp.center.set(0.5, 0); sp.scale.set(s, s * 1.5, 1); sp.position.set(x, y, z);
  const sh = new THREE.Mesh(new THREE.PlaneGeometry(s * 1.1, s * 0.6), new THREE.MeshBasicMaterial({ map: blobTex, transparent: true, depthWrite: false }));
  sh.rotation.x = -Math.PI / 2; sh.position.set(x, y + 0.03, z);
  group.add(sp, sh);
}

function signMesh(text) {
  const c = document.createElement("canvas"); c.width = 512; c.height = 96;
  const g = c.getContext("2d");
  g.fillStyle = "#1a1531"; g.fillRect(0, 0, 512, 96);
  g.fillStyle = "#7c4dff"; g.fillRect(0, 0, 512, 8); g.fillRect(0, 88, 512, 8);
  g.fillStyle = "#ffcb2e"; g.font = "700 46px 'Pixelify Sans', monospace"; g.textAlign = "center"; g.textBaseline = "middle";
  g.fillText(String(text).slice(0, 22), 256, 50);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  const m = new THREE.Mesh(new THREE.BoxGeometry(5.4, 1.0, 0.15), [0, 0, 0, 0, 1, 0].map((i) => (i ? new THREE.MeshStandardMaterial({ map: t, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: 0.35 }) : new THREE.MeshStandardMaterial({ color: 0x1a1531 }))));
  m.castShadow = true;
  return m;
}

// ===================================================================
//  Rótulos em HTML (nítidos em qualquer zoom)
// ===================================================================
const labels = $("labels");
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[ch]);
// O conteúdo já chega escapado por esc().
function lbl(cls, html) {
  const n = document.createElement("div");
  n.className = "lbl " + cls;
  n.innerHTML = html;
  labels.append(n);
  return n;
}
const nick = (n) => (n === LEAD ? "Claude" : n === BOSS ? settings.boss?.name || "Você" : settings.agents?.[n]?.nickname || n);
const v3 = new THREE.Vector3();
function place(node, x, y, z, show = true) {
  if (!node) return;
  v3.set(x, y, z).project(camera);
  const vis = show && v3.z < 1 && Math.abs(v3.x) < 1.2 && Math.abs(v3.y) < 1.2;
  node.style.display = vis ? "" : "none";
  if (vis) { node.style.left = `${(v3.x * 0.5 + 0.5) * innerWidth}px`; node.style.top = `${(-v3.y * 0.5 + 0.5) * innerHeight}px`; }
}

// ===================================================================
//  Câmera: girar, aproximar e entrar no andar
// ===================================================================
let focus = null; // índice do andar em foco
const orbit = { theta: 0.35, phi: 1.2, r: 30, target: new THREE.Vector3() };
const want = { theta: 0.35, phi: 1.2, r: 30, target: new THREE.Vector3() };
function aimAll(now) {
  focus = null;
  const h = world?.height ?? 8, w = world?.width ?? 14;
  want.target.set(0, h / 2 - 0.5, 0);
  want.r = Math.max(h * 2.3, w * 1.75, 24);
  want.phi = 1.25;
  if (now) Object.assign(orbit, { theta: want.theta, phi: want.phi, r: want.r }), orbit.target.copy(want.target);
  $("b-all").hidden = true;
  $("sub").textContent = subText();
}
function aimFloor(i) {
  const f = world.floors[i];
  focus = i;
  want.target.set(0, f.y + 1.4, 0.5);
  want.r = Math.max(world.width * 1.3, 14);
  want.phi = 1.3;
  want.theta = Math.max(-0.35, Math.min(0.35, want.theta));
  $("b-all").hidden = false;
  $("sub").textContent = `${f.rotulo}: ${f.nome}`;
}
$("b-all").onclick = () => aimAll(false);
addEventListener("keydown", (e) => { if (e.key === "Escape") { aimAll(false); $("info").hidden = true; } });

let drag = null, moved = 0;
renderer.domElement.addEventListener("pointerdown", (e) => { drag = { x: e.clientX, y: e.clientY }; moved = 0; renderer.domElement.setPointerCapture(e.pointerId); });
renderer.domElement.addEventListener("pointermove", (e) => {
  if (drag) {
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    moved += Math.abs(dx) + Math.abs(dy);
    want.theta -= dx * 0.006;
    want.phi = Math.max(0.55, Math.min(1.52, want.phi - dy * 0.004));
    drag = { x: e.clientX, y: e.clientY };
  } else hover(e);
});
renderer.domElement.addEventListener("pointerup", (e) => { if (moved < 6) click(e); drag = null; });
renderer.domElement.addEventListener("wheel", (e) => { e.preventDefault(); want.r = Math.max(6, Math.min(90, want.r * (1 + Math.sign(e.deltaY) * 0.1))); }, { passive: false });

const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
function pick(e, objects) {
  ndc.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
  ray.setFromCamera(ndc, camera);
  return ray.intersectObjects(objects, false)[0];
}
function hover(e) {
  if (!world) return;
  const sp = pick(e, [...chars.values()].map((c) => c.sprite));
  const fl = !sp && pick(e, world.floors.map((f) => f.hit));
  renderer.domElement.style.cursor = sp || fl ? "pointer" : "grab";
}
function click(e) {
  if (!world) return;
  const sp = pick(e, [...chars.values()].map((c) => c.sprite));
  if (sp) { const c = [...chars.values()].find((x) => x.sprite === sp.object); showInfo(c); return; }
  const fl = pick(e, world.floors.map((f) => f.hit));
  if (fl) aimFloor(fl.object.userData.floor);
}
function showInfo(c) {
  const a = office?.agents?.[c.name];
  const status = c.status === "working" ? "trabalhando" : c.status === "waiting" ? "esperando você" : "livre";
  const box = $("info");
  box.hidden = false;
  box.innerHTML = `<div class="sheet-top"><div><h2>${esc(nick(c.name))}</h2><div class="hint" style="margin:2px 0 0">${esc(c.room.nome)}</div>
    <span class="badge ${c.status === "working" ? "working" : ""}">${status}</span></div></div>
    <p>${esc(c.activity || (c.name === LEAD ? "Recebe os pedidos e delega." : c.name === BOSS ? "Quem manda aqui." : a?.task || "Esperando trabalho."))}</p>
    ${a ? `<p>${a.runs || 0} tarefas · ${a.tools || 0} ferramentas</p>` : ""}`;
}

// ===================================================================
//  Dia e noite
// ===================================================================
let night = false;
try { night = localStorage.getItem("hx-3d-noite") === "1"; } catch {}
function applySky() {
  scene.background = new THREE.Color(night ? 0x0b1026 : 0x9fd2f5);
  scene.fog = new THREE.Fog(night ? 0x0b1026 : 0xbfe2f7, 60, 160);
  hemi.intensity = night ? 0.7 : 1.1;
  hemi.color.set(night ? 0x8a96d8 : 0xdfe8ff);
  for (const c of chars.values()) c.sprite.material.color.set(night ? 0xc4c8f0 : 0xffffff);
  sun.intensity = night ? 0.35 : 2.4;
  sun.color.set(night ? 0x8fa6ff : 0xfff1dc);
  $("b-night").textContent = night ? "Dia" : "Noite";
}
$("b-night").onclick = () => { night = !night; try { localStorage.setItem("hx-3d-noite", night ? "1" : "0"); } catch {} applySky(); };
applySky();

// ===================================================================
//  Dados ao vivo
// ===================================================================
let office = null, data = null, projectId = null;
try { projectId = localStorage.getItem("hx-projeto"); } catch {}
const subText = () => {
  if (!data?.office) return "Nenhum projeto conectado";
  const n = data.building?.andares?.length ?? 0, w = Object.values(data.office.agents).filter((a) => a.status === "working").length;
  return `${n} andar${n === 1 ? "" : "es"} · ${data.office.roster.agents.length} agents · ${w} trabalhando`;
};
function update(next) {
  data = next; office = next.office; settings = next.settings ?? {};
  if (!office) return;
  roster = office.roster.agents.map((a) => a.name);
  $("title").textContent = settings.name || office.name;
  document.title = `${settings.name || office.name} | Prédio 3D`;
  const plan = floorPlan(next);
  const key = JSON.stringify([settings.name, plan.map((f) => [f.nome, f.salas.map((r) => [r.nome, r.agents])]), settings.agents, settings.boss]);
  if (key !== structureKey) { structureKey = key; spriteCache.clear(); build(next); if (focus != null && world.floors[focus]) aimFloor(focus); }
  for (const c of chars.values()) {
    const a = c.name === LEAD ? { status: office.lead.status === "idle" ? "idle" : office.lead.status === "waiting" ? "waiting" : "working", activity: office.lead.activity }
      : c.name === BOSS ? { status: office.lead.status === "waiting" ? "waiting" : "idle" } : office.agents[c.name] ?? { status: "idle" };
    c.status = a.status; c.activity = a.activity || a.task || null;
  }
  if (focus == null) $("sub").textContent = subText();
}
function connect() {
  const es = new EventSource("/events" + (projectId ? `?p=${encodeURIComponent(projectId)}` : ""));
  es.onmessage = (e) => update(JSON.parse(e.data));
}
connect();

// ===================================================================
//  Animação
// ===================================================================
let last = performance.now();
function resize() {
  renderer.setSize(innerWidth, innerHeight, false);
  camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
}
addEventListener("resize", resize); resize();

function tick(now) {
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  // câmera suave
  const k = 1 - Math.pow(0.002, dt);
  orbit.theta += (want.theta - orbit.theta) * k; orbit.phi += (want.phi - orbit.phi) * k; orbit.r += (want.r - orbit.r) * k;
  orbit.target.lerp(want.target, k);
  camera.position.set(
    orbit.target.x + orbit.r * Math.sin(orbit.phi) * Math.sin(orbit.theta),
    orbit.target.y + orbit.r * Math.cos(orbit.phi),
    orbit.target.z + orbit.r * Math.sin(orbit.phi) * Math.cos(orbit.theta));
  camera.lookAt(orbit.target);

  let li = 0;
  for (const c of chars.values()) {
    const working = c.status === "working" && c.name !== BOSS;
    // quem trabalha vai para a mesa; quem está livre passeia pela frente da sala
    if (working) { c.tx = c.seat.x; c.tz = c.seat.z; }
    else if (now > c.wanderAt) {
      c.wanderAt = now + 4000 + Math.random() * 9000;
      c.tx = Math.max(c.room.x0 + 0.6, Math.min(c.room.x0 + c.room.w - 0.6, c.home.x + (Math.random() - 0.5) * 2.4));
      c.tz = c.home.z + (Math.random() - 0.5) * 0.8;
    }
    const dx = c.tx - c.x, dz = c.tz - c.z, dist = Math.hypot(dx, dz);
    const walking = dist > 0.05;
    if (walking) { const step = Math.min(dist, 1.6 * dt); c.x += (dx / dist) * step; c.z += (dz / dist) * step; c.face = Math.abs(dx) > Math.abs(dz) ? (dx > 0 ? "right" : "left") : dz > 0 ? "down" : "up"; }
    c.ft += dt;
    if (c.ft > (walking ? 0.13 : 0.18)) { c.ft = 0; c.frame = (c.frame + 1) % 4; }
    const pose = walking ? "walk" : "stand", face = walking ? c.face : "down";
    c.sprite.material.map = spriteTex(c.name, pose, face, walking ? c.frame : 0);
    c.sprite.material.color.set(night ? 0xc4c8f0 : 0xffffff);
    const bob = working && !walking ? Math.abs(Math.sin(now / 160)) * 0.04 : 0;
    c.group.position.set(c.x, c.room.y + 0.04, c.z);
    c.sprite.position.y = bob;
    // monitor e luz da mesa
    const atDesk = working && !walking;
    c.seat.screen.material.emissiveIntensity = atDesk ? 1.6 : 0;
    if (atDesk && li < deskLights.length) { const l = deskLights[li++]; l.position.set(c.seat.x, c.room.y + 1.3, c.seat.z + 0.9); l.intensity = night ? 3 : 1.2; }
    // rótulos
    const show = focus == null || world.floors[focus]?.rooms.includes(c.room);
    place(c.label, c.x, c.room.y + 1.75, c.z, show);
    c.label.classList.toggle("work", working && c.name !== LEAD);
    const sayText = atDesk && c.activity ? c.activity : c.name === BOSS && c.status === "waiting" ? "O Claude precisa de mim" : "";
    if (c.say.textContent !== sayText) c.say.textContent = sayText;
    place(c.say, c.x, c.room.y + 2.15, c.z, show && !!sayText && (focus != null || working));
  }
  for (; li < deskLights.length; li++) deskLights[li].intensity = 0;

  if (world) for (const [fi, f] of world.floors.entries()) {
    place(f.label, world.width / 2 + 0.6, f.y + FH / 2, D / 2, focus == null || focus === fi);
    for (const r of f.rooms) place(r.label, r.cx, f.y + 0.05, D / 2 - 0.25, focus == null || focus === fi);
  }
  renderer.render(scene, camera);
  requestAnimationFrame(tick);
}
requestAnimationFrame(tick);

// logo
const lg = $("logo").getContext("2d");
drawLogo((x, y, w, h, c) => { lg.fillStyle = c; lg.fillRect(x, y, w, h); });
