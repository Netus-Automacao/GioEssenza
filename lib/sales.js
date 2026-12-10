// Cálculos da Gestão de vendas e dos Recibos (funções puras, sem acesso ao banco).
// Regra geral: só usa dados reais; quando não há dado, devolve null ("indisponível").

export const TZ = "America/Sao_Paulo";
export const MONTHS = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
export const MONTHS_SHORT = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];

// situações já existentes no banco, com os nomes usados na gestão
export const STATUS_LABEL = {
  novo: "Novo pedido", aprovado: "Em aberto", producao: "Em produção", pronto: "Finalizado", entregue: "Entregue", cancelado: "Cancelado",
};
export const STATUS_HINT = {
  novo: "Chegou e ainda não foi aprovado", aprovado: "Aprovado, aguardando produção", producao: "Sendo produzido",
  pronto: "Pronto, aguardando entrega/retirada", entregue: "Entregue ao cliente", cancelado: "Não entra no faturamento",
};
export const STATUSES = Object.keys(STATUS_LABEL);
export const isValid = (o) => o.status !== "cancelado";
export const isDone = (o) => o.status === "pronto" || o.status === "entregue";

export const round2 = (v) => Math.round((Number(v) || 0) * 100) / 100;

/* ---------- datas no horário de Brasília ---------- */
const dtf = new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" });
export function localDate(ts) { // "2026-03-10"
  if (!ts) return "";
  if (/^\d{4}-\d{2}-\d{2}$/.test(ts)) return ts;
  const d = new Date(ts);
  return isNaN(d) ? "" : dtf.format(d);
}
export const todayLocal = () => localDate(new Date().toISOString());
export const ymOf = (ts) => { const d = localDate(ts); return d ? { y: +d.slice(0, 4), m: +d.slice(5, 7) } : null; };
export const fmtDate = (d) => (d ? localDate(d).split("-").reverse().join("/") : "—");
// meio-dia (horário de Brasília) de uma data "AAAA-MM-DD" → ISO (para gravar created_at de pedido manual)
export function localNoonISO(d) { return `${d}T12:00:00-03:00`; }

/* ---------- período ---------- */
// p = { kind: "month"|"year"|"range"|"all", y, m, from, to }
export function inPeriod(dateStr, p) {
  const d = localDate(dateStr);
  if (!d) return false;
  if (!p || p.kind === "all") return true;
  if (p.kind === "year") return +d.slice(0, 4) === +p.y;
  if (p.kind === "month") return +d.slice(0, 4) === +p.y && +d.slice(5, 7) === +p.m;
  if (p.kind === "range") return (!p.from || d >= p.from) && (!p.to || d <= p.to);
  return true;
}
export function periodLabel(p) {
  if (!p || p.kind === "all") return "todo o histórico";
  if (p.kind === "year") return `${p.y}`;
  if (p.kind === "month") return `${MONTHS[p.m - 1]} de ${p.y}`;
  return `${p.from ? fmtDate(p.from) : "início"} a ${p.to ? fmtDate(p.to) : "hoje"}`;
}

/* ---------- indicadores ---------- */
export function summary(orders) {
  const valid = orders.filter(isValid);
  const revenue = round2(valid.reduce((a, o) => a + Number(o.total || 0), 0));
  const by = Object.fromEntries(STATUSES.map((s) => [s, orders.filter((o) => o.status === s).length]));
  return {
    placed: orders.length,                // todos os pedidos registrados (inclui cancelados)
    valid: valid.length,                  // pedidos que contam como venda
    revenue,                              // faturamento dos pedidos válidos (não é valor recebido)
    avg: valid.length ? round2(revenue / valid.length) : null,
    done: by.pronto + by.entregue,
    canceled: by.cancelado,
    canceledValue: round2(orders.filter((o) => !isValid(o)).reduce((a, o) => a + Number(o.total || 0), 0)),
    by,
    site: orders.filter((o) => (o.source || "site") === "site").length,
    manual: orders.filter((o) => o.source === "manual").length,
    recibo: orders.filter((o) => o.source === "recibo").length,
  };
}

export function monthly(orders, year) {
  const rows = MONTHS.map((_, i) => ({ m: i + 1, revenue: 0, orders: 0, canceled: 0 }));
  orders.forEach((o) => {
    const ym = ymOf(o.created_at);
    if (!ym || ym.y !== +year) return;
    const r = rows[ym.m - 1];
    if (isValid(o)) { r.revenue = round2(r.revenue + Number(o.total || 0)); r.orders++; } else r.canceled++;
  });
  return rows;
}

/* ---------- produtos ---------- */
const norm = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
export { norm };

