// Personagens em pixel art (16x24), usados pelo escritório 2D e pelo prédio 3D.
const R = (g, x, y, w, h, c) => { g.fillStyle = c; g.fillRect(Math.round(x), Math.round(y), w, h); };

export const SHIRTS = ["#2f80ed", "#1f9d6b", "#e2742b", "#d1435b", "#0f9fb3", "#c2185b", "#5c6bc0", "#43a047", "#b8860b", "#8e44ad", "#00897b", "#f06292"];
export const SKINS = ["#f1c9a5", "#e0a77f", "#c68654", "#8d5a3b", "#f5d6bd", "#a86b45"];
export const HAIRS = ["#2a1d17", "#5b3a29", "#c8913f", "#1a1a22", "#a14d2a", "#e4e1d8", "#3e2b55"];
export const PANTS = ["#2b3150", "#3b3b46", "#26354a", "#4a3a2e"];
export const hash = (s) => { let h = 7; for (const c of s) h = (h * 31 + c.charCodeAt(0)) | 0; return Math.abs(h); };
export function shade(hex, f) {
  const n = parseInt(hex.slice(1), 16), ch = (v) => Math.max(0, Math.min(255, Math.round(v * f)));
  return "#" + [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => ch(v).toString(16).padStart(2, "0")).join("");
}

export const O = "#1a1424";
export function drawSprite(g, L, pose, face, frame, x, y) {
  const P = (px, py, w, h, c) => R(g, x + px, y + py, w, h, c);
  const shirtD = shade(L.shirt, 0.75);
  const seated = pose === "sitDesk" || pose === "sitUp" || pose === "sitDown";
  if (!seated) { g.fillStyle = "rgba(0,0,0,.22)"; g.fillRect(x + 3, y + 22, 10, 2); }
  const back = face === "up" || pose === "sitDesk" || pose === "sitUp";
  const side = !back && (face === "left" || face === "right") && !seated;
  if (side && face === "left") { g.save(); g.translate(x * 2 + 16, 0); g.scale(-1, 1); }
  const yo = (pose === "walk" && frame % 2 ? -1 : 0) + (pose === "sitDown" ? 2 : 0);
  const Q = (px, py, w, h, c) => P(px, py + yo, w, h, c);

  if (pose === "sitDown") { Q(5, 16, 6, 3, L.pants); Q(4, 19, 3, 2, "#222"); Q(9, 19, 3, 2, "#222"); }
  else if (!seated) {
    if (side) {
      const s = pose === "walk" ? [0, 2, 0, -2][frame] : 0;
      Q(6 + s, 17, 3, 4, L.pants); Q(7 - s, 17, 3, 4, shade(L.pants, 0.8)); Q(6 + s, 21, 4, 2, "#222"); Q(7 - s, 21, 4, 2, "#1a1a1a");
    } else {
      const a = pose === "walk" ? [0, -1, 0, 1][frame] : 0;
      P(5, 17, 3, 4 + Math.min(0, a), L.pants); P(8, 17, 3, 4 - Math.max(0, a), L.pants);
      P(5, 21 + Math.min(0, a), 3, 2, "#222"); P(8, 21 - Math.max(0, a), 3, 2, "#222");
    }
  }
  if (side) {
    Q(5, 10, 7, 7, L.shirt); Q(5, 16, 7, 1, shirtD); Q(4, 10, 1, 7, O); Q(12, 10, 1, 7, O);
    const sw = pose === "walk" ? [0, 1, 0, -1][frame] : 0;
    Q(7 + sw, 11, 3, 5, shirtD); Q(7 + sw, 16, 3, 1, L.skin);
  } else {
    Q(4, 10, 8, 7, L.shirt); Q(4, 16, 8, 1, shirtD); Q(3, 10, 1, 7, O); Q(12, 10, 1, 7, O);
    if (L.trim && !back) { Q(6, 10, 4, 2, L.trim); Q(7, 12, 2, 3, L.trim); }
    if (L.trim && back) Q(4, 10, 8, 1, L.trim);
    if (pose === "sitDesk") {
      const t = frame % 2;
      Q(1, 11 + t, 2, 4, L.shirt); Q(13, 12 - t, 2, 4, L.shirt); Q(1, 10 + t, 2, 1, L.skin); Q(13, 11 - t, 2, 1, L.skin);
    } else {
      const sw = pose === "walk" ? [0, 1, 0, -1][frame] : 0;
      Q(1, 11 + sw, 2, 5, L.shirt); Q(13, 11 - sw, 2, 5, L.shirt); Q(1, 16 + sw, 2, 1, L.skin); Q(13, 16 - sw, 2, 1, L.skin);
    }
  }
  Q(4, 2, 8, 8, L.skin); Q(3, 2, 1, 8, O); Q(12, 2, 1, 8, O);
  if (back) {
    Q(3, 1, 10, 9, L.hair); Q(4, 0, 8, 1, L.hair); Q(4, 2, 1, 6, shade(L.hair, 1.25));
    if (L.style === 1) Q(4, 9, 8, 3, L.hair);
    if (L.style === 2) Q(6, -2, 4, 2, L.hair);
  } else if (side) {
    Q(5, 2, 7, 8, L.skin); Q(4, 1, 8, 3, L.hair); Q(4, 3, 3, 5, L.hair); Q(10, 5, 1, 2, O); Q(11, 7, 1, 1, shade(L.skin, 0.85));
    if (L.style === 1) Q(3, 3, 3, 8, L.hair);
    if (L.style === 2) Q(6, -1, 3, 2, L.hair);
  } else {
    Q(4, 1, 8, 3, L.hair); Q(4, 0, 8, 1, O); Q(4, 3, 1, 3, L.hair); Q(11, 3, 1, 3, L.hair);
    Q(6, 6, 1, 2, O); Q(9, 6, 1, 2, O); Q(5, 8, 1, 1, "#f0a0a0"); Q(10, 8, 1, 1, "#f0a0a0");
    if (L.style === 1) { Q(3, 3, 2, 8, L.hair); Q(11, 3, 2, 8, L.hair); }
    if (L.style === 2) { Q(5, -1, 2, 1, L.hair); Q(9, -1, 2, 1, L.hair); }
    if (L.style === 3) { Q(4, 1, 8, 2, L.hair); Q(10, 3, 2, 2, L.hair); }
  }
  if (side && face === "left") g.restore();
}

