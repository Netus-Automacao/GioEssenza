/* Topo de bolo: tabela de preços (editável em Painel → Orçamentos → Topo de bolo, tabela topo_config)
   e cálculo do valor estimado mostrado ao cliente na página do produto. */

export const DEFAULT_TOPO = {
  levels: [
    { name: "Simples", desc: "Uma camada, com a imagem e o nome." },
    { name: "Clássico", desc: "Dupla camada: a mesma imagem duas vezes, com fita banana para dar profundidade." },
    { name: "Camadas / 3D", desc: "Várias camadas, com personagens e elementos recortados separadamente." },
  ],
  // prices: um valor por nível, na mesma ordem de levels; lami: acréscimo do lamicote (metalizado)
  sizes: [
    { label: "Até 1 kg", hint: "forma de ~15 cm", prices: [20, 28, 38], lami: 5 },
    { label: "1,5 kg", hint: "forma de ~17 cm", prices: [20, 28, 38], lami: 5 },
    { label: "2 kg", hint: "forma de ~20 cm", prices: [20, 28, 38], lami: 5 },
    { label: "3 kg", hint: "forma de ~25 cm", prices: [24, 32, 42], lami: 6 },
    { label: "4 kg", hint: "forma de ~30 cm", prices: [28, 36, 46], lami: 7 },
    { label: "5 kg", hint: "forma de ~35 cm", prices: [32, 40, 50], lami: 8 },
    { label: "6 kg ou mais", hint: "forma de ~40 cm", prices: [36, 44, 54], lami: 9 },
  ],
  shapes: ["Redondo", "Quadrado", "Retangular"],
  paper: "Papel fotográfico fosco 230g",
  metals: ["Dourado"], // cores de lamicote oferecidas (55 Personalizados: dourado, prata e rosé)
  note: "Este valor é uma prévia. Depois do pedido, revisamos a arte pela referência e o valor pode mudar se ela tiver detalhes que não foram informados aqui. Qualquer mudança feita após a confirmação do pedido também pode alterar o valor.",
};

export function withTopo(d) {
  const t = { ...DEFAULT_TOPO, ...(d || {}) };
  if (!Array.isArray(t.levels) || !t.levels.length) t.levels = DEFAULT_TOPO.levels;
  if (!Array.isArray(t.sizes) || !t.sizes.length) t.sizes = DEFAULT_TOPO.sizes;
  if (!Array.isArray(t.shapes) || !t.shapes.length) t.shapes = DEFAULT_TOPO.shapes;
  if (!Array.isArray(t.metals)) t.metals = DEFAULT_TOPO.metals;
  return t;
}

/* sel: { size: índice | "outro", level: índice, metal: "" | cor do lamicote } */
export function topoPrice(t, sel) {
  const s = t.sizes[sel.size === "outro" ? 0 : sel.size];
  if (!s || sel.level == null) return null;
  const base = Number(s.prices?.[sel.level]) || 0;
  return base + (sel.metal ? Number(s.lami) || 0 : 0);
}

export const minTopoPrice = (t) => Math.min(...t.sizes.flatMap((s) => (s.prices || []).map(Number).filter((x) => x > 0)));
