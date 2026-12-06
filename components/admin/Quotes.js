"use client";
/* Painel → Orçamentos: papelaria personalizada (aproveitamento da folha), encadernação (receitas),
   insumos, papéis vendidos por folha e custos e regras. */
import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/lib/supabase";
import { brl } from "@/lib/data";
import { withTopo } from "@/lib/topo";
import { Card, Field } from "./ui";
import { num, round2, unitCost, baseCost, lossOf, applyLoss, withConfig, rates, suggested, itemsCost, recipeCost, layout, sheetQuote, usableArea, markZone, DEFAULT_CONFIG } from "@/lib/orc";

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

/* ---------- orçamento para o cliente (qualquer produto) ----------
   Um produto (ex.: "Lembrancinha caixa milk") × quantidade de unidades, montado com:
   • partes impressas: peças por unidade, tamanho e papel → folhas pela área do Silhouette, cobradas pelo preço da folha;
   • insumos da base e itens avulsos (custo por unidade) + tempo de montagem → custo ÷ (1 − margem − comissão).
   O cliente recebe só o preço; folhas, custo e lucro ficam no painel. */
const PRINT = { name: "Adesivo", shape: "ret", w: "", h: "", per: "1", paper: "" };
const EMPTY = { title: "", units: "", details: "", customer: "", phone: "", prints: [PRINT], items: [], extras: [], minutes: "", margin: "", final: "" };
const clone = (o) => JSON.parse(JSON.stringify(o));

function calcQuote(f, db) {
  const { cfg, insumos } = db;
  const papers = db.papers.filter((p) => p.active);
  const { hour, fixedHour } = rates(cfg);
  const units = Math.max(0, Math.floor(num(f.units)));
  const prints = f.prints.map((p) => {
    const paper = papers.find((x) => x.id === p.paper) || papers[0];
    const round = p.shape === "red";
    const w = num(p.w) * 10, h = (round ? num(p.w) : num(p.h)) * 10;
    const L = w > 0 && h > 0 ? layout(cfg.sheet, w, h, round) : null;
    const pieces = units * Math.max(0, Math.floor(num(p.per)));
    const sheets = L && L.per && pieces ? Math.ceil(pieces / L.per) : 0;
    return { ...p, paper, round, L, pieces, sheets, spare: sheets && L ? sheets * L.per - pieces : 0,
      price: sheets * num(paper?.price_sheet), mat: sheets * itemsCost(paper?.items, insumos).total, minutes: sheets * num(paper?.minutes_sheet) };
  });
  const sheets = prints.reduce((t, p) => t + p.sheets, 0);
  const printPrice = prints.reduce((t, p) => t + p.price, 0);
  const printMat = prints.reduce((t, p) => t + p.mat, 0);
  const printMin = sheets ? num(cfg.prepMinutes) + prints.reduce((t, p) => t + p.minutes, 0) : 0;
  const ins = itemsCost(f.items, insumos).total * units;
  const extra = f.extras.reduce((t, e) => t + num(e.cost), 0) * units;
  const asmMin = num(f.minutes) * units;
  const margin = f.margin === "" ? num(cfg.margin) : num(f.margin);
  const otherCost = ins + extra + (asmMin / 60) * (hour + fixedHour);
  const otherPrice = otherCost > 0 ? suggested(otherCost, margin, cfg.commission) : 0;
  const auto = round2(printPrice + otherPrice);
  const total = num(f.final) > 0 ? round2(num(f.final)) : auto;
  const minutes = printMin + asmMin;
  const labor = (minutes / 60) * hour, fixed = (minutes / 60) * fixedHour;
  const cost = printMat + ins + extra + labor + fixed;
  return { units, prints, sheets, printPrice, printMat, ins, extra, minutes, labor, fixed, cost, margin, otherPrice, auto, total,
    each: units ? total / units : 0, profit: total - cost, profitPct: total > 0 ? ((total - cost) / total) * 100 : 0 };
}

function printDesc(p) {
  const size = p.round ? `${fmt(p.w, 1)} cm de diâmetro` : `${fmt(p.w, 1)} × ${fmt(p.h, 1)} cm`;
  return `${p.name || "Impressão"} ${p.round ? "redondo " : ""}${size}${num(p.per) > 1 ? ` (${num(p.per)} por unidade)` : ""} — ${p.paper?.name || ""}`;
}

