// Vitrine de miolos: grupos (ordem fixa), produtos e seções.
export const MIOLO_GROUPS = ["Agendas e planners", "Agendamentos", "Controles", "Cadernos", "Religiosos", "Bebê", "Gestante", "Pets"];

export const slugify = (s) =>
  (s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

// [{ name, products: [{ name, slug, count, covers }] }]
export function groupMiolos(list) {
  const prods = new Map();
  for (const m of list) {
    const p = prods.get(m.product) || { name: m.product, slug: slugify(m.product), grupo: "", count: 0, covers: [] };
    p.count++;
    if (!p.grupo && m.grupo) p.grupo = m.grupo.trim();
    const t = m.pages?.[0]?.thumb;
    if (t && p.covers.length < 4) p.covers.push(t);
    prods.set(m.product, p);
  }
  const groups = new Map();
  for (const p of prods.values()) {
    const g = p.grupo || "Outros";
    if (!groups.has(g)) groups.set(g, []);
    groups.get(g).push(p);
  }
  const rank = (g) => { const i = MIOLO_GROUPS.indexOf(g); return i < 0 ? (g === "Outros" ? 999 : 500) : i; };
  return [...groups.entries()]
    .sort((a, b) => rank(a[0]) - rank(b[0]) || a[0].localeCompare(b[0], "pt-BR"))
    .map(([name, products]) => ({ name, products }));
}

// Seções de um produto (por tipo). Em seções grandes, separa por família (1ª parte do nome antes de " · ").
export function productSections(items) {
  const secs = [];
  for (const m of items) {
    const k = m.subtype || "";
    let s = secs.find((x) => x.name === k);
    if (!s) { s = { name: k, items: [] }; secs.push(s); }
    s.items.push(m);
  }
  for (const s of secs) {
    const fam = new Map();
    for (const m of s.items) {
      const parts = (m.name || "").split(" · ");
      const f = parts.length > 1 ? parts[0] : "";
      if (!fam.has(f)) fam.set(f, []);
      fam.get(f).push(m);
    }
    s.families = s.items.length > 12 && fam.size > 1 && !fam.has("")
      ? [...fam.entries()].map(([name, items]) => ({ name, items }))
      : null;
  }
  return secs;
}

// nome curto do cartão quando já está dentro da família
export const shortName = (m, fam) => (fam && m.name.startsWith(fam + " · ") ? m.name.slice(fam.length + 3) : m.name);

/* Miolo cabe na opção de páginas do produto?
   • miolo curto (até 150 páginas no PDF): modelo que se repete → serve para qualquer opção;
   • 280 páginas ou mais: 1 dia por página → só nas opções de 300 páginas ou mais;
   • entre 150 e 279: 2 dias por página → só nas opções de menos de 300 páginas. */
export function mioloFits(pdfPages, optPages) {
  const n = Number(pdfPages) || 0;
  if (!optPages || n <= 150) return true;
  return n >= 280 ? optPages >= 300 : optPages < 300;
}

