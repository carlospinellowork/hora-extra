// Prédio 3D (protótipo HD-2D): cenário em 3D com luz e sombra, personagens em pixel art 2D
// sempre virados para a câmera. Lê os mesmos dados ao vivo do servidor do Hora Extra.
import * as THREE from "./vendor/three.module.min.js";
import { SHIRTS, SKINS, HAIRS, PANTS, hash, drawSprite } from "./sprites.js";
import { drawLogo } from "./logo.js";

const LEAD = "claude", BOSS = "voce";
const RACK_COLORS = [0x3fcf95, 0x6fc3ff, 0xffcb2e, 0xff7ab6];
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
  const floors = [ground, ...b.andares.map((f, i) => ({ nome: f.nome, rotulo: `${i + 1}º andar`, integracoes: f.integracoes ?? [], salas: f.salas.map((r) => ({ nome: r.nome, agents: r.agents.filter((n) => names.includes(n)) })) }))];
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
  const rackMat = new THREE.MeshStandardMaterial({ color: 0x1d2230, roughness: 0.5, metalness: 0.4 });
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

    // integrações do setor: um rack com luz para cada uma, no canto da frente
    const racks = (f.integracoes ?? []).map((id, k) => {
      const rx = width / 2 - 0.55 - k * 0.85, rz = D / 2 - 0.9;
      add(new THREE.BoxGeometry(0.62, 1.7, 0.55), rackMat, rx, y + 0.85, rz);
      const led = new THREE.MeshStandardMaterial({ color: 0x113322, emissive: RACK_COLORS[k % RACK_COLORS.length], emissiveIntensity: 1.4 });
      for (let j = 0; j < 4; j++) add(new THREE.BoxGeometry(0.42, 0.05, 0.02), led, rx, y + 0.45 + j * 0.34, rz + 0.28, false);
      return { id, x: rx, z: rz, y };
    });

    // caixa invisível para clicar no andar
    const hit = new THREE.Mesh(new THREE.BoxGeometry(width, FH, D), new THREE.MeshBasicMaterial({ visible: false }));
    hit.position.set(0, y + FH / 2 - SLAB / 2, 0);
    hit.userData.floor = fi;
    group.add(hit);
    return { ...f, y, hit, rooms, racks };
  });

  // telhado com a placa do prédio
  const topY = floors.length * FH;
  add(new THREE.BoxGeometry(width + 0.8, SLAB * 1.5, D + 1), slabMat, 0, topY - SLAB / 2, 0.3, true);
  const sign = signMesh(data.settings?.name || data.office.name);
  sign.position.set(0, topY + 0.75, -D / 2 + 0.4);
  group.add(sign);

  // a cidade em volta: ruas, calçadas, vizinhos, postes e carros
  const city = buildCity(group, width, data.settings?.name || data.office.name);

  scene.add(group);
  world = { group, floors: builtFloors, width, height: topY, ...city };
  applyNight();

  // rótulos de andar (clicáveis: entram no andar) e de sala
  for (const [fi, f] of builtFloors.entries()) {
    f.label = lbl("floorname", `<small>${esc(f.rotulo)}</small>${esc(f.nome)}`);
    f.label.title = "Entrar neste andar";
    f.label.onclick = () => aimFloor(fi);
    for (const r of f.rooms) r.label = lbl("roomname", esc(r.nome));
    for (const k of f.racks) k.label = lbl("integ", esc(catalogo.get(k.id)?.label ?? k.id));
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

// ===================================================================
//  Área urbana em volta do prédio
// ===================================================================
// Aleatório com semente: a cidade fica igual toda vez que o prédio é remontado.
function seeded(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
function windowsTex(rand, body, frame, glass, cols, rows, litChance) {
  // duas texturas do mesmo desenho: a fachada e a máscara das janelas acesas à noite
  const W = cols * 6, H = rows * 8;
  const face = document.createElement("canvas"), lit = document.createElement("canvas");
  face.width = lit.width = W; face.height = lit.height = H;
  const g = face.getContext("2d"), m = lit.getContext("2d");
  box(g, 0, 0, W, H, body); box(m, 0, 0, W, H, "#000");
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const x = c * 6 + 1, y = r * 8 + 2;
    box(g, x - 1, y - 1, 6, 6, frame); box(g, x, y, 4, 4, glass); box(g, x, y, 4, 1, "rgba(255,255,255,.25)");
    if (rand() < litChance) box(m, x, y, 4, 4, rand() < 0.8 ? "#ffd889" : "#bfe3ff");
  }
  const mk = (c) => { const t = new THREE.CanvasTexture(c); t.magFilter = THREE.NearestFilter; t.minFilter = THREE.NearestFilter; t.colorSpace = THREE.SRGBColorSpace; return t; };
  return { map: mk(face), emissiveMap: mk(lit) };
}

function buildCity(group, width, name) {
  const rand = seeded(hash(String(name)) || 7);
  const G = -SLAB; // nível da rua
  const nightMats = [], lamps = [], cars = [];
  const put = (geo, m, x, y, z, cast = true) => { const mesh = new THREE.Mesh(geo, m); mesh.position.set(x, y, z); mesh.castShadow = cast; mesh.receiveShadow = true; group.add(mesh); return mesh; };

  // asfalto em tudo e calçadas por cima
  const asphalt = pixelTex(16, 16, (g) => { box(g, 0, 0, 16, 16, "#3a3b42"); for (let i = 0; i < 18; i++) box(g, (i * 7) % 16, (i * 5) % 16, 1, 1, i % 2 ? "#44454d" : "#33343a"); }, [80, 80]);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(220, 220), mat(asphalt));
  ground.rotation.x = -Math.PI / 2; ground.position.y = G - 0.02; ground.receiveShadow = true;
  group.add(ground);

  const lotL = -width / 2 - 5, lotR = width / 2 + 5, lotB = -D / 2 - 14, lotF = D / 2 + 3.5; // quarteirão do prédio
  const streetZ = lotF + 4, streetW = 8;           // rua da frente
  const avenueX = lotR + 4, avenueW = 8;            // rua lateral
  const curb = 0.14;
  const walk = (x0, x1, z0, z1) => { const t = TEX.concrete(); t.repeat.set((x1 - x0) / 1.6, (z1 - z0) / 1.6); put(new THREE.BoxGeometry(x1 - x0, curb, z1 - z0), mat(t), (x0 + x1) / 2, G + curb / 2 - 0.02, (z0 + z1) / 2, false); };
  walk(-90, lotR, lotB - 30, lotF);                               // nosso quarteirão (e os vizinhos de trás)
  walk(-90, lotR, streetZ + streetW / 2, streetZ + streetW / 2 + 5); // calçada do outro lado da rua
  walk(avenueX + avenueW / 2, 90, lotB - 30, lotF);                // quarteirão do outro lado da lateral
  walk(avenueX + avenueW / 2, 90, streetZ + streetW / 2, streetZ + streetW / 2 + 5);

  // faixas: tracejado no meio das ruas e faixa de pedestre no cruzamento
  const paint = new THREE.MeshStandardMaterial({ color: 0xeeeae0, roughness: 0.8 });
  const yellow = new THREE.MeshStandardMaterial({ color: 0xf2c14a, roughness: 0.8 });
  for (let x = -80; x < 80; x += 4) if (Math.abs(x - avenueX) > avenueW / 2 + 1) put(new THREE.BoxGeometry(2, 0.02, 0.18), yellow, x, G, streetZ, false);
  for (let z = lotB - 30; z < lotF; z += 4) put(new THREE.BoxGeometry(0.18, 0.02, 2), yellow, avenueX, G, z, false);
  for (let i = 0; i < 7; i++) put(new THREE.BoxGeometry(0.6, 0.02, streetW - 1), paint, lotR - 1.5 - i * 1.1, G, streetZ, false);
  for (let i = 0; i < 7; i++) put(new THREE.BoxGeometry(avenueW - 1, 0.02, 0.6), paint, avenueX, G, lotF - 1.2 - i * 1.1, false);

  // prédios vizinhos com janelas (acesas à noite, ao acaso)
  const palettes = [["#8c8f9e", "#5d6070", "#2c3b52"], ["#b48a6a", "#7b5a44", "#2d3c50"], ["#6f7f73", "#4b5a50", "#26384a"], ["#a5a2b8", "#6e6a85", "#2a3550"], ["#c9b79a", "#8e7b60", "#2f4055"], ["#7d6a8f", "#584a68", "#28324a"]];
  const neighbor = (x, z, w, d, h) => {
    const [body, frame, glass] = palettes[Math.floor(rand() * palettes.length)];
    const cols = Math.max(2, Math.round(w / 1.4)), rows = Math.max(2, Math.round(h / 1.6));
    const front = windowsTex(rand, body, frame, glass, cols, rows, 0.45);
    const side = windowsTex(rand, body, frame, glass, Math.max(2, Math.round(d / 1.4)), rows, 0.35);
    const plain = new THREE.MeshStandardMaterial({ color: body, roughness: 0.9 });
    const mk = (t) => { const m = new THREE.MeshStandardMaterial({ map: t.map, emissive: 0xffffff, emissiveMap: t.emissiveMap, emissiveIntensity: 0, roughness: 0.85 }); nightMats.push({ m, night: 1.1 }); return m; };
    const fm = mk(front), sm = mk(side);
    put(new THREE.BoxGeometry(w, h, d), [sm, sm, plain, plain, fm, fm], x, G + h / 2, z);
    // telhado: platibanda e caixas
    put(new THREE.BoxGeometry(w + 0.2, 0.3, d + 0.2), new THREE.MeshStandardMaterial({ color: frame, roughness: 0.9 }), x, G + h + 0.15, z);
    if (rand() < 0.7) put(new THREE.BoxGeometry(1.2, 0.8, 1.2), new THREE.MeshStandardMaterial({ color: 0x9aa0ab }), x + (rand() - 0.5) * (w - 2), G + h + 0.7, z + (rand() - 0.5) * (d - 2));
    if (rand() < 0.4) { put(new THREE.CylinderGeometry(0.7, 0.7, 1.4, 10), new THREE.MeshStandardMaterial({ color: 0x5f6b7a }), x - w / 4, G + h + 1, z - d / 4); }
  };
  // à esquerda, colados ao nosso
  let x = lotL + 1;
  while (x > -80) { const w = 6 + rand() * 6; neighbor(x - w / 2, 0, w, 10 + rand() * 4, 6 + rand() * 22); x -= w + 0.4; }
  // atrás
  for (let bx = -70; bx < lotR; ) { const w = 7 + rand() * 7; neighbor(bx + w / 2, lotB - 4 - rand() * 3, w, 9, 12 + rand() * 30); bx += w + 0.6; }
  // do outro lado da rua lateral
  for (let bz = lotF - 4; bz > lotB - 25; ) { const d = 7 + rand() * 5; neighbor(avenueX + avenueW / 2 + 6, bz - d / 2, 10, d, 8 + rand() * 24); bz -= d + 0.6; }
  for (let bx = avenueX + avenueW / 2 + 14; bx < 80; ) { const w = 7 + rand() * 6; neighbor(bx + w / 2, lotB - 2, w, 10, 10 + rand() * 25); bx += w + 0.6; }

  // árvores e postes nas calçadas
  for (let tx = lotL + 1; tx < lotR; tx += 6.5) addTree(group, tx, G + curb, lotF - 0.9, 1.5);
  for (let tx = -60; tx < 60; tx += 9) addTree(group, tx, G + curb, streetZ + streetW / 2 + 2.4, 1.7);
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x2b2e36, roughness: 0.6, metalness: 0.3 });
  const lamp = (lx, lz, dir) => {
    put(new THREE.CylinderGeometry(0.06, 0.08, 4.2, 6), poleMat, lx, G + 2.1, lz);
    put(new THREE.BoxGeometry(0.08, 0.08, 1.1), poleMat, lx, G + 4.15, lz + dir * 0.5, false);
    const headMat = new THREE.MeshStandardMaterial({ color: 0xfff3c9, emissive: 0xffd88a, emissiveIntensity: 0 });
    nightMats.push({ m: headMat, night: 2.5 });
    put(new THREE.BoxGeometry(0.35, 0.12, 0.35), headMat, lx, G + 4.05, lz + dir * 1.0, false);
    lamps.push(new THREE.Vector3(lx, G + 3.9, lz + dir * 1.0));
  };
  for (let lx = lotL + 4; lx < lotR; lx += 9) lamp(lx, lotF - 0.4, 1);
  for (let lx = -50; lx < 60; lx += 12) lamp(lx, streetZ + streetW / 2 + 0.6, -1);

  // carros: caixas simples, pixel-friendly, andando nas duas mãos
  const colors = [0xd1435b, 0x2f80ed, 0xf2b705, 0xeeeeee, 0x1f9d6b, 0x2b2b33, 0xe2742b, 0x8e44ad];
  const car = (color) => {
    const g = new THREE.Group();
    const body = new THREE.Mesh(new THREE.BoxGeometry(2, 0.55, 1), new THREE.MeshStandardMaterial({ color, roughness: 0.5, metalness: 0.2 }));
    body.position.y = 0.45; body.castShadow = true;
    const cab = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.42, 0.9), new THREE.MeshStandardMaterial({ color: 0x9fc4e0, roughness: 0.2, metalness: 0.4 }));
    cab.position.set(-0.1, 0.92, 0); cab.castShadow = true;
    const wheel = new THREE.MeshStandardMaterial({ color: 0x15151a });
    for (const [wx, wz] of [[-0.65, 0.5], [0.65, 0.5], [-0.65, -0.5], [0.65, -0.5]]) { const w = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.42, 0.16), wheel); w.position.set(wx, 0.21, wz); g.add(w); }
    const light = new THREE.MeshStandardMaterial({ color: 0xfff6d5, emissive: 0xfff1b0, emissiveIntensity: 0 });
    nightMats.push({ m: light, night: 3 });
    for (const lz of [0.32, -0.32]) { const h = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.12, 0.2), light); h.position.set(1.01, 0.5, lz); g.add(h); }
    g.add(body, cab);
    group.add(g);
    return g;
  };
  for (let i = 0; i < 7; i++) {
    const dir = i % 2 ? 1 : -1, g = car(colors[i % colors.length]);
    g.rotation.y = dir > 0 ? 0 : Math.PI;
    cars.push({ g, axis: "x", dir, pos: -70 + rand() * 140, lane: streetZ + dir * 1.9, speed: 4 + rand() * 3, min: -80, max: 80 });
  }
  for (let i = 0; i < 4; i++) {
    const dir = i % 2 ? 1 : -1, g = car(colors[(i + 3) % colors.length]);
    g.rotation.y = dir > 0 ? -Math.PI / 2 : Math.PI / 2;
    cars.push({ g, axis: "z", dir, pos: lotB - 20 + rand() * 30, lane: avenueX - dir * 1.9, speed: 3.5 + rand() * 2.5, min: lotB - 40, max: streetZ - streetW / 2 - 1 });
  }
  return { nightMats, lamps, cars };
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
  applyNight();
}
// Janelas dos vizinhos, postes e faróis acendem à noite.
function applyNight() {
  if (!world?.nightMats) return;
  for (const { m, night: n } of world.nightMats) m.emissiveIntensity = night ? n : 0;
}
$("b-night").onclick = () => { night = !night; try { localStorage.setItem("hx-3d-noite", night ? "1" : "0"); } catch {} applySky(); };
applySky();

