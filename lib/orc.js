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
  salary: 2000, hours: 200, fixed: [], margin: 35, commission: 0, prepMinutes: 15, loss: 5,
  sheet: { w: 210, h: 297, ml: 22.5, mr: 22.5, mt: 31.5, mb: 31.5, gap: 4, safety: 0 },
};
export const withConfig = (c) => ({ ...DEFAULT_CONFIG, ...(c || {}), sheet: { ...DEFAULT_CONFIG.sheet, ...(c?.sheet || {}) } });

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
    suggested: suggested(total, margin, cfg.commission), sale, profit, profitPct: sale > 0 ? (profit / sale) * 100 : 0,
  };
}

/* ---------- aproveitamento da folha (corte Silhouette) ----------
   Área útil = folha − margens da área de corte − folga de segurança (em cada lado).
   As peças ficam em grade, com o espaçamento entre elas; testa em pé e deitada e usa a
   posição com mais peças — sempre respeitando a área e o espaçamento (nunca espreme). */
export function usableArea(sheet) {
  const s = sheet || DEFAULT_CONFIG.sheet, f = num(s.safety);
  return {
    x: num(s.ml) + f, y: num(s.mt) + f,
    w: Math.max(0, num(s.w) - num(s.ml) - num(s.mr) - 2 * f),
    h: Math.max(0, num(s.h) - num(s.mt) - num(s.mb) - 2 * f),
  };
}
const fit = (len, piece, gap) => (piece > 0 && piece <= len ? Math.floor((len + gap) / (piece + gap) + 1e-9) : 0);

// pw, ph em mm; round = peça redonda (pw = diâmetro)
export function layout(sheet, pw, ph, round = false) {
  const a = usableArea(sheet), gap = num(sheet?.gap);
  const w = num(pw), h = round ? num(pw) : num(ph);
  const opt = (W, H, rotated) => {
    const cols = fit(a.w, W, gap), rows = fit(a.h, H, gap);
    return { cols, rows, per: cols * rows, pw: W, ph: H, rotated };
  };
  const up = opt(w, h, false), side = round || w === h ? up : opt(h, w, true);
  const best = side.per > up.per ? side : up;
  // sobra na área útil (para mostrar no desenho)
  const usedW = best.cols ? best.cols * best.pw + (best.cols - 1) * gap : 0;
  const usedH = best.rows ? best.rows * best.ph + (best.rows - 1) * gap : 0;
  return { ...best, area: a, gap, round, usedW, usedH, alt: best === up ? side : up };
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
