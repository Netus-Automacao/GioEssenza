"use client";
import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/lib/supabase";
import { brl } from "@/lib/data";
import { Card, Field } from "./ui";
import {
  MONTHS, MONTHS_SHORT, STATUS_LABEL, STATUS_HINT, STATUSES, TIER_LABEL, summary, monthly, productRanking, annual, yearsOf, yearComparison,
  searchStats, receiptsAsOrders, inPeriod, periodLabel, fmtDate, todayLocal, localDate, localNoonISO, orderCode, norm, parseMoney, moneyInput, round2, formatPhone, isValid,
} from "@/lib/sales";

const SECTIONS = [["painel", "Painel"], ["pedidos", "Pedidos"], ["produtos", "Produtos"], ["anual", "Fechamento anual"], ["creditos", "Créditos de clientes"], ["acessos", "Acessos ao site"], ["pesquisas", "Pesquisas"]];
const pct = (v) => (v == null ? "—" : `${v > 0 ? "+" : ""}${String(v).replace(".", ",")}%`);
const NA = <span className="sv-na">indisponível</span>;

export default function Sales({ prods, setToast, onReceipt }) {
  const [sec, setSec] = useState("painel");
  const [orders, setOrders] = useState(null);
  const [receipts, setReceipts] = useState([]);
  const [credits, setCredits] = useState(null);
  const [creditDraft, setCreditDraft] = useState(null);
  const [err, setErr] = useState("");
  const now = todayLocal();
  const [period, setPeriod] = useState({ kind: "month", y: +now.slice(0, 4), m: +now.slice(5, 7), from: "", to: "" });

  async function load() {
    const { data, error } = await supabase.from("orders").select("*").order("created_at", { ascending: false }).limit(10000);
    if (error) { setErr(error.message); setOrders([]); return; }
    setErr(""); setOrders(data);
    // recibos emitidos sem pedido (vendas pelo WhatsApp / pessoalmente) também são vendas
    const r = await supabase.from("receipts").select("id,number,order_id,order_number,customer,phone,order_date,issue_date,items,total,status").limit(10000);
    setReceipts(r.error ? [] : r.data || []);
    const c = await supabase.from("customer_credits").select("*").order("day", { ascending: false }).order("created_at", { ascending: false }).limit(10000);
    setCredits(c.error ? { error: c.error.message } : c.data || []);
  }
  useEffect(() => { load(); }, []);

  if (orders === null) return <p className="ad-muted">Carregando vendas…</p>;
  if (err) {
    return (<><h1 className="ad-h1">Gestão de vendas</h1><p className="ad-alert">{/number|source|column/i.test(err) ? <>Falta atualizar o banco. Rode o arquivo <b>supabase/migration_recibos_gestao.sql</b> no SQL Editor do Supabase e recarregue.</> : `Não foi possível carregar os pedidos: ${err}`}</p></>);
  }
  const sales = [...orders, ...receiptsAsOrders(receipts, prods)];
  const years = yearsOf(sales);
  const inP = sales.filter((o) => inPeriod(o.created_at, period));
  const replace = (row) => setOrders((l) => (l.some((x) => x.id === row.id) ? l.map((x) => (x.id === row.id ? row : x)) : [row, ...l]));

  return (
    <>
      <div className="ad-titlebar">
        <h1 className="ad-h1">Gestão de vendas</h1>
        <button className="ad-btn ghost" onClick={load}>Atualizar</button>
      </div>
      <div className="ad-filters sv-sections">
        {SECTIONS.map(([k, l]) => <button key={k} className={sec === k ? "on" : ""} onClick={() => setSec(k)}>{l}</button>)}
      </div>
      {!["anual", "acessos", "creditos"].includes(sec) && <PeriodBar p={period} setP={setPeriod} years={years} />}
      {sec === "painel" && <Panel orders={inP} all={sales} period={period} prods={prods} years={years} go={setSec} />}
      {sec === "pedidos" && <OrderHistory orders={inP.filter((o) => o.source !== "recibo")} period={period} prods={prods} setToast={setToast} onReceipt={onReceipt} replace={replace}
        credits={Array.isArray(credits) ? credits : []} onCredit={(o) => { const r = receipts.find((x) => x.order_id === o.id && x.status !== "cancelado"); setCreditDraft({ customer: o.customer || "", phone: formatPhone(o.phone || ""), reference: r ? `Recibo ${r.number} · Pedido ${orderCode(o.number)}` : `Pedido ${orderCode(o.number)}`, receipt: r || null, notes: r ? receiptSummary(r) : "" }); setSec("creditos"); }} />}
      {sec === "creditos" && <Credits credits={credits} setCredits={setCredits} draft={creditDraft} clearDraft={() => setCreditDraft(null)} setToast={setToast} receipts={receipts}
        names={[...new Set(sales.map((o) => (o.customer || "").trim()).filter(Boolean))]} />}
      {sec === "produtos" && <Products orders={inP} period={period} prods={prods} />}
      {sec === "anual" && <Annual orders={sales} prods={prods} years={years} />}
      {sec === "acessos" && <Visits />}
      {sec === "pesquisas" && <Searches period={period} prods={prods} orders={inP} />}
    </>
  );
}

function PeriodBar({ p, setP, years }) {
  const kinds = [["month", "Mês"], ["year", "Ano"], ["range", "Período"], ["all", "Todo o histórico"]];
  return (
    <div className="sv-period">
      <div className="ad-seg">{kinds.map(([k, l]) => <button key={k} className={p.kind === k ? "on" : ""} onClick={() => setP({ ...p, kind: k })}>{l}</button>)}</div>
      {p.kind === "month" && <select className="ad-input" value={p.m} onChange={(e) => setP({ ...p, m: +e.target.value })} aria-label="Mês">{MONTHS.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}</select>}
      {(p.kind === "month" || p.kind === "year") && <select className="ad-input" value={p.y} onChange={(e) => setP({ ...p, y: +e.target.value })} aria-label="Ano">{years.map((y) => <option key={y}>{y}</option>)}</select>}
      {p.kind === "range" && (<>
        <label className="sv-mini"><span>De</span><input type="date" className="ad-input" value={p.from} onChange={(e) => setP({ ...p, from: e.target.value })} /></label>
        <label className="sv-mini"><span>Até</span><input type="date" className="ad-input" value={p.to} onChange={(e) => setP({ ...p, to: e.target.value })} /></label>
      </>)}
    </div>
  );
}

const Kpi = ({ label, value, hint, strong }) => (
  <div className={`sv-kpi${strong ? " strong" : ""}`}><span>{label}</span><b>{value}</b>{hint && <em>{hint}</em>}</div>
);

