// Componentes de interface sem dependências.

// Seletor personalizado: botão + lista flutuante, com grupos, busca, dica por opção e teclado
// (setas, Enter, Esc, digitar para buscar). Devolve { el, value, set(value), setOptions(opts) }.
//   options: [{ value, label, hint?, group?, icon? }]
export function customSelect({ options = [], value = "", placeholder = "Escolha", label = "", search = false, onChange = () => {} } = {}) {
  const root = document.createElement("div");
  root.className = "cselect";
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "cselect-btn";
  btn.setAttribute("aria-haspopup", "listbox");
  btn.setAttribute("aria-expanded", "false");
  if (label) btn.setAttribute("aria-label", label);
  const pop = document.createElement("div");
  pop.className = "cselect-pop";
  pop.hidden = true;
  const input = document.createElement("input");
  input.className = "cselect-search";
  input.type = "search";
  input.placeholder = "Buscar";
  input.setAttribute("aria-label", "Buscar opção");
  const list = document.createElement("div");
  list.className = "cselect-list";
  list.setAttribute("role", "listbox");
  if (search) pop.append(input);
  pop.append(list);
  root.append(btn, pop);

  let opts = options, current = value, active = -1, visible = [];
  const text = (t) => document.createTextNode(t ?? "");
  function paintButton() {
    const o = opts.find((x) => x.value === current);
    btn.replaceChildren();
    if (o?.icon) { const i = document.createElement("span"); i.className = "cselect-ico"; i.textContent = o.icon; btn.append(i); }
    const l = document.createElement("span");
    l.className = "cselect-label" + (o ? "" : " placeholder");
    l.append(text(o ? o.label : placeholder));
    if (o?.group) { const g = document.createElement("small"); g.append(text(o.group)); l.prepend(g); }
    const caret = document.createElement("span");
    caret.className = "cselect-caret";
    caret.setAttribute("aria-hidden", "true");
    btn.append(l, caret);
  }
  function paintList() {
    const q = input.value.trim().toLowerCase();
    visible = opts.filter((o) => !q || `${o.label} ${o.group ?? ""} ${o.hint ?? ""}`.toLowerCase().includes(q));
    list.replaceChildren();
    let lastGroup = null;
    visible.forEach((o, i) => {
      if (o.group && o.group !== lastGroup) {
        const h = document.createElement("div");
        h.className = "cselect-group";
        h.append(text(o.group));
        list.append(h);
        lastGroup = o.group;
      }
      const item = document.createElement("div");
      item.className = "cselect-opt" + (i === active ? " active" : "");
      item.setAttribute("role", "option");
      item.setAttribute("aria-selected", String(o.value === current));
      item.id = `${uid}-${i}`;
      if (o.icon) { const ic = document.createElement("span"); ic.className = "cselect-ico"; ic.textContent = o.icon; item.append(ic); }
      const body = document.createElement("span");
      body.className = "cselect-body";
      body.append(text(o.label));
      if (o.hint) { const h = document.createElement("small"); h.append(text(o.hint)); body.append(h); }
      item.append(body);
      if (o.value === current) { const ck = document.createElement("span"); ck.className = "cselect-check"; ck.textContent = "✓"; item.append(ck); }
      item.addEventListener("mousedown", (e) => { e.preventDefault(); pick(o.value); });
      item.addEventListener("mousemove", () => { if (active !== i) { active = i; paintList(); } });
      list.append(item);
    });
    if (!visible.length) { const e = document.createElement("div"); e.className = "cselect-empty"; e.append(text("Nada encontrado")); list.append(e); }
    if (active >= 0) { btn.setAttribute("aria-activedescendant", `${uid}-${active}`); list.querySelector(".active")?.scrollIntoView({ block: "nearest" }); }
  }
  const uid = "cs" + Math.random().toString(36).slice(2, 8);
  function open() {
    if (!pop.hidden) return;
    document.dispatchEvent(new CustomEvent("cselect-open", { detail: root }));
    pop.hidden = false;
    btn.setAttribute("aria-expanded", "true");
    input.value = "";
    active = Math.max(0, opts.findIndex((o) => o.value === current));
    paintList();
    // abre para cima se não couber embaixo
    const r = btn.getBoundingClientRect();
    root.classList.toggle("up", innerHeight - r.bottom < 280 && r.top > 280);
    if (search) setTimeout(() => input.focus(), 0);
  }
  function close(focus) {
    if (pop.hidden) return;
    pop.hidden = true;
    btn.setAttribute("aria-expanded", "false");
    btn.removeAttribute("aria-activedescendant");
    if (focus) btn.focus();
  }
  function pick(v) {
    const changed = v !== current;
    current = v;
    paintButton();
    close(true);
    if (changed) onChange(v);
  }
  function key(e) {
    if (pop.hidden) {
      if (["ArrowDown", "ArrowUp", "Enter", " "].includes(e.key)) { e.preventDefault(); open(); }
      return;
    }
    if (e.key === "ArrowDown") { e.preventDefault(); active = Math.min(visible.length - 1, active + 1); paintList(); }
    else if (e.key === "ArrowUp") { e.preventDefault(); active = Math.max(0, active - 1); paintList(); }
    else if (e.key === "Enter") { e.preventDefault(); if (visible[active]) pick(visible[active].value); }
    else if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); close(true); }
    else if (e.key === "Tab") close(false);
  }
  btn.addEventListener("click", () => (pop.hidden ? open() : close(false)));
  btn.addEventListener("keydown", key);
  input.addEventListener("keydown", key);
  input.addEventListener("input", () => { active = 0; paintList(); });
  document.addEventListener("mousedown", (e) => { if (!root.contains(e.target)) close(false); });
  document.addEventListener("cselect-open", (e) => { if (e.detail !== root) close(false); });
  paintButton();

  return {
    el: root,
    get value() { return current; },
    set(v) { current = v; paintButton(); },
    setOptions(o, v = current) { opts = o; current = v; paintButton(); if (!pop.hidden) paintList(); },
  };
}

// Transforma um nome livre em nome de arquivo de agent: "Conferente de Notas" -> "conferente-de-notas".
export function toAgentName(s) {
  return String(s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase()
    .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 63);
}
