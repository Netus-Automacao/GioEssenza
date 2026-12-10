"use client";
import { useEffect, useState } from "react";
import ProductView from "@/components/ProductView";
import { supabase } from "@/lib/supabase";
import { brl, saleLabel } from "@/lib/data";
import { formatPhone, waNumber } from "@/lib/sales";
import { sendWa } from "@/lib/wa";
import { Card } from "./ui";

export const STATUS = {
  novo: "Novo", aprovado: "Aprovado", producao: "Em produção", pronto: "Pronto", entregue: "Entregue", cancelado: "Cancelado",
};
const FLOW = ["novo", "aprovado", "producao", "pronto", "entregue"];

const first = (n) => String(n || "").trim().split(/\s+/)[0] || "";
const fill = (tpl, o) => String(tpl || "").replaceAll("{nome}", first(o.customer)).replaceAll("{nome_completo}", o.customer || "");

export default function Orders({ setToast, onCount, settings, saveSettings }) {
  const tpls = settings.order_msgs;
  const [compose, setCompose] = useState(null); // { o, st, text }
  const [editTpl, setEditTpl] = useState(false);
  const [tplDraft, setTplDraft] = useState(tpls);
  const [orders, setOrders] = useState(null);
  const [err, setErr] = useState("");
  const [filter, setFilter] = useState("abertos");
  const [open, setOpen] = useState(null);
  const [editing, setEditing] = useState(null); // pedido em edição

  async function load() {
    const { data, error } = await supabase.from("orders").select("*").order("created_at", { ascending: false }).limit(500);
    if (error) { setErr(error.message); setOrders([]); return; }
    setOrders(data); onCount?.(data.filter((o) => o.status === "novo").length);
  }
  useEffect(() => { load(); }, []);

  async function update(o, fields, msg) {
    const { data, error } = await supabase.from("orders").update(fields).eq("id", o.id).select().single();
    if (error) return setToast(error.message);
    const next = orders.map((x) => (x.id === o.id ? data : x));
    setOrders(next); onCount?.(next.filter((x) => x.status === "novo").length);
    if (msg) setToast(msg);
  }
  // abre o WhatsApp primeiro (no toque do botão, para o navegador não bloquear) e depois salva a etapa
  // muda a etapa; se o pedido tem WhatsApp, abre a mensagem para você revisar/escrever antes de enviar
  function advance(o, st) {
    if (st === "novo") return update(o, { status: st }, `Pedido: ${STATUS[st]}`);
    setCompose({ o, st, text: fill(tpls[st] || "", o) });
  }
  function sendCompose(withMsg) {
    const { o, st, text } = compose;
    if (withMsg === "copy") { navigator.clipboard.writeText(text); setToast("Mensagem copiada"); }
    else if (withMsg) sendWa(o.phone, text);
    if (st !== o.status) update(o, { status: st }, `Pedido: ${STATUS[st]}`);
    setCompose(null);
  }
  async function del(o) {
    if (!confirm(`Excluir o pedido de ${o.customer}? Essa ação não pode ser desfeita.`)) return;
    const { error } = await supabase.from("orders").delete().eq("id", o.id);
    if (error) return setToast(error.message);
    const next = orders.filter((x) => x.id !== o.id);
    setOrders(next); onCount?.(next.filter((x) => x.status === "novo").length); setToast("Pedido excluído");
  }

  if (orders === null) return <p className="ad-muted">Carregando pedidos…</p>;
  if (err && /relation|does not exist|schema cache/i.test(err)) {
    return (
      <>
        <h1 className="ad-h1">Pedidos</h1>
        <p className="ad-alert">A tabela de pedidos ainda não foi criada. Rode o arquivo <b>supabase/migration_pedidos.sql</b> no SQL Editor do Supabase e recarregue esta página.</p>
      </>
    );
  }

  const counts = Object.fromEntries(Object.keys(STATUS).map((k) => [k, orders.filter((o) => o.status === k).length]));
  const list = orders.filter((o) => filter === "todos" ? true : filter === "abertos" ? !["entregue", "cancelado"].includes(o.status) : o.status === filter);
  const fmt = (d) => new Date(d).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
  const day = (d) => (d ? d.split("-").reverse().join("/") : "—");

  return (
    <>
      <div className="ad-titlebar">
        <h1 className="ad-h1">Pedidos</h1>
        <button className="ad-btn ghost" onClick={load}>Atualizar</button>
      </div>
      <Card title="Mensagens para o cliente" desc="Textos que aparecem prontos ao mudar a etapa do pedido. Você também pode editar a mensagem na hora, antes de enviar."
        aside={<button className="ad-btn ghost sm" onClick={() => { setTplDraft(tpls); setEditTpl(!editTpl); }}>{editTpl ? "Fechar" : "Editar mensagens"}</button>}>
        {editTpl && (
          <>
            <p className="ad-note">Use <b>{"{nome}"}</b> para o primeiro nome do cliente ou <b>{"{nome_completo}"}</b>. Use *asteriscos* para negrito no WhatsApp.</p>
            {Object.entries(STATUS).filter(([k]) => k !== "novo").map(([k, l]) => (
              <label key={k} className="ad-field"><span>Pedido {l.toLowerCase()}</span>
                <textarea rows={4} value={tplDraft[k] || ""} onChange={(e) => setTplDraft({ ...tplDraft, [k]: e.target.value })} />
              </label>
            ))}
            <div className="ad-row end">
              <button className="ad-btn" onClick={async () => { await saveSettings({ ...settings, order_msgs: tplDraft }); setEditTpl(false); }}>Salvar mensagens</button>
            </div>
          </>
        )}
      </Card>
      {editing && <EditOrder o={editing} settings={settings} setToast={setToast} onClose={() => setEditing(null)}
        onSave={async (fields) => { await update(editing, fields, "Pedido atualizado"); setEditing(null); }} />}
      {compose && (
        <div className="ad-modal crop" role="dialog" aria-label="Mensagem para o cliente">
          <div className="crop-panel">
            <h2>Pedido {STATUS[compose.st].toLowerCase()} — mensagem para {first(compose.o.customer)}</h2>
            <p className="ad-muted">{compose.o.phone ? "Escreva ou ajuste a mensagem. Ao tocar em enviar, o WhatsApp abre com este texto." : "Este pedido não tem WhatsApp do cliente. Escreva a mensagem e copie para enviar."}</p>
            <textarea className="ad-input" rows={8} value={compose.text} onChange={(e) => setCompose({ ...compose, text: e.target.value })} />
            <div className="ad-row end">
              <button className="ad-btn ghost" onClick={() => setCompose(null)}>Cancelar</button>
              {compose.st !== compose.o.status && <button className="ad-btn ghost" onClick={() => sendCompose(false)}>Só mudar a etapa</button>}
              {compose.o.phone
                ? <button className="ad-btn" onClick={() => sendCompose(true)} disabled={!compose.text.trim()}>Enviar no WhatsApp</button>
                : <button className="ad-btn" onClick={() => sendCompose("copy")} disabled={!compose.text.trim()}>Copiar mensagem</button>}
            </div>
          </div>
        </div>
      )}
      <div className="ad-filters">
        {[["abertos", "Em aberto"], ...Object.entries(STATUS), ["todos", "Todos"]].map(([k, l]) => (
          <button key={k} className={filter === k ? "on" : ""} onClick={() => setFilter(k)}>
            {l}{counts[k] !== undefined && ` (${counts[k]})`}
          </button>
        ))}
      </div>
      <Card title={`${list.length} pedido(s)`} desc="Os pedidos entram aqui automaticamente. Ao aprovar ou mudar de etapa, o WhatsApp abre com a mensagem pronta para o cliente — é só tocar em enviar.">
        {list.length === 0 ? <p className="ad-muted">Nenhum pedido nesta lista.</p> : (
          <ul className="ad-orders">
            {list.map((o) => (
              <li key={o.id} className={`st-${o.status}`}>
                <button className="ad-order-head" onClick={() => setOpen(open === o.id ? null : o.id)}>
                  <span className={`ad-st st-${o.status}`}>{STATUS[o.status]}</span>
                  <strong>{o.customer}</strong>
                  <span className="ad-muted">{fmt(o.created_at)} · para {day(o.wanted_date)}</span>
                  <b>{brl(o.total)}</b>
                </button>
                {open === o.id && (
                  <div className="ad-order-body">
                    {o.items.map((it, i) => (
                      <div key={i} className="ad-order-item">
                        <strong>Item {i + 1}: {it.name}</strong>
                        <span>Quantidade: {it.label}</span>
                        {it.lines.filter((l) => !/^Kit:/.test(l)).map((l, j) => <span key={j}>{l.replace(/::/g, ":")}</span>)}
                        {it.meta?.sheets > 0 && <span className="ad-meta">🖨 {it.meta.sheets} folha{it.meta.sheets > 1 ? "s" : ""}{it.meta.paper ? ` de ${it.meta.paper}` : ""} ({it.meta.per} por folha) — só você vê</span>}
                        <span>Valor: {it.to_confirm && !it.price ? "a confirmar (combinar pelo WhatsApp)" : brl(it.price * it.qty)}</span>
                      </div>
                    ))}
                    <dl className="ad-order-info">
                      <div><dt>WhatsApp</dt><dd>{o.phone ? formatPhone(o.phone) : "—"}</dd></div>
                      <div><dt>Recebimento</dt><dd>{o.delivery || "—"}</dd></div>
                      <div><dt>Pagamento</dt><dd>{o.payment || "—"}</dd></div>
                      <div><dt>Condição</dt><dd>{o.condition || "—"}</dd></div>
                      <div><dt>Data desejada / do evento</dt><dd>{day(o.wanted_date)}</dd></div>
                      {o.theme && <div><dt>Tema</dt><dd>{o.theme}</dd></div>}
                      {o.doubts && <div><dt>Informação adicional</dt><dd>{o.doubts}</dd></div>}
                    </dl>
                    <label className="ad-field"><span>Anotações internas (o cliente não vê)</span>
                      <textarea rows={2} defaultValue={o.notes} onBlur={(e) => e.target.value !== o.notes && update(o, { notes: e.target.value }, "Anotação salva")} />
                    </label>
                    <div className="ad-row">
                      {o.status === "novo" && <button className="ad-btn" onClick={() => advance(o, "aprovado")}>Aprovar pedido</button>}
                      {FLOW.includes(o.status) && o.status !== "novo" && o.status !== "entregue" && (
                        <button className="ad-btn" onClick={() => advance(o, FLOW[FLOW.indexOf(o.status) + 1])}>
                          Marcar como {STATUS[FLOW[FLOW.indexOf(o.status) + 1]]}
                        </button>
                      )}
                      <select className="ad-input" style={{ width: "auto" }} value={o.status} onChange={(e) => advance(o, e.target.value)} aria-label="Situação">
                        {Object.entries(STATUS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                      </select>
                      {o.status !== "novo" && <button className="ad-btn ghost" onClick={() => advance(o, o.status)}>Enviar mensagem ({STATUS[o.status].toLowerCase()})</button>}
                      <button className="ad-btn ghost" onClick={() => setEditing(o)}>Editar pedido</button>
                      <button className="ad-btn ghost" onClick={async () => { await navigator.clipboard.writeText(o.message); setToast("Pedido copiado"); }}>Copiar pedido</button>
                      {o.phone && <button className="ad-btn ghost" onClick={() => sendWa(o.phone)}>Conversar no WhatsApp</button>}
                      {o.status !== "cancelado" && <button className="ad-btn ghost danger" onClick={() => advance(o, "cancelado")}>Cancelar</button>}
                      <button className="ad-btn ghost danger" onClick={() => del(o)}>Excluir</button>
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

/* ---------- editar pedido ---------- */
// item do carrinho (montado na página do produto) → item do pedido, igual ao que o site grava
const toOrderItem = (x) => ({ id: x.id, name: x.name, qty: x.qty, price: x.price, lines: x.lines, photo: x.photo, label: saleLabel(x, x.qty),
  ...(x.to_confirm ? { to_confirm: true } : {}), ...(x.meta ? { meta: { ...x.meta, sheets: x.meta.sheets * x.qty } } : {}) });
const num = (v) => { const n = parseFloat(String(v ?? "").replace(/\./g, "").replace(",", ".")); return isFinite(n) ? n : 0; };
const money = (v) => (Number(v) || 0).toFixed(2).replace(".", ",");
const round2 = (n) => Math.round(n * 100) / 100;

// refaz o bloco dos itens e o total na mensagem do pedido (a que vai no WhatsApp e no "Copiar pedido")
function rebuildMessage(msg, items, total) {
  const block = [];
  items.forEach((x, i) => {
    block.push(`• *Item ${i + 1}: ${x.name}*`, `• *Quantidade:* ${x.label}`);
    (x.lines || []).filter((l) => !/^Kit:/.test(l)).forEach((l) => {
      const t = l.replace(/::/g, ":"); const k = t.indexOf(":");
      block.push(k > 0 ? `• *${t.slice(0, k).trim()}:* ${t.slice(k + 1).trim()}` : `• ${t}`);
    });
    block.push(x.to_confirm && !x.price ? "• *Valor:* a confirmar pelo WhatsApp" : x.qty > 1 ? `• *Valor:* ${brl(x.price)} cada (subtotal ${brl(x.price * x.qty)})` : `• *Valor:* ${brl(x.price)}`, "");
  });
  const L = String(msg || "").split("\n");
  const a = L.findIndex((l) => l.includes("*DADOS DO PEDIDO*"));
  const b = L.findIndex((l, i) => i > a && /VALOR TOTAL/.test(l));
  if (a < 0 || b < 0) return [...block, `*VALOR TOTAL: ${brl(total)}*`].join("\n");
  return [...L.slice(0, a + 2), ...block, L[b - 1], `*VALOR TOTAL: ${brl(total)}*`, ...L.slice(b + 1)].join("\n");
}

function EditOrder({ o, settings, setToast, onClose, onSave }) {
  const [items, setItems] = useState(() => (o.items || []).map((it) => ({ ...it, priceTxt: money(it.price), qtyTxt: String(it.qty || 1), linesTxt: (it.lines || []).join("\n") })));
  const [picking, setPicking] = useState(null); // { k: índice do item (ou "new"), product }
  const [plist, setPlist] = useState(null);
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => { supabase.from("products").select("id,name,active").order("name").then(({ data }) => setPlist(data || [])); }, []);

  const clean = items.map((it) => {
    const qty = Math.max(1, Math.round(num(it.qtyTxt)) || 1);
    const { priceTxt, qtyTxt, linesTxt, ...rest } = it;
    return { ...rest, qty, price: round2(num(priceTxt)), lines: String(linesTxt).split("\n").map((l) => l.trim()).filter(Boolean),
      label: /unidade/.test(it.label || "") || !it.label ? `${qty} unidade${qty > 1 ? "s" : ""}` : it.qty === qty ? it.label : it.label.replace(/^\d+/, String(qty)) };
  });
  const total = round2(clean.reduce((a, it) => a + it.price * it.qty, 0));
  const setIt = (k, o2) => setItems(items.map((x, j) => (j === k ? { ...x, ...o2 } : x)));

  async function openProduct(k, id) {
    const { data, error } = await supabase.from("products").select("*").eq("id", id).maybeSingle();
    if (error || !data) return setToast("Produto não encontrado no catálogo. Edite o item à mão.");
    setPicking({ k, product: data, photo: k === "new" ? "" : items[k]?.photo || "" });
  }
  function picked(x) {
    const it = toOrderItem(x);
    const row = { ...it, priceTxt: money(it.price), qtyTxt: String(it.qty), linesTxt: it.lines.join("\n") };
    setItems(picking.k === "new" ? [...items, row] : items.map((y, j) => (j === picking.k ? row : y)));
    setPicking(null); setQ("");
    setToast("Item atualizado. Confira e toque em Salvar pedido.");
  }
  async function save() {
    if (!clean.length) return setToast("O pedido precisa ter pelo menos um item.");
    setBusy(true);
    await onSave({ items: clean, total, message: rebuildMessage(o.message, clean, total) });
    setBusy(false);
  }

  if (picking) return (
    <div className="ad-modal" role="dialog" aria-label="Montar item pelo produto">
      <div className="ad-modal-bar"><strong>Monte o item como o cliente faria e toque em “Salvar no pedido”</strong><button className="ad-btn ghost" onClick={() => setPicking(null)}>Voltar</button></div>
      <div className="ad-modal-body">
        <ProductView settings={settings} product={picking.product} categoryName="" preview onPick={picked} seedPhoto={picking.photo} />
      </div>
    </div>
  );
  const shown = (plist || []).filter((p) => q.trim() && p.name.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").includes(q.trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, ""))).slice(0, 8);
  return (
    <div className="ad-modal" role="dialog" aria-label="Editar pedido">
      <div className="ad-modal-bar"><strong>Editar pedido de {o.customer}</strong><button className="ad-btn ghost" onClick={onClose}>Fechar sem salvar</button></div>
      <div className="ad-modal-body ad-edit-order">
        <p className="ad-note">Use <b>Refazer pelo produto</b> para abrir a página do produto e escolher as opções certas (o valor é calculado como no site). Se preferir, ajuste o texto, a quantidade e o valor à mão.</p>
        {items.map((it, k) => (
          <div key={k} className="ad-eo-item">
            <div className="ad-eo-head">
              <strong>Item {k + 1}: {it.name}</strong>
              <div className="ad-row">
                {it.id && <button className="ad-btn sm" onClick={() => openProduct(k, it.id)}>Refazer pelo produto</button>}
                <button className="ad-btn ghost sm danger" onClick={() => setItems(items.filter((_, j) => j !== k))}>Remover item</button>
              </div>
            </div>
            <label className="ad-field"><span>Detalhes do item (uma informação por linha)</span>
              <textarea rows={Math.min(10, Math.max(3, it.linesTxt.split("\n").length + 1))} value={it.linesTxt} onChange={(e) => setIt(k, { linesTxt: e.target.value })} />
            </label>
            <div className="ad-eo-nums">
              <label className="ad-field"><span>Quantidade</span><input className="ad-input" inputMode="numeric" value={it.qtyTxt} onChange={(e) => setIt(k, { qtyTxt: e.target.value })} /></label>
              <label className="ad-field"><span>Valor unitário (R$)</span><input className="ad-input" inputMode="decimal" value={it.priceTxt} onChange={(e) => setIt(k, { priceTxt: e.target.value })} onBlur={(e) => setIt(k, { priceTxt: money(num(e.target.value)) })} /></label>
              <span className="ad-eo-sub">Subtotal<b>{brl(clean[k].price * clean[k].qty)}</b></span>
            </div>
          </div>
        ))}
        <div className="ad-eo-add">
          <label className="ad-field"><span>Adicionar outro produto ao pedido</span>
            <input className="ad-input" type="search" placeholder="Digite o nome do produto" value={q} onChange={(e) => setQ(e.target.value)} />
          </label>
          {shown.length > 0 && <ul className="ad-eo-list">{shown.map((p) => <li key={p.id}><button onClick={() => openProduct("new", p.id)}>{p.name}{!p.active && <span className="ad-muted"> (inativo)</span>}</button></li>)}</ul>}
        </div>
        <div className="ad-savebar static">
          <span>Novo total do pedido: <b>{brl(total)}</b> <span className="ad-muted">(antes {brl(o.total)})</span></span>
          <button className="ad-btn ghost" onClick={onClose}>Cancelar</button>
          <button className="ad-btn" onClick={save} disabled={busy}>{busy ? "Salvando…" : "Salvar pedido"}</button>
        </div>
      </div>
    </div>
  );
}
