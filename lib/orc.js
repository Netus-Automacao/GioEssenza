/* Orçamentos: cálculos de custo e de aproveitamento da folha (sem acesso ao banco). */

export const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
// número digitado em português ("5,5" → 5.5)
export const num = (v) => {
  if (typeof v === "number") return Number.isFinite(v) ? v : 0;
  const n = parseFloat(String(v ?? "").replace(/\s/g, "").replace(/\.(?=\d{3}(\D|$))/g, "").replace(",", "."));
  return Number.isFinite(n) ? n : 0;
};
/* custo do pacote ÷ quantidade, sem perda */
export const baseCost = (ins) => (ins && num(ins.pack_qty) > 0 ? num(ins.pack_price) / num(ins.pack_qty) : 0);
/* % de perda do insumo: a dele, se preenchida; senão o padrão aplicado por applyLoss (materiais) */
export const lossOf = (ins) => (!ins ? 0 : ins.loss !== null && ins.loss !== undefined && ins.loss !== "" ? num(ins.loss) : num(ins._defLoss));
/* custo unitário já com a perda (folhas que estragam, sobras de corte…) */
export const unitCost = (ins) => baseCost(ins) * (1 + lossOf(ins) / 100);
export const applyLoss = (insumos, cfg) => (insumos || []).map((i) => ({ ...i, _defLoss: i.category === "material" ? num(cfg?.loss) : 0 }));

export const DEFAULT_CONFIG = {
  salary: 2000, hours: 200, fixed: [], margin: 35, prepMinutes: 15, loss: 5, urgentFee: 10,
  // tabela de faixas por folha (cartão, tag, adesivo): a partir de N folhas → R$ por folha, vale para todas as folhas.
  // Usada no site (tamanho personalizado) e no orçamento "Por folha".
  sheetTiers: [{ from: 1, price: 14 }, { from: 2, price: 10 }, { from: 4, price: 9.5 }, { from: 7, price: 8.9 }],
  // margens = borda de corte (linha vermelha do Silhouette); marcas de registro em 3 cantos (sup. esq., sup. dir., inf. esq.):
  // começam a markIn mm da borda da folha, têm markLen mm de braço; as peças ficam a markGap mm de distância delas
  sheet: { w: 210, h: 297, ml: 10, mr: 10, mt: 10, mb: 10, gap: 4, safety: 0, marks: true, markIn: 10, markLen: 20, markGap: 5 },
};
export const withConfig = (c) => ({ ...DEFAULT_CONFIG, ...(c || {}), commission: 0, sheet: { ...DEFAULT_CONFIG.sheet, ...(c?.sheet || {}) } });

// faixas limpas e em ordem; preço por folha da maior faixa com from ≤ folhas
export const cleanTiers = (tiers) => (tiers || []).filter((x) => num(x.from) > 0 && num(x.price) > 0)
  .map((x) => ({ from: Math.floor(num(x.from)), price: num(x.price) })).sort((a, b) => a.from - b.from);
export function tierPrice(tiers, sheets) {
  const t = cleanTiers(tiers);
  let r = null; for (const x of t) if (x.from <= sheets) r = x.price;
  return r ?? (t.length ? t[0].price : null);
}
// faixa aplicada (índice) para destacar na tabela
export const tierIndex = (tiers, sheets) => { const t = cleanTiers(tiers); let k = -1; t.forEach((x, i) => { if (x.from <= sheets) k = i; }); return k; };
export const tierLabel = (t, i) => { const a = t[i].from, b = t[i + 1] ? t[i + 1].from - 1 : null; return b === null ? `${a} ou mais folhas` : a === b ? `${a} folha${a > 1 ? "s" : ""}` : `${a} a ${b} folhas`; };

// valor da hora (mão de obra) e custo fixo por hora (contas do mês ÷ horas trabalhadas)
export function rates(cfg) {
  const h = num(cfg.hours) || 1;
  const fixedMonth = (cfg.fixed || []).reduce((t, [, v]) => t + num(v), 0);
  return { hour: num(cfg.salary) / h, fixedHour: fixedMonth / h, fixedMonth };
}

// preço sugerido para uma margem (% do preço) e comissão (% do preço): custo ÷ (1 − margem − comissão)
export function suggested(cost, marginPct, commissionPct = 0) {
  const d = 1 - (num(marginPct) + num(commissionPct)) / 100;
  return d > 0.01 ? cost / d : cost * 100;
}

// custo de uma lista [{insumo_id, qty}] → { total, lines:[{ins, qty, unit, total}] , missing }
export function itemsCost(items, insumos) {
  const by = Object.fromEntries((insumos || []).map((i) => [i.id, i]));
  let total = 0, missing = 0;
  const lines = (items || []).map((it) => {
    const ins = by[it.insumo_id];
    if (!ins) missing++;
    const u = unitCost(ins), t = u * num(it.qty);
    total += t;
    return { ins, qty: num(it.qty), unit: u, total: t };
  });
  return { total, lines, missing };
}