function RevenueNote() {
  return <p className="ad-note sv-revnote">Faturamento = soma dos pedidos não cancelados e dos recibos emitidos sem pedido (vendas pelo WhatsApp ou pessoalmente). Recibo gerado a partir de um pedido não é somado de novo. O site não registra pagamentos, então esse valor <b>não é o valor efetivamente recebido</b>.</p>;
}

function Panel({ orders, all, period, prods, years, go }) {
  const s = summary(orders);
  const rec = summary(orders.filter((o) => o.source === "recibo"));
  const chartYear = period.kind === "month" || period.kind === "year" ? period.y : years[0];
  const rk = productRanking(orders, prods);
  return (
    <>
      <Card title={`Resumo — ${periodLabel(period)}`}>
        <div className="sv-kpis">
          <Kpi strong label="Faturamento (pedidos + recibos)" value={brl(s.revenue)} hint={`${s.valid} venda(s) válida(s)`} />
          <Kpi label="Vendas registradas" value={s.placed} hint={`${s.site} pelo site · ${s.manual} pedido(s) manual(is) · ${s.recibo} recibo(s) avulso(s)`} />
          <Kpi label="Recibos avulsos" value={brl(rec.revenue)} hint={`${rec.valid} recibo(s) sem pedido no site`} />
          <Kpi label="Valor médio por venda" value={s.avg == null ? NA : brl(s.avg)} />
          <Kpi label="Novos pedidos" value={s.by.novo} hint={STATUS_HINT.novo} />
          <Kpi label="Em aberto" value={s.by.aprovado} hint={STATUS_HINT.aprovado} />
          <Kpi label="Em produção" value={s.by.producao} />
          <Kpi label="Finalizados" value={s.by.pronto} hint={STATUS_HINT.pronto} />
          <Kpi label="Entregues" value={s.by.entregue} />
          <Kpi label="Cancelados" value={s.canceled} hint={s.canceled ? `${brl(s.canceledValue)} fora do faturamento` : undefined} />
        </div>
        <RevenueNote />
      </Card>
      <Card title={`Desempenho mensal de ${chartYear}`} desc="Faturamento de cada mês (barras) e quantidade de pedidos válidos.">
        <MonthChart rows={monthly(all, chartYear)} />
      </Card>
      <Card title="Produtos mais vendidos" desc={`Por unidades vendidas — ${periodLabel(period)}.`} aside={<button className="ad-btn ghost sm" onClick={() => go("produtos")}>Ver relatório completo</button>}>
        {rk.sold.length === 0 ? <p className="ad-muted">Nenhuma venda no período.</p> : <RankTable rows={rk.sold.slice(0, 5)} />}
      </Card>
    </>
  );
}

function MonthChart({ rows }) {
  const max = Math.max(...rows.map((r) => r.revenue), 0);
  if (!max) return <p className="ad-muted">Sem vendas registradas neste ano.</p>;
  const best = rows.reduce((a, b) => (b.revenue > a.revenue ? b : a));
  return (
    <>
      <div className="sv-chart" role="img" aria-label="Gráfico de faturamento por mês">
        {rows.map((r) => (
          <div key={r.m} className="sv-col" title={`${MONTHS[r.m - 1]}: ${brl(r.revenue)} em ${r.orders} pedido(s)`}>
            <span className="sv-val">{r.revenue ? brl(r.revenue).replace(/,00$/, "") : ""}</span>
            <div className="sv-bar-area"><div className={`sv-bar${r.m === best.m ? " best" : ""}`} style={{ height: `${Math.max(r.revenue ? 3 : 0, (r.revenue / max) * 100)}%` }} /></div>
            <span className="sv-m">{MONTHS_SHORT[r.m - 1]}</span>
            <span className="sv-n">{r.orders ? `${r.orders} ped.` : "—"}</span>
          </div>
        ))}
      </div>
      <details className="sv-details"><summary>Ver em tabela</summary>
        <table className="sv-table"><thead><tr><th>Mês</th><th className="r">Faturamento</th><th className="r">Pedidos válidos</th><th className="r">Cancelados</th></tr></thead>
          <tbody>{rows.map((r) => <tr key={r.m}><td>{MONTHS[r.m - 1]}</td><td className="r">{brl(r.revenue)}</td><td className="r">{r.orders}</td><td className="r">{r.canceled}</td></tr>)}</tbody></table>
      </details>
    </>
  );
}

function RankTable({ rows, showTier }) {
  return (
    <div className="sv-table-wrap">
      <table className="sv-table">
        <thead><tr><th>#</th><th>Produto</th><th className="r">Unidades</th><th className="r">Vendas</th><th className="r">Faturamento</th>{showTier && <th>Faixa</th>}</tr></thead>
        <tbody>{rows.map((r) => (
          <tr key={r.key}><td>{r.rank ?? "—"}</td><td>{r.name}{!r.inCatalog && <span className="ad-muted"> (fora do catálogo)</span>}</td>
            <td className="r">{r.units}</td><td className="r">{r.orders}</td><td className="r">{brl(r.revenue)}</td>
            {showTier && <td><span className={`sv-tier ${r.tier}`}>{TIER_LABEL[r.tier]}</span></td>}</tr>
        ))}</tbody>
      </table>
    </div>
  );
}

function Products({ orders, period, prods }) {
  const rk = productRanking(orders, prods);
  const [tier, setTier] = useState("");
  const rows = tier === "none" ? rk.unsold : rk.sold.filter((r) => !tier || r.tier === tier);
  const counts = { top: 0, mid: 0, low: 0 }; rk.sold.forEach((r) => counts[r.tier]++);
  return (
    <>
      <Card title={`Ranking de produtos — ${periodLabel(period)}`} desc="Pedidos não cancelados e recibos avulsos (vendas pelo WhatsApp ou pessoalmente). Os produtos vendidos são divididos em três faixas pela posição no ranking. Nenhum produto é alterado ou desativado automaticamente.">
        <div className="ad-filters">
          {[["", `Todos vendidos (${rk.sold.length})`], ["top", `Mais vendidos (${counts.top})`], ["mid", `Intermediários (${counts.mid})`], ["low", `Poucas vendas (${counts.low})`], ["none", `Sem vendas (${rk.unsold.length})`]]
            .map(([k, l]) => <button key={k} className={tier === k ? "on" : ""} onClick={() => setTier(k)}>{l}</button>)}
        </div>
        {rows.length === 0 ? <p className="ad-muted">{tier === "none" ? "Todos os produtos do catálogo tiveram venda neste período." : "Nenhuma venda no período."}</p>
          : tier === "none" ? (
            <ul className="sv-unsold">{rows.map((r) => <li key={r.key}>{r.name}{!r.active && <span className="ad-pill">inativo</span>}</li>)}</ul>
          ) : <RankTable rows={rows} showTier />}
      </Card>
    </>
  );
}

