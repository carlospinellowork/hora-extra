// Resumo para a validação da ideia: o que a pessoa fez com o Hora Extra nos últimos dias.
// Tudo vem de ~/.hora-extra/uso.json. O texto é para ser copiado e mandado para quem
// conduz o teste; ele não tem nomes de projeto, de agents nem conteúdo de conversas.

export const PAGE_METRICS = ["paginaAberta", "pagina3d", "painelAberto", "salaAberta", "agentsAberta", "rotinasAberta"];

const fmt = (n) => new Intl.NumberFormat("pt-BR").format(n);
const fmtK = (n) => new Intl.NumberFormat("pt-BR", { notation: "compact", maximumFractionDigits: 1 }).format(n);
const dayKey = (t) => {
  const d = new Date(t);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

// `keepDir(dir)` decide quais projetos entram (o exemplo do demo fica de fora).
export function summarize({ dias = {}, validacao = {} }, days = 14, keepDir = () => true, now = Date.now()) {
  const keys = Array.from({ length: days }, (_, i) => dayKey(now - i * 86_400_000));
  const m = {}, uso = { pedidos: 0, delegacoes: 0, skills: 0, tokens: 0 };
  let diasComUso = 0, diasAbriu = 0;
  const projetos = new Set();
  for (const k of keys) {
    const v = validacao[k] ?? {};
    for (const [kind, n] of Object.entries(v)) m[kind] = (m[kind] || 0) + n;
    if (v.paginaAberta) diasAbriu += 1;
    let usou = false;
    for (const [dir, b] of Object.entries(dias[k] ?? {})) {
      if (!keepDir(dir)) continue;
      if (b.pedidos || b.delegacoes) { usou = true; projetos.add(dir); }
      uso.pedidos += b.pedidos || 0; uso.delegacoes += b.delegacoes || 0; uso.skills += b.skills || 0;
      uso.tokens += (b.entrada || 0) + (b.saida || 0);
    }
    if (usou) diasComUso += 1;
  }
  const n = (k) => m[k] || 0;
  return {
    days, diasComUso, diasAbriu, projetos: projetos.size, uso, m,
    text: [
      `Hora Extra: resumo de uso dos últimos ${days} dias`,
      ``,
      `Dias usando o Claude Code com o Hora Extra ligado: ${diasComUso} de ${days} (${projetos.size} projeto${projetos.size === 1 ? "" : "s"})`,
      `Abriu a tela do Hora Extra: ${fmt(n("paginaAberta"))} vezes, em ${diasAbriu} dia${diasAbriu === 1 ? "" : "s"}`,
      `Pedidos ao Claude: ${fmt(uso.pedidos)} · delegações para agents: ${fmt(uso.delegacoes)} · skills: ${fmt(uso.skills)} · tokens: ${fmtK(uso.tokens)}`,
      ``,
      `Agents criados pela tela: ${fmt(n("agentCriadoHub"))} · fora da tela (à mão ou pelo Claude): ${fmt(n("agentCriadoFora"))} · editados pela tela: ${fmt(n("agentEditadoHub"))}`,
      `Prédio reorganizado: ${fmt(n("predioSalvo"))} vezes · setores prontos instalados: ${fmt(n("setorInstalado"))} · /montar-predio usado: ${fmt(n("montarUsado"))} · integrações adicionadas: ${fmt(n("integracaoAdicionada"))}`,
      `Telas abertas: salas ${fmt(n("salaAberta"))} · prédio 3D ${fmt(n("pagina3d"))} · painel de uso ${fmt(n("painelAberto"))} · agents ${fmt(n("agentsAberta"))} · rotinas ${fmt(n("rotinasAberta"))}`,
    ].join("\n"),
  };
}
