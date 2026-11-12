// Logo do Hora Extra: um relógio marcando tarde da noite, com o selo dourado de "+" (hora extra),
// sobre o roxo do escritório. Desenhada num grid de 16x16; P(x, y, w, h, cor) pinta um bloco.
export const LOGO_SIZE = 16;

export function drawLogo(P) {
  const K = "#1a1424"; // contorno
  // Placa roxa com cantos em degrau
  P(2, 0, 12, 1, K); P(1, 1, 1, 1, K); P(14, 1, 1, 1, K); P(0, 2, 1, 12, K); P(15, 2, 1, 12, K);
  P(1, 14, 1, 1, K); P(14, 14, 1, 1, K); P(2, 15, 12, 1, K);
  P(2, 1, 12, 13, "#7c4dff"); P(1, 2, 14, 12, "#7c4dff");
  P(2, 1, 12, 1, "#9f7aff"); P(1, 2, 1, 11, "#9f7aff");
  P(2, 14, 12, 1, "#5a2fd6"); P(14, 3, 1, 11, "#5a2fd6");

  // Mostrador do relógio: círculo centrado em (7, 8)
  for (let y = 2; y <= 14; y++) {
    for (let x = 1; x <= 13; x++) {
      const d = Math.hypot(x - 7, y - 8);
      if (d <= 4.4) P(x, y, 1, 1, "#fff6dc");
      else if (d <= 5.4) P(x, y, 1, 1, K);
    }
  }
  P(9, 11, 2, 1, "#eadbb6"); P(10, 10, 1, 1, "#eadbb6"); // sombra suave
  // Marcações de 12, 3, 6 e 9 horas
  P(7, 4, 1, 1, "#7c4dff"); P(11, 8, 1, 1, "#b8a77f"); P(7, 12, 1, 1, "#b8a77f"); P(3, 8, 1, 1, "#b8a77f");
  // Ponteiros
  P(7, 5, 1, 4, K);  // minutos, no 12
  P(8, 8, 2, 1, K);  // horas, no 3

  // Selo dourado de "+" no canto, colado no relógio
  P(10, 0, 5, 1, K); P(9, 1, 1, 5, K); P(15, 1, 1, 5, K); P(10, 6, 5, 1, K);
  P(10, 1, 5, 5, "#ffcb2e"); P(10, 1, 5, 1, "#ffe27a"); P(10, 5, 5, 1, "#d9a406");
  P(12, 2, 1, 3, "#5a3a00"); P(11, 3, 3, 1, "#5a3a00");
}

// Versão em SVG (nítida em qualquer tamanho).
export function logoSvg(scale = 1) {
  const rects = [];
  drawLogo((x, y, w, h, c) => rects.push(`<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${c}"/>`));
  const s = LOGO_SIZE * scale;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" width="${s}" height="${s}" shape-rendering="crispEdges">${rects.join("")}</svg>\n`;
}