function Annual({ orders, prods, years }) {
  const [y, setY] = useState(years[0]);
  const a = annual(orders, y, prods);
  const cmp = yearComparison(orders);
  const mName = (m) => (m ? `${MONTHS[m.m - 1]} (${brl(m.revenue)})` : NA);
  return (
    <>
      <div className="sv-period"><span className="ad-label">Ano</span>
        <select className="ad-input" value={y} onChange={(e) => setY(+e.target.value)}>{years.map((x) => <option key={x}>{x}</option>)}</select>
      </div>
      <Card title={`Fechamento anual de ${y}`}>
        {a.placed === 0 ? <p className="ad-muted">Nenhum pedido registrado em {y}. Os indicadores aparecem quando houver dados.</p> : (
          <div className="sv-kpis">
            <Kpi strong label="Faturamento (pedidos + recibos)" value={brl(a.revenue)} />
            <Kpi label="Vendas registradas" value={a.placed} hint={`${a.recibo} por recibo avulso`} />
            <Kpi label="Concluídos (finalizados + entregues)" value={a.done} />
            <Kpi label="Entregues" value={a.delivered} />
            <Kpi label="Cancelados" value={a.canceled} />
            <Kpi label="Média de faturamento mensal" value={a.monthlyAvg == null ? NA : brl(a.monthlyAvg)} hint={a.elapsed ? `Sobre ${a.elapsed} ${a.elapsed > 1 ? "meses" : "mês"}${a.elapsed < 12 ? " decorridos" : ""}` : undefined} />
            <Kpi label="Melhor mês" value={mName(a.best)} />
            <Kpi label="Mês com menor faturamento" value={mName(a.worst)} />
            <Kpi label="Produto mais vendido" value={a.topProduct ? `${a.topProduct.name} (${a.topProduct.units} un.)` : NA} />
          </div>
        )}
        {a.placed > 0 && <RevenueNote />}
      </Card>
      <Card title="Comparação entre os meses"><MonthChart rows={a.months} /></Card>
      <Card title={`Ranking de produtos de ${y}`}>{a.ranking.sold.length ? <RankTable rows={a.ranking.sold} showTier /> : <p className="ad-muted">Sem vendas no ano.</p>}</Card>
      <Card title="Crescimento ano a ano" desc="Comparação do faturamento de cada ano com o anterior.">
        <div className="sv-table-wrap"><table className="sv-table">
          <thead><tr><th>Ano</th><th className="r">Faturamento</th><th className="r">Pedidos válidos</th><th className="r">Cancelados</th><th className="r">Valor médio</th><th className="r">Variação</th></tr></thead>
          <tbody>{cmp.map((r) => <tr key={r.y}><td>{r.y}</td><td className="r">{brl(r.revenue)}</td><td className="r">{r.valid}</td><td className="r">{r.canceled}</td><td className="r">{r.avg == null ? "—" : brl(r.avg)}</td><td className="r">{r.growth == null ? <span className="ad-muted">sem base</span> : pct(r.growth)}</td></tr>)}</tbody>
        </table></div>
      </Card>
    </>
  );
}