// ===================================================================
//  Dados ao vivo
// ===================================================================
let office = null, data = null, projectId = null;
// Nomes das integrações (GLPI, Trello...) para as plaquinhas dos racks.
let catalogo = new Map();
fetch("/api/integracoes").then((r) => r.json()).then((list) => { catalogo = new Map(list.map((c) => [c.id, c])); structureKey = ""; if (data) update(data); }).catch(() => {});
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
  const key = JSON.stringify([settings.name, plan.map((f) => [f.nome, f.integracoes, f.salas.map((r) => [r.nome, r.agents])]), settings.agents, settings.boss]);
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
fetch("/api/metrica", { method: "POST", headers: { "content-type": "application/json", "x-hora-extra": "1" }, body: JSON.stringify({ kind: "pagina3d" }) }).catch(() => {});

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

  // trânsito
  if (world?.cars) for (const car of world.cars) {
    car.pos += car.dir * car.speed * dt;
    if (car.pos > car.max) car.pos = car.min; else if (car.pos < car.min) car.pos = car.max;
    if (car.axis === "x") car.g.position.set(car.pos, -SLAB, car.lane); else car.g.position.set(car.lane, -SLAB, car.pos);
  }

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
    for (const k of f.racks) place(k.label, k.x, f.y + 1.95, k.z, focus == null || focus === fi);
    for (const r of f.rooms) place(r.label, r.cx, f.y + 0.05, D / 2 - 0.25, focus == null || focus === fi);
  }
  renderer.render(scene, camera);
  requestAnimationFrame(tick);
}
requestAnimationFrame(tick);

// logo
const lg = $("logo").getContext("2d");
drawLogo((x, y, w, h, c) => { lg.fillStyle = c; lg.fillRect(x, y, w, h); });
