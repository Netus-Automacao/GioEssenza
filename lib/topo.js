/* Topo de bolo: tabela de preços (editável em Painel → Orçamentos → Topo de bolo, tabela topo_config)
   e cálculo do valor estimado mostrado ao cliente na página do produto.
   Valor = preço do tamanho do bolo + (papel especial + aplique lateral, se marcados) × andares
   + idade e nome no topo (valor fixo por topo, se marcados). */

export const DEFAULT_TOPO = {
  // price: valor do topo para o tamanho do bolo
  sizes: [
    { label: "1 kg", hint: "forma de ~15 cm", price: 20, lami: 5 },
    { label: "1,5 kg", hint: "forma de ~17 cm", price: 25, lami: 5 },
    { label: "2 kg", hint: "forma de ~20 cm", price: 30, lami: 5 },
    { label: "3 kg", hint: "forma de ~25 cm", price: 40, lami: 6 },
    { label: "4 kg", hint: "forma de ~30 cm", price: 50, lami: 7 },
    { label: "5 kg", hint: "forma de ~35 cm", price: 60, lami: 8 },
    { label: "6 kg", hint: "forma de ~40 cm", price: 70, lami: 9 },
  ],
  shapes: ["Redondo", "Quadrado", "Retangular"],
  tiers: 3, // andares oferecidos: 1, 2, 3…
  sideExtra: 3, // aplique lateral: acréscimo por andar (proteção de acetato)
  metalExtra: 5, // papel especial (lamicote): acréscimo por andar
  ageExtra: 3, // idade no topo: acréscimo por topo
  nameExtra: 3, // nome no topo: acréscimo por topo
  paper: "Papel fotográfico fosco 230g",
  metals: ["Dourado"], // cores do papel especial / lamicote (55 Personalizados: dourado, prata e rosé)
  note: "Este valor é uma prévia. Depois do pedido, revisamos a arte pela referência e o valor pode mudar se ela tiver detalhes que não foram informados aqui. Qualquer mudança feita após a confirmação do pedido também pode alterar o valor.",
};

export function withTopo(d) {
  const t = { ...DEFAULT_TOPO, ...(d || {}) };
  if (!Array.isArray(t.sizes) || !t.sizes.length) t.sizes = DEFAULT_TOPO.sizes;
  // tabelas antigas (preço por modelo de topo): usa o primeiro modelo como preço do tamanho
  t.sizes = t.sizes.map((s) => (s.price == null && Array.isArray(s.prices) ? { ...s, price: Number(s.prices[0]) || 0 } : s));
  if (!Array.isArray(t.shapes) || !t.shapes.length) t.shapes = DEFAULT_TOPO.shapes;
  if (!Array.isArray(t.metals)) t.metals = DEFAULT_TOPO.metals;
  t.tiers = Math.max(1, Math.min(6, parseInt(t.tiers) || DEFAULT_TOPO.tiers));
  t.sideExtra = Number(t.sideExtra ?? DEFAULT_TOPO.sideExtra) || 0;
  t.metalExtra = Number(t.metalExtra ?? DEFAULT_TOPO.metalExtra) || 0;
  t.ageExtra = Number(t.ageExtra ?? DEFAULT_TOPO.ageExtra) || 0;
  t.nameExtra = Number(t.nameExtra ?? DEFAULT_TOPO.nameExtra) || 0;
  return t;
}

/* sel: { size: índice | "outro", tiers: nº de andares, side: aplique lateral, metal: "" | cor do papel especial,
        ageOn/nameOn: idade e nome no topo (acréscimo fixo por topo) } */
export function topoPrice(t, sel) {
  if (sel.size === "outro") return 0; // outro tamanho: valor combinado pelo WhatsApp
  const s = t.sizes[sel.size];
  if (!s) return null;
  const n = Number(sel.tiers) || 1;
  return (Number(s.price) || 0) + (sel.metal ? t.metalExtra * n : 0) + (sel.side ? t.sideExtra * n : 0)
    + (sel.ageOn ? t.ageExtra : 0) + (sel.nameOn ? t.nameExtra : 0);
}

/* opções que o cliente ainda não escolheu (todas são obrigatórias e nenhuma vem marcada) */
export function topoMissing(t, v) {
  const m = [];
  if (!v.photo) m.push(["photo", "foto de referência"]);
  if (v.ageOn == null) m.push(["age", "se vai idade no topo"]);
  else if (v.ageOn && !String(v.age || "").trim()) m.push(["age", "a idade que vai no topo"]);
  if (v.nameOn == null) m.push(["name", "se vai nome no topo"]);
  else if (v.nameOn && !String(v.name || "").trim()) m.push(["name", "o nome que vai no topo"]);
  if (!v.shape) m.push(["shape", "formato do bolo"]);
  if (v.size == null) m.push(["size", "tamanho do bolo"]);
  else if (v.size === "outro" && !String(v.other || "").trim()) m.push(["size", "a descrição do tamanho do bolo"]);
  if (!v.tiers) m.push(["tiers", "quantos andares"]);
  if (t.sideAsk !== false && v.side == null) m.push(["side", "se tem aplique na lateral"]);
  if (t.metals.length && v.metal == null) m.push(["metal", "papel especial"]);
  return m;
}

export const minTopoPrice = (t) => Math.min(...t.sizes.map((s) => Number(s.price)).filter((x) => x > 0));