function Papelaria({ db, setToast, storeName }) {
  const { cfg, insumos } = db;
  const papers = db.papers.filter((p) => p.active);
  const [f, setF] = useState(() => clone(EMPTY));
  const [show, setShow] = useState(0); // parte impressa desenhada no resultado
  const set = (o) => setF((x) => ({ ...x, ...o }));
  const setPrint = (k, o) => setF((x) => ({ ...x, prints: x.prints.map((p, j) => (j === k ? { ...p, ...o } : p)) }));
  const Q = calcQuote(f, db);
  const P = Q.prints[Math.min(show, Q.prints.length - 1)];
  const ok = Q.units > 0 && Q.total > 0 && !Q.prints.some((p) => p.w && (!p.L || !p.L.per));
  const [quotes, setQuotes] = useState(null);
  const loadQuotes = () => supabase.from("orc_quotes").select("*").order("created_at", { ascending: false }).limit(50).then(({ data }) => setQuotes(data || []));
  useEffect(() => { loadQuotes(); }, []);

  const title = f.title.trim() || (Q.prints.length === 1 && Q.prints[0].sheets ? printDesc(Q.prints[0]) : "Produto personalizado");
  const msg = (q) => [`Olá${q.customer ? `, ${q.customer.trim()}` : ""}! 😊`, `Segue o orçamento${storeName ? ` da *${storeName}*` : ""}:`, "",
    `• ${q.units} × ${q.title}${q.units > 1 ? ` — ${brl(q.total / q.units)} cada` : ""}`, ...(q.details ? [q.details.trim()] : []),
    `*Total: ${brl(q.total)}*`, "", "Qualquer dúvida, estou à disposição."].join("\n");
  const waUrl = (q) => { const d = String(q.phone || "").replace(/\D/g, ""); return `https://wa.me/${d ? (d.length <= 11 ? "55" + d : d) : ""}?text=${encodeURIComponent(msg(q))}`; };
  const current = { customer: f.customer, phone: f.phone, units: Q.units, title, details: f.details, total: Q.total };

  async function save() {
    if (!ok) return;
    const row = { kind: "livre", customer: f.customer.trim(), phone: f.phone.trim(), total: Q.total, sheets: Q.sheets,
      data: { desc: `${Q.units} × ${title}`, title, units: Q.units, details: f.details, cost: round2(Q.cost), profit: round2(Q.profit),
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
    if (!q.data?.form) return setToast("Esse orçamento é antigo e não pode ser reaberto.");
    setF({ ...clone(EMPTY), ...clone(q.data.form) }); setShow(0); window.scrollTo({ top: 0, behavior: "smooth" });
    setToast(`Orçamento nº ${q.number} aberto — altere e salve como novo`);
  }

  if (!papers.length) return <p className="ad-alert">Cadastre ao menos um papel em “Papéis por folha”.</p>;
  return (
    <>
      <div className="q-calc">
        <div className="q-col">
          <Card title="Produto" desc="Qualquer produto de papelaria ou lembrancinha, mesmo que não esteja no site.">
            <Field label="O que o cliente pediu"><input value={f.title} onChange={(e) => set({ title: e.target.value })} placeholder="Ex.: Lembrancinha caixa milk, adesivo, tag…" /></Field>
            <div className="ad-grid2">
              <Field label="Quantidade (unidades)"><input inputMode="numeric" value={f.units} onChange={(e) => set({ units: e.target.value })} placeholder="20" /></Field>
              <Field label="Cliente (opcional)"><input value={f.customer} onChange={(e) => set({ customer: e.target.value })} /></Field>
            </div>
            <div className="ad-grid2">
              <Field label="WhatsApp (opcional)"><input inputMode="tel" value={f.phone} onChange={(e) => set({ phone: e.target.value })} placeholder="(41) 99999-9999" /></Field>
              <Field label="Detalhes para o cliente (opcional)"><input value={f.details} onChange={(e) => set({ details: e.target.value })} placeholder="Ex.: tema safári, com nome" /></Field>
            </div>
          </Card>

          <Card title="Partes impressas" desc="Cada parte que vai para a folha (adesivo, tag, rótulo, caixinha…). As folhas seguem a área de corte do Silhouette e são cobradas pelo preço do papel.">
            {f.prints.map((p, k) => {
              const R = Q.prints[k], round = p.shape === "red";
              return (
                <div key={k} className={`q-print ${show === k ? "on" : ""}`} onFocus={() => setShow(k)} onClick={() => setShow(k)}>
                  <div className="q-print-head">
                    <input className="q-print-name" value={p.name} onChange={(e) => setPrint(k, { name: e.target.value })} placeholder="Nome da parte" aria-label="Nome da parte impressa" />
                    <button className="ad-btn ghost sm danger" onClick={(e) => { e.stopPropagation(); set({ prints: f.prints.filter((_, j) => j !== k) }); setShow(0); }} aria-label="Remover parte">✕</button>
                  </div>
                  <div className="ad-seg q-shape">
                    <button className={!round ? "on" : ""} onClick={() => setPrint(k, { shape: "ret" })}>Retangular</button>
                    <button className={round ? "on" : ""} onClick={() => setPrint(k, { shape: "red" })}>Redondo</button>
                  </div>
                  <div className="q-print-grid">
                    {round ? <Field label="Diâmetro (cm)"><input inputMode="decimal" value={p.w} onChange={(e) => setPrint(k, { w: e.target.value })} placeholder="5" /></Field> : <>
                      <Field label="Largura (cm)"><input inputMode="decimal" value={p.w} onChange={(e) => setPrint(k, { w: e.target.value })} placeholder="5" /></Field>
                      <Field label="Altura (cm)"><input inputMode="decimal" value={p.h} onChange={(e) => setPrint(k, { h: e.target.value })} placeholder="6" /></Field>
                    </>}
                    <Field label="Peças por unidade"><input inputMode="numeric" value={p.per} onChange={(e) => setPrint(k, { per: e.target.value })} placeholder="1" /></Field>
                  </div>
                  <Field label="Papel"><select value={R.paper?.id} onChange={(e) => setPrint(k, { paper: e.target.value })}>{papers.map((x) => <option key={x.id} value={x.id}>{x.name} — {brl(x.price_sheet)} a folha</option>)}</select></Field>
                  {R.L && (R.L.per ? <p className="q-print-res">{R.L.per} por folha{R.sheets ? <> · <strong>{R.sheets} folha{R.sheets > 1 ? "s" : ""}</strong> · {brl(R.price)}</> : ""}</p>
                    : <p className="ad-alert">Não cabe na área de corte ({fmt(usableArea(cfg.sheet).w / 10, 1)} × {fmt(usableArea(cfg.sheet).h / 10, 1)} cm).</p>)}
                </div>
              );
            })}
            <button className="ad-link" onClick={() => { set({ prints: [...f.prints, { ...PRINT, name: "" }] }); setShow(f.prints.length); }}>+ Adicionar parte impressa</button>
          </Card>

          <Card title="Materiais e montagem (por unidade)" desc="O que vai em cada unidade além da impressão. Entra no preço pelo custo + margem.">
            <ItemsEditor items={f.items} setItems={(items) => set({ items })} insumos={insumos} />
            <div className="q-extras">
              <p className="q-sub">Itens fora da base (comprados só para esse pedido)</p>
              {f.extras.map((e, k) => (
                <div key={k} className="q-item fixed">
                  <input value={e.name} onChange={(ev) => set({ extras: f.extras.map((x, j) => (j === k ? { ...x, name: ev.target.value } : x)) })} placeholder="Ex.: caixinha acrílica" aria-label="Item" />
                  <input inputMode="decimal" value={e.cost} onChange={(ev) => set({ extras: f.extras.map((x, j) => (j === k ? { ...x, cost: ev.target.value } : x)) })} placeholder="R$ por unidade" aria-label="Custo por unidade" />
                  <button className="ad-btn ghost sm danger" onClick={() => set({ extras: f.extras.filter((_, j) => j !== k) })} aria-label="Remover">✕</button>
                </div>
              ))}
              <button className="ad-link" onClick={() => set({ extras: [...f.extras, { name: "", cost: "" }] })}>+ Adicionar item avulso</button>
            </div>
            <div className="ad-grid2">
              <Field label="Montagem por unidade (min)" hint="Cortar, dobrar, colar, embalar…"><input inputMode="decimal" value={f.minutes} onChange={(e) => set({ minutes: e.target.value })} placeholder="0" /></Field>
              <Field label="Margem deste orçamento (%)" hint={`Vazio = padrão (${pct(cfg.margin)})`}><input inputMode="decimal" value={f.margin} onChange={(e) => set({ margin: e.target.value })} placeholder={String(cfg.margin)} /></Field>
            </div>
          </Card>
        </div>

        <div className="q-sticky"><Card title="Resultado">
          <div className="q-result">
            <div>
              <SheetSvg sheet={cfg.sheet} L={P?.L?.per ? P.L : null} />
              {P?.L?.per ? <p className="ad-muted q-small q-center">{P.name || "Parte impressa"}: {P.L.per} por folha{P.L.rotated ? " (deitada)" : ""}{P.L.alt.per !== P.L.per ? ` · na outra posição ${P.L.alt.per}` : ""}</p> : null}
            </div>
            <div className="q-nums">
              {!Q.units ? <p className="ad-muted">Informe a quantidade de unidades.</p> : Q.total <= 0 ? <p className="ad-muted">Adicione uma parte impressa, materiais ou tempo de montagem.</p> : <>
                {Q.sheets > 0 && <p className="q-big"><strong>{Q.sheets}</strong> folha{Q.sheets > 1 ? "s" : ""} no total</p>}
                <p className="q-price">Preço ao cliente <strong>{brl(Q.total)}</strong></p>
                {Q.units > 1 && <p className="ad-muted">{brl(Q.each)} cada ({Q.units} unidades)</p>}
                <dl className="q-dl">
                  {Q.prints.filter((p) => p.sheets).map((p, k) => <div key={k}><dt>{p.name || "Impressão"}: {p.sheets} folha{p.sheets > 1 ? "s" : ""} × {brl(p.paper?.price_sheet)}</dt><dd>{brl(p.price)}</dd></div>)}
                  {Q.otherPrice > 0 && <div><dt>Materiais e montagem (margem {pct(Q.margin)})</dt><dd>{brl(Q.otherPrice)}</dd></div>}
                </dl>
                <Field label="Ajustar preço final (opcional)" hint={num(f.final) > 0 ? `Calculado: ${brl(Q.auto)}` : "Para arredondar ou dar desconto"}><input inputMode="decimal" value={f.final} onChange={(e) => set({ final: e.target.value })} placeholder={fmt(Q.auto)} /></Field>
                <dl className="q-dl">
                  <div><dt>Papel e tinta</dt><dd>{brl(Q.printMat)}</dd></div>
                  {Q.ins > 0 && <div><dt>Insumos</dt><dd>{brl(Q.ins)}</dd></div>}
                  {Q.extra > 0 && <div><dt>Itens avulsos</dt><dd>{brl(Q.extra)}</dd></div>}
                  <div><dt>Mão de obra ({fmt(Q.minutes, 0)} min)</dt><dd>{brl(Q.labor)}</dd></div>
                  <div><dt>Contas fixas</dt><dd>{brl(Q.fixed)}</dd></div>
                  <div className="tot"><dt>Custo real</dt><dd>{brl(Q.cost)}</dd></div>
                  <div className={`tot ${Q.profit < 0 ? "neg" : ""}`}><dt>Lucro</dt><dd>{brl(Q.profit)} ({pct(Q.profitPct)})</dd></div>
                </dl>
                <p className="ad-muted q-small">O cliente vê só o preço. Folhas, custo e lucro ficam só para você.</p>
                <div className="ad-row">
                  <button className="ad-btn" onClick={save} disabled={!ok}>Salvar orçamento</button>
                  <a className="ad-btn ghost" href={waUrl(current)} target="_blank" rel="noopener noreferrer">Enviar pelo WhatsApp</a>
                  <button className="ad-btn ghost" onClick={() => { setF(clone(EMPTY)); setShow(0); }}>Limpar</button>
                </div>
              </>}
            </div>
          </div>
        </Card></div>
      </div>

      <Card title="Orçamentos salvos">
        {quotes === null ? <p className="ad-muted">Carregando…</p> : !quotes.length ? <p className="ad-muted">Nenhum orçamento salvo ainda.</p> : (
          <ul className="ad-plist ad-gallist">
            {quotes.map((q) => (
              <li key={q.id}>
                <div className="ad-pinfo">
                  <strong>Nº {q.number} · {brl(q.total)}{q.customer ? ` · ${q.customer}` : ""}</strong>
                  <span className="ad-muted">{q.data?.desc}{q.sheets ? ` · ${q.sheets} folha(s)` : ""} · {new Date(q.created_at).toLocaleDateString("pt-BR")}</span>
                </div>
                <div className="ad-pactions">
                  {q.data?.form && <button className="ad-btn ghost sm" onClick={() => open(q)}>Abrir</button>}
                  <a className="ad-btn ghost sm" href={waUrl({ ...q, units: q.data?.units || 1, title: q.data?.title || q.data?.desc, details: q.data?.details })} target="_blank" rel="noopener noreferrer">WhatsApp</a>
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
function ItemsEditor({ items, setItems, insumos }) {
  const by = Object.fromEntries(insumos.map((i) => [i.id, i]));
  const c = itemsCost(items, insumos);
  return (
    <div className="q-items">
      {items.map((it, k) => {
        const ins = by[it.insumo_id];
        return (
          <div key={k} className="q-item">
            <select value={it.insumo_id || ""} onChange={(e) => setItems(items.map((x, j) => (j === k ? { ...x, insumo_id: e.target.value } : x)))}>
              {!ins && <option value="">Escolha o insumo…</option>}
              {CATS.map(([cat, lab]) => <optgroup key={cat} label={lab}>{insumos.filter((i) => i.category === cat).map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}</optgroup>)}
            </select>
            <input inputMode="decimal" value={it.qty} onChange={(e) => setItems(items.map((x, j) => (j === k ? { ...x, qty: e.target.value } : x)))} aria-label="Quantidade" />
            <span className="q-item-cost">{ins ? `× ${brl(unitCost(ins))} = ${brl(c.lines[k].total)}` : ""}</span>
            <button className="ad-btn ghost sm danger" onClick={() => setItems(items.filter((_, j) => j !== k))} aria-label="Remover">✕</button>
          </div>
        );
      })}
      <button className="ad-link" onClick={() => setItems([...items, { insumo_id: "", qty: 1 }])}>+ Adicionar insumo</button>
      <p className="q-items-tot">Materiais: <strong>{brl(c.total)}</strong></p>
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
    <Card title="Papéis vendidos por folha" desc="Preço da folha avulsa que o cliente paga e o que você gasta em cada folha impressa (papel, tinta…)."
      aside={<button className="ad-btn" onClick={() => setEdit({ name: "", price_sheet: 14, minutes_sheet: 5, items: [], active: true })}>+ Novo papel</button>}>
      {edit ? (
        <div className="q-form">
          <Field label="Nome"><input value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} /></Field>
          <div className="ad-grid2">
            <Field label="Preço da folha ao cliente (R$)"><input inputMode="decimal" value={edit.price_sheet} onChange={(e) => setEdit({ ...edit, price_sheet: e.target.value })} /></Field>
            <Field label="Minutos por folha" hint="Impressão + corte de uma folha"><input inputMode="decimal" value={edit.minutes_sheet} onChange={(e) => setEdit({ ...edit, minutes_sheet: e.target.value })} /></Field>
          </div>
          <label className="ad-check"><input type="checkbox" checked={edit.active !== false} onChange={(e) => setEdit({ ...edit, active: e.target.checked })} /> Disponível para orçamento</label>
          <h3 className="q-h3">Gasto por folha impressa</h3>
          <ItemsEditor items={edit.items} setItems={(items) => setEdit({ ...edit, items })} insumos={insumos} />
          <div className="ad-row">
            <button className="ad-btn" onClick={() => save(edit)}>Salvar</button>
            <button className="ad-btn ghost" onClick={() => setEdit(null)}>Cancelar</button>
            {edit.id && <button className="ad-btn ghost danger" onClick={() => del(edit)}>Excluir</button>}
          </div>
        </div>
      ) : (
        <div className="q-table">
          <div className="q-tr q-th"><span>Papel</span><span>Preço da folha</span><span>Custo da folha</span><span>Lucro por folha</span></div>
          {papers.map((p) => {
            const m = itemsCost(p.items, insumos).total, t = (num(p.minutes_sheet) / 60) * (hour + fixedHour), cost = m + t, pr = num(p.price_sheet) - cost;
            return (
              <button key={p.id} className={`q-tr ${p.active ? "" : "off"}`} onClick={() => setEdit({ ...p, items: (p.items || []).map((i) => ({ ...i })) })}>
                <span><strong>{p.name}</strong>{!p.active && <em className="q-note"> · indisponível</em>}</span>
                <span data-l="Preço">{brl(p.price_sheet)}</span>
                <span data-l="Custo">{brl(cost)} <small className="ad-muted">(material {brl(m)} + {fmt(p.minutes_sheet)} min)</small></span>
                <span data-l="Lucro" className="q-profit">{brl(pr)} <small>({pct(num(p.price_sheet) ? (pr / num(p.price_sheet)) * 100 : 0)})</small></span>
              </button>
            );
          })}
        </div>
      )}
    </Card>
  );
}

/* ---------- custos e regras ---------- */
function Regras({ db, setDb, setToast }) {
  const [c, setC] = useState(() => JSON.parse(JSON.stringify(db.cfg)));
  const set = (o) => setC((x) => ({ ...x, ...o }));
  const setS = (o) => setC((x) => ({ ...x, sheet: { ...x.sheet, ...o } }));
  const r = rates(c);
  const a = usableArea(c.sheet);
  async function save() {
    const data = { ...c, salary: num(c.salary), hours: num(c.hours), margin: num(c.margin), commission: num(c.commission), prepMinutes: num(c.prepMinutes), loss: num(c.loss),
      fixed: (c.fixed || []).filter(([n]) => String(n).trim()).map(([n, v]) => [String(n).trim(), num(v)]),
      sheet: Object.fromEntries(Object.entries(c.sheet).map(([k, v]) => [k, num(v)])) };
    const { error } = await supabase.from("orc_config").upsert({ id: 1, data, updated_at: new Date().toISOString() });
    if (error) return setToast("Erro ao salvar: " + error.message);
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
          <Field label="Comissão / taxa (% do preço)" hint="Marketplace ou maquininha; 0 se não houver"><input inputMode="decimal" value={c.commission} onChange={(e) => set({ commission: e.target.value })} /></Field>
          <Field label="Preparo por orçamento de papelaria (min)" hint="Arte, montagem do arquivo no Silhouette…"><input inputMode="decimal" value={c.prepMinutes} onChange={(e) => set({ prepMinutes: e.target.value })} /></Field>
          <Field label="Perda padrão dos materiais (%)" hint="Folhas que estragam, sobras de corte. Cada insumo pode ter a sua perda (aba Insumos)."><input inputMode="decimal" value={c.loss} onChange={(e) => set({ loss: e.target.value })} /></Field>
        </div>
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
      tiers: Math.max(1, Math.min(6, parseInt(t.tiers) || 1)), sideExtra: num(t.sideExtra), metalExtra: num(t.metalExtra),
      shapes: lines(t.shapes), metals: lines(t.metals) };
    setBusy(true);
    const { error } = await supabase.from("topo_config").upsert({ id: 1, data, updated_at: new Date().toISOString() });
    setBusy(false);
    if (error) return setToast("Erro ao salvar: " + error.message);
    setT(withTopo(data)); setToast("Tabela do topo de bolo salva");
  }
  return (
    <>
      <Card title="Valores por tamanho do bolo" desc="É o que o cliente vê na página do produto de topo de bolo. Valor = tamanho do bolo + papel especial e aplique lateral por andar (se o cliente marcar). “Outro tamanho” usa a primeira linha e vai marcado como “valor a confirmar”.">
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
      <Card title="Andares, aplique lateral e papel especial">
        <div className="ad-grid2">
          <Field label="Andares que o cliente pode escolher" hint="Ex.: 3 = opções 1, 2 e 3 andares."><input inputMode="numeric" value={t.tiers} onChange={(e) => set({ tiers: e.target.value })} /></Field>
          <Field label="Aplique na lateral: acréscimo por andar (R$)" hint="Proteção de acetato atrás dos apliques. Multiplica pelos andares."><input inputMode="decimal" value={money(t.sideExtra)} onChange={(e) => set({ sideExtra: e.target.value })} /></Field>
          <Field label="Papel especial: acréscimo por andar (R$)" hint="Lamicote. Multiplica pelos andares."><input inputMode="decimal" value={money(t.metalExtra)} onChange={(e) => set({ metalExtra: e.target.value })} /></Field>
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
