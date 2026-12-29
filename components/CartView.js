"use client";
import Foto from "@/components/Foto";
import Link from "next/link";
import { useRef, useState } from "react";
import { brl, cssVars, waLink, saleLabel, paymentLists } from "@/lib/data";
import { useCart, setQty, removeItem, clearCart } from "@/lib/cart";
import { supabase } from "@/lib/supabase";
import { WaIcon } from "./Icons";

// a mensagem do pedido começa cumprimentando a dona da loja pelo nome
const GREET = "Giovana";

// (41) 99999-9999 — celular com 9 dígitos; (41) 3333-4444 — fixo
const fmtPhone = (d) => (d.length === 11 ? `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}` : d.length === 10 ? `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}` : d);
const phoneDigits = (v) => String(v || "").replace(/\D/g, "").replace(/^55(?=\d{10,11}$)/, "");

export default function CartView({ settings: s }) {
  const items = useCart();
  const modes = [s.delivery.app && "Entrega por aplicativo", s.delivery.pickup && "Retirada"].filter(Boolean);
  const [mode, setMode] = useState("");
  const pay = s.payments.show ? paymentLists(s.payments) : { methods: [], conditions: [] };
  const payShort = { "Pix": "Pix", "Cartão de débito": "Débito", "Dinheiro": "Dinheiro" };
  const [method, setMethod] = useState("");
  const [cond, setCond] = useState("");
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [date, setDate] = useState("");
  const [info, setInfo] = useState(""); // informação adicional (opcional)
  const [sent, setSent] = useState(false);
  const total = (items || []).reduce((a, x) => a + x.price * x.qty, 0);
  const confirmN = (items || []).filter((x) => x.to_confirm).length; // itens com valor a confirmar (topo em outro tamanho)
  const wa = s.whatsapp_enabled && s.whatsapp;

  const [err, setErr] = useState("");
  const sending = useRef(false); // impede que dois toques rápidos gerem dois pedidos
  function send() {
    if (sending.current) return;
    setErr("");
    const parts = name.trim().split(/\s+/).filter(Boolean);
    if (parts.length < 2) return setErr("Informe seu nome e sobrenome.");
    const digits = phoneDigits(phone);
    if (digits.length < 10 || digits.length > 11) return setErr("Informe seu WhatsApp com DDD. Ex.: (41) 99999-9999");
    if (modes.length && !mode) return setErr("Escolha como prefere receber o pedido.");
    if (pay.methods.length && !method) return setErr("Escolha a forma de pagamento.");
    if (!date) return setErr("Informe a data desejada ou do evento.");
    sending.current = true;
    const L = "━━━━━━━━━━━━━";
    const out = [`Olá, ${GREET}! 😊`, "Gostaria de fazer um pedido.", "", `👤 *Cliente:* ${name.trim()}`, `📱 *WhatsApp:* ${fmtPhone(digits)}`, "", L, "*DADOS DO PEDIDO*", ""];
    items.forEach((x, i) => {
      out.push(`• *Item ${i + 1}: ${x.name}*`, `• *Quantidade:* ${saleLabel(x, x.qty)}`);
      x.lines.filter((l) => !/^Kit:/.test(l)).forEach((l) => {
        const t = l.replace(/::/g, ":"); const i2 = t.indexOf(":");
        out.push(i2 > 0 ? `• *${t.slice(0, i2).trim()}:* ${t.slice(i2 + 1).trim()}` : `• ${t}`);
      });
      out.push(x.to_confirm ? "• *Valor:* a confirmar pelo WhatsApp" : x.qty > 1 ? `• *Valor:* ${brl(x.price)} cada (subtotal ${brl(x.price * x.qty)})` : `• *Valor:* ${brl(x.price)}`, "");
    });
    out.push(L, confirmN ? `*VALOR TOTAL: ${total > 0 ? `${brl(total)} + ` : ""}${confirmN > 1 ? "itens" : "item"} a confirmar*` : `*VALOR TOTAL: ${brl(total)}*`, "");
    if (mode) out.push(`• *Recebimento:* ${mode}`);
    if (method) out.push(`• *Pagamento:* ${method}`);
    if (pay.conditions.length) out.push(`• *Condição:* ${pay.conditions.join(" ou ")}`);
    if (date) out.push(`• *Data desejada / do evento:* ${date.split("-").reverse().join("/")}`);
    if (info.trim()) out.push(`• *Informação adicional:* ${info.trim()}`);
    out.push("", "", "Aguardo a confirmação do pedido. Obrigado(a)!");
    const message = out.join("\n");
    window.open(waLink(s.whatsapp, message), "_blank");
    // registra o pedido no painel e esvazia o carrinho
    const order = {
      customer: name.trim(), phone: "55" + digits, total, delivery: mode, payment: method, condition: pay.conditions.join(" ou "),
      wanted_date: date || null, theme: "", doubts: info.trim(), message,
      items: items.map((x) => ({ id: x.id, name: x.name, qty: x.qty, price: x.price, lines: x.lines, photo: x.photo, label: saleLabel(x, x.qty), ...(x.to_confirm ? { to_confirm: true } : {}), ...(x.meta ? { meta: { ...x.meta, sheets: x.meta.sheets * x.qty } } : {}) })),
    };
    // client_ref: identificador único deste envio; o banco recusa o mesmo envio duas vezes
    const ref = typeof crypto !== "undefined" && crypto.randomUUID ? crypto.randomUUID() : null;
    const insert = (row) => supabase.from("orders").insert(row).then(({ error }) => {
      // se o banco ainda não tiver alguma coluna nova, registra sem ela
      if (error && /client_ref/i.test(error.message) && "client_ref" in row) { const { client_ref: _c, ...rest } = row; return insert(rest); }
      if (error && /phone/i.test(error.message) && "phone" in row) { const { phone: _p, ...rest } = row; return insert(rest); }
    }, () => {});
    insert(ref ? { ...order, client_ref: ref } : order);
    clearCart();
    setSent(true);
  }

  return (
    <main className="cat" style={cssVars(s.colors, s.fonts, s.shadow)}>
      <nav className="pbar"><Link href="/" className="nav-btn">Catálogo</Link></nav>
      <section className="block cart">
        <h1 className="sec-title">Seu carrinho</h1>
        {sent && (
          <div className="sent-ok">
            <strong>Pedido enviado! 🎉</strong>
            <p>Confirme o envio da mensagem no WhatsApp. Em breve retornaremos com a confirmação.</p>
          </div>
        )}
        {items === null ? null : items.length === 0 ? (
          <div className="empty"><p>Seu carrinho está vazio.</p><Link className="btn" href="/">Ver produtos</Link></div>
        ) : (
          <>
            <ul className="cart-list">
              {items.map((x) => (
                <li key={x.key}>
                  <div className="cart-img">{x.photo ? <Foto src={x.photo} alt="" /> : <span className="ph">{x.name.charAt(0)}</span>}</div>
                  <div className="cart-info">
                    <Link href={`/produto/${x.id}`}><strong>{x.name}</strong></Link>
                    {x.sale_type === "kit" && x.kit_qty && <small>Kit com {x.kit_qty} {x.kit_unit || "unidades"}</small>}
                    {x.lines.map((l, i) => <small key={i}>{l}</small>)}
                    <div className="cart-row">
                      {x.art_fee ? <small>1 arte</small> : <div className="qty">
                        <button onClick={() => setQty(x.key, x.qty - 1)} aria-label="Diminuir">−</button>
                        <span>{x.qty}</span>
                        <button onClick={() => setQty(x.key, x.qty + 1)} disabled={x.max != null && x.qty >= x.max} aria-label="Aumentar">+</button>
                      </div>}
                      <strong>{x.to_confirm ? "Valor a confirmar" : brl(x.price * x.qty)}</strong>
                    </div>
                    {!x.art_fee && <button className="link-btn" onClick={() => removeItem(x.key)}>Remover</button>}
                  </div>
                </li>
              ))}
            </ul>
            <fieldset className="pick">
              <legend>Nome e sobrenome</legend>
              <input className="opt-input" value={name} maxLength={100} name="pedido-cliente" autoComplete="off" autoCorrect="off" data-lpignore="true" data-form-type="other" placeholder="Seu nome completo" onChange={(e) => { setName(e.target.value); setErr(""); }} />
            </fieldset>
            <fieldset className="pick">
              <legend>Seu WhatsApp</legend>
              <input className="opt-input" type="text" inputMode="tel" name="pedido-contato" autoComplete="off" data-lpignore="true" data-form-type="other" value={phone} maxLength={20} placeholder="(41) 99999-9999"
                onChange={(e) => { setPhone(e.target.value); setErr(""); }}
                onBlur={(e) => { const d = phoneDigits(e.target.value); if (d.length === 10 || d.length === 11) setPhone(fmtPhone(d)); }} />
            </fieldset>
            {modes.length > 0 && (
              <fieldset className="pick">
                <legend>Como prefere receber?</legend>
                <div className="pills">{modes.map((m) => <button key={m} className={mode === m ? "on" : ""} onClick={() => { setMode(m); setErr(""); }}>{m}</button>)}</div>
                {mode && (
                  <div className="mode-info">
                    {mode === "Retirada" ? s.delivery.pickup_text : s.delivery.app_text}
                  </div>
                )}
              </fieldset>
            )}
            {pay.methods.length > 0 && (
              <fieldset className="pick">
                <legend>Escolha a forma de pagamento</legend>
                <div className="pills">{pay.methods.map((m) => {
                  const label = payShort[m] || "Link de pagamento – crédito (possui taxa da operadora)";
                  return <button key={m} className={method === label ? "on" : ""} onClick={() => { setMethod(label); setErr(""); }}>{label}</button>;
                })}</div>
              </fieldset>
            )}
            {pay.conditions.length > 0 && (
              <p className="pay-alert" role="note">
                <span aria-hidden="true">⚠️</span>
                {pay.conditions.length === 1 && s.payments.full
                  ? "Para confirmar o pedido, é necessário o pagamento integral."
                  : `${pay.conditions.join(" ou ")}.`}
              </p>
            )}
            <fieldset className="pick">
              <legend>Data desejada ou do evento</legend>
              <input className="opt-input" type="date" value={date} onChange={(e) => { setDate(e.target.value); setErr(""); }} />
            </fieldset>
            <fieldset className="pick">
              <legend>Informação adicional <em>(opcional)</em></legend>
              <textarea className="opt-input" rows={3} maxLength={600} value={info} onChange={(e) => setInfo(e.target.value)} aria-label="Informação adicional" />
            </fieldset>
            <div className="cart-total"><span>Total dos produtos</span><strong>{brl(total)}{confirmN > 0 && " + a confirmar"}</strong></div>
            {confirmN > 0 && <p className="hint">O valor do topo em outro tamanho será confirmado pelo WhatsApp.</p>}
            <p className="hint">O pedido é confirmado no atendimento pelo WhatsApp.</p>
            {err && <p className="err" role="alert">{err}</p>}
            {wa && <button className="btn block" onClick={send}><WaIcon /> Enviar pedido pelo WhatsApp</button>}
            <Link href="/" className="btn ghost block">Continuar comprando</Link>
          </>
        )}
      </section>
    </main>
  );
}
