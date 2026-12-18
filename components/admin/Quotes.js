"use client";
/* Painel → Orçamentos: papelaria personalizada (aproveitamento da folha), encadernação (receitas),
   insumos, papéis vendidos por folha e custos e regras. */
import { useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "@/lib/supabase";
import { brl, withDefaults, paymentLists } from "@/lib/data";
import { withTopo } from "@/lib/topo";
import { formatPhone, waNumber, orderCode } from "@/lib/sales";
import { sendWa } from "@/lib/wa";
import { Card, Field } from "./ui";
import SiteOrder from "./SiteOrder";
import { num, round2, unitCost, baseCost, lossOf, applyLoss, withConfig, rates, suggested, itemsCost, recipeCost, layout, sheetQuote, usableArea, markZone, DEFAULT_CONFIG, cleanTiers, tierPrice, tierIndex, tierLabel } from "@/lib/orc";

/* Aba de produtos com receita: Gio = encadernação; 55 Personalizados = canecas */
export const AREAS = {
  encadernacao: { label: "Encadernação", title: "Produtos de encadernação", ex: "papelão, folhas do miolo, wire-o, elástico" },
  canecas: { label: "Canecas", title: "Canecas", ex: "caneca branca, papel e tinta de sublimação, embalagem" },
};
const CATS = [["material", "Materiais"], ["embalagem", "Embalagens"], ["pronto", "Materiais prontos"]];
const pct = (n) => `${(Math.round(num(n) * 10) / 10).toLocaleString("pt-BR")}%`;
const fmt = (n, d = 2) => (Math.round(num(n) * 10 ** d) / 10 ** d).toLocaleString("pt-BR", { maximumFractionDigits: d });
const days = (d) => (d ? Math.floor((Date.now() - new Date(d).getTime()) / 864e5) : 9999);
const norm = (t) => String(t || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

export default function Quotes({ setToast, storeName = "", area = "encadernacao" }) {
  const A = AREAS[area] || AREAS.encadernacao;
  const SECTIONS = [["papelaria", "Orçamento"], ["receitas", A.label], ["topo", "Topo de bolo"], ["insumos", "Insumos"], ["papeis", "Papéis por folha"], ["regras", "Custos e regras"]];
  const [sec, setSec] = useState("papelaria");
  const [db, setDb] = useState(null); // { cfg, insumos, papers, recipes }
  const [err, setErr] = useState("");

  async function load() {
    const [c, i, p, r] = await Promise.all([
      supabase.from("orc_config").select("data").eq("id", 1).maybeSingle(),
      supabase.from("orc_insumos").select("*").order("position").order("name"),
      supabase.from("orc_papers").select("*").order("position"),
      supabase.from("orc_recipes").select("*").eq("area", area).order("position"),
    ]);
    const e = c.error || i.error || p.error || r.error;
    if (e) { setErr(/relation|does not exist/i.test(e.message) ? "As tabelas de orçamento ainda não foram criadas no banco (supabase/migration_orcamentos.sql)." : e.message); return; }
    setDb({ cfg: withConfig(c.data?.data), insumos: i.data || [], papers: p.data || [], recipes: r.data || [] });
  }
  useEffect(() => { load(); }, []);

  if (err) return <><h1 className="ad-h1">Orçamentos</h1><p className="ad-alert">{err}</p></>;
  if (!db) return <><h1 className="ad-h1">Orçamentos</h1><p className="ad-muted">Carregando…</p></>;
  const dbx = { ...db, insumos: applyLoss(db.insumos, db.cfg) }; // custo unitário com a perda
  const props = { db: dbx, setDb, reload: load, setToast, storeName, area, A };
  return (
    <>
      <h1 className="ad-h1">Orçamentos</h1>
      <div className="q-tabs" role="tablist">
        {SECTIONS.map(([k, l]) => <button key={k} role="tab" aria-selected={sec === k} className={sec === k ? "on" : ""} onClick={() => setSec(k)}>{l}</button>)}
      </div>
      {sec === "papelaria" && <Papelaria {...props} />}
      {sec === "receitas" && <Encadernacao {...props} />}
      {sec === "topo" && <TopoEditor setToast={setToast} />}
      {sec === "insumos" && <Insumos {...props} />}
      {sec === "papeis" && <Papeis {...props} />}
      {sec === "regras" && <Regras {...props} />}
    </>
  );
}

/* ---------- desenho da folha ---------- */
function SheetSvg({ sheet: sh, L }) {
  const sheet = { ...DEFAULT_CONFIG.sheet, ...(sh || {}) };
  const W = num(sheet.w), H = num(sheet.h), a = usableArea(sheet), Z = markZone(sheet);
  const mi = num(sheet.markIn), ml = num(sheet.markLen);
  const pieces = (L?.pos || []).map((p, i) => L.round
    ? <circle key={i} cx={p.x + L.pw / 2} cy={p.y + L.ph / 2} r={L.pw / 2} className="q-piece" />
    : <rect key={i} x={p.x} y={p.y} width={L.pw} height={L.ph} rx={1.5} className="q-piece" />);
  return (
    <svg className="q-sheet" viewBox={`-2 -2 ${W + 4} ${H + 4}`} role="img" aria-label="Desenho da folha com as peças">
      <rect x={0} y={0} width={W} height={H} className="q-paper" />
      <rect x={a.x} y={a.y} width={a.w} height={a.h} rx={3} className="q-safe" />
      {Z > 0 && <>
        {[[0, 0], [W - Z, 0], [0, H - Z]].map(([x, y], i) => <rect key={i} x={x} y={y} width={Z} height={Z} className="q-paper" />)}
        <rect x={mi} y={mi} width={6} height={6} className="q-mark" />
        <path d={`M${W - mi - ml} ${mi}H${W - mi}V${mi + ml}`} className="q-markl" /><path d={`M${mi} ${H - mi - ml}V${H - mi}H${mi + ml}`} className="q-markl" />
      </>}
      {pieces}
    </svg>
  );
}

/* ---------- orçamento para o cliente ----------
   Dois modos:
   • Por folha (cartão, tag, adesivo): cada item vira folhas pela área do Silhouette e é cobrado pela tabela de faixas
     de Custos e regras (a mesma do site). Cada item tem a sua faixa.
   • Produto completo (agenda, caixa, kit…): folhas pelo CUSTO do papel (papel + tinta de “Papéis por folha”) + tempo de corte,
     insumos de produção e tempo de montagem → custo ÷ (1 − margem). Itens prontos (bala, bombom…) somam pelo custo, sem lucro.
   O cliente recebe só o preço; folhas, custo e lucro ficam no painel. */
const PIECE = { name: "", shape: "ret", w: "", h: "", qty: "", paper: "", paperName: "" };
const OTHER = "__outro"; // papel fora da lista: nome digitado; custo calculado como o primeiro papel
const EMPTY = { mode: "folha", title: "", units: "", details: "", customer: "", phone: "", sheetItems: [{ ...PIECE }],
  prints: [{ ...PIECE }], items: [], extras: [], ready: [], readyExtras: [], minutes: "", margin: "", final: "", urgent: false, urgentFee: "" };
const clone = (o) => JSON.parse(JSON.stringify(o));
const PROD_CATS = CATS.filter(([k]) => k !== "pronto"), READY_CATS = CATS.filter(([k]) => k === "pronto");

// peça impressa → folhas pela área do Silhouette
function piece(p, papers, cfg) {
  const other = p.paper === OTHER;
  const base = papers.find((x) => x.id === p.paper) || null;
  const paper = other ? { ...papers[0], id: OTHER, name: String(p.paperName || "").trim() || "Outro papel" } : base;
  const round = p.shape === "red";
  const w = num(p.w) * 10, h = (round ? num(p.w) : num(p.h)) * 10;
  const L = w > 0 && h > 0 ? layout(cfg.sheet, w, h, round) : null;
  const qty = Math.max(0, Math.floor(num(p.qty)));
  const sheets = paper && L && L.per && qty ? Math.ceil(qty / L.per) : 0;
  return { ...p, paper, round, L, qty, sheets, spare: sheets && L ? sheets * L.per - qty : 0,
    sheetCost: itemsCost(paper?.items, cfg.__insumos).total, minutes: sheets * num(paper?.minutes_sheet) };
}

// taxa de pedido emergencial (entrega no mesmo dia): soma ao valor do orçamento, nos dois modos
const urgentFee = (f, cfg) => (f.urgent ? round2(num(f.urgentFee !== "" && f.urgentFee != null ? f.urgentFee : cfg.urgentFee ?? 10)) : 0);
function calcQuote(f, db) {
  const Q = calcBase(f, db);
  const fee = urgentFee(f, db.cfg);
  if (!fee || Q.total <= 0) return { ...Q, base: Q.total, urgent: 0 };
  const total = round2(Q.total + fee);
  return { ...Q, base: Q.total, urgent: fee, total, profit: Q.profit + fee, profitPct: total > 0 ? ((Q.profit + fee) / total) * 100 : 0 };
}
function calcBase(f, db) {
  const { cfg, insumos } = db;
  const c2 = { ...cfg, __insumos: insumos };
  const papers = db.papers.filter((p) => p.active);
  const { hour, fixedHour } = rates(cfg);
  const tiers = cleanTiers(cfg.sheetTiers);
  if (f.mode === "folha") {
    const items = f.sheetItems.map((p) => {
      const r = piece(p, papers, c2);
      const each = r.sheets ? (tiers.length ? tierPrice(tiers, r.sheets) : num(r.paper?.price_sheet)) : 0;
      return { ...r, each, tier: tierIndex(tiers, r.sheets), price: r.sheets * each, mat: r.sheets * r.sheetCost };
    });
    const sheets = items.reduce((t, p) => t + p.sheets, 0);
    const auto = round2(items.reduce((t, p) => t + p.price, 0));
    const total = num(f.final) > 0 ? round2(num(f.final)) : auto;
    const minutes = sheets ? num(cfg.prepMinutes) + items.reduce((t, p) => t + p.minutes, 0) : 0;
    const mat = items.reduce((t, p) => t + p.mat, 0);
    const labor = (minutes / 60) * hour, fixed = (minutes / 60) * fixedHour, cost = mat + labor + fixed;
    return { mode: "folha", tiers, items, prints: items, sheets, auto, total, minutes, mat, labor, fixed, cost,
      units: items.reduce((t, p) => t + p.qty, 0), profit: total - cost, profitPct: total > 0 ? ((total - cost) / total) * 100 : 0 };
  }
  const units = Math.max(0, Math.floor(num(f.units)));
  const prints = f.prints.map((p) => { const r = piece(p, papers, c2); return { ...r, mat: r.sheets * r.sheetCost }; });
  const sheets = prints.reduce((t, p) => t + p.sheets, 0);
  const printMat = prints.reduce((t, p) => t + p.mat, 0);
  const printMin = sheets ? num(cfg.prepMinutes) + prints.reduce((t, p) => t + p.minutes, 0) : 0;
  const ins = itemsCost(f.items, insumos).total * units;
  const extra = f.extras.reduce((t, e) => t + num(e.cost), 0) * units;
  const ready = (itemsCost(f.ready, insumos).total + f.readyExtras.reduce((t, e) => t + num(e.cost), 0)) * units;
  const asmMin = num(f.minutes) * units;
  const margin = f.margin === "" ? num(cfg.margin) : num(f.margin);
  const minutes = printMin + asmMin;
  const labor = (minutes / 60) * hour, fixed = (minutes / 60) * fixedHour;
  const prodCost = printMat + ins + extra + labor + fixed;
  const prodPrice = prodCost > 0 ? suggested(prodCost, margin) : 0;
  const auto = round2(prodPrice + ready);
  const total = num(f.final) > 0 ? round2(num(f.final)) : auto;
  const cost = prodCost + ready;
  return { mode: "produto", units, prints, sheets, printMat, ins, extra, ready, minutes, labor, fixed, prodCost, prodPrice, cost, margin, auto, total,
    each: units ? total / units : 0, profit: total - cost, profitPct: total > 0 ? ((total - cost) / total) * 100 : 0 };
}

// textos editáveis da mensagem (Custos e regras → Mensagem do orçamento); {nome} = primeiro nome do cliente, {loja} = nome da loja
export const QUOTE_MSG = {
  open: "Olá, {nome}! 😊\nSegue o orçamento da *{loja}* para sua análise:",
  close: "Para confirmar o pedido, é necessário efetuar o pagamento.",
  bye: "Qualquer dúvida, estou à disposição. 💚",
};
const fillMsg = (t, nome, loja) => String(t || "").replace(/,?\s*\{nome\}/g, (m) => (nome ? m.replace("{nome}", nome) : "")).replaceAll("{loja}", loja || "").trim();

// mensagem do orçamento para o WhatsApp: abertura, um bloco por item, valor total, fechamento e despedida
export function quoteMsg(q, storeName = "", tpl = {}) {
  const T = { ...QUOTE_MSG, ...Object.fromEntries(Object.entries(tpl || {}).filter(([, v]) => v != null)) };
  const nome = q.customer ? String(q.customer).trim().split(/\s+/)[0] : "";
  const out = [];
  if (fillMsg(T.open, nome, storeName)) out.push(fillMsg(T.open, nome, storeName), "");
  const fees = (q.items || []).filter((it) => it.fee), main = (q.items || []).filter((it) => !it.fee);
  main.forEach((it, i) => {
    out.push(`*Item ${i + 1}*`, `Produto: *${it.product}*`);
    if (it.size) out.push(`Tamanho: ${it.size}`);
    out.push(`Quantidade: ${it.qtyLabel || `${it.qty} unidade${Number(it.qty) === 1 ? "" : "s"}`}`);
    if (it.paper) out.push(`Papel: ${it.paper}`);
    (it.specs || []).forEach((x) => out.push(`• ${x}`));
    if (it.each) out.push(`Valor unitário: ${brl(it.each)}`);
    out.push(it.toConfirm && !num(it.value) ? "Valor: a confirmar" : `Valor: ${brl(it.value)}`, "");
  });
  if (q.details?.trim()) out.push(`Observações: ${q.details.trim()}`, "");
  if (q.extra?.length) out.push(...q.extra, "");
  fees.forEach((it) => out.push(`*${it.product}:* ${brl(it.value)}`));
  if (fees.length) out.push("");
  out.push(q.toConfirm ? `*Valor total: ${num(q.total) > 0 ? `${brl(q.total)} + ` : ""}${q.toConfirm > 1 ? "itens" : "item"} a confirmar*` : `*Valor total: ${brl(q.total)}*`);
  const end = [fillMsg(T.close, nome, storeName), fillMsg(T.bye, nome, storeName)].filter(Boolean);
  if (end.length) out.push("", ...end);
  return out.join("\n");
}
// resultado do cálculo → itens (produto, tamanho, quantidade, papel, valor), um por item/peça
const URGENT_LABEL = "Taxa de pedido emergencial (para o mesmo dia)";
function quoteItems(Q, title) {
  const fee = Q.urgent ? [{ product: URGENT_LABEL, qty: 1, value: Q.urgent, fee: true }] : [];
  return [...quoteItemsBase(Q, title), ...fee];
}
function quoteItemsBase(Q, title) {
  return Q.mode === "folha"
    ? Q.items.filter((p) => p.sheets).map((p) => ({ product: `${p.name || "Item"}${p.round ? " redondo" : ""}`,
      size: p.round ? `${fmt(p.w, 1)} cm de diâmetro` : `${fmt(p.w, 1)} × ${fmt(p.h, 1)} cm`, qty: p.qty, paper: p.paper?.name || "", value: round2(p.price),
      meta: { sheets: p.sheets, per: p.L.per, paper: p.paper?.name || "" } }))
    : [{ product: title, qty: Q.units, value: Q.base ?? Q.total, each: Q.units > 1 ? (Q.base ?? Q.total) / Q.units : 0,
      specs: Q.prints.filter((p) => p.sheets).map((p) => printDesc(p)) }];
}
// formulário salvo → formulário atual (orçamentos antigos: modo produto e "peças por unidade" → total de peças)
function normForm(o) {
  const form = { ...clone(EMPTY), ...clone(o), mode: o.mode || "produto" };
  if (!o.mode) form.prints = (o.prints || []).map((p) => ({ ...PIECE, ...p, qty: p.qty || String(Math.floor(num(o.units)) * Math.max(1, Math.floor(num(p.per) || 1))) }));
  return form;
}
// orçamento salvo → dados da mensagem; os salvos antes da mensagem por item são recalculados pelo formulário
function savedMsg(q, db) {
  let items = q.data?.items;
  if (!items?.length && q.data?.form && db) {
    const form = normForm(q.data.form);
    items = quoteItems(calcQuote(form, db), q.data?.title || form.title || "Produto");
    if (items.length && Math.abs(items.reduce((t, it) => t + num(it.value), 0) - num(q.total)) > 0.01 && items.length === 1) items[0].value = num(q.total);
  }
  if (!items?.length) items = [{ product: q.data?.title || q.data?.desc || "Produto", qty: q.data?.units || 1, value: q.total }];
  return { customer: q.customer, phone: q.phone, details: q.data?.details, extra: q.data?.extra, total: q.total, items,
    toConfirm: (q.data?.orderItems || []).filter((it) => it.to_confirm).length };
}

/* Orçamento aprovado pelo cliente → pedido na aba Pedidos (etapa "Novo"), com cada item e suas especificações.
   Aqui só se completa o que o site pergunta no carrinho: data, recebimento, pagamento e informação adicional. */
function ApproveQuote({ q, db, onClose, onDone, setToast, storeName }) {
  const m = savedMsg(q, db);
  const [S, setS] = useState(null); // configurações da loja (opções de recebimento e pagamento)
  useEffect(() => { supabase.from("settings").select("data").eq("id", 1).maybeSingle().then(({ data }) => setS(withDefaults(data?.data))); }, []);
  const modes = S ? [S.delivery.app && "Entrega por aplicativo", S.delivery.pickup && "Retirada"].filter(Boolean) : [];
  const pay = S?.payments?.show ? paymentLists(S.payments) : { methods: [], conditions: [] };
  const O = q.data?.order || {}; // pedido pelo site: recebimento, pagamento e data já escolhidos
  const [d, setD] = useState(() => ({ customer: q.customer || "", phone: formatPhone(q.phone || ""), wanted_date: O.wanted_date || "", delivery: O.delivery || "", payment: O.payment || "", condition: O.condition || "", info: q.data?.details || "" }));
  const [busy, setBusy] = useState(false);
  const total = round2(num(q.total));
  async function create() {
    if (d.customer.trim().length < 2) return setToast("Informe o nome do cliente.");
    const digits = d.phone.replace(/\D/g, "");
    const items = q.data?.orderItems?.length ? q.data.orderItems : m.items.map((it) => it.fee ? { id: null, name: it.product, qty: 1, price: round2(num(it.value)), label: "taxa", lines: [] } : ({ id: null, name: it.product, qty: 1, price: round2(num(it.value)), label: `${it.qty} unidade${Number(it.qty) === 1 ? "" : "s"}`,
      lines: [it.size && `Tamanho: ${it.size}`, it.paper && `Papel: ${it.paper}`, ...(it.specs || [])].filter(Boolean), ...(it.meta ? { meta: it.meta } : {}) }));
    const row = { customer: d.customer.trim(), phone: digits ? (digits.length <= 11 ? "55" + digits : digits) : "", items, total,
      delivery: d.delivery, payment: d.payment, condition: d.condition, wanted_date: d.wanted_date || null, doubts: d.info.trim(), theme: "",
      status: "novo", source: "manual", notes: `Criado a partir do orçamento nº ${q.number}${q.kind === "site" ? " (pedido pelo site montado no painel)" : ""}.`, message: quoteMsg({ ...m, customer: d.customer, details: d.info }, storeName, db.cfg.quoteMsg) };
    setBusy(true);
    const { data, error } = await supabase.from("orders").insert(row).select().single();
    if (error) { setBusy(false); return setToast("Não foi possível criar o pedido: " + error.message); }
    await supabase.from("orc_quotes").update({ data: { ...q.data, items: m.items, order_id: data.id, order_number: data.number } }).eq("id", q.id);
    setBusy(false); setToast(`Pedido ${orderCode(data.number)} criado — está na aba Pedidos`); onDone();
  }
  const Pills = ({ list, v, k }) => <div className="q-pills">{list.map((x) => <button key={x} type="button" className={v === x ? "on" : ""} onClick={() => setD((o) => ({ ...o, [k]: v === x ? "" : x }))}>{x}</button>)}</div>;
  return (
    <div className="q-approve">
      <Card title={`Orçamento nº ${q.number} → pedido`} desc="Confira os itens e complete o que falta. O pedido entra em Pedidos como “Novo” e segue o fluxo normal até o recibo."
        aside={<button className="ad-btn ghost sm" onClick={onClose}>Fechar</button>}>
        <div className="q-approve-items">
          {m.items.map((it, i) => it.fee ? <p key={i} className="q-urgent-line">{it.product}: <strong>{brl(it.value)}</strong></p> : (
            <div key={i} className="ad-order-item">
              <strong>Item {i + 1}: {it.product}</strong>
              <span>Quantidade: {it.qty} unidade{Number(it.qty) === 1 ? "" : "s"}</span>
              {it.size && <span>Tamanho: {it.size}</span>}
              {it.paper && <span>Papel: {it.paper}</span>}
              {(it.specs || []).map((x, j) => <span key={j}>{x}</span>)}
              <span>Valor: {brl(it.value)}</span>
            </div>
          ))}
          <p className="q-price">Total do pedido <strong>{brl(total)}</strong></p>
        </div>
        <div className="ad-grid2">
          <Field label="Cliente"><input value={d.customer} onChange={(e) => setD({ ...d, customer: e.target.value })} /></Field>
          <Field label="WhatsApp"><input inputMode="tel" value={d.phone} onChange={(e) => setD({ ...d, phone: e.target.value })} onBlur={(e) => setD({ ...d, phone: formatPhone(e.target.value) })} /></Field>
          <Field label="Data desejada / do evento"><input type="date" value={d.wanted_date} onChange={(e) => setD({ ...d, wanted_date: e.target.value })} /></Field>
        </div>
        {modes.length > 0 && <Field label="Como vai receber?"><Pills list={modes} v={d.delivery} k="delivery" /></Field>}
        {pay.methods.length > 0 && <Field label="Forma de pagamento"><Pills list={pay.methods} v={d.payment} k="payment" /></Field>}
        {pay.conditions.length > 0 && <Field label="Condição de pagamento"><Pills list={pay.conditions} v={d.condition} k="condition" /></Field>}
        <Field label="Informação adicional (opcional)"><textarea rows={2} value={d.info} onChange={(e) => setD({ ...d, info: e.target.value })} /></Field>
        <div className="ad-row"><button className="ad-btn" onClick={create} disabled={busy}>{busy ? "Criando…" : "Criar pedido"}</button><button className="ad-btn ghost" onClick={onClose}>Cancelar</button></div>
      </Card>
    </div>
  );
}

function printDesc(p) {
  const size = p.round ? `${fmt(p.w, 1)} cm de diâmetro` : `${fmt(p.w, 1)} × ${fmt(p.h, 1)} cm`;
  return `${p.name || "Impressão"} ${p.round ? "redondo " : ""}${size}${p.paper?.name ? ` — ${p.paper.name}` : ""}`;
}

// formulário de uma peça impressa (usado nos dois modos)
function PieceForm({ p, R, k, on, papers, cfg, setPiece, remove, onShow, showPrice, qtyLabel }) {
  const round = p.shape === "red";
  return (
    <div className={`q-print ${on ? "on" : ""}`} onFocus={onShow} onClick={onShow}>
      <span className="q-print-lbl">Nome do item</span>
      <div className="q-print-head">
        <input className="q-print-name" value={p.name} onChange={(e) => setPiece(k, { name: e.target.value })} aria-label="Nome do item" />
        <button className="ad-btn ghost sm danger" onClick={(e) => { e.stopPropagation(); remove(k); }} aria-label="Remover">✕</button>
      </div>
      <div className="ad-seg q-shape">
        <button className={!round ? "on" : ""} onClick={() => setPiece(k, { shape: "ret" })}>Quadrado ou retangular</button>
        <button className={round ? "on" : ""} onClick={() => setPiece(k, { shape: "red" })}>Redondo</button>
      </div>
      <div className="q-print-grid">
        {round ? <Field label="Diâmetro (cm)"><input inputMode="decimal" value={p.w} onChange={(e) => setPiece(k, { w: e.target.value })} /></Field> : <>
          <Field label="Largura (cm)"><input inputMode="decimal" value={p.w} onChange={(e) => setPiece(k, { w: e.target.value })} /></Field>
          <Field label="Altura (cm)"><input inputMode="decimal" value={p.h} onChange={(e) => setPiece(k, { h: e.target.value })} /></Field>
        </>}
        <Field label={qtyLabel}><input inputMode="numeric" value={p.qty} onChange={(e) => setPiece(k, { qty: e.target.value })} /></Field>
      </div>
      <Field label="Papel" hint={p.paper === OTHER ? `Custo calculado como “${papers[0]?.name}”. Para cadastrar de vez, use “Papéis por folha”.` : ""}>
        <select value={R.paper?.id || ""} onChange={(e) => setPiece(k, { paper: e.target.value })} className={R.paper ? "" : "q-need"}>
          <option value="" disabled>Escolha o papel</option>
          {papers.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
          <option value={OTHER}>Outro…</option>
        </select>
      </Field>
      {p.paper === OTHER && <Field label="Qual papel?"><input value={p.paperName || ""} onChange={(e) => setPiece(k, { paperName: e.target.value })} /></Field>}
      {R.L && R.L.per && R.qty > 0 && !R.paper && <p className="ad-alert q-small">Escolha o papel para calcular.</p>}
      {R.L && (R.L.per ? <p className="q-print-res">{R.L.per} por folha{R.sheets ? <> · <strong>{R.sheets} folha{R.sheets > 1 ? "s" : ""}</strong>{showPrice ? <> × {brl(R.each)} = <strong>{brl(R.price)}</strong></> : <> · custo {brl(R.mat)}</>}</> : ""}</p>
        : <p className="ad-alert">Não cabe na área de corte ({fmt(usableArea(cfg.sheet).w / 10, 1)} × {fmt(usableArea(cfg.sheet).h / 10, 1)} cm).</p>)}
    </div>
  );
}

// itens avulsos (nome + custo por unidade)
function Avulsos({ list, setList, ph }) {
  return (
    <div className="q-extras">
      {list.length > 0 && <div className="q-item fixed q-item-head"><span>Item</span><span>R$ por unidade</span><span /></div>}
      {list.map((e, k) => (
        <div key={k} className="q-item fixed">
          <input value={e.name} onChange={(ev) => setList(list.map((x, j) => (j === k ? { ...x, name: ev.target.value } : x)))} placeholder={ph} aria-label="Item" />
          <input inputMode="decimal" value={e.cost} onChange={(ev) => setList(list.map((x, j) => (j === k ? { ...x, cost: ev.target.value } : x)))} aria-label="Custo por unidade" />
          <button className="ad-btn ghost sm danger" onClick={() => setList(list.filter((_, j) => j !== k))} aria-label="Remover">✕</button>
        </div>
      ))}
      <button className="ad-link" onClick={() => setList([...list, { name: "", cost: "" }])}>+ Item avulso (fora da lista)</button>
    </div>
  );
}

function Papelaria({ db, setToast, storeName }) {
  const { cfg, insumos } = db;
  const papers = db.papers.filter((p) => p.active);
  const [f, setF] = useState(() => clone(EMPTY));
  const [show, setShow] = useState(0); // peça desenhada no resultado
  const set = (o) => setF((x) => ({ ...x, ...o }));
  const folha = f.mode === "folha";
  const listKey = folha ? "sheetItems" : "prints";
  const setPiece = (k, o) => setF((x) => ({ ...x, [listKey]: x[listKey].map((p, j) => (j === k ? { ...p, ...o } : p)) }));
  const removePiece = (k) => { set({ [listKey]: f[listKey].filter((_, j) => j !== k) }); setShow(0); };
  const Q = calcQuote(f, db);
  const P = Q.prints[Math.min(show, Q.prints.length - 1)];
  const bad = Q.prints.some((p) => p.w && (!p.L || !p.L.per));
  const ok = Q.total > 0 && !bad && (folha ? Q.sheets > 0 : Q.units > 0);
  const [quotes, setQuotes] = useState(null);
  const loadQuotes = () => supabase.from("orc_quotes").select("*").order("created_at", { ascending: false }).limit(50).then(({ data }) => setQuotes(data || []));
  useEffect(() => { loadQuotes(); }, []);

  const title = f.title.trim() || (folha ? Q.items.filter((p) => p.sheets).map((p) => p.name || "Item").join(" + ") || "Papelaria por folha" : "Produto personalizado");
  // itens do orçamento (mensagem ao cliente e pedido): produto, tamanho, quantidade, papel e valor
  const msgItems = quoteItems(Q, title);
  const sendQuote = (q) => sendWa(q.phone, quoteMsg(q, storeName, cfg.quoteMsg));
  const current = { customer: f.customer, phone: f.phone, items: msgItems, details: f.details, total: Q.total };
  const [approving, setApproving] = useState(null); // orçamento salvo virando pedido
  const [siteInit, setSiteInit] = useState(null);   // pedido pelo site reaberto
  const site = f.mode === "site";

  async function save() {
    if (!ok) return;
    const desc = folha ? title : `${Q.units} × ${title}`;
    const row = { kind: folha ? "folha" : "livre", customer: f.customer.trim(), phone: f.phone.trim(), total: Q.total, sheets: Q.sheets,
      data: { desc, title, units: Q.units, details: f.details, items: msgItems, cost: round2(Q.cost), profit: round2(Q.profit),
        prints: Q.prints.filter((p) => p.sheets).map((p) => ({ desc: printDesc(p), per_sheet: p.L.per, sheets: p.sheets })), form: f } };
    const { error } = await supabase.from("orc_quotes").insert(row);
    if (error) return setToast("Erro ao salvar: " + error.message);
    setToast("Orçamento salvo"); loadQuotes();
  }
  async function del(q) {
    if (!confirm(`Excluir o orçamento nº ${q.number}?`)) return;
    await supabase.from("orc_quotes").delete().eq("id", q.id); loadQuotes();
  }
  function open(q) {
    if (q.data?.siteForm) { set({ mode: "site" }); setSiteInit({ ...q.data.siteForm }); window.scrollTo({ top: 0, behavior: "smooth" }); return setToast(`Pedido nº ${q.number} aberto — altere e salve como novo`); }
    const o = q.data?.form;
    if (!o) return setToast("Esse orçamento é antigo e não pode ser reaberto.");
    setF(normForm(o)); setShow(0); window.scrollTo({ top: 0, behavior: "smooth" });
    setToast(`Orçamento nº ${q.number} aberto — altere e salve como novo`);
  }

  if (!papers.length) return <p className="ad-alert">Cadastre ao menos um papel em “Papéis por folha”.</p>;
  return (
    <>
      <div className="q-modes" role="tablist">
        <button role="tab" aria-selected={folha} className={folha ? "on" : ""} onClick={() => { set({ mode: "folha", final: "" }); setShow(0); }}><strong>Por folha</strong><span>cartão, tag, adesivo</span></button>
        <button role="tab" aria-selected={f.mode === "produto"} className={f.mode === "produto" ? "on" : ""} onClick={() => { set({ mode: "produto", final: "" }); setShow(0); }}><strong>Produto completo</strong><span>agenda, caixa, kit…</span></button>
        <button role="tab" aria-selected={site} className={site ? "on" : ""} onClick={() => set({ mode: "site" })}><strong>Pedido pelo site</strong><span>com os produtos do site</span></button>
      </div>
      {site ? <SiteOrder setToast={setToast} storeName={storeName} msgTpl={cfg.quoteMsg} quoteMsg={quoteMsg} init={siteInit} onSaved={loadQuotes} /> : (
      <div className="q-calc">
        <div className="q-col">
          <Card title={folha ? "Pedido" : "Produto"} desc={folha ? "Cartão, tag e adesivo: o preço sai da tabela de faixas (Custos e regras), igual ao site." : "Qualquer produto feito do zero, mesmo que não esteja no site."}>
            {folha ? <Field label="Nome do orçamento (opcional)"><input value={f.title} onChange={(e) => set({ title: e.target.value })} /></Field> : (
              <div className="ad-grid2">
                <Field label="Produto"><input value={f.title} onChange={(e) => set({ title: e.target.value })} /></Field>
                <Field label="Quantidade de produtos"><input inputMode="numeric" value={f.units} onChange={(e) => set({ units: e.target.value })} /></Field>
              </div>
            )}
            <div className="ad-grid2">
              <Field label="Cliente (opcional)"><input value={f.customer} onChange={(e) => set({ customer: e.target.value })} /></Field>
              <Field label="WhatsApp (opcional)"><input inputMode="tel" value={f.phone} onChange={(e) => set({ phone: e.target.value })} onBlur={(e) => set({ phone: formatPhone(e.target.value) })} /></Field>
            </div>
            <Field label="Detalhes para o cliente (opcional)"><input value={f.details} onChange={(e) => set({ details: e.target.value })} /></Field>
            <div className={`q-urgent${f.urgent ? " on" : ""}`}>
              <label className="q-urgent-check"><input type="checkbox" checked={!!f.urgent} onChange={(e) => set({ urgent: e.target.checked })} /> <span><b>Pedido emergencial</b> — o cliente quer para o mesmo dia</span></label>
              {f.urgent && <Field label="Taxa emergencial (R$)" hint={`Padrão em Custos e regras: ${brl(num(cfg.urgentFee ?? 10))}. Pode mudar só para este orçamento.`}>
                <input inputMode="decimal" value={f.urgentFee !== "" && f.urgentFee != null ? f.urgentFee : String(num(cfg.urgentFee ?? 10)).replace(".", ",")} onChange={(e) => set({ urgentFee: e.target.value })} />
              </Field>}
            </div>
          </Card>

          {folha ? (
            <Card title="Itens" desc="Cada item com o seu tamanho, quantidade e papel. Cada um entra na sua faixa da tabela.">
              {f.sheetItems.map((p, k) => <PieceForm key={k} p={p} R={Q.items[k]} k={k} on={show === k} papers={papers} cfg={cfg} setPiece={setPiece} remove={removePiece} onShow={() => setShow(k)} showPrice qtyLabel="Quantidade" />)}
              <button className="ad-link" onClick={() => { set({ sheetItems: [...f.sheetItems, { ...PIECE }] }); setShow(f.sheetItems.length); }}>+ Adicionar item</button>
            </Card>
          ) : (
            <>
              <Card title="1. Partes impressas" desc="Quantidade = total de peças a imprimir. Entram pelo custo interno de papel e tinta (não pelo preço da folha) + tempo de impressão e corte, com lucro.">
                {f.prints.map((p, k) => <PieceForm key={k} p={p} R={Q.prints[k]} k={k} on={show === k} papers={papers} cfg={cfg} setPiece={setPiece} remove={removePiece} onShow={() => setShow(k)} qtyLabel="Quantidade de peças" />)}
                <button className="ad-link" onClick={() => { set({ prints: [...f.prints, { ...PIECE }] }); setShow(f.prints.length); }}>+ Adicionar parte impressa</button>
              </Card>
              <Card title="2. Insumos de produção (por produto)" desc="O que você usa para fazer cada produto: laminação, espiral, elástico, palito… Com lucro.">
                <ItemsEditor items={f.items} setItems={(items) => set({ items })} insumos={insumos} cats={PROD_CATS} label="Insumos por produto" />
                <Avulsos list={f.extras} setList={(extras) => set({ extras })} ph="Ex.: fita especial" />
              </Card>
              <Card title="3. Itens prontos (por produto)" desc="Bala, bombom, pirulito… Somam pelo custo, sem lucro.">
                <ItemsEditor items={f.ready} setItems={(ready) => set({ ready })} insumos={insumos} cats={READY_CATS} label="Itens prontos por produto" />
                <Avulsos list={f.readyExtras} setList={(readyExtras) => set({ readyExtras })} ph="Ex.: bombom" />
              </Card>
              <Card title="4. Tempo e lucro">
                <div className="ad-grid2">
                  <Field label="Montagem por produto (min)" hint="Cortar, dobrar, colar, embalar…"><input inputMode="decimal" value={f.minutes} onChange={(e) => set({ minutes: e.target.value })} /></Field>
                  <Field label="Margem de lucro (%)" hint={`Vazio = padrão (${pct(cfg.margin)})`}><input inputMode="decimal" value={f.margin} onChange={(e) => set({ margin: e.target.value })} /></Field>
                </div>
              </Card>
            </>
          )}
        </div>

        <div className="q-sticky"><Card title="Resultado">
          <div className="q-result">
            <div>
              <SheetSvg sheet={cfg.sheet} L={P?.L?.per ? P.L : null} />
              {P?.L?.per ? <p className="ad-muted q-small q-center">{P.name || "Peça"}: {P.L.per} por folha{P.L.rotated ? " (deitada)" : ""}{P.L.alt.per !== P.L.per ? ` · na outra posição ${P.L.alt.per}` : ""}</p> : null}
            </div>
            <div className="q-nums">
              {Q.total <= 0 ? <p className="ad-muted">{folha ? "Preencha tamanho, quantidade e papel de um item." : "Informe a quantidade de produtos e adicione o que vai nele."}</p> : <>
                {Q.sheets > 0 && <p className="q-big"><strong>{Q.sheets}</strong> folha{Q.sheets > 1 ? "s" : ""} no total</p>}
                <p className="q-price">Valor para o cliente <strong>{brl(Q.total)}</strong></p>
                {Q.urgent > 0 && <p className="ad-muted q-urgent-line">Inclui taxa emergencial de {brl(Q.urgent)} ({brl(Q.base)} + {brl(Q.urgent)})</p>}
                {!folha && Q.units > 1 && <p className="ad-muted">{brl(Q.each)} cada ({Q.units} produtos)</p>}
                {folha ? <>
                  <dl className="q-dl">
                    {Q.items.filter((p) => p.sheets).map((p, k) => <div key={k}><dt>{p.name || "Item"} ({p.qty} un): {p.sheets} folha{p.sheets > 1 ? "s" : ""} × {brl(p.each)}</dt><dd>{brl(p.price)}</dd></div>)}
                  </dl>
                  {Q.tiers.length > 0 ? (
                    <div className="q-tiers">
                      <p className="q-sub">Tabela de faixas</p>
                      {Q.tiers.map((t, i) => {
                        const who = Q.items.map((p, k) => (p.sheets && p.tier === i ? p.name || `item ${k + 1}` : null)).filter(Boolean);
                        return <div key={i} className={`q-tier${who.length ? " on" : ""}`}><span>{tierLabel(Q.tiers, i)}{who.length ? ` · ${who.join(", ")}` : ""}</span><span>{brl(t.price)}</span></div>;
                      })}
                    </div>
                  ) : <p className="ad-alert">Sem tabela de faixas: usando o preço de cada papel. Preencha a tabela em Custos e regras.</p>}
                </> : (
                  <dl className="q-dl">
                    <div><dt>Produção + tempo, com lucro ({pct(Q.margin)})</dt><dd>{brl(Q.prodPrice)}</dd></div>
                    {Q.ready > 0 && <div><dt>Itens prontos, pelo custo</dt><dd>{brl(Q.ready)}</dd></div>}
                  </dl>
                )}
                <Field label="Ajustar preço final (opcional)" hint={num(f.final) > 0 ? `Calculado: ${brl(Q.auto)}` : "Para arredondar ou dar desconto"}><input inputMode="decimal" value={f.final} onChange={(e) => set({ final: e.target.value })} /></Field>
                <dl className="q-dl">
                  <div><dt>Papel e tinta</dt><dd>{brl(folha ? Q.mat : Q.printMat)}</dd></div>
                  {!folha && Q.ins > 0 && <div><dt>Insumos de produção</dt><dd>{brl(Q.ins)}</dd></div>}
                  {!folha && Q.extra > 0 && <div><dt>Insumos avulsos</dt><dd>{brl(Q.extra)}</dd></div>}
                  {!folha && Q.ready > 0 && <div><dt>Itens prontos</dt><dd>{brl(Q.ready)}</dd></div>}
                  <div><dt>Mão de obra ({fmt(Q.minutes, 0)} min)</dt><dd>{brl(Q.labor)}</dd></div>
                  <div><dt>Contas fixas</dt><dd>{brl(Q.fixed)}</dd></div>
                  <div className="tot"><dt>Custo real</dt><dd>{brl(Q.cost)}</dd></div>
                  <div className={`tot ${Q.profit < 0 ? "neg" : ""}`}><dt>Lucro</dt><dd>{brl(Q.profit)} ({pct(Q.profitPct)})</dd></div>
                </dl>
                <p className="ad-muted q-small">O cliente vê só o preço. Folhas, custo e lucro ficam só para você.</p>
                <div className="ad-row">
                  <button className="ad-btn" onClick={save} disabled={!ok}>Salvar orçamento</button>
                  <button className="ad-btn ghost" onClick={() => sendQuote(current)}>Enviar pelo WhatsApp</button>
                  <button className="ad-btn ghost" onClick={() => { setF({ ...clone(EMPTY), mode: f.mode }); setShow(0); }}>Limpar</button>
                </div>
              </>}
            </div>
          </div>
        </Card></div>
      </div>
      )}

      {approving && <ApproveQuote q={approving} db={db} storeName={storeName} onClose={() => setApproving(null)} setToast={setToast} onDone={() => { setApproving(null); loadQuotes(); }} />}
      <Card title="Orçamentos salvos" desc="Quando o cliente aprovar, toque em “Aprovado pelo cliente”: o orçamento vira um pedido na aba Pedidos.">
        {quotes === null ? <p className="ad-muted">Carregando…</p> : !quotes.length ? <p className="ad-muted">Nenhum orçamento salvo ainda.</p> : (
          <ul className="ad-plist ad-gallist">
            {quotes.map((q) => (
              <li key={q.id}>
                <div className="ad-pinfo">
                  <strong>Nº {q.number} · {brl(q.total)}{q.customer ? ` · ${q.customer}` : ""}</strong>
                  <span className="ad-muted">{q.kind === "folha" ? "Por folha · " : ""}{q.data?.desc}{q.sheets ? ` · ${q.sheets} folha(s)` : ""} · {new Date(q.created_at).toLocaleDateString("pt-BR")}</span>
                </div>
                <div className="ad-pactions">
                  {(q.data?.form || q.data?.siteForm) && <button className="ad-btn ghost sm" onClick={() => open(q)}>Abrir</button>}
                  {q.data?.order_number ? <span className="ad-tag ok">✓ Virou o pedido {orderCode(q.data.order_number)}</span>
                    : <button className="ad-btn sm" onClick={() => { setApproving(q); setTimeout(() => document.querySelector(".q-approve")?.scrollIntoView({ behavior: "smooth", block: "start" }), 50); }}>Aprovado pelo cliente</button>}
                  <button className="ad-btn ghost sm" onClick={() => sendQuote(savedMsg(q, db))}>WhatsApp</button>
                  <button className="ad-btn ghost sm danger" onClick={() => del(q)}>Excluir</button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </>
  );
}

/* ---------- itens (insumo + quantidade), usado em receitas e papéis ---------- */
/* escolha do insumo com campo de pesquisa (a lista pode ser longa) */
function InsumoPicker({ value, insumos, cats, onPick, autoOpen }) {
  const [open, setOpen] = useState(!!autoOpen);
  const [t, setT] = useState("");
  const [hi, setHi] = useState(0);
  const box = useRef(null);
  useEffect(() => {
    if (!open) return;
    const close = (e) => { if (box.current && !box.current.contains(e.target)) setOpen(false); };
    document.addEventListener("mousedown", close); document.addEventListener("touchstart", close);
    return () => { document.removeEventListener("mousedown", close); document.removeEventListener("touchstart", close); };
  }, [open]);
  const words = norm(t).split(/\s+/).filter(Boolean);
  const groups = cats.map(([cat, lab]) => [lab, insumos.filter((i) => i.category === cat && words.every((w) => norm(i.name).includes(w)))]).filter(([, l]) => l.length);
  const flat = groups.flatMap(([, l]) => l);
  const pick = (i) => { onPick(i.id); setOpen(false); setT(""); };
  const key = (e) => {
    if (e.key === "ArrowDown") { e.preventDefault(); setHi((h) => Math.min(h + 1, flat.length - 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setHi((h) => Math.max(h - 1, 0)); }
    else if (e.key === "Enter") { e.preventDefault(); if (flat[hi]) pick(flat[hi]); }
    else if (e.key === "Escape") setOpen(false);
  };
  let n = -1;
  return (
    <div className="q-pick" ref={box}>
      <button type="button" className={`q-pick-btn${value ? "" : " empty"}`} onClick={() => { setOpen(!open); setHi(0); }}>{value ? value.name : "Escolha o insumo…"}</button>
      {open && (
        <div className="q-pick-pop">
          <input autoFocus type="search" placeholder="Pesquisar insumo… (ex.: caneca)" value={t} onChange={(e) => { setT(e.target.value); setHi(0); }} onKeyDown={key} aria-label="Pesquisar insumo" />
          <div className="q-pick-list" role="listbox">
            {groups.length === 0 ? <p className="q-pick-none">Nenhum insumo encontrado. Cadastre em Insumos.</p> : groups.map(([lab, l]) => (
              <div key={lab}><div className="q-pick-cat">{lab}</div>
                {l.map((i) => { n++; const me = n; return (
                  <button type="button" key={i.id} role="option" aria-selected={value?.id === i.id} className={`q-pick-opt${me === hi ? " hi" : ""}${value?.id === i.id ? " on" : ""}`} onMouseEnter={() => setHi(me)} onClick={() => pick(i)}>{i.name}</button>
                ); })}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function ItemsEditor({ items, setItems, insumos, cats = CATS, label = "Materiais" }) {
  const by = Object.fromEntries(insumos.map((i) => [i.id, i]));
  const c = itemsCost(items, insumos);
  return (
    <div className="q-items">
      {items.map((it, k) => {
        const ins = by[it.insumo_id];
        return (
          <div key={k} className="q-item">
            <InsumoPicker value={ins} insumos={insumos} cats={cats} autoOpen={!ins && k === items.length - 1}
              onPick={(id) => setItems(items.map((x, j) => (j === k ? { ...x, insumo_id: id } : x)))} />
            <input inputMode="decimal" value={it.qty} onChange={(e) => setItems(items.map((x, j) => (j === k ? { ...x, qty: e.target.value } : x)))} aria-label="Quantidade" />
            <span className="q-item-cost">{ins ? `× ${brl(unitCost(ins))} = ${brl(c.lines[k].total)}` : ""}</span>
            <button className="ad-btn ghost sm danger" onClick={() => setItems(items.filter((_, j) => j !== k))} aria-label="Remover">✕</button>
          </div>
        );
      })}
      <button className="ad-link" onClick={() => setItems([...items, { insumo_id: "", qty: 1 }])}>+ Adicionar insumo</button>
      <p className="q-items-tot">{label}: <strong>{brl(c.total)}</strong></p>
    </div>
  );
}
const cleanItems = (items) => items.filter((i) => i.insumo_id && num(i.qty) > 0).map((i) => ({ insumo_id: i.insumo_id, qty: num(i.qty) }));

/* ---------- encadernação ---------- */
function Encadernacao({ db, setDb, setToast, area, A }) {
  const { cfg, insumos, recipes } = db;
  const [open, setOpen] = useState(null);
  if (open) return <RecipeEditor r={open} db={db} area={area} onClose={(saved) => { setOpen(null); if (saved) setDb((d) => ({ ...d, recipes: saved === "del" ? d.recipes.filter((x) => x.id !== open.id) : open.id ? d.recipes.map((x) => (x.id === saved.id ? saved : x)) : [...d.recipes, saved] })); }} setToast={setToast} />;
  return (
    <Card title={A.title} desc={`Custo completo = materiais + horas × (mão de obra ${brl(rates(cfg).hour)}/h + contas fixas ${brl(rates(cfg).fixedHour)}/h). Preço sugerido com margem de ${pct(cfg.margin)} do preço.`}
      aside={<button className="ad-btn" onClick={() => setOpen({ name: "", sale_price: 0, hours: 1, items: [], margin: null, area })}>+ Novo produto</button>}>
      {!recipes.length && <p className="ad-muted">Nenhum produto ainda. Toque em “+ Novo produto”, informe o preço de venda e as horas, e monte a receita com os insumos (ex.: {A.ex}).</p>}
      <div className="q-table">
        <div className="q-tr q-th"><span>Produto</span><span>Custo completo</span><span>Vende por</span><span>Lucro</span><span>Sugerido</span></div>
        {recipes.map((r) => {
          const c = recipeCost(r, insumos, cfg);
          const tone = c.profit < 0 ? "neg" : c.profitPct < 15 ? "low" : "ok";
          return (
            <button key={r.id} className={`q-tr ${tone}`} onClick={() => setOpen(r)}>
              <span><strong>{r.name}</strong>{c.missing > 0 && <em className="q-warn"> · {c.missing} insumo(s) apagado(s)</em>}</span>
              <span data-l="Custo">{brl(c.total)}</span>
              <span data-l="Vende por">{brl(c.sale)}</span>
              <span data-l="Lucro" className="q-profit">{brl(c.profit)} <small>({pct(c.profitPct)})</small></span>
              <span data-l="Sugerido">{brl(c.suggested)}</span>
            </button>
          );
        })}
      </div>
      <p className="ad-muted q-small">Verde: lucro de 15% ou mais do preço · Amarelo: abaixo de 15% · Vermelho: vendido abaixo do custo. Toque no produto para ver e editar a receita.</p>
    </Card>
  );
}

function RecipeEditor({ r, db, onClose, setToast, area = "encadernacao" }) {
  const { cfg, insumos } = db;
  const [f, setF] = useState({ ...r, items: (r.items || []).map((i) => ({ ...i })), margin: r.margin ?? "" });
  const set = (o) => setF((x) => ({ ...x, ...o }));
  const c = recipeCost({ ...f, items: cleanItems(f.items), margin: f.margin === "" ? null : f.margin }, insumos, cfg);
  async function save() {
    if (!f.name.trim()) return setToast("Dê um nome ao produto.");
    const row = { name: f.name.trim(), sale_price: num(f.sale_price), hours: num(f.hours), margin: f.margin === "" ? null : num(f.margin), items: cleanItems(f.items), notes: f.notes || "", area, updated_at: new Date().toISOString() };
    const q = r.id ? supabase.from("orc_recipes").update(row).eq("id", r.id) : supabase.from("orc_recipes").insert({ ...row, position: 999 });
    const { data, error } = await q.select().single();
    if (error) return setToast("Erro ao salvar: " + error.message);
    setToast("Produto salvo"); onClose(data);
  }
  async function del() {
    if (!confirm(`Excluir “${r.name}” dos orçamentos?`)) return;
    await supabase.from("orc_recipes").delete().eq("id", r.id); setToast("Produto excluído"); onClose("del");
  }
  return (
    <>
      <div className="ad-titlebar"><button className="ad-btn ghost" onClick={() => onClose(null)}>‹ Voltar</button></div>
      <div className="q-calc">
        <Card title={r.id ? "Editar produto" : "Novo produto"}>
          <Field label="Nome"><input value={f.name} onChange={(e) => set({ name: e.target.value })} /></Field>
          <div className="ad-grid2">
            <Field label="Preço de venda (R$)"><input inputMode="decimal" value={f.sale_price} onChange={(e) => set({ sale_price: e.target.value })} /></Field>
            <Field label="Tempo de produção (horas)" hint="Ex.: 1,5 = uma hora e meia"><input inputMode="decimal" value={f.hours} onChange={(e) => set({ hours: e.target.value })} /></Field>
            <Field label="Margem desejada (% do preço)" hint={`Vazio = padrão (${pct(cfg.margin)})`}><input inputMode="decimal" value={f.margin} onChange={(e) => set({ margin: e.target.value })} placeholder={String(cfg.margin)} /></Field>
          </div>
          <h3 className="q-h3">Materiais por unidade</h3>
          <ItemsEditor items={f.items} setItems={(items) => set({ items })} insumos={insumos} />
        </Card>
        <Card title="Custo e lucro">
          <dl className="q-dl">
            <div><dt>Materiais</dt><dd>{brl(c.materials)}</dd></div>
            <div><dt>Mão de obra ({fmt(f.hours)} h × {brl(rates(cfg).hour)})</dt><dd>{brl(c.labor)}</dd></div>
            <div><dt>Contas fixas ({fmt(f.hours)} h × {brl(rates(cfg).fixedHour)})</dt><dd>{brl(c.fixed)}</dd></div>
            <div className="tot"><dt>Custo completo</dt><dd>{brl(c.total)}</dd></div>
            <div><dt>Vende por</dt><dd>{brl(c.sale)}</dd></div>
            <div className={`tot ${c.profit < 0 ? "neg" : ""}`}><dt>Lucro</dt><dd>{brl(c.profit)} ({pct(c.profitPct)})</dd></div>
            <div className="tot"><dt>Preço sugerido (margem {pct(c.margin)})</dt><dd>{brl(c.suggested)}</dd></div>
          </dl>
          <div className="ad-row">
            <button className="ad-btn" onClick={save}>Salvar</button>
            {r.id && <button className="ad-btn ghost danger" onClick={del}>Excluir</button>}
          </div>
        </Card>
      </div>
    </>
  );
}

/* ---------- insumos ---------- */
function Insumos({ db, setDb, setToast }) {
  const { insumos, recipes, papers } = db;
  const [q, setQ] = useState("");
  const [edit, setEdit] = useState(null);
  const used = useMemo(() => {
    const m = {};
    [...recipes, ...papers].forEach((r) => (r.items || []).forEach((i) => { m[i.insumo_id] = (m[i.insumo_id] || 0) + 1; }));
    return m;
  }, [recipes, papers]);
  const old = insumos.filter((i) => days(i.updated_at) > 365).length;
  async function save(f) {
    if (!f.name.trim()) return setToast("Dê um nome ao insumo.");
    if (!(num(f.pack_qty) > 0)) return setToast("A quantidade do pacote precisa ser maior que zero.");
    const row = { name: f.name.trim(), category: f.category, pack_price: num(f.pack_price), pack_qty: num(f.pack_qty), unit: f.unit || "un", link: (f.link || "").trim(), notes: f.notes || "", loss: String(f.loss ?? "").trim() === "" ? null : num(f.loss), updated_at: new Date().toISOString() };
    const qq = f.id ? supabase.from("orc_insumos").update(row).eq("id", f.id) : supabase.from("orc_insumos").insert({ ...row, position: 500 });
    const { data, error } = await qq.select().single();
    if (error) return setToast("Erro ao salvar: " + error.message);
    setDb((d) => ({ ...d, insumos: f.id ? d.insumos.map((x) => (x.id === data.id ? data : x)) : [...d.insumos, data] }));
    setEdit(null); setToast("Insumo salvo");
  }
  async function del(i) {
    if (used[i.id]) return setToast(`“${i.name}” é usado em ${used[i.id]} produto(s)/papel(is). Tire de lá antes de excluir.`);
    if (!confirm(`Excluir “${i.name}”?`)) return;
    await supabase.from("orc_insumos").delete().eq("id", i.id);
    setDb((d) => ({ ...d, insumos: d.insumos.filter((x) => x.id !== i.id) })); setEdit(null);
  }
  const t = norm(q);
  return (
    <Card title="Insumos" desc={`Preço do pacote ÷ quantidade + perda = custo unitário. Materiais usam ${fmt(db.cfg.loss, 0)}% de perda, a não ser que o insumo tenha a sua (ajuste em Custos e regras). Mudou um preço? Tudo que usa o insumo se recalcula.`}
      aside={<button className="ad-btn" onClick={() => setEdit({ name: "", category: "material", pack_price: "", pack_qty: "", unit: "un", link: "", notes: "" })}>+ Novo insumo</button>}>
      {old > 0 && <p className="ad-alert">{old} insumo(s) sem atualização de preço há mais de 1 ano (marcados com ⚠).</p>}
      <input className="ad-input" placeholder="Buscar insumo" value={q} onChange={(e) => setQ(e.target.value)} />
      {edit && <InsumoForm f={edit} defLoss={edit.category === "material" ? num(db.cfg.loss) : 0} onSave={save} onCancel={() => setEdit(null)} onDel={edit.id ? () => del(edit) : null} />}
      {CATS.map(([cat, lab]) => {
        const list = insumos.filter((i) => i.category === cat && (!t || norm(i.name).includes(t)));
        if (!list.length) return null;
        return (
          <div key={cat} className="q-icat">
            <h3 className="q-h3">{lab} <small>({list.length})</small></h3>
            <div className="q-table ins">
              <div className="q-tr q-th"><span>Insumo</span><span>Pacote</span><span>Custo unitário (com perda)</span><span>Atualizado</span></div>
              {list.map((i) => (
                <button key={i.id} className="q-tr" onClick={() => setEdit({ ...i })}>
                  <span><strong>{i.name}</strong>{i.notes && <em className="q-note"> · {i.notes}</em>}</span>
                  <span data-l="Pacote">{brl(i.pack_price)} / {fmt(i.pack_qty, 3)} {i.unit}</span>
                  <span data-l="Unitário"><strong>{unitCost(i) < 0.1 ? `R$ ${fmt(unitCost(i), 4)}` : brl(unitCost(i))}</strong>{lossOf(i) > 0 && <em className="q-note"> +{fmt(lossOf(i), 0)}% perda</em>}</span>
                  <span data-l="Atualizado">{days(i.updated_at) > 365 ? "⚠ " : ""}{new Date(i.updated_at).toLocaleDateString("pt-BR")}</span>
                </button>
              ))}
            </div>
          </div>
        );
      })}
    </Card>
  );
}
function InsumoForm({ f: init, defLoss, onSave, onCancel, onDel }) {
  const [f, setF] = useState({ ...init, pack_price: String(init.pack_price).replace(".", ","), pack_qty: String(init.pack_qty).replace(".", ","), loss: init.loss === null || init.loss === undefined ? "" : String(init.loss).replace(".", ",") });
  const set = (o) => setF((x) => ({ ...x, ...o }));
  const base = num(f.pack_qty) > 0 ? num(f.pack_price) / num(f.pack_qty) : 0;
  const lp = String(f.loss).trim() === "" ? (f.category === "material" ? defLoss : 0) : num(f.loss);
  const u = base * (1 + lp / 100);
  return (
    <div className="q-form">
      <Field label="Nome"><input value={f.name} onChange={(e) => set({ name: e.target.value })} autoFocus /></Field>
      <div className="ad-grid2">
        <Field label="Tipo"><select value={f.category} onChange={(e) => set({ category: e.target.value })}>{CATS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
        <Field label="Unidade" hint="folha, un, página, metro…"><input value={f.unit} onChange={(e) => set({ unit: e.target.value })} /></Field>
        <Field label="Preço do pacote (R$)"><input inputMode="decimal" value={f.pack_price} onChange={(e) => set({ pack_price: e.target.value })} /></Field>
        <Field label="Quantidade no pacote"><input inputMode="decimal" value={f.pack_qty} onChange={(e) => set({ pack_qty: e.target.value })} /></Field>
      </div>
      <Field label="Perda (%)" hint={f.category === "material" ? `Vazio = padrão dos materiais (${fmt(defLoss, 0)}%). Folhas que estragam, sobras de corte…` : "Vazio = sem perda"}><input inputMode="decimal" value={f.loss} onChange={(e) => set({ loss: e.target.value })} placeholder={f.category === "material" ? String(defLoss) : "0"} /></Field>
      <p className="q-unit">Custo unitário: {brl4(base)}{lp > 0 ? <> + {fmt(lp, 0)}% de perda = <strong>{brl4(u)}</strong></> : null} por {f.unit || "un"}</p>
      <Field label="Link de compra (Shopee, Mercado Livre…)"><input value={f.link} onChange={(e) => set({ link: e.target.value })} placeholder="https://" /></Field>
      <Field label="Observação"><input value={f.notes} onChange={(e) => set({ notes: e.target.value })} /></Field>
      {f.link && <p><a className="ad-link" href={f.link} target="_blank" rel="noopener noreferrer">Abrir o link de compra ↗</a></p>}
      <div className="ad-row">
        <button className="ad-btn" onClick={() => onSave(f)}>Salvar</button>
        <button className="ad-btn ghost" onClick={onCancel}>Cancelar</button>
        {onDel && <button className="ad-btn ghost danger" onClick={onDel}>Excluir</button>}
      </div>
    </div>
  );
}

const brl4 = (v) => (v < 0.1 ? `R$ ${fmt(v, 4)}` : brl(v));

/* ---------- papéis vendidos por folha ---------- */
function Papeis({ db, setDb, setToast }) {
  const { insumos, papers, cfg } = db;
  const [edit, setEdit] = useState(null);
  async function save(f) {
    if (!f.name.trim()) return setToast("Dê um nome ao papel.");
    const row = { name: f.name.trim(), price_sheet: num(f.price_sheet), minutes_sheet: num(f.minutes_sheet), active: f.active !== false, items: cleanItems(f.items), updated_at: new Date().toISOString() };
    const qq = f.id ? supabase.from("orc_papers").update(row).eq("id", f.id) : supabase.from("orc_papers").insert({ ...row, position: 99 });
    const { data, error } = await qq.select().single();
    if (error) return setToast("Erro ao salvar: " + error.message);
    setDb((d) => ({ ...d, papers: f.id ? d.papers.map((x) => (x.id === data.id ? data : x)) : [...d.papers, data] }));
    setEdit(null); setToast("Papel salvo");
  }
  async function del(p) {
    if (!confirm(`Excluir o papel “${p.name}”?`)) return;
    await supabase.from("orc_papers").delete().eq("id", p.id);
    setDb((d) => ({ ...d, papers: d.papers.filter((x) => x.id !== p.id) })); setEdit(null);
  }
  const { hour, fixedHour } = rates(cfg);
  return (
    <Card title="Papéis vendidos por folha" desc="Nome do papel, preço da folha que você definiu e o tempo de impressão + corte. Desmarque “Disponível para orçamento” para tirar um papel da lista sem excluir."
      aside={<button className="ad-btn" onClick={() => setEdit({ name: "", price_sheet: 14, minutes_sheet: 5, items: (papers[0]?.items || []).map((i) => ({ ...i })), active: true })}>+ Novo papel</button>}>
      {edit ? (
        <div className="q-form">
          <Field label="Nome"><input value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} /></Field>
          <div className="ad-grid2">
            <Field label="Preço da folha ao cliente (R$)"><input inputMode="decimal" value={edit.price_sheet} onChange={(e) => setEdit({ ...edit, price_sheet: e.target.value })} /></Field>
            <Field label="Minutos por folha" hint="Impressão + corte de uma folha"><input inputMode="decimal" value={edit.minutes_sheet} onChange={(e) => setEdit({ ...edit, minutes_sheet: e.target.value })} /></Field>
          </div>
          <label className="ad-check"><input type="checkbox" checked={edit.active !== false} onChange={(e) => setEdit({ ...edit, active: e.target.checked })} /> Disponível para orçamento</label>
          <div className="ad-row">
            <button className="ad-btn" onClick={() => save(edit)}>Salvar</button>
            <button className="ad-btn ghost" onClick={() => setEdit(null)}>Cancelar</button>
            {edit.id && <button className="ad-btn ghost danger" onClick={() => del(edit)}>Excluir</button>}
          </div>
        </div>
      ) : (
        <div className="q-table">
          <div className="q-tr q-th"><span>Papel</span><span>Preço da folha</span><span>Impressão + corte</span><span>Situação</span></div>
          {papers.map((p) => (
            <button key={p.id} className={`q-tr ${p.active ? "" : "off"}`} onClick={() => setEdit({ ...p, items: (p.items || []).map((i) => ({ ...i })) })}>
              <span><strong>{p.name}</strong></span>
              <span data-l="Preço">{brl(p.price_sheet)}</span>
              <span data-l="Tempo">{fmt(p.minutes_sheet)} min</span>
              <span data-l="Situação">{p.active ? "Disponível" : "Indisponível"}</span>
            </button>
          ))}
        </div>
      )}
    </Card>
  );
}

/* ---------- custos e regras ---------- */
function Regras({ db, setDb, setToast, storeName }) {
  const [c, setC] = useState(() => JSON.parse(JSON.stringify(db.cfg)));
  const set = (o) => setC((x) => ({ ...x, ...o }));
  const setS = (o) => setC((x) => ({ ...x, sheet: { ...x.sheet, ...o } }));
  const r = rates(c);
  const a = usableArea(c.sheet);
  async function save() {
    const data = { ...c, salary: num(c.salary), hours: num(c.hours), margin: num(c.margin), prepMinutes: num(c.prepMinutes), loss: num(c.loss), urgentFee: num(c.urgentFee ?? 10),
      sheetTiers: cleanTiers(c.sheetTiers),
      fixed: (c.fixed || []).filter(([n]) => String(n).trim()).map(([n, v]) => [String(n).trim(), num(v)]),
      sheet: Object.fromEntries(Object.entries(c.sheet).map(([k, v]) => [k, num(v)])) };
    const { error } = await supabase.from("orc_config").upsert({ id: 1, data, updated_at: new Date().toISOString() });
    if (error) return setToast("Erro ao salvar: " + error.message);
    // as faixas também vão para os produtos com tamanho personalizado (o “a partir de” do catálogo)
    const { data: prods } = await supabase.from("products").select("id,specs").not("specs->custom_size", "is", null);
    for (const p of prods || []) {
      if (!p.specs?.custom_size?.on) continue;
      await supabase.from("products").update({ specs: { ...p.specs, custom_size: { ...p.specs.custom_size, tiers: data.sheetTiers } } }).eq("id", p.id);
    }
    setDb((d) => ({ ...d, cfg: withConfig(data) })); setToast("Custos e regras salvos");
  }
  const L = layout(c.sheet, 50, 60);
  return (
    <>
      <Card title="Mão de obra">
        <div className="ad-grid2">
          <Field label="Salário mensal desejado (R$)"><input inputMode="decimal" value={c.salary} onChange={(e) => set({ salary: e.target.value })} /></Field>
          <Field label="Horas trabalhadas por mês"><input inputMode="decimal" value={c.hours} onChange={(e) => set({ hours: e.target.value })} /></Field>
        </div>
        <p className="q-unit">Valor da hora: <strong>{brl(r.hour)}</strong></p>
      </Card>
      <Card title="Contas fixas do mês" desc="Entram no custo de cada produto proporcionalmente ao tempo de produção.">
        {(c.fixed || []).map(([n, v], k) => (
          <div key={k} className="q-item fixed">
            <input value={n} onChange={(e) => set({ fixed: c.fixed.map((x, j) => (j === k ? [e.target.value, x[1]] : x)) })} aria-label="Conta" />
            <input inputMode="decimal" value={v} onChange={(e) => set({ fixed: c.fixed.map((x, j) => (j === k ? [x[0], e.target.value] : x)) })} aria-label="Valor" />
            <button className="ad-btn ghost sm danger" onClick={() => set({ fixed: c.fixed.filter((_, j) => j !== k) })} aria-label="Remover">✕</button>
          </div>
        ))}
        <button className="ad-link" onClick={() => set({ fixed: [...(c.fixed || []), ["", 0]] })}>+ Adicionar conta</button>
        <p className="q-unit">Total no mês: <strong>{brl(r.fixedMonth)}</strong> · por hora de produção: <strong>{brl(r.fixedHour)}</strong></p>
      </Card>
      <Card title="Margem e tempo">
        <div className="ad-grid2">
          <Field label="Margem de lucro desejada (% do preço)" hint="Usada no preço sugerido"><input inputMode="decimal" value={c.margin} onChange={(e) => set({ margin: e.target.value })} /></Field>
          <Field label="Preparo por orçamento de papelaria (min)" hint="Arte, montagem do arquivo no Silhouette…"><input inputMode="decimal" value={c.prepMinutes} onChange={(e) => set({ prepMinutes: e.target.value })} /></Field>
          <Field label="Taxa de pedido emergencial (R$)" hint="Somada quando o orçamento é marcado como emergencial (para o mesmo dia). Dá para mudar em cada orçamento."><input inputMode="decimal" value={c.urgentFee ?? 10} onChange={(e) => set({ urgentFee: e.target.value })} /></Field>
          <Field label="Perda padrão dos materiais (%)" hint="Folhas que estragam, sobras de corte. Cada insumo pode ter a sua perda (aba Insumos)."><input inputMode="decimal" value={c.loss} onChange={(e) => set({ loss: e.target.value })} /></Field>
        </div>
      </Card>
      <Card title="Mensagem do orçamento" desc="Textos da mensagem que vai para o cliente no WhatsApp. Os itens e o valor total entram sozinhos entre a abertura e o fechamento. Use {nome} para o primeiro nome do cliente e {loja} para o nome da loja; *texto* fica em negrito no WhatsApp. Deixe um campo vazio para não usar.">
        {[["open", "Abertura", 3], ["close", "Fechamento", 2], ["bye", "Despedida", 2]].map(([k, l, rows]) => (
          <Field key={k} label={l}><textarea rows={rows} value={c.quoteMsg?.[k] ?? QUOTE_MSG[k]} onChange={(e) => set({ quoteMsg: { ...QUOTE_MSG, ...(c.quoteMsg || {}), [k]: e.target.value } })} /></Field>
        ))}
        <details className="q-msg-prev"><summary>Ver exemplo da mensagem</summary>
          <pre>{quoteMsg({ customer: "Maria Silva", total: 58, items: [{ product: "Adesivo redondo", size: "5 cm de diâmetro", qty: 50, paper: "Papel fotográfico adesivo 130 g", value: 38 }, { product: "Tag", size: "6 × 3 cm", qty: 40, paper: "Papel fotográfico adesivo 130 g", value: 20 }] }, storeName, c.quoteMsg)}</pre>
        </details>
        <button className="ad-link" onClick={() => set({ quoteMsg: { ...QUOTE_MSG } })}>Voltar aos textos padrão</button>
      </Card>
      <Card title="Tabela de faixas por folha (cartão, tag, adesivo)" desc="A partir de quantas folhas vale cada preço. O preço da faixa vale para todas as folhas do item. Usada no site (tamanho personalizado) e no orçamento “Por folha”.">
        {(c.sheetTiers || []).map((t, k) => (
          <div key={k} className="q-item fixed">
            <input inputMode="numeric" value={t.from} onChange={(e) => set({ sheetTiers: c.sheetTiers.map((x, j) => (j === k ? { ...x, from: e.target.value } : x)) })} aria-label="A partir de (folhas)" placeholder="A partir de (folhas)" />
            <input inputMode="decimal" value={String(t.price).replace(".", ",")} onChange={(e) => set({ sheetTiers: c.sheetTiers.map((x, j) => (j === k ? { ...x, price: e.target.value.replace(",", ".") } : x)) })} aria-label="R$ por folha" placeholder="R$ por folha" />
            <button className="ad-btn ghost sm danger" onClick={() => set({ sheetTiers: c.sheetTiers.filter((_, j) => j !== k) })} aria-label="Remover">✕</button>
          </div>
        ))}
        <button className="ad-link" onClick={() => set({ sheetTiers: [...(c.sheetTiers || []), { from: "", price: "" }] })}>+ Adicionar faixa</button>
        {cleanTiers(c.sheetTiers).length > 0 && <p className="q-unit">{cleanTiers(c.sheetTiers).map((t, i, all) => `${tierLabel(all, i)}: ${brl(t.price)}`).join(" · ")}</p>}
      </Card>
      <Card title="Área de corte (Silhouette)" desc="Medidas em milímetros. A área verde é a borda de corte; os cantos das marcas de registro ficam livres. As peças nunca passam dela.">
        <div className="q-result">
          <SheetSvg sheet={c.sheet} L={L} />
          <div>
            <div className="ad-grid2">
              <Field label="Largura da folha"><input inputMode="decimal" value={c.sheet.w} onChange={(e) => setS({ w: e.target.value })} /></Field>
              <Field label="Altura da folha"><input inputMode="decimal" value={c.sheet.h} onChange={(e) => setS({ h: e.target.value })} /></Field>
              <Field label="Margem esquerda"><input inputMode="decimal" value={c.sheet.ml} onChange={(e) => setS({ ml: e.target.value })} /></Field>
              <Field label="Margem direita"><input inputMode="decimal" value={c.sheet.mr} onChange={(e) => setS({ mr: e.target.value })} /></Field>
              <Field label="Margem de cima"><input inputMode="decimal" value={c.sheet.mt} onChange={(e) => setS({ mt: e.target.value })} /></Field>
              <Field label="Margem de baixo"><input inputMode="decimal" value={c.sheet.mb} onChange={(e) => setS({ mb: e.target.value })} /></Field>
              <Field label="Espaçamento entre peças"><input inputMode="decimal" value={c.sheet.gap} onChange={(e) => setS({ gap: e.target.value })} /></Field>
              <Field label="Folga de segurança" hint="Encolhe a área segura em cada lado"><input inputMode="decimal" value={c.sheet.safety} onChange={(e) => setS({ safety: e.target.value })} /></Field>
              <Field label="Marca de registro: distância da borda" hint="Da borda da folha até a marca"><input inputMode="decimal" value={c.sheet.markIn ?? 10} onChange={(e) => setS({ markIn: e.target.value })} /></Field>
              <Field label="Marca de registro: tamanho" hint="Comprimento do braço da marca"><input inputMode="decimal" value={c.sheet.markLen ?? 20} onChange={(e) => setS({ markLen: e.target.value })} /></Field>
              <Field label="Distância das peças até a marca" hint="Para o Silhouette ler a marca"><input inputMode="decimal" value={c.sheet.markGap ?? 5} onChange={(e) => setS({ markGap: e.target.value })} /></Field>
            </div>
            <p className="q-unit">Área útil: <strong>{fmt(a.w / 10, 1)} × {fmt(a.h / 10, 1)} cm</strong> · exemplo: tag 5 × 6 cm → <strong>{L.per} por folha</strong></p>
          </div>
        </div>
      </Card>
      <div className="ad-row"><button className="ad-btn" onClick={save}>Salvar custos e regras</button></div>
    </>
  );
}

/* ---------- topo de bolo: tabela de preços mostrada ao cliente (tabela pública topo_config) ---------- */
function TopoEditor({ setToast }) {
  const [t, setT] = useState(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { supabase.from("topo_config").select("data").eq("id", 1).maybeSingle().then(({ data }) => setT(withTopo(data?.data))); }, []);
  if (!t) return <p className="ad-muted">Carregando…</p>;
  const set = (o) => setT((x) => ({ ...x, ...o }));
  const setSize = (i, o) => set({ sizes: t.sizes.map((z, j) => (j === i ? { ...z, ...o } : z)) });
  const lines = (v) => String(Array.isArray(v) ? v.join("\n") : v || "").split(/\n|,/).map((x) => x.trim()).filter(Boolean);
  const money = (v) => String(v ?? "").replace(".", ",");
  async function save() {
    const { levels, ...rest } = t; // "modelos de topo" saíram: o valor depende só do tamanho e dos adicionais
    const data = { ...rest,
      sizes: t.sizes.filter((z) => String(z.label).trim()).map((z) => ({ label: String(z.label).trim(), hint: String(z.hint || "").trim(), price: num(z.price) })),
      tiers: Math.max(1, Math.min(6, parseInt(t.tiers) || 1)), sideExtra: num(t.sideExtra), metalExtra: num(t.metalExtra), ageExtra: num(t.ageExtra), nameExtra: num(t.nameExtra),
      shapes: lines(t.shapes), metals: lines(t.metals) };
    setBusy(true);
    const { error } = await supabase.from("topo_config").upsert({ id: 1, data, updated_at: new Date().toISOString() });
    setBusy(false);
    if (error) return setToast("Erro ao salvar: " + error.message);
    setT(withTopo(data)); setToast("Tabela do topo de bolo salva");
  }
  return (
    <>
      <Card title="Valores por tamanho do bolo" desc="É o que o cliente vê na página do produto de topo de bolo. Valor = tamanho do bolo + papel especial e aplique lateral por andar + idade e nome por topo (se o cliente marcar). “Outro tamanho” usa a primeira linha e vai marcado como “valor a confirmar”.">
        <div className="q-topo">
          <div className="q-topo-row q-th"><span>Tamanho</span><span>Equivale a</span><span>Valor</span><span /></div>
          {t.sizes.map((z, i) => (
            <div key={i} className="q-topo-row">
              <input value={z.label} onChange={(e) => setSize(i, { label: e.target.value })} aria-label="Tamanho" />
              <input value={z.hint} onChange={(e) => setSize(i, { hint: e.target.value })} aria-label="Equivale a" />
              <input inputMode="decimal" value={money(z.price)} onChange={(e) => setSize(i, { price: e.target.value })} aria-label="Valor" />
              <button className="ad-btn ghost sm danger" onClick={() => set({ sizes: t.sizes.filter((_, j) => j !== i) })} aria-label="Remover tamanho">✕</button>
            </div>
          ))}
        </div>
        <button className="ad-link" onClick={() => set({ sizes: [...t.sizes, { label: "", hint: "", price: "" }] })}>+ Adicionar tamanho</button>
      </Card>
      <Card title="Andares, aplique lateral, papel especial, idade e nome">
        <div className="ad-grid2">
          <Field label="Andares que o cliente pode escolher" hint="Ex.: 3 = opções 1, 2 e 3 andares."><input inputMode="numeric" value={t.tiers} onChange={(e) => set({ tiers: e.target.value })} /></Field>
          <Field label="Aplique na lateral: acréscimo por andar (R$)" hint="Proteção de acetato atrás dos apliques. Multiplica pelos andares."><input inputMode="decimal" value={money(t.sideExtra)} onChange={(e) => set({ sideExtra: e.target.value })} /></Field>
          <Field label="Papel especial: acréscimo por andar (R$)" hint="Lamicote. Multiplica pelos andares."><input inputMode="decimal" value={money(t.metalExtra)} onChange={(e) => set({ metalExtra: e.target.value })} /></Field>
          <Field label="Idade no topo: acréscimo (R$)" hint="Valor fixo por topo, se o cliente marcar."><input inputMode="decimal" value={money(t.ageExtra)} onChange={(e) => set({ ageExtra: e.target.value })} /></Field>
          <Field label="Nome no topo: acréscimo (R$)" hint="Valor fixo por topo, se o cliente marcar."><input inputMode="decimal" value={money(t.nameExtra)} onChange={(e) => set({ nameExtra: e.target.value })} /></Field>
        </div>
      </Card>
      <Card title="Papel, formatos e aviso">
        <div className="ad-grid2">
          <Field label="Papel de todo topo"><input value={t.paper} onChange={(e) => set({ paper: e.target.value })} /></Field>
          <Field label="Cores do papel especial / lamicote (uma por linha)" hint="Aparecem em “Papel especial (opcional)”. Vazio = não oferece."><textarea rows={3} value={Array.isArray(t.metals) ? t.metals.join("\n") : t.metals} onChange={(e) => set({ metals: e.target.value.split("\n") })} /></Field>
        </div>
        <Field label="Formatos do bolo (um por linha)"><textarea rows={3} value={Array.isArray(t.shapes) ? t.shapes.join("\n") : t.shapes} onChange={(e) => set({ shapes: e.target.value.split("\n") })} /></Field>
        <Field label="Aviso para o cliente (aparece depois de “Atenção:”)"><textarea rows={3} value={t.note} onChange={(e) => set({ note: e.target.value })} /></Field>
        <div className="ad-row"><button className="ad-btn" onClick={save} disabled={busy}>{busy ? "Salvando…" : "Salvar tabela do topo de bolo"}</button></div>
        <p className="ad-muted q-small">Para o cliente usar: em Produtos, abra o produto de topo de bolo e ligue “Topo de bolo (orçamento pela tabela)”.</p>
      </Card>
    </>
  );
}