// ranking: só pedidos válidos; produtos do catálogo sem venda entram com zero
export function productRanking(orders, catalog = []) {
  const map = new Map();
  const byId = new Map(catalog.map((p) => [p.id, p]));
  const keyOf = (it) => (it.id && byId.has(it.id) ? `id:${it.id}` : `nm:${norm(it.name)}`);
  catalog.forEach((p) => map.set(`id:${p.id}`, { key: `id:${p.id}`, id: p.id, name: p.name, inCatalog: true, active: p.active !== false, units: 0, orders: 0, revenue: 0 }));
  orders.filter(isValid).forEach((o) => {
    const seen = new Set();
    (o.items || []).forEach((it) => {
      const k = keyOf(it);
      if (!map.has(k)) map.set(k, { key: k, id: it.id || null, name: it.name || "Item sem nome", inCatalog: false, active: false, units: 0, orders: 0, revenue: 0 });
      const r = map.get(k);
      r.units += Number(it.qty) || 0;
      r.revenue = round2(r.revenue + (Number(it.price) || 0) * (Number(it.qty) || 0));
      if (!seen.has(k)) { r.orders++; seen.add(k); }
    });
  });
  const sold = [...map.values()].filter((r) => r.units > 0)
    .sort((a, b) => b.units - a.units || b.revenue - a.revenue || a.name.localeCompare(b.name, "pt-BR"));
  const n = sold.length;
  sold.forEach((r, i) => {
    r.rank = i + 1;
    // divide os produtos vendidos em três faixas pela posição no ranking
    r.tier = n <= 2 ? "top" : i < Math.ceil(n / 3) ? "top" : i < Math.ceil((2 * n) / 3) ? "mid" : "low";
  });
  const unsold = [...map.values()].filter((r) => r.units === 0 && r.inCatalog)
    .sort((a, b) => a.name.localeCompare(b.name, "pt-BR")).map((r) => ({ ...r, rank: null, tier: "none" }));
  return { sold, unsold };
}
export const TIER_LABEL = { top: "Mais vendido", mid: "Vendas intermediárias", low: "Poucas vendas", none: "Sem vendas" };

/* ---------- recibos avulsos ---------- */
// Recibo emitido sem pedido (venda feita pelo WhatsApp ou pessoalmente) entra nas
// estatísticas como uma venda de origem "recibo". Recibo gerado a partir de um pedido
// não entra de novo: a venda já está no pedido.
function matchProduct(description, catalog) {
  const d = norm(description), head = norm(String(description).split(" — ")[0]);
  if (!d) return null;
  const exact = catalog.find((p) => norm(p.name) && (norm(p.name) === head || norm(p.name) === d));
  if (exact) return exact;
  // descrição escrita à mão que começa com o nome do produto: fica o nome mais longo
  return catalog.filter((p) => norm(p.name) && d.startsWith(norm(p.name) + " "))
    .sort((a, b) => norm(b.name).length - norm(a.name).length)[0] || null;
}
export function receiptsAsOrders(receipts, catalog = []) {
  return (receipts || []).filter((r) => !r.order_id && r.order_number == null).map((r) => ({
    id: `recibo:${r.id}`,
    number: null,
    receipt_number: r.number,
    customer: r.customer,
    phone: r.phone,
    created_at: localNoonISO(r.order_date || r.issue_date),
    status: r.status === "cancelado" ? "cancelado" : "recibo",
    source: "recibo",
    total: Number(r.total) || 0,
    items: (r.items || []).map((it) => {
      const qty = Number(it.qty) || 1;
      const p = matchProduct(it.description, catalog);
      const sub = Number(it.subtotal);
      return { id: p?.id || null, name: p ? p.name : String(it.description || "").split(" — ")[0].trim() || "Item sem nome", qty, price: round2((isFinite(sub) && sub > 0 ? sub : (Number(it.unit) || 0) * qty) / qty) };
    }),
  }));
}

/* ---------- fechamento anual ---------- */
export function annual(orders, year, catalog, now = todayLocal()) {
  const yo = orders.filter((o) => ymOf(o.created_at)?.y === +year);
  const s = summary(yo);
  const months = monthly(orders, year);
  const cy = +now.slice(0, 4), cm = +now.slice(5, 7);
  // meses já decorridos: ano atual até o mês corrente; anos passados, 12; futuros, 0
  const elapsed = +year < cy ? 12 : +year === cy ? cm : 0;
  const considered = months.slice(0, elapsed);
  const withSales = considered.filter((m) => m.revenue > 0);
  const best = withSales.length ? withSales.reduce((a, b) => (b.revenue > a.revenue ? b : a)) : null;
  const worst = considered.length && yo.length ? considered.reduce((a, b) => (b.revenue < a.revenue ? b : a)) : null;
  const rk = productRanking(yo, catalog);
  return {
    ...s, months, elapsed,
    monthlyAvg: elapsed && yo.length ? round2(s.revenue / elapsed) : null,
    best, worst,
    topProduct: rk.sold[0] || null, ranking: rk,
    delivered: s.by.entregue,
  };
}
export function yearsOf(orders) {
  const ys = new Set(orders.map((o) => ymOf(o.created_at)?.y).filter(Boolean));
  ys.add(+todayLocal().slice(0, 4));
  return [...ys].sort((a, b) => b - a);
}
export function yearComparison(orders) {
  const ys = yearsOf(orders).slice().sort((a, b) => a - b);
  let prev = null;
  return ys.map((y) => {
    const s = summary(orders.filter((o) => ymOf(o.created_at)?.y === y));
    const growth = prev && prev.revenue > 0 ? round2(((s.revenue - prev.revenue) / prev.revenue) * 100) : null;
    const row = { y, revenue: s.revenue, valid: s.valid, canceled: s.canceled, avg: s.avg, growth };
    prev = s; return row;
  }).reverse();
}

