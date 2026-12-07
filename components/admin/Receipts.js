"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "@/lib/supabase";
import { brl } from "@/lib/data";
import { Card, Field } from "./ui";
import ReceiptDocument, { COMPANY, PAGE_W, buildReceiptPdf } from "./ReceiptDoc";
import CatalogPicker from "./CatalogPicker";
import {
  fmtDate, todayLocal, localDate, parseMoney, moneyInput, lineSubtotal, sumItems, round2, formatPhone, waNumber,
  receiptFromOrder, orderCode, STATUS_LABEL, norm,
} from "@/lib/sales";

const EMPTY_ITEM = { description: "", qty: "1", unit: "", subtotal: "0,00" };
const FIELD_LABEL = {
  customer: "Cliente", phone: "Telefone", order_date: "Data do pedido", issue_date: "Data de emissão", items: "Produtos",
  total: "Total", notes: "Observações", cancel_reason: "Motivo do cancelamento",
};
const KIND_LABEL = { emitido: "Recibo emitido", editado: "Recibo editado", cancelado: "Recibo cancelado", reativado: "Recibo reativado" };
const fmtDT = (d) => new Date(d).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
const fileName = (r, paper = "a4") => `Recibo_${(r.number || "novo").replace("/", "-")}_${(r.customer || "cliente").trim().replace(/\s+/g, "_").normalize("NFD").replace(/[^\w-]/g, "")}${paper === "a5" ? "_A5" : ""}.pdf`;

/* Tamanho do papel do recibo (A4 ou A5), lembrado neste aparelho */
const PAPER_KEY = "gio-recibo-papel";
const MARGIN_KEY = "gio-recibo-margem";
const readMargin = () => { try { return localStorage.getItem(MARGIN_KEY) !== "0"; } catch { return true; } };
const readPaper = () => { try { return localStorage.getItem(PAPER_KEY) === "a5" ? "a5" : "a4"; } catch { return "a4"; } };
// Impressão pelo navegador: troca o tamanho da folha e reduz a página por igual (A4 → A5)
function printSize(paper, margin) {
  let el = document.getElementById("rc-paper-css");
  if (!el) { el = document.createElement("style"); el.id = "rc-paper-css"; document.head.appendChild(el); }
  // A4 = 210 x 297 mm; a página do recibo tem 210 x 296,5 mm. Com margem: 6 mm em cada lado.
  const [pw, ph] = paper === "a5" ? [148, 210] : [210, 297];
  const m = margin ? 6 : 0;
  const z = Math.min((pw - 2 * m) / 210, (ph - 2 * m) / 296.5).toFixed(4);
  el.textContent = `@media print{@page{size:${paper === "a5" ? "A5" : "A4"} portrait;margin:${m}mm}.rc-print-root .rc-page{zoom:${z};margin:0 auto}}`;
}

// recibo do banco → formulário (valores como texto com vírgula)
const toForm = (r) => ({
  ...r,
  items: (r.items || []).map((it) => ({ description: it.description || "", qty: String(it.qty ?? 1).replace(".", ","), unit: moneyInput(it.unit), subtotal: moneyInput(it.subtotal) })),
  total: moneyInput(r.total),
  totalManual: round2(r.total) !== sumItems(r.items || []),
});
// formulário → banco
const fromForm = (f) => {
  const items = f.items.filter((it) => it.description.trim() || parseMoney(it.subtotal) > 0)
    .map((it) => ({ description: it.description.trim(), qty: round2(parseMoney(it.qty)), unit: round2(parseMoney(it.unit)), subtotal: round2(parseMoney(it.subtotal)) }));
  return {
    customer: f.customer.trim(), phone: f.phone.trim(), order_date: f.order_date || null, issue_date: f.issue_date || todayLocal(),
    items, total: round2(f.totalManual ? parseMoney(f.total) : sumItems(items)), notes: (f.notes || "").trim(),
  };
};