// receita (encadernação): materiais + horas × (mão de obra + custo fixo)
export function recipeCost(r, insumos, cfg) {
  const { hour, fixedHour } = rates(cfg);
  const mat = itemsCost(r.items, insumos);
  const labor = num(r.hours) * hour, fixed = num(r.hours) * fixedHour;
  const total = mat.total + labor + fixed;
  const margin = r.margin == null || r.margin === "" ? num(cfg.margin) : num(r.margin);
  const sale = num(r.sale_price);
  const profit = sale - total;
  return {
    materials: mat.total, lines: mat.lines, missing: mat.missing, labor, fixed, total, margin,
    suggested: suggested(total, margin), sale, profit, profitPct: sale > 0 ? (profit / sale) * 100 : 0,
  };
}

/* ---------- aproveitamento da folha (corte Silhouette) ----------
   Área útil = folha − margens (borda de corte) − folga de segurança, sem os 3 cantos das marcas de registro:
   cada canto bloqueado vai da borda da folha até marca + braço + distância (padrão 10 + 20 + 5 = 35 mm).
   As peças vão em fileiras com o espaçamento entre elas; nas fileiras que passam pelos cantos, a fileira
   encurta para não chegar perto da marca. Testa peça em pé e deitada, fileiras de cima ou de baixo, e
   fileiras na horizontal ou na vertical; usa a montagem com mais peças (nunca espreme). */
const sheetOf = (sheet) => ({ ...DEFAULT_CONFIG.sheet, ...(sheet || {}) });
export function usableArea(sheet) {
  const s = sheetOf(sheet), f = num(s.safety);
  return {
    x: num(s.ml) + f, y: num(s.mt) + f,
    w: Math.max(0, num(s.w) - num(s.ml) - num(s.mr) - 2 * f),
    h: Math.max(0, num(s.h) - num(s.mt) - num(s.mb) - 2 * f),
  };
}
// tamanho do canto bloqueado por cada marca de registro (0 = sem marcas)
export const markZone = (sheet) => { const s = sheetOf(sheet); return s.marks === false ? 0 : num(s.markIn) + num(s.markLen) + num(s.markGap); };
const fit = (len, piece, gap) => (piece > 0 && piece <= len + 1e-9 ? Math.floor((len + gap) / (piece + gap) + 1e-9) : 0);

// fileiras horizontais numa folha SW×SH com área a e cantos bloqueados (Z) em cima-esq., cima-dir. e baixo-esq.
function packRows(SW, SH, a, Z, W, H, gap, fromBottom) {
  const rows = fit(a.h, H, gap);
  if (!rows) return [];
  const y0 = fromBottom ? a.y + a.h - (rows * H + (rows - 1) * gap) : a.y;
  const pos = [];
  for (let r = 0; r < rows; r++) {
    const y = y0 + r * (H + gap);
    const top = Z > 0 && y < Z - 1e-9, bottom = Z > 0 && y + H > SH - Z + 1e-9;
    const left = top || bottom ? Math.max(a.x, Z) : a.x;
    const right = top ? Math.min(a.x + a.w, SW - Z) : a.x + a.w;
    const n = fit(right - left, W, gap);
    for (let c = 0; c < n; c++) pos.push({ x: left + c * (W + gap), y });
  }
  return pos;
}

// pw, ph em mm; round = peça redonda (pw = diâmetro) → { per, pos:[{x,y}], pw, ph, rotated, … }
export function layout(sheet, pw, ph, round = false) {
  const s = sheetOf(sheet), a = usableArea(s), gap = num(s.gap), Z = markZone(s);
  const SW = num(s.w), SH = num(s.h);
  const w = num(pw), h = round ? num(pw) : num(ph);
  const ta = { x: a.y, y: a.x, w: a.h, h: a.w }; // folha "transposta" (fileiras na vertical); os 3 cantos continuam os mesmos
  const opt = (W, H, rotated) => {
    let best = null;
    for (const fb of [false, true]) {
      const r = packRows(SW, SH, a, Z, W, H, gap, fb);
      const c = packRows(SH, SW, ta, Z, H, W, gap, fb).map((p) => ({ x: p.y, y: p.x }));
      for (const pos of [r, c]) if (!best || pos.length > best.pos.length) best = { pos };
    }
    return { per: best.pos.length, pos: best.pos, pw: W, ph: H, rotated };
  };
  const up = opt(w, h, false), side = round || w === h ? up : opt(h, w, true);
  const best = side.per > up.per ? side : up;
  return { ...best, area: a, gap, round, zone: Z, alt: best === up ? side : up };
}

// orçamento de papelaria: folhas necessárias, preço (folhas × preço da folha) e custo real
export function sheetQuote({ qty, per, paper, insumos, cfg }) {
  const n = Math.max(0, Math.floor(num(qty)));
  const sheets = per > 0 ? Math.ceil(n / per) : 0;
  const price = sheets * num(paper?.price_sheet);
  const { hour, fixedHour } = rates(cfg);
  const perSheet = itemsCost(paper?.items, insumos).total;
  const minutes = sheets ? num(cfg.prepMinutes) + sheets * num(paper?.minutes_sheet) : 0;
  const materials = sheets * perSheet, labor = (minutes / 60) * hour, fixed = (minutes / 60) * fixedHour;
  const cost = materials + labor + fixed;
  return { qty: n, sheets, price, materials, labor, fixed, cost, minutes, profit: price - cost, profitPct: price > 0 ? ((price - cost) / price) * 100 : 0, spare: sheets * per - n };
}
