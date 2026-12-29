"use client";
/* Pedido pelo site (aba Orçamentos): a loja monta o pedido para o cliente com os produtos do site,
   na mesma página de produto que o cliente vê, e envia o resumo pelo WhatsApp para ele aprovar e pagar.
   Fica salvo em "Orçamentos salvos"; quando o cliente aprovar, vira pedido na aba Pedidos. */
import Foto from "@/components/Foto";
import { useEffect, useState } from "react";
import ProductView from "@/components/ProductView";
import { supabase } from "@/lib/supabase";
import { brl, withDefaults, paymentLists, saleLabel } from "@/lib/data";
import { formatPhone } from "@/lib/sales";
import { sendWa } from "@/lib/wa";
import { round2 } from "@/lib/orc";
import { Card, Field } from "./ui";

const norm = (t) => String(t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const BLANK = { customer: "", phone: "", wanted_date: "", delivery: "", payment: "", condition: "", info: "" };

// item montado na página do produto → item do pedido, igual ao que o carrinho do site grava
export const siteOrderItem = (x) => ({ id: x.id, name: x.name, qty: x.qty, price: x.price, lines: x.lines, photo: x.photo, label: saleLabel(x, x.qty),
  ...(x.to_confirm ? { to_confirm: true } : {}), ...(x.meta ? { meta: { ...x.meta, sheets: x.meta.sheets * x.qty } } : {}) });

// itens do pedido → itens da mensagem do orçamento (mesmo formato dos outros orçamentos)
export const siteMsgItems = (items) => items.map((it) => ({ product: it.name, qty: it.qty, qtyLabel: it.label, value: round2(it.price * it.qty), each: it.qty > 1 ? it.price : 0,
  specs: (it.lines || []).filter((l) => !/^Kit:/.test(l)).map((l) => l.replace(/::/g, ":")), ...(it.to_confirm ? { toConfirm: true } : {}) }));

export const siteExtraLines = (d) => [d.delivery && `Recebimento: ${d.delivery}`, d.payment && `Pagamento: ${d.payment}`, d.condition && `Condição: ${d.condition}`,
  d.wanted_date && `Data desejada / do evento: ${d.wanted_date.split("-").reverse().join("/")}`].filter(Boolean);

export default function SiteOrder({ setToast, storeName, msgTpl, quoteMsg, init, onSaved }) {
  const [S, setS] = useState(null);
  const [plist, setPlist] = useState(null);
  const [q, setQ] = useState("");
  const [items, setItems] = useState(() => init?.items || []);
  const [d, setD] = useState(() => ({ ...BLANK, ...(init?.d || {}) }));
  const [picking, setPicking] = useState(null); // { k: índice do item ou "new", product, photo }
  const [savedId, setSavedId] = useState(null); // evita salvar o mesmo pedido duas vezes
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    supabase.from("settings").select("data").eq("id", 1).maybeSingle().then(({ data }) => setS(withDefaults(data?.data)));
    supabase.from("products").select("id,name,active").order("name").then(({ data }) => setPlist((data || []).filter((p) => p.active !== false)));
  }, []);
  useEffect(() => { if (init) { setItems(init.items || []); setD({ ...BLANK, ...(init.d || {}) }); setSavedId(null); } }, [init]);
  // condição de pagamento já vem marcada como integral (pode trocar); o resto é opcional
  useEffect(() => {
    if (!S || init?.d?.condition || d.condition) return;
    const full = (S.payments?.show ? paymentLists(S.payments).conditions : []).find((c) => /integral/i.test(c));
    if (full) setD((x) => ({ ...x, condition: full }));
  }, [S]);

  const modes = S ? [S.delivery.app && "Entrega por aplicativo", S.delivery.pickup && "Retirada"].filter(Boolean) : [];
  const pay = S?.payments?.show ? paymentLists(S.payments) : { methods: [], conditions: [] };
  const total = round2(items.reduce((a, it) => a + it.price * it.qty, 0));
  const confirmN = items.filter((it) => it.to_confirm).length;
  const set = (o) => { setD((x) => ({ ...x, ...o })); setSavedId(null); };

  async function openProduct(k, id) {
    const { data, error } = await supabase.from("products").select("*").eq("id", id).maybeSingle();
    if (error || !data) return setToast("Produto não encontrado no catálogo.");
    setPicking({ k, product: data, photo: k === "new" ? "" : items[k]?.photo || "" });
  }
  function picked(x) {
    const it = siteOrderItem(x);
    setItems((list) => (picking.k === "new" ? [...list, it] : list.map((y, j) => (j === picking.k ? it : y))));
    setPicking(null); setQ(""); setSavedId(null);
    setToast(picking.k === "new" ? "Item adicionado ao pedido" : "Item atualizado");
  }

  // a abertura fala de pedido (não de orçamento); o fechamento é o mesmo dos orçamentos
  const tpl = { ...(msgTpl || {}), open: "Olá, {nome}! 😊\nSegue o resumo do seu pedido na *{loja}* para você conferir e aprovar:" };
  const msg = () => quoteMsg({ customer: d.customer, phone: d.phone, items: siteMsgItems(items), details: d.info, extra: siteExtraLines(d), total, toConfirm: confirmN }, storeName, tpl);
  async function save(quiet) {
    if (!items.length) { setToast("Adicione pelo menos um produto."); return false; }
    if (savedId) return true;
    const digits = d.phone.replace(/\D/g, "");
    const names = items.map((it) => it.name);
    const row = { kind: "site", customer: d.customer.trim(), phone: digits ? formatPhone(d.phone) : "", total, sheets: 0,
      data: { desc: `Pelo site: ${names.join(" + ")}`, title: names.join(" + "), details: d.info.trim(), items: siteMsgItems(items), orderItems: items,
        order: { delivery: d.delivery, payment: d.payment, condition: d.condition, wanted_date: d.wanted_date }, extra: siteExtraLines(d), siteForm: { items, d } } };
    setBusy(true);
    const { data, error } = await supabase.from("orc_quotes").insert(row).select("id,number").single();
    setBusy(false);
    if (error) { setToast("Não foi possível salvar: " + error.message); return false; }
    setSavedId(data.id); onSaved?.();
    if (!quiet) setToast(`Pedido salvo como orçamento nº ${data.number}`);
    return data;
  }
  async function send() {
    if (!items.length) return setToast("Adicione pelo menos um produto.");
    if (d.phone.replace(/\D/g, "").length < 10) return setToast("Informe o WhatsApp do cliente com DDD.");
    sendWa(d.phone, msg()); // abre o WhatsApp antes de salvar, para o navegador não bloquear a janela
    const r = await save(true);
    if (r && r !== true) setToast(`Enviado ao cliente e salvo como orçamento nº ${r.number}. Quando ele aprovar, toque em “Aprovado pelo cliente”.`);
  }
  function clear() {
    if (items.length && !savedId && !confirm("Limpar este pedido? Ele ainda não foi salvo.")) return;
    setItems([]); setD({ ...BLANK }); setSavedId(null);
  }

  if (picking) return (
    <div className="ad-modal" role="dialog" aria-label="Montar item pelo produto">
      <div className="ad-modal-bar"><strong>Monte o item como o cliente faria e toque em “Salvar no pedido”</strong><button className="ad-btn ghost" onClick={() => setPicking(null)}>Voltar</button></div>
      <div className="ad-modal-body">
        {S ? <ProductView settings={S} product={picking.product} categoryName="" preview onPick={picked} seedPhoto={picking.photo} /> : <p className="ad-muted">Carregando…</p>}
      </div>
    </div>
  );

  const shown = (plist || []).filter((p) => !q.trim() || norm(p.name).includes(norm(q.trim())));
  const Pills = ({ list, v, k }) => <div className="q-pills">{list.map((x) => <button key={x} type="button" className={v === x ? "on" : ""} onClick={() => set({ [k]: v === x ? "" : x })}>{x}</button>)}</div>;
  return (
    <div className="q-calc so">
      <div className="q-col">
        <Card title="1. Produtos do site" desc="Escolha o produto: abre a mesma página que o cliente vê no site. Monte do jeito que ele quer e toque em “Salvar no pedido”. O valor é calculado como no site.">
          <input className="so-search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Pesquisar produto… (ex.: tag, caderneta)" aria-label="Pesquisar produto" />
          {plist === null ? <p className="ad-muted">Carregando produtos…</p> : (
            <ul className="so-plist">
              {shown.map((p) => <li key={p.id}><button type="button" onClick={() => openProduct("new", p.id)}>{p.name}<span aria-hidden="true">+</span></button></li>)}
              {!shown.length && <li className="ad-muted">Nenhum produto com esse nome.</li>}
            </ul>
          )}
        </Card>
        <Card title="2. Cliente" desc="Só o WhatsApp é preciso para enviar. Data, recebimento e forma de pagamento você combina depois com o cliente.">
          <div className="ad-grid2">
            <Field label="Cliente (opcional)"><input value={d.customer} onChange={(e) => set({ customer: e.target.value })} placeholder="Nome do cliente" /></Field>
            <Field label="WhatsApp do cliente"><input inputMode="tel" value={d.phone} onChange={(e) => set({ phone: e.target.value })} onBlur={(e) => set({ phone: formatPhone(e.target.value) })} placeholder="(41) 99999-9999" /></Field>
          </div>
          {pay.conditions.length > 0 && <Field label="Condição de pagamento"><Pills list={pay.conditions} v={d.condition} k="condition" /></Field>}
          <Field label="Observações para o cliente (opcional)"><textarea rows={2} value={d.info} onChange={(e) => set({ info: e.target.value })} /></Field>
          <details className="so-more" open={!!(d.wanted_date || d.delivery || d.payment)}>
            <summary>Já sabe a data, o recebimento ou a forma de pagamento? <em>(opcional)</em></summary>
            <Field label="Data desejada / do evento"><input type="date" value={d.wanted_date} onChange={(e) => set({ wanted_date: e.target.value })} /></Field>
            {modes.length > 0 && <Field label="Como vai receber?"><Pills list={modes} v={d.delivery} k="delivery" /></Field>}
            {pay.methods.length > 0 && <Field label="Forma de pagamento"><Pills list={pay.methods} v={d.payment} k="payment" /></Field>}
          </details>
        </Card>
      </div>

      <div className="q-sticky"><Card title="Pedido do cliente">
        {!items.length ? <p className="ad-muted">Nenhum produto ainda. Escolha um produto ao lado.</p> : (
          <div className="so-items">
            {items.map((it, k) => (
              <div key={k} className="ad-order-item so-item">
                {it.photo && <Foto src={it.photo} alt="" />}
                <div>
                  <strong>Item {k + 1}: {it.name}</strong>
                  <span>Quantidade: {it.label}</span>
                  {(it.lines || []).filter((l) => !/^Kit:/.test(l)).map((l, j) => <span key={j}>{l.replace(/::/g, ":")}</span>)}
                  <span>Valor: {it.to_confirm && !it.price ? "a confirmar" : it.qty > 1 ? `${brl(it.price)} cada · ${brl(it.price * it.qty)}` : brl(it.price)}</span>
                  <div className="ad-row">
                    {it.id && <button className="ad-btn ghost sm" onClick={() => openProduct(k, it.id)}>Refazer</button>}
                    <button className="ad-btn ghost sm danger" onClick={() => { setItems(items.filter((_, j) => j !== k)); setSavedId(null); }}>Remover</button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
        <p className="q-price">Total do pedido <strong>{brl(total)}{confirmN ? " + a confirmar" : ""}</strong></p>
        {items.length > 0 && <details className="so-preview"><summary>Ver a mensagem que vai para o cliente</summary><pre>{msg()}</pre></details>}
        <div className="ad-row">
          <button className="ad-btn" onClick={send} disabled={busy || !items.length}>Enviar ao cliente pelo WhatsApp</button>
          <button className="ad-btn ghost" onClick={() => save(false)} disabled={busy || !items.length || !!savedId}>{savedId ? "Salvo ✓" : "Só salvar"}</button>
          <button className="ad-btn ghost" onClick={clear}>Limpar</button>
        </div>
        <p className="ad-muted q-small">Fica em “Orçamentos salvos”, logo abaixo. Quando o cliente aprovar e pagar, toque em “Aprovado pelo cliente” e ele vira pedido na aba Pedidos, com todos os itens.</p>
      </Card></div>
    </div>
  );
}
