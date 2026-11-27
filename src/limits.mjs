// Limites por prédio (projeto): tokens por dia, tokens por mês e número de agents.
// Sem dependências: este arquivo também é copiado para ~/.hora-extra e usado pelo hook
// síncrono, que barra pedidos novos quando o prédio passou do limite e o bloqueio está ligado.

export const LIMIT_DEFAULTS = { tokensDia: null, tokensMes: null, agents: null, bloquear: false };
export const ALERTA = 0.8; // a partir de 80% o painel avisa

const pos = (v, max) => {
  const n = Math.floor(Number(v));
  return Number.isFinite(n) && n > 0 ? Math.min(n, max) : null;
};

export function sanitizeLimits(l = {}) {
  return {
    tokensDia: pos(l.tokensDia, 1e10),
    tokensMes: pos(l.tokensMes, 1e11),
    agents: pos(l.agents, 500),
    bloquear: l.bloquear === true,
  };
}

const dayKey = (t) => {
  const d = new Date(t);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

// Tokens de um projeto hoje e no mês, a partir de uso.json. Conta entrada + saída;
// leitura de cache fica de fora.
export function tokensUsed(dias = {}, dir, now = Date.now()) {
  const today = dayKey(now), month = today.slice(0, 7);
  let hoje = 0, mes = 0;
  for (const [dia, porDir] of Object.entries(dias)) {
    if (!dia.startsWith(month)) continue;
    const b = porDir?.[dir];
    if (!b) continue;
    const t = (b.entrada || 0) + (b.saida || 0);
    mes += t;
    if (dia === today) hoje += t;
  }
  return { hoje, mes };
}

// Situação de cada limite: "ok", "alerta" (>= 80%) ou "estourou" (>= 100%).
export function limitState(limites = {}, used = { hoje: 0, mes: 0 }, agents = 0) {
  const one = (usado, max) => {
    if (!max) return null;
    const pct = usado / max;
    return { usado, max, pct, nivel: pct >= 1 ? "estourou" : pct >= ALERTA ? "alerta" : "ok" };
  };
  const s = { dia: one(used.hoje, limites.tokensDia), mes: one(used.mes, limites.tokensMes), agents: one(agents, limites.agents) };
  const tokens = [s.dia, s.mes].filter(Boolean);
  s.estourou = tokens.some((x) => x.nivel === "estourou");
  s.alerta = !s.estourou && tokens.some((x) => x.nivel === "alerta");
  s.bloqueado = s.estourou && !!limites.bloquear;
  return s;
}

const fmt = (n) => new Intl.NumberFormat("pt-BR").format(n);
export function blockReason(s) {
  const which = s.dia?.nivel === "estourou" ? `do dia (${fmt(s.dia.usado)} de ${fmt(s.dia.max)} tokens)` : `do mês (${fmt(s.mes.usado)} de ${fmt(s.mes.max)} tokens)`;
  return `Hora Extra: este prédio passou do limite de tokens ${which}. Aumente o limite ou desligue o bloqueio em Organizar prédio > Limites.`;
}