/* ---------- pesquisas ---------- */
export function searchStats(logs, views, catalog, ranking) {
  const terms = new Map();
  logs.forEach((l) => {
    const k = norm(l.term); if (k.length < 2) return;
    const t = terms.get(k) || { term: l.term.trim(), count: 0, zero: 0 };
    t.count++; if (!Number(l.results)) t.zero++;
    terms.set(k, t);
  });
  const topTerms = [...terms.values()].sort((a, b) => b.count - a.count || a.term.localeCompare(b.term, "pt-BR"));
  const prods = catalog.map((p) => ({ id: p.id, name: p.name, n: norm(p.name), searched: 0, views: 0 }));
  terms.forEach((t, k) => prods.forEach((p) => { if (p.n.includes(k) || (k.length >= 4 && k.split(" ").every((w) => p.n.includes(w)))) p.searched += t.count; }));
  const vmap = new Map(); views.forEach((v) => vmap.set(v.product_id, (vmap.get(v.product_id) || 0) + 1));
  prods.forEach((p) => { p.views = vmap.get(p.id) || 0; });
  const soldIds = new Set((ranking?.sold || []).map((r) => r.id).filter(Boolean));
  return {
    topTerms,
    notFound: topTerms.filter((t) => t.zero > 0).sort((a, b) => b.zero - a.zero),
    mostSearched: prods.filter((p) => p.searched > 0).sort((a, b) => b.searched - a.searched),
    mostViewed: prods.filter((p) => p.views > 0).sort((a, b) => b.views - a.views),
    interestNoSales: prods.filter((p) => (p.views > 0 || p.searched > 0) && !soldIds.has(p.id)).sort((a, b) => b.views + b.searched - (a.views + a.searched)),
    totalSearches: logs.length, totalViews: views.length,
  };
}

/* ---------- recibos ---------- */
export function parseMoney(v) {
  if (typeof v === "number") return v;
  let s = String(v || "").replace(/[^\d.,-]/g, "");
  if (s.includes(",")) s = s.replace(/\./g, "").replace(",", ".");
  const n = parseFloat(s);
  return isNaN(n) ? 0 : n;
}
export const moneyInput = (v) => (v === "" || v == null ? "" : round2(v).toFixed(2).replace(".", ","));
export const lineSubtotal = (it) => round2(parseMoney(it.qty) * parseMoney(it.unit));
export const sumItems = (items) => round2(items.reduce((a, it) => a + parseMoney(it.subtotal), 0));

export function formatPhone(p) {
  let d = String(p || "").replace(/\D/g, "");
  if (d.length >= 12 && d.startsWith("55")) d = d.slice(2);
  if (d.length === 11) return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
  if (d.length === 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return String(p || "");
}
export function waNumber(p) {
  let d = String(p || "").replace(/\D/g, "");
  if (d.length === 10 || d.length === 11) d = "55" + d;
  return d.length >= 12 ? d : "";
}

// pedido do site → rascunho de recibo (os dados são copiados; o pedido não é alterado)
export function receiptFromOrder(o) {
  const items = (o.items || []).map((it) => {
    const extra = (it.lines || []).filter((l) => !/^Kit:/.test(l)).map((l) => l.replace(/::/g, ":")).join(" · ");
    const qty = Number(it.qty) || 1, unit = round2(it.price);
    // "N unidades" só sai da descrição quando repete a quantidade do recibo (itens de orçamento vêm como 1 × valor do item)
    const label = it.label && !new RegExp(`^${qty} unidades?$`).test(it.label) ? it.label : "";
    const description = [it.name, label, extra].filter(Boolean).join(" — ");
    return { description, qty, unit, subtotal: round2(qty * unit) };
  });
  return {
    order_id: o.id, order_number: o.number ?? null, customer: o.customer || "", phone: formatPhone(o.phone),
    order_date: localDate(o.created_at), items, total: round2(o.total), notes: "",
  };
}
export const receiptCode = (r) => r?.number || "—";
export const orderCode = (n) => (n == null ? "—" : `#${String(n).padStart(4, "0")}`);