export default function Receipts({ settings, setToast, intent, clearIntent }) {
  const [list, setList] = useState(null);
  const [err, setErr] = useState("");
  const [cfg, setCfg] = useState({ signature: "", company: {} });
  const [mode, setMode] = useState("list"); // list | pick | edit | view
  const [form, setForm] = useState(null);
  const [view, setView] = useState(null);
  const [q, setQ] = useState({ text: "", from: "", to: "", status: "" });
  const [showCfg, setShowCfg] = useState(false);

  async function load() {
    const { data, error } = await supabase.from("receipts").select("*").order("created_at", { ascending: false }).limit(2000);
    if (error) { setErr(error.message); setList([]); return; }
    setErr(""); setList(data);
  }
  useEffect(() => {
    load();
    supabase.from("admin_settings").select("data").eq("id", 1).maybeSingle().then(({ data }) => data?.data && setCfg((c) => ({ ...c, ...data.data })));
  }, []);
  // "Gerar recibo" vindo da Gestão de vendas
  useEffect(() => { if (intent?.order) { newFromOrder(intent.order); clearIntent?.(); } }, [intent]);

  async function saveCfg(next) {
    const { error } = await supabase.from("admin_settings").upsert({ id: 1, data: next, updated_at: new Date().toISOString() });
    if (error) return setToast("Não foi possível salvar: " + error.message);
    setCfg(next); setToast("Dados do recibo salvos");
  }

  function newManual() {
    setForm({ id: null, customer: "", phone: "", order_date: todayLocal(), issue_date: todayLocal(), items: [{ ...EMPTY_ITEM }], total: "0,00", totalManual: false, notes: "", order_id: null, order_number: null });
    setMode("edit");
  }
  function newFromOrder(o) {
    const d = receiptFromOrder(o);
    setForm({ ...toForm({ ...d, issue_date: todayLocal() }), id: null });
    setMode("edit");
  }

  if (list === null) return <p className="ad-muted">Carregando recibos…</p>;
  if (err && /relation|does not exist|schema cache/i.test(err)) {
    return (<><h1 className="ad-h1">Recibos</h1><p className="ad-alert">As tabelas de recibos ainda não foram criadas. Rode o arquivo <b>supabase/migration_recibos_gestao.sql</b> no SQL Editor do Supabase e recarregue esta página.</p></>);
  }

  const docProps = { logo: settings.logo, company: cfg.company, brand: settings };

  if (mode === "pick") return <PickOrder onBack={() => setMode("list")} onPick={newFromOrder} receipts={list} />;
  if (mode === "edit" && form) {
    return <Editor form={form} setForm={setForm} docProps={docProps} setToast={setToast}
      onCancel={() => setMode(form.id ? "view" : "list")}
      onSaved={(row) => { setList((l) => [row, ...l.filter((x) => x.id !== row.id)]); setView(row); setMode("view"); }} />;
  }
  if (mode === "view" && view) {
    return <Viewer r={view} docProps={docProps} setToast={setToast} onBack={() => { setMode("list"); setView(null); }}
      onEdit={() => { setForm(toForm(view)); setMode("edit"); }}
      onChanged={(row) => { setView(row); setList((l) => l.map((x) => (x.id === row.id ? row : x))); }} />;
  }

  const t = norm(q.text);
  const shown = list.filter((r) => (!t || norm(r.number).includes(t) || norm(r.customer).includes(t) || orderCode(r.order_number).includes(t))
    && (!q.from || r.issue_date >= q.from) && (!q.to || r.issue_date <= q.to) && (!q.status || r.status === q.status));
  const valid = shown.filter((r) => r.status !== "cancelado");

  return (
    <>
      <div className="ad-titlebar">
        <h1 className="ad-h1">Recibos</h1>
        <div className="ad-row">
          <button className="ad-btn" onClick={() => setMode("pick")}>+ Recibo de um pedido</button>
          <button className="ad-btn ghost" onClick={newManual}>+ Recibo manual</button>
        </div>
      </div>
      <p className="ad-note" style={{ marginBottom: "1rem" }}>Recibo comercial da loja para acompanhar o pedido. Não é nota fiscal. Emitir um recibo não cria uma nova venda nem altera o pedido.</p>

      <Card title="Dados do recibo" desc="Dados da empresa que aparecem no rodapé de todos os recibos. O campo de assinatura fica em branco para assinar à mão."
        aside={<button className="ad-btn ghost sm" onClick={() => setShowCfg(!showCfg)}>{showCfg ? "Fechar" : "Configurar"}</button>}>
        {showCfg && <ReceiptConfig cfg={cfg} onSave={saveCfg} />}
      </Card>

      <Card title={`${shown.length} recibo(s)`} desc={valid.length ? `Total dos recibos válidos nesta lista: ${brl(valid.reduce((a, r) => a + Number(r.total), 0))}` : undefined}>
        <div className="sv-filterbar">
          <input className="ad-input grow" placeholder="Buscar por número, cliente ou pedido" value={q.text} onChange={(e) => setQ({ ...q, text: e.target.value })} />
          <label className="sv-mini"><span>De</span><input type="date" className="ad-input" value={q.from} onChange={(e) => setQ({ ...q, from: e.target.value })} /></label>
          <label className="sv-mini"><span>Até</span><input type="date" className="ad-input" value={q.to} onChange={(e) => setQ({ ...q, to: e.target.value })} /></label>
          <select className="ad-input" value={q.status} onChange={(e) => setQ({ ...q, status: e.target.value })} aria-label="Situação">
            <option value="">Todas as situações</option><option value="emitido">Emitidos</option><option value="cancelado">Cancelados</option>
          </select>
        </div>
        {shown.length === 0 ? <p className="ad-muted">{list.length ? "Nenhum recibo encontrado com esses filtros." : "Nenhum recibo emitido ainda."}</p> : (
          <div className="sv-table-wrap">
            <table className="sv-table">
              <thead><tr><th>Número</th><th>Cliente</th><th>Emissão</th><th className="r">Total</th><th>Pedido</th><th>Situação</th><th /></tr></thead>
              <tbody>
                {shown.map((r) => (
                  <tr key={r.id} className={r.status === "cancelado" ? "off" : ""}>
                    <td><b>{r.number}</b></td><td>{r.customer}</td><td>{fmtDate(r.issue_date)}</td><td className="r">{brl(r.total)}</td>
                    <td>{r.order_number != null ? orderCode(r.order_number) : <span className="ad-muted">Manual</span>}</td>
                    <td><span className={`sv-tag ${r.status}`}>{r.status === "cancelado" ? "Cancelado" : "Emitido"}</span></td>
                    <td className="r"><button className="ad-btn ghost sm" onClick={() => { setView(r); setMode("view"); }}>Abrir</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </>
  );
}

function ReceiptConfig({ cfg, onSave }) {
  const [d, setD] = useState({ signature: cfg.signature || "", company: { ...COMPANY, ...(cfg.company || {}) } });
  const set = (k, v) => setD({ ...d, company: { ...d.company, [k]: v } });
  const F = [["name", "Nome da empresa"], ["slogan", "Slogan"], ["owner", "Responsável"], ["address", "Endereço"], ["whatsapp", "WhatsApp"], ["instagram", "Instagram"]];
  return (
    <>
      <div className="ad-grid2">{F.map(([k, l]) => <Field key={k} label={l}><input value={d.company[k] || ""} inputMode={k === "whatsapp" ? "tel" : undefined} placeholder={k === "whatsapp" ? "(41) 99999-9999" : undefined} onChange={(e) => set(k, e.target.value)} onBlur={k === "whatsapp" ? (e) => set(k, formatPhone(e.target.value)) : undefined} /></Field>)}</div>
      <div className="ad-row end"><button className="ad-btn" onClick={() => onSave(d)}>Salvar dados do recibo</button></div>
    </>
  );
}

function PickOrder({ onBack, onPick, receipts }) {
  const [orders, setOrders] = useState(null);
  const [q, setQ] = useState("");
  useEffect(() => {
    supabase.from("orders").select("id,number,customer,phone,created_at,items,total,status,source").order("created_at", { ascending: false }).limit(2000)
      .then(({ data, error }) => setOrders(error ? [] : data));
  }, []);
  const count = useMemo(() => { const m = {}; receipts.forEach((r) => { if (r.order_id) m[r.order_id] = (m[r.order_id] || 0) + 1; }); return m; }, [receipts]);
  const t = norm(q);
  const shown = (orders || []).filter((o) => !t || norm(o.customer).includes(t) || String(o.number || "").includes(t.replace(/^#?0*/, "")) || orderCode(o.number).includes(t));
  return (
    <>
      <div className="ad-titlebar"><h1 className="ad-h1">Escolha o pedido</h1><button className="ad-btn ghost" onClick={onBack}>Voltar</button></div>
      <Card title="Pedidos da loja" desc="Os dados do pedido são copiados para o recibo. Depois você pode editar tudo; o pedido original não muda.">
        <input className="ad-input" placeholder="Buscar pelo nome do cliente ou número do pedido" value={q} onChange={(e) => setQ(e.target.value)} autoFocus />
        {orders === null ? <p className="ad-muted">Carregando pedidos…</p> : shown.length === 0 ? <p className="ad-muted">Nenhum pedido encontrado.</p> : (
          <ul className="sv-picklist">
            {shown.map((o) => (
              <li key={o.id}>
                <button onClick={() => onPick(o)}>
                  <span className="sv-code">{orderCode(o.number)}</span>
                  <strong>{o.customer}</strong>
                  <span className="ad-muted">{fmtDate(o.created_at)} · {(o.items || []).length} item(ns) · {STATUS_LABEL[o.status]}{o.source === "manual" ? " · manual" : ""}{count[o.id] ? ` · ${count[o.id]} recibo(s) já emitido(s)` : ""}</span>
                  <b>{brl(o.total)}</b>
                </button>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </>
  );
}

function Editor({ form, setForm, docProps, onCancel, onSaved, setToast }) {
  const [busy, setBusy] = useState(false);
  const [picker, setPicker] = useState(false);
  const [error, setError] = useState("");
  const set = (patch) => setForm((f) => {
    const n = { ...f, ...patch };
    if (!n.totalManual) n.total = moneyInput(sumItems(n.items));
    return n;
  });
  const setItem = (i, patch, recalc = true) => {
    const items = form.items.map((it, j) => {
      if (j !== i) return it;
      const n = { ...it, ...patch };
      if (recalc) n.subtotal = moneyInput(lineSubtotal(n));
      return n;
    });
    set({ items });
  };
  const preview = { ...fromForm(form), number: form.number, order_number: form.order_number, status: form.status || "emitido" };
  const autoTotal = sumItems(form.items);

  async function save() {
    setError("");
    const data = fromForm(form);
    if (data.customer.length < 2) return setError("Informe o nome do cliente.");
    if (!data.items.length) return setError("Adicione pelo menos um produto com descrição.");
    if (data.items.some((it) => !it.description)) return setError("Toda linha com valor precisa de uma descrição.");
    if (data.items.some((it) => it.qty <= 0)) return setError("A quantidade precisa ser maior que zero.");
    setBusy(true);
    const res = form.id
      ? await supabase.from("receipts").update(data).eq("id", form.id).select().single()
      : await supabase.from("receipts").insert({ ...data, order_id: form.order_id || null }).select().single();
    setBusy(false);
    if (res.error) return setError("Não foi possível salvar: " + res.error.message);
    setToast(form.id ? "Recibo atualizado" : `Recibo ${res.data.number} emitido`);
    onSaved(res.data);
  }

  return (
    <div className="sv-editor">
      <div>
        <div className="ad-titlebar">
          <h1 className="ad-h1">{form.id ? `Editar recibo ${form.number}` : "Novo recibo"}</h1>
          <button className="ad-btn ghost" onClick={onCancel}>Cancelar</button>
        </div>
        {form.order_number != null && <p className="ad-note" style={{ marginBottom: "1rem" }}>Gerado a partir do pedido {orderCode(form.order_number)}. As mudanças valem só para este recibo.</p>}
        {!form.id && <p className="ad-note" style={{ marginBottom: "1rem" }}>O número é gerado automaticamente ao salvar.</p>}
        <Card title="Cliente e datas">
          <div className="ad-grid2">
            <Field label="Nome do cliente"><input value={form.customer} maxLength={120} onChange={(e) => set({ customer: e.target.value })} /></Field>
            <Field label="Telefone"><input inputMode="tel" value={form.phone} maxLength={30} onChange={(e) => set({ phone: e.target.value })} onBlur={(e) => set({ phone: formatPhone(e.target.value) })} placeholder="(41) 99999-9999" /></Field>
            <Field label="Data do pedido"><input type="date" value={form.order_date || ""} onChange={(e) => set({ order_date: e.target.value })} /></Field>
            <Field label="Data de emissão"><input type="date" value={form.issue_date || ""} onChange={(e) => set({ issue_date: e.target.value })} /></Field>
          </div>
        </Card>
        <Card title="Produtos" desc="O subtotal é calculado ao mudar quantidade ou valor, mas pode ser ajustado à mão.">
          <div className="sv-items">
            <div className="sv-item head"><span>Descrição</span><span>Qtd</span><span>Valor unit. (R$)</span><span>Subtotal (R$)</span><span /></div>
            {form.items.map((it, i) => (
              <div className="sv-item" key={i}>
                <textarea rows={2} className="ad-input" placeholder="Descrição do produto" value={it.description} onChange={(e) => setItem(i, { description: e.target.value }, false)} aria-label={`Descrição ${i + 1}`} />
                <input className="ad-input" inputMode="decimal" value={it.qty} onChange={(e) => setItem(i, { qty: e.target.value })} aria-label="Quantidade" />
                <input className="ad-input" inputMode="decimal" value={it.unit} placeholder="0,00" onChange={(e) => setItem(i, { unit: e.target.value })} onBlur={(e) => setItem(i, { unit: moneyInput(parseMoney(e.target.value)) })} aria-label="Valor unitário" />
                <input className="ad-input" inputMode="decimal" value={it.subtotal} onChange={(e) => setItem(i, { subtotal: e.target.value }, false)} onBlur={(e) => setItem(i, { subtotal: moneyInput(parseMoney(e.target.value)) }, false)} aria-label="Subtotal" />
                <button className="ad-icon danger" title="Remover linha" onClick={() => set({ items: form.items.length > 1 ? form.items.filter((_, j) => j !== i) : [{ ...EMPTY_ITEM }] })}>✕</button>
              </div>
            ))}
          </div>
          <div className="sv-add-row">
            <button className="ad-btn" onClick={() => setPicker(true)}>+ Adicionar do catálogo</button>
            <button className="ad-btn ghost" onClick={() => set({ items: [...form.items, { ...EMPTY_ITEM }] })}>+ Escrever produto manualmente</button>
          </div>
          {picker && (
            <CatalogPicker onClose={() => setPicker(false)} onAdd={(item) => {
              // a linha vazia inicial é substituída; nas demais, o produto entra no fim da lista
              const blank = (it) => !String(it.description || "").trim() && !parseMoney(it.unit);
              const items = form.items.filter((it) => !blank(it));
              set({ items: [...items, item] }); setPicker(false); setToast("Produto adicionado ao recibo");
            }} />
          )}
        </Card>
        <Card title="Total e observações">
          <label className="ad-check"><input type="checkbox" checked={!!form.totalManual} onChange={(e) => set({ totalManual: e.target.checked, total: moneyInput(autoTotal) })} /> Ajustar o total manualmente (ex.: desconto)</label>
          <div className="ad-grid2">
            <Field label="Total do pedido (R$)" hint={form.totalManual ? `Soma dos produtos: ${brl(autoTotal)}` : "Soma automática dos subtotais."}>
              <input inputMode="decimal" value={form.total} disabled={!form.totalManual} onChange={(e) => setForm({ ...form, total: e.target.value })} onBlur={(e) => setForm({ ...form, total: moneyInput(parseMoney(e.target.value)) })} />
            </Field>
            <Field label="Observações (opcional)" hint="Aparece no recibo, abaixo do total."><textarea rows={3} maxLength={500} value={form.notes || ""} onChange={(e) => set({ notes: e.target.value })} /></Field>
          </div>
        </Card>
        {error && <p className="ad-err" role="alert">{error}</p>}
        <div className="ad-savebar static">
          <button className="ad-btn ghost" onClick={onCancel} disabled={busy}>Cancelar</button>
          <button className="ad-btn" onClick={save} disabled={busy}>{busy ? "Salvando…" : form.id ? "Salvar alterações" : "Emitir recibo"}</button>
        </div>
      </div>
      <div className="sv-preview"><p className="ad-muted">Prévia</p><FitDoc r={preview} docProps={docProps} /></div>
    </div>
  );
}

// mostra o documento A4 reduzido para caber na largura disponível
function FitDoc({ r, docProps, max = 1 }) {
  const ref = useRef(); const [w, setW] = useState(0);
  useEffect(() => {
    const el = ref.current; if (!el) return;
    const ro = new ResizeObserver(() => setW(el.clientWidth)); ro.observe(el); setW(el.clientWidth);
    return () => ro.disconnect();
  }, []);
  return <div ref={ref} className="sv-fit">{w > 0 && <ReceiptDocument r={r} {...docProps} scale={Math.min(max, w / PAGE_W)} />}</div>;
}

function Viewer({ r, docProps, onBack, onEdit, onChanged, setToast }) {
  const [busy, setBusy] = useState("");
  const [hist, setHist] = useState(null);
  const [cancelBox, setCancelBox] = useState(false);
  const [reason, setReason] = useState("");
  const [waLink, setWaLink] = useState("");
  const msg = `Olá, ${(r.customer || "").split(" ")[0]}! Segue o recibo nº ${r.number} da Gio Essenza. Total: ${brl(r.total)}. Obrigada pela preferência! 💚`;

  const [paper, setPaperState] = useState("a4");
  useEffect(() => { setPaperState(readPaper()); }, []);
  const setPaper = (v) => { setPaperState(v); try { localStorage.setItem(PAPER_KEY, v); } catch {} };
  const [margin, setMarginState] = useState(true);
  useEffect(() => { setMarginState(readMargin()); }, []);
  const setMargin = (v) => { setMarginState(v); try { localStorage.setItem(MARGIN_KEY, v ? "1" : "0"); } catch {} };
  async function pdfBlob() {
    await document.fonts?.ready;
    return buildReceiptPdf({ r, ...docProps, paper, margin });
  }
  function download(blob) {
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = fileName(r, paper);
    document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
  }
  async function doPdf() {
    setBusy("pdf");
    try { download(await pdfBlob()); setToast("PDF baixado"); } catch (e) { setToast("Erro ao gerar o PDF: " + e.message); }
    setBusy("");
  }
  /* Imprimir: no celular/tablet gera o PDF e abre a lista de aplicativos do aparelho
     (ex.: app da impressora Epson), sem passar pela tela de impressão do navegador.
     No computador, usa a impressão normal do navegador. */
  const [printFile, setPrintFile] = useState(null);
  async function sharePrint(file) {
    try { await navigator.share({ files: [file], title: `Recibo ${r.number}` }); setPrintFile(null); }
    catch (e) {
      if (e.name === "AbortError") { setPrintFile(null); return; }
      if (e.name === "NotAllowedError") { setPrintFile(file); return; } // o aparelho pede um novo toque
      throw e;
    }
  }
  async function doPrint() {
    const touch = window.matchMedia?.("(pointer: coarse)").matches;
    if (!touch || !navigator.canShare) { printSize(paper, margin); return window.print(); }
    setBusy("print");
    try {
      const blob = await pdfBlob();
      const file = new File([blob], fileName(r, paper), { type: "application/pdf" });
      if (navigator.canShare({ files: [file] })) await sharePrint(file);
      else { download(blob); setToast("PDF baixado. Abra pela notificação e escolha o app da impressora."); }
    } catch (e) { setToast("Erro ao preparar a impressão: " + e.message); }
    setBusy("");
  }
  async function doWhats() {
    setBusy("wa"); setWaLink("");
    try {
      const blob = await pdfBlob();
      const file = new File([blob], fileName(r, paper), { type: "application/pdf" });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        try { await navigator.share({ files: [file], text: msg }); setBusy(""); return; } catch (e) { if (e.name === "AbortError") { setBusy(""); return; } }
      }
      download(blob);
      const n = waNumber(r.phone);
      setWaLink(`https://api.whatsapp.com/send?${n ? `phone=${n}&` : ""}text=${encodeURIComponent(msg)}`);
    } catch (e) { setToast("Erro ao gerar o PDF: " + e.message); }
    setBusy("");
  }
  async function loadHist() {
    if (hist) return setHist(null);
    const { data } = await supabase.from("receipt_events").select("*").eq("receipt_id", r.id).order("at");
    setHist(data || []);
  }
  async function setStatus(status) {
    const { data, error } = await supabase.from("receipts").update({ status, cancel_reason: status === "cancelado" ? reason.trim() : r.cancel_reason }).eq("id", r.id).select().single();
    if (error) return setToast(error.message);
    onChanged(data); setHist(null); setCancelBox(false); setReason("");
    setToast(status === "cancelado" ? `Recibo ${r.number} cancelado (o número não será reutilizado)` : `Recibo ${r.number} reativado`);
  }

  return (
    <>
      <div className="ad-titlebar">
        <h1 className="ad-h1">Recibo {r.number} {r.status === "cancelado" && <span className="sv-tag cancelado">Cancelado</span>}</h1>
        <button className="ad-btn ghost" onClick={onBack}>Voltar à lista</button>
      </div>
      <div className="sv-paper" role="radiogroup" aria-label="Tamanho do papel">
        <span>Tamanho do papel:</span>
        {[["a4", "A4"], ["a5", "A5"]].map(([v, l]) => (
          <button key={v} type="button" role="radio" aria-checked={paper === v} className={paper === v ? "on" : ""} onClick={() => setPaper(v)}>{l}</button>
        ))}
        <label className="sv-margin"><input type="checkbox" checked={margin} onChange={(e) => setMargin(e.target.checked)} /> Margem de segurança (evita corte na impressora)</label>
        <small>Vale para Baixar PDF, Imprimir e WhatsApp. Na impressora, escolha o mesmo tamanho e escala 100% (tamanho real).</small>
      </div>
      <div className="ad-row sv-actions">
        <button className="ad-btn" onClick={doPdf} disabled={!!busy}>{busy === "pdf" ? "Gerando PDF…" : "Baixar PDF"}</button>
        <button className="ad-btn ghost" onClick={doPrint} disabled={!!busy}>{busy === "print" ? "Preparando…" : "Imprimir"}</button>
        <button className="ad-btn ghost" onClick={doWhats} disabled={!!busy}>{busy === "wa" ? "Preparando…" : "Enviar pelo WhatsApp"}</button>
        <button className="ad-btn ghost" onClick={onEdit}>Editar</button>
        <button className="ad-btn ghost" onClick={loadHist}>{hist ? "Ocultar histórico" : "Histórico"}</button>
        {r.status === "cancelado"
          ? <button className="ad-btn ghost" onClick={() => setStatus("emitido")}>Reativar</button>
          : <button className="ad-btn ghost danger" onClick={() => setCancelBox(true)}>Cancelar recibo</button>}
      </div>
      {printFile && (
        <p className="ad-alert" style={{ margin: "0 0 1rem" }}>
          PDF pronto. <button className="ad-btn" style={{ marginLeft: ".5rem" }} onClick={() => sharePrint(printFile).catch((e) => setToast("Erro: " + e.message))}>Escolher o app da impressora</button>
        </p>
      )}
      {waLink && <p className="ad-alert" style={{ margin: "0 0 1rem" }}>PDF baixado. <a href={waLink} target="_blank" rel="noreferrer"><b>Abrir a conversa no WhatsApp</b></a> e anexe o arquivo.</p>}
      {r.status === "cancelado" && r.cancel_reason && <p className="ad-note warn" style={{ marginBottom: "1rem" }}>Motivo do cancelamento: {r.cancel_reason}</p>}
      {cancelBox && (
        <div className="ad-modal crop" role="dialog" aria-label="Cancelar recibo">
          <div className="crop-panel">
            <h2>Cancelar o recibo {r.number}?</h2>
            <p className="ad-muted">O recibo continua no histórico, marcado como cancelado, e o número {r.number} não será usado de novo. O pedido de origem não muda.</p>
            <textarea className="ad-input" rows={3} placeholder="Motivo (opcional)" value={reason} onChange={(e) => setReason(e.target.value)} />
            <div className="ad-row end"><button className="ad-btn ghost" onClick={() => setCancelBox(false)}>Voltar</button><button className="ad-btn danger" onClick={() => setStatus("cancelado")}>Cancelar recibo</button></div>
          </div>
        </div>
      )}
      {hist && (
        <Card title="Histórico do recibo">
          {hist.length === 0 ? <p className="ad-muted">Sem registros.</p> : (
            <ul className="sv-hist">
              {hist.map((h) => (
                <li key={h.id}><b>{KIND_LABEL[h.kind] || h.kind}</b> <span className="ad-muted">{fmtDT(h.at)}</span>
                  {h.kind !== "emitido" && Object.keys(h.changes || {}).length > 0 && <span> — alterado: {Object.keys(h.changes).map((k) => FIELD_LABEL[k] || k).join(", ")}</span>}
                  {h.kind === "emitido" && <span> — total {brl(h.changes?.total)}{h.changes?.pedido ? `, pedido ${orderCode(h.changes.pedido)}` : ", manual"}</span>}
                </li>
              ))}
            </ul>
          )}
        </Card>
      )}
      <FitDoc r={r} docProps={docProps} />
      {/* cópia em tamanho real, fora da tela: usada para imprimir e gerar o PDF */}
      <ReceiptDocument r={r} {...docProps} portal />
    </>
  );
}