/* ---------------- histórico de pedidos ---------------- */
function OrderHistory({ orders, period, prods, setToast, onReceipt, replace, credits = [], onCredit }) {
  const [f, setF] = useState({ text: "", status: "", source: "" });
  const [open, setOpen] = useState(null);
  const [edit, setEdit] = useState(null); // pedido manual (novo ou existente)
  const [hist, setHist] = useState({});
  const t = norm(f.text);
  const shown = orders.filter((o) => (!t || norm(o.customer).includes(t) || String(o.number ?? "") === t.replace(/^#?0*/, "") || orderCode(o.number).includes(t))
    && (!f.status || o.status === f.status) && (!f.source || (o.source || "site") === f.source));
  const s = summary(shown);

  async function setStatus(o, status) {
    const { data, error } = await supabase.from("orders").update({ status }).eq("id", o.id).select().single();
    if (error) return setToast(error.message);
    replace(data); setHist((h) => ({ ...h, [o.id]: undefined })); setToast(`Pedido ${orderCode(o.number)}: ${STATUS_LABEL[status]}`);
  }
  async function loadHist(o) {
    if (hist[o.id]) return setHist({ ...hist, [o.id]: undefined });
    const { data } = await supabase.from("order_events").select("*").eq("order_id", o.id).order("at");
    setHist({ ...hist, [o.id]: data || [] });
  }

  if (edit) return <ManualOrder initial={edit} prods={prods} setToast={setToast} onClose={() => setEdit(null)} onSaved={(row) => { replace(row); setEdit(null); setOpen(row.id); }} />;

  return (
    <Card title={`Histórico de pedidos — ${periodLabel(period)}`} desc="Pedidos do site entram automaticamente. Pedidos fechados pelo WhatsApp podem ser cadastrados aqui para entrarem nas estatísticas."
      aside={<button className="ad-btn" onClick={() => setEdit({})}>+ Pedido manual</button>}>
      <div className="sv-filterbar">
        <input className="ad-input grow" placeholder="Nome do cliente ou número do pedido" value={f.text} onChange={(e) => setF({ ...f, text: e.target.value })} />
        <select className="ad-input" value={f.status} onChange={(e) => setF({ ...f, status: e.target.value })} aria-label="Situação"><option value="">Todas as situações</option>{STATUSES.map((k) => <option key={k} value={k}>{STATUS_LABEL[k]}</option>)}</select>
        <select className="ad-input" value={f.source} onChange={(e) => setF({ ...f, source: e.target.value })} aria-label="Origem"><option value="">Site e manual</option><option value="site">Site</option><option value="manual">Manual</option></select>
      </div>
      <p className="ad-muted">{shown.length} pedido(s) · faturamento {brl(s.revenue)} · {s.canceled} cancelado(s)</p>
      {shown.length === 0 ? <p className="ad-muted">Nenhum pedido encontrado.</p> : (
        <ul className="ad-orders">
          {shown.map((o) => (
            <li key={o.id} className={`st-${o.status}`}>
              <button className="ad-order-head sv-ohead" onClick={() => setOpen(open === o.id ? null : o.id)}>
                <span className="sv-code">{orderCode(o.number)}</span>
                <span className={`ad-st st-${o.status}`}>{STATUS_LABEL[o.status]}</span>
                <strong>{o.customer}</strong>
                <span className="ad-muted">{fmtDate(o.created_at)} · {(o.source || "site") === "manual" ? "Manual" : "Site"} · {(o.items || []).map((it) => `${it.qty}× ${it.name}`).join(", ")}</span>
                <b>{brl(o.total)}</b>
              </button>
              {open === o.id && (
                <div className="ad-order-body">
                  <ul className="sv-olist">{(o.items || []).map((it, i) => <li key={i}><span>{it.qty}× {it.name}</span><span>{brl((Number(it.price) || 0) * (Number(it.qty) || 0))}</span></li>)}</ul>
                  {o.phone && <p className="ad-muted">WhatsApp: {formatPhone(o.phone)}</p>}
                  {o.notes && <p className="ad-muted">Anotações: {o.notes}</p>}
                  {(() => { const b = creditBalance(credits, o.customer, o.phone); return b ? <p className="sv-credit-hint">{b > 0 ? `Esta cliente tem ${brl(b)} de crédito com você.` : `Esta cliente usou ${brl(-b)} a mais do que tinha de crédito.`}</p> : null; })()}
                  <div className="ad-row">
                    <label className="sv-mini"><span>Situação</span>
                      <select className="ad-input" value={o.status} onChange={(e) => setStatus(o, e.target.value)}>{STATUSES.map((k) => <option key={k} value={k}>{STATUS_LABEL[k]}</option>)}</select>
                    </label>
                    <button className="ad-btn" onClick={() => onReceipt(o)}>Gerar recibo</button>
                    <button className="ad-btn ghost" onClick={() => onCredit(o)}>Lançar crédito</button>
                    {o.source === "manual" && <button className="ad-btn ghost" onClick={() => setEdit(o)}>Editar pedido</button>}
                    <button className="ad-btn ghost" onClick={() => loadHist(o)}>{hist[o.id] ? "Ocultar histórico" : "Histórico"}</button>
                  </div>
                  {hist[o.id] && (
                    <ul className="sv-hist">{hist[o.id].length === 0 ? <li className="ad-muted">Sem registros (pedido anterior à atualização).</li> : hist[o.id].map((h) => (
                      <li key={h.id}><span className="ad-muted">{new Date(h.at).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })}</span>{" "}
                        {h.kind === "criado" ? "Pedido registrado" : h.kind === "status" ? `Situação: ${STATUS_LABEL[h.old_status] || h.old_status} → ${STATUS_LABEL[h.new_status] || h.new_status}` : `Editado: ${Object.keys(h.changes || {}).join(", ")}`}</li>
                    ))}</ul>
                  )}
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

const blankLine = () => ({ id: "", name: "", qty: "1", price: "" });
function ManualOrder({ initial, prods, setToast, onClose, onSaved }) {
  const isNew = !initial.id;
  const [d, setD] = useState(() => ({
    customer: initial.customer || "", phone: formatPhone(initial.phone || ""), date: initial.created_at ? localDate(initial.created_at) : todayLocal(),
    status: initial.status || "aprovado", notes: initial.notes || "", payment: initial.payment || "", delivery: initial.delivery || "",
    items: initial.items?.length ? initial.items.map((it) => ({ id: it.id || "", name: it.name, qty: String(it.qty), price: moneyInput(it.price), keep: { lines: it.lines || [], label: it.label, qty: it.qty, meta: it.meta } })) : [blankLine()],
  }));
  const [busy, setBusy] = useState(false); const [error, setError] = useState("");
  const total = round2(d.items.reduce((a, it) => a + parseMoney(it.qty) * parseMoney(it.price), 0));
  const setItem = (i, patch) => setD({ ...d, items: d.items.map((it, j) => (j === i ? { ...it, ...patch } : it)) });
  const catalog = [...prods].sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));

  async function save() {
    setError("");
    const items = d.items.filter((it) => it.name.trim()).map((it) => {
      const qty = Math.max(0, parseMoney(it.qty));
      const k = it.keep; // itens vindos do site/orçamento mantêm as especificações (tamanho, papel…) e a etiqueta de quantidade
      return { id: it.id || null, name: it.name.trim(), qty, price: round2(parseMoney(it.price)), lines: k?.lines || [],
        label: k && k.qty === qty && k.label ? k.label : `${qty} unidade${qty === 1 ? "" : "s"}`, ...(k?.meta ? { meta: k.meta } : {}) };
    });
    if (d.customer.trim().length < 3) return setError("Informe o nome do cliente (mínimo 3 letras).");
    if (!items.length) return setError("Adicione pelo menos um produto.");
    if (items.some((it) => it.qty <= 0)) return setError("A quantidade precisa ser maior que zero.");
    const digits = d.phone.replace(/\D/g, "");
    const row = {
      customer: d.customer.trim(), phone: digits ? (digits.length <= 11 ? "55" + digits : digits) : "", items, total: round2(items.reduce((a, it) => a + it.qty * it.price, 0)),
      status: d.status, notes: d.notes.trim(), payment: d.payment.trim(), delivery: d.delivery.trim(), created_at: localNoonISO(d.date),
    };
    setBusy(true);
    const res = isNew
      ? await supabase.from("orders").insert({ ...row, source: "manual", message: "Pedido cadastrado manualmente no painel." }).select().single()
      : await supabase.from("orders").update(row).eq("id", initial.id).select().single();
    setBusy(false);
    if (res.error) return setError("Não foi possível salvar: " + res.error.message);
    setToast(isNew ? `Pedido ${orderCode(res.data.number)} cadastrado` : "Pedido atualizado"); onSaved(res.data);
  }

  return (
    <Card title={isNew ? "Novo pedido manual" : `Editar pedido ${orderCode(initial.number)}`} desc="Para pedidos fechados pelo WhatsApp ou pessoalmente. Entra no histórico e nas estatísticas como origem “manual”."
      aside={<button className="ad-btn ghost sm" onClick={onClose}>Fechar</button>}>
      <div className="ad-grid2">
        <Field label="Nome do cliente"><input value={d.customer} maxLength={120} onChange={(e) => setD({ ...d, customer: e.target.value })} /></Field>
        <Field label="WhatsApp / telefone"><input inputMode="tel" value={d.phone} onChange={(e) => setD({ ...d, phone: e.target.value })} onBlur={(e) => setD({ ...d, phone: formatPhone(e.target.value) })} placeholder="(41) 99999-9999" /></Field>
        <Field label="Data do pedido"><input type="date" value={d.date} max={todayLocal()} onChange={(e) => setD({ ...d, date: e.target.value })} /></Field>
        <Field label="Situação"><select value={d.status} onChange={(e) => setD({ ...d, status: e.target.value })}>{STATUSES.map((k) => <option key={k} value={k}>{STATUS_LABEL[k]}</option>)}</select></Field>
        <Field label="Pagamento (opcional)"><input value={d.payment} onChange={(e) => setD({ ...d, payment: e.target.value })} placeholder="Pix, dinheiro…" /></Field>
        <Field label="Recebimento (opcional)"><input value={d.delivery} onChange={(e) => setD({ ...d, delivery: e.target.value })} placeholder="Retirada, entrega…" /></Field>
      </div>
      <div className="sv-items mo">
        <div className="sv-item head"><span>Produto</span><span>Qtd</span><span>Valor unit. (R$)</span><span>Subtotal</span><span /></div>
        {d.items.map((it, i) => (
          <div className="sv-item" key={i}>
            <div className="sv-prodpick">
              <select className="ad-input" value={it.id} onChange={(e) => { const p = prods.find((x) => x.id === e.target.value); setItem(i, p ? { id: p.id, name: p.name, price: moneyInput(p.promo_price != null && p.promo_price !== "" && Number(p.promo_price) < Number(p.price) ? p.promo_price : p.price) } : { id: "" }); }} aria-label="Produto do catálogo">
                <option value="">Outro (digitar)</option>{catalog.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
              <input className="ad-input" value={it.name} placeholder="Nome do produto" onChange={(e) => setItem(i, { name: e.target.value })} />
            </div>
            <input className="ad-input" inputMode="decimal" value={it.qty} onChange={(e) => setItem(i, { qty: e.target.value })} aria-label="Quantidade" />
            <input className="ad-input" inputMode="decimal" value={it.price} placeholder="0,00" onChange={(e) => setItem(i, { price: e.target.value })} onBlur={(e) => setItem(i, { price: moneyInput(parseMoney(e.target.value)) })} aria-label="Valor unitário" />
            <span className="sv-sub">{brl(parseMoney(it.qty) * parseMoney(it.price))}</span>
            <button className="ad-icon danger" title="Remover" onClick={() => setD({ ...d, items: d.items.length > 1 ? d.items.filter((_, j) => j !== i) : [blankLine()] })}>✕</button>
          </div>
        ))}
      </div>
      <button className="ad-link" onClick={() => setD({ ...d, items: [...d.items, blankLine()] })}>+ Adicionar produto</button>
      <Field label="Anotações internas (opcional)"><textarea rows={2} value={d.notes} onChange={(e) => setD({ ...d, notes: e.target.value })} /></Field>
      <div className="sv-totalline"><span>Total do pedido</span><b>{brl(total)}</b></div>
      {error && <p className="ad-err" role="alert">{error}</p>}
      <div className="ad-row end"><button className="ad-btn ghost" onClick={onClose} disabled={busy}>Cancelar</button><button className="ad-btn" onClick={save} disabled={busy}>{busy ? "Salvando…" : isNew ? "Cadastrar pedido" : "Salvar alterações"}</button></div>
    </Card>
  );
}

/* ---------------- pesquisas ---------------- */
function Searches({ period, prods, orders }) {
  const [data, setData] = useState(null);
  useEffect(() => {
    Promise.all([
      supabase.from("search_logs").select("term,results,created_at").order("created_at", { ascending: false }).limit(20000),
      supabase.from("product_views").select("product_id,created_at").order("created_at", { ascending: false }).limit(50000),
    ]).then(([a, b]) => setData({ logs: a.data || [], views: b.data || [], err: a.error?.message || b.error?.message }));
  }, []);
  const st = useMemo(() => {
    if (!data) return null;
    const logs = data.logs.filter((l) => inPeriod(l.created_at, period));
    const views = data.views.filter((v) => inPeriod(v.created_at, period));
    return searchStats(logs, views, prods, productRanking(orders, prods));
  }, [data, period, prods, orders]);
  if (!data) return <p className="ad-muted">Carregando pesquisas…</p>;
  if (data.err) return <p className="ad-alert">Não foi possível carregar as pesquisas: {data.err}. Confira se a migração <b>migration_recibos_gestao.sql</b> foi executada.</p>;
  const List = ({ rows, render, empty }) => rows.length ? <ol className="sv-rank">{rows.slice(0, 15).map(render)}</ol> : <p className="ad-muted">{empty}</p>;
  return (
    <>
      <p className="ad-note" style={{ marginBottom: "1rem" }}>As buscas e visualizações são registradas de forma anônima (sem nome, IP ou identificação do visitante), desde a data desta atualização. Período: {periodLabel(period)} · {st.totalSearches} busca(s) · {st.totalViews} visualização(ões).</p>
      <div className="sv-grid2">
        <Card title="Termos mais pesquisados">
          <List rows={st.topTerms} empty="Nenhuma busca registrada no período." render={(t) => <li key={t.term}><span>{t.term}</span><b>{t.count}×</b>{t.zero > 0 && <em>{t.zero} sem resultado</em>}</li>} />
        </Card>
        <Card title="Buscas sem resultado" desc="O que as pessoas procuram e o catálogo ainda não tem.">
          <List rows={st.notFound} empty="Nenhuma busca sem resultado." render={(t) => <li key={t.term}><span>{t.term}</span><b>{t.zero}×</b></li>} />
        </Card>
        <Card title="Produtos mais procurados" desc="Produtos cujo nome corresponde aos termos buscados.">
          <List rows={st.mostSearched} empty="Sem dados no período." render={(p) => <li key={p.id}><span>{p.name}</span><b>{p.searched}</b></li>} />
        </Card>
        <Card title="Produtos mais visualizados">
          <List rows={st.mostViewed} empty="Sem visualizações registradas no período." render={(p) => <li key={p.id}><span>{p.name}</span><b>{p.views}</b></li>} />
        </Card>
      </div>
      <Card title="Despertam interesse, mas não venderam" desc="Foram buscados ou visualizados no período e não aparecem em nenhum pedido válido do mesmo período.">
        <List rows={st.interestNoSales} empty="Nenhum produto nessa situação." render={(p) => <li key={p.id}><span>{p.name}</span><b>{p.views} visualização(ões) · {p.searched} busca(s)</b></li>} />
      </Card>
    </>
  );
}

/* ---------- acessos ao site ---------- */
const addDays = (d, n) => { const t = new Date(`${d}T12:00:00Z`); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };
const lastDay = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate();
const pad = (n) => String(n).padStart(2, "0");

function Visits() {
  const now = todayLocal();
  const [y, setY] = useState(+now.slice(0, 4));
  const [m, setM] = useState(+now.slice(5, 7));
  const [kpi, setKpi] = useState(null);
  const [days, setDays] = useState(null);
  const [months, setMonths] = useState(null);
  const [err, setErr] = useState("");

  const uniq = async (from, to) => {
    const { data, error } = await supabase.rpc("visit_unique", { p_from: from, p_to: to });
    if (error) throw error;
    return Number(data) || 0;
  };
  useEffect(() => {
    const dow = (new Date(`${now}T12:00:00Z`).getUTCDay() + 6) % 7; // segunda = 0
    Promise.all([
      uniq(now, now), uniq(addDays(now, -dow), now), uniq(`${now.slice(0, 7)}-01`, now), uniq(`${now.slice(0, 4)}-01-01`, now), uniq("2000-01-01", now),
    ]).then(([d, w, mo, ye, all]) => setKpi({ d, w, mo, ye, all })).catch((e) => setErr(e.message));
  }, []);
  useEffect(() => {
    setDays(null);
    const from = `${y}-${pad(m)}-01`, to = `${y}-${pad(m)}-${pad(lastDay(y, m))}`;
    supabase.rpc("visit_stats", { p_from: from, p_to: to }).then(({ data, error }) => {
      if (error) return setErr(error.message);
      const map = new Map((data || []).map((r) => [r.day, r]));
      setDays(Array.from({ length: lastDay(y, m) }, (_, i) => { const d = `${y}-${pad(m)}-${pad(i + 1)}`; const r = map.get(d); return { d, n: r?.visitors || 0, nw: r?.new_visitors || 0 }; }));
    });
  }, [y, m]);
  useEffect(() => {
    setMonths(null);
    Promise.all([...MONTHS.map((_, i) => uniq(`${y}-${pad(i + 1)}-01`, `${y}-${pad(i + 1)}-${pad(lastDay(y, i + 1))}`)), uniq(`${y}-01-01`, `${y}-12-31`)])
      .then((r) => setMonths({ rows: r.slice(0, 12), year: r[12] })).catch((e) => setErr(e.message));
  }, [y]);

  if (err) return <p className="ad-alert">{/visit_|function/i.test(err) ? <>Falta atualizar o banco. Rode o arquivo <b>supabase/migration_acessos.sql</b> no SQL Editor do Supabase e recarregue.</> : `Não foi possível carregar os acessos: ${err}`}</p>;
  const years = []; for (let i = +now.slice(0, 4); i >= 2026; i--) years.push(i);
  const max = days ? Math.max(...days.map((r) => r.n), 0) : 0;
  return (
    <>
      <Card title="Visitantes do site" desc="Pessoas diferentes que abriram o site no período. Cada pessoa conta uma vez, mesmo que volte várias vezes.">
        {!kpi ? <p className="ad-muted">Carregando…</p> : (
          <div className="sv-kpis">
            <Kpi strong label="Hoje" value={kpi.d} />
            <Kpi label="Esta semana" value={kpi.w} hint="De segunda até hoje" />
            <Kpi label={`${MONTHS[+now.slice(5, 7) - 1]}`} value={kpi.mo} hint="Este mês" />
            <Kpi label={now.slice(0, 4)} value={kpi.ye} hint="Este ano" />
            <Kpi label="Desde o início da contagem" value={kpi.all} />
          </div>
        )}
        <p className="ad-note">Os seus acessos não entram: o aparelho em que você entra no painel deixa de ser contado, e a internet (IP) usada no painel também é descontada. O IP dos visitantes não é guardado — só um código que não identifica a pessoa. Robôs de busca e prévias de link do WhatsApp não contam. A contagem começou nesta atualização.</p>
      </Card>
      <Card title="Visitantes por dia" aside={
        <div className="sv-period" style={{ margin: 0 }}>
          <select className="ad-input" value={m} onChange={(e) => setM(+e.target.value)} aria-label="Mês">{MONTHS.map((x, i) => <option key={x} value={i + 1}>{x}</option>)}</select>
          <select className="ad-input" value={y} onChange={(e) => setY(+e.target.value)} aria-label="Ano">{years.map((x) => <option key={x}>{x}</option>)}</select>
        </div>}>
        {!days ? <p className="ad-muted">Carregando…</p> : !max ? <p className="ad-muted">Nenhum visitante registrado em {MONTHS[m - 1].toLowerCase()} de {y}.</p> : (
          <>
            <div className="sv-chart sv-days" style={{ gridTemplateColumns: `repeat(${days.length}, minmax(16px, 1fr))` }} role="img" aria-label="Gráfico de visitantes por dia">
              {days.map((r) => (
                <div key={r.d} className="sv-col" title={`${fmtDate(r.d)}: ${r.n} visitante(s), ${r.nw} novo(s)`}>
                  <span className="sv-val">{r.n || ""}</span>
                  <div className="sv-bar-area"><div className="sv-bar" style={{ height: `${Math.max(r.n ? 3 : 0, (r.n / max) * 100)}%` }} /></div>
                  <span className="sv-m">{+r.d.slice(8)}</span>
                </div>
              ))}
            </div>
            <details className="sv-details"><summary>Ver em tabela</summary>
              <table className="sv-table"><thead><tr><th>Dia</th><th className="r">Visitantes</th><th className="r">Primeira visita</th></tr></thead>
                <tbody>{days.filter((r) => r.n).map((r) => <tr key={r.d}><td>{fmtDate(r.d)}</td><td className="r">{r.n}</td><td className="r">{r.nw}</td></tr>)}</tbody></table>
            </details>
          </>
        )}
      </Card>
      <Card title={`Visitantes por mês — ${y}`} desc={months ? `Total no ano: ${months.year} pessoa(s) diferente(s).` : undefined}>
        {!months ? <p className="ad-muted">Carregando…</p> : (
          <div className="sv-table-wrap"><table className="sv-table">
            <thead><tr><th>Mês</th><th className="r">Visitantes</th></tr></thead>
            <tbody>{months.rows.map((n, i) => <tr key={i}><td>{MONTHS[i]}</td><td className="r">{n}</td></tr>)}</tbody>
          </table></div>
        )}
      </Card>
    </>
  );
}

/* ---------- créditos de clientes (crédito em haver) ---------- */
const digitsOf = (p) => String(p || "").replace(/\D/g, "").replace(/^55(?=\d{10,11}$)/, "");
const custKey = (c) => (digitsOf(c.phone) ? `t:${digitsOf(c.phone)}` : `n:${norm(c.customer).trim()}`);
function sameCustomer(c, name, phone) {
  const d = digitsOf(phone);
  if (d && digitsOf(c.phone)) return d === digitsOf(c.phone);
  return norm(c.customer).trim() === norm(name).trim() && !!norm(name).trim();
}
function creditBalance(credits, name, phone) {
  return round2((credits || []).filter((c) => sameCustomer(c, name, phone)).reduce((a, c) => a + Number(c.amount), 0));
}
function groupCredits(list) {
  // junta lançamentos da mesma cliente (pelo telefone; sem telefone, pelo nome)
  const byName = new Map(), groups = new Map();
  list.forEach((c) => { const d = digitsOf(c.phone); if (d) byName.set(norm(c.customer).trim(), `t:${d}`); });
  list.forEach((c) => {
    const k = digitsOf(c.phone) ? custKey(c) : byName.get(norm(c.customer).trim()) || custKey(c);
    if (!groups.has(k)) groups.set(k, { key: k, customer: c.customer, phone: c.phone, rows: [], balance: 0, last: c.day });
    const g = groups.get(k); g.rows.push(c); g.balance = round2(g.balance + Number(c.amount));
    if (!g.phone && c.phone) g.phone = c.phone;
    if (c.day > g.last) g.last = c.day;
  });
  groups.forEach((g) => g.rows.sort((a, b) => b.day.localeCompare(a.day) || String(b.created_at).localeCompare(String(a.created_at))));
  return [...groups.values()].sort((a, b) => (b.balance > 0) - (a.balance > 0) || b.last.localeCompare(a.last));
}
const blankCredit = (d = {}) => ({ kind: "credito", customer: "", phone: "", amount: "", reference: "", notes: "", day: todayLocal(), ...d });

function Credits({ credits, setCredits, draft, clearDraft, setToast, names, receipts = [] }) {
  const [form, setForm] = useState(draft ? blankCredit(draft) : null);
  const [open, setOpen] = useState(null);
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (draft) { setForm(blankCredit(draft)); clearDraft(); } }, [draft]);
  if (credits === null) return <p className="ad-muted">Carregando créditos…</p>;
  if (credits.error) return <p className="ad-alert">{/customer_credits|relation|schema/i.test(credits.error) ? <>Falta atualizar o banco. Rode o arquivo <b>supabase/migration_creditos.sql</b> no SQL Editor do Supabase e recarregue.</> : `Não foi possível carregar os créditos: ${credits.error}`}</p>;

  const groups = groupCredits(credits).filter((g) => !q || norm(g.customer).includes(norm(q)) || digitsOf(g.phone).includes(q.replace(/\D/g, "") || "#"));
  const open$ = round2(groupCredits(credits).filter((g) => g.balance > 0).reduce((a, g) => a + g.balance, 0));
  const withCredit = groupCredits(credits).filter((g) => g.balance > 0).length;

  async function save() {
    const v = round2(parseMoney(form.amount));
    if (!form.customer.trim()) return setToast("Informe o nome da cliente.");
    if (!(v > 0)) return setToast("Informe o valor.");
    const d = form.phone.replace(/\D/g, "");
    const row = { customer: form.customer.trim(), phone: d ? (d.length <= 11 ? "55" + d : d) : "", amount: form.kind === "uso" ? -v : v, reference: form.reference.trim(), notes: form.notes.trim(), day: form.day || todayLocal() };
    setBusy(true);
    const { data, error } = await supabase.from("customer_credits").insert(row).select().single();
    setBusy(false);
    if (error) return setToast(error.message);
    setCredits([data, ...credits]); setForm(null); setOpen(custKey(data));
    setToast(form.kind === "uso" ? `Uso de ${brl(v)} registrado para ${row.customer}.` : `Crédito de ${brl(v)} registrado para ${row.customer}.`);
  }
  async function del(c) {
    if (!confirm(`Apagar o lançamento de ${brl(Math.abs(c.amount))} de ${c.customer}?`)) return;
    const { error } = await supabase.from("customer_credits").delete().eq("id", c.id);
    if (error) return setToast(error.message);
    setCredits(credits.filter((x) => x.id !== c.id)); setToast("Lançamento apagado.");
  }
  const F = (k) => ({ value: form[k], onChange: (e) => setForm({ ...form, [k]: e.target.value }) });

  return (
    <>
      <Card title="Créditos de clientes" desc="Quando você fica devendo para uma cliente (troca, devolução, valor pago a mais) e ela prefere deixar guardado para a próxima compra. Registre o crédito e, quando ela usar, registre o uso: o saldo é calculado sozinho."
        aside={!form && <button className="ad-btn" onClick={() => setForm(blankCredit())}>+ Registrar crédito</button>}>
        <div className="sv-kpis">
          <Kpi strong label="Total em créditos a usar" value={brl(open$)} hint={`${withCredit} cliente(s) com saldo`} />
        </div>
        {form && (
          <div className="sv-credit-form">
            <div className="q-modes" role="tablist">
              <button role="tab" aria-selected={form.kind === "credito"} className={form.kind === "credito" ? "on" : ""} onClick={() => setForm({ ...form, kind: "credito" })}><strong>Crédito para a cliente</strong><span>eu fiquei devendo</span></button>
              <button role="tab" aria-selected={form.kind === "uso"} className={form.kind === "uso" ? "on" : ""} onClick={() => setForm({ ...form, kind: "uso" })}><strong>Cliente usou o crédito</strong><span>desconta do saldo</span></button>
            </div>
            <ReceiptPick receipts={receipts} chosen={form.receipt} onPick={(r) => setForm({ ...form, receipt: r,
              customer: r.customer || form.customer, phone: formatPhone(r.phone || "") || form.phone, day: todayLocal(),
              reference: `Recibo ${r.number}${r.order_number != null ? ` · Pedido ${orderCode(r.order_number)}` : ""}`,
              notes: form.notes || receiptSummary(r) })} onClear={() => setForm({ ...form, receipt: null })} />
            <div className="ad-grid2">
              <Field label="Nome da cliente"><input list="sv-cred-names" {...F("customer")} placeholder="Ex.: Maria Silva" /></Field>
              <Field label="WhatsApp (opcional)"><input inputMode="tel" {...F("phone")} onBlur={(e) => setForm({ ...form, phone: formatPhone(e.target.value) })} placeholder="(41) 99999-9999" /></Field>
              <Field label="Valor (R$)"><input inputMode="decimal" {...F("amount")} onBlur={(e) => setForm({ ...form, amount: e.target.value ? moneyInput(parseMoney(e.target.value)) : "" })} placeholder="0,00" /></Field>
              <Field label="Data"><input type="date" {...F("day")} /></Field>
              <Field label={form.kind === "uso" ? "Usado no pedido / recibo" : "Referente ao pedido / recibo"}><input {...F("reference")} placeholder="Ex.: Pedido #0042, recibo 0003/26, troca de 3 produtos" /></Field>
              <Field label="Observação (opcional)"><input {...F("notes")} placeholder="Ex.: comprei 3 produtos dela" /></Field>
            </div>
            <datalist id="sv-cred-names">{names.map((n) => <option key={n} value={n} />)}</datalist>
            {form.customer.trim() && (() => { const b = creditBalance(credits, form.customer, form.phone); return <p className="ad-muted">Saldo atual de {form.customer.trim()}: <b>{brl(b)}</b>{parseMoney(form.amount) > 0 && <> → depois deste lançamento: <b>{brl(round2(b + (form.kind === "uso" ? -1 : 1) * parseMoney(form.amount)))}</b></>}</p>; })()}
            <div className="ad-row">
              <button className="ad-btn" disabled={busy} onClick={save}>{busy ? "Salvando…" : form.kind === "uso" ? "Registrar uso" : "Registrar crédito"}</button>
              <button className="ad-btn ghost" onClick={() => setForm(null)}>Cancelar</button>
            </div>
          </div>
        )}
      </Card>
      <Card title="Saldo por cliente">
        {credits.length > 0 && <input className="ad-input" style={{ marginBottom: ".6rem", width: "100%" }} placeholder="Pesquisar cliente" value={q} onChange={(e) => setQ(e.target.value)} />}
        {groups.length === 0 ? <p className="ad-muted">{credits.length ? "Nenhuma cliente encontrada." : "Nenhum crédito registrado ainda."}</p> : (
          <ul className="ad-orders">
            {groups.map((g) => (
              <li key={g.key}>
                <button className="ad-order-head sv-ohead sv-chead" onClick={() => setOpen(open === g.key ? null : g.key)}>
                  <strong>{g.customer}</strong>
                  <span className="ad-muted">{g.phone ? `${formatPhone(g.phone)} · ` : ""}{g.rows.length} lançamento(s) · último em {fmtDate(g.last)}</span>
                  <b className={g.balance > 0 ? "sv-pos" : g.balance < 0 ? "sv-neg" : "ad-muted"}>{g.balance === 0 ? "sem saldo" : brl(g.balance)}</b>
                </button>
                {open === g.key && (
                  <div className="ad-order-body">
                    <table className="sv-table"><thead><tr><th>Data</th><th>Lançamento</th><th className="r">Valor</th><th></th></tr></thead>
                      <tbody>{g.rows.map((c) => (
                        <tr key={c.id}>
                          <td>{fmtDate(c.day)}</td>
                          <td>{c.amount > 0 ? "Crédito" : "Usou"}{c.reference ? ` — ${c.reference}` : ""}{c.notes ? <div className="ad-muted">{c.notes}</div> : null}</td>
                          <td className={`r ${c.amount > 0 ? "sv-pos" : "sv-neg"}`}>{c.amount > 0 ? "+" : "−"}{brl(Math.abs(c.amount))}</td>
                          <td className="r"><button className="ad-btn ghost sm danger" onClick={() => del(c)} aria-label="Apagar lançamento">✕</button></td>
                        </tr>
                      ))}</tbody>
                      <tfoot><tr><td colSpan={2}><b>Saldo</b></td><td className="r"><b>{brl(g.balance)}</b></td><td></td></tr></tfoot>
                    </table>
                    <div className="ad-row">
                      <button className="ad-btn" onClick={() => { setForm(blankCredit({ kind: "uso", customer: g.customer, phone: formatPhone(g.phone || "") })); window.scrollTo({ top: 0, behavior: "smooth" }); }}>Registrar uso do crédito</button>
                      <button className="ad-btn ghost" onClick={() => { setForm(blankCredit({ customer: g.customer, phone: formatPhone(g.phone || "") })); window.scrollTo({ top: 0, behavior: "smooth" }); }}>+ Novo crédito</button>
                    </div>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </Card>
    </>
  );
}

const receiptSummary = (r) => {
  const it = (r.items || []).map((i) => `${Number(i.qty) || 1}× ${String(i.description || "").split(" — ")[0]}`).join(", ");
  return `${it}${it ? " · " : ""}total ${brl(r.total)}`.slice(0, 240);
};
/* escolher o recibo da cliente para preencher o crédito */
function ReceiptPick({ receipts, chosen, onPick, onClear }) {
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(!chosen);
  const list = receipts.filter((r) => r.status !== "cancelado")
    .sort((a, b) => String(b.issue_date || "").localeCompare(String(a.issue_date || "")) || String(b.number).localeCompare(String(a.number)));
  const t = norm(q).trim();
  const shown = list.filter((r) => !t || norm(r.customer).includes(t) || norm(r.number).includes(t) || String(r.order_number ?? "") === t.replace(/^#?0*/, "") || digitsOf(r.phone).includes(q.replace(/\D/g, "") || "#")).slice(0, 8);
  if (chosen && !open) return (
    <div className="sv-rpick-chosen">
      <span>📄 Dados do recibo <b>{chosen.number}</b> — {chosen.customer} · {fmtDate(chosen.order_date || chosen.issue_date)} · {brl(chosen.total)}</span>
      <button className="ad-link" onClick={() => { setOpen(true); onClear(); }}>trocar recibo</button>
    </div>
  );
  if (!list.length) return <p className="ad-muted">Dica: quando houver recibos emitidos, você pode escolher o recibo da cliente aqui para preencher os dados.</p>;
  return (
    <div className="sv-rpick">
      <label className="sv-rpick-lab">Puxar dados de um recibo <span className="ad-muted">(opcional)</span></label>
      <input className="ad-input" type="search" placeholder="Nome da cliente, nº do recibo ou do pedido" value={q} onChange={(e) => setQ(e.target.value)} />
      <ul className="sv-rpick-list">
        {shown.length === 0 ? <li className="ad-muted">Nenhum recibo encontrado.</li> : shown.map((r) => (
          <li key={r.id}><button type="button" onClick={() => { onPick(r); setOpen(false); setQ(""); }}>
            <b>{r.number}</b><span>{r.customer}</span><span className="ad-muted">{fmtDate(r.order_date || r.issue_date)}{r.order_number != null ? ` · ${orderCode(r.order_number)}` : ""}</span><b>{brl(r.total)}</b>
          </button></li>
        ))}
      </ul>
    </div>
  );
}
