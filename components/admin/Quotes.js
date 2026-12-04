"use client";
/* Painel → Orçamentos: papelaria personalizada (aproveitamento da folha), encadernação (receitas),
   insumos, papéis vendidos por folha e custos e regras. */
import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/lib/supabase";
import { brl } from "@/lib/data";
import { Card, Field } from "./ui";
import { num, round2, unitCost, withConfig, rates, suggested, itemsCost, recipeCost, layout, sheetQuote, usableArea } from "@/lib/orc";

const SECTIONS = [["papelaria", "Papelaria personalizada"], ["encadernacao", "Encadernação"], ["insumos", "Insumos"], ["papeis", "Papéis por folha"], ["regras", "Custos e regras"]];
const CATS = [["material", "Materiais"], ["embalagem", "Embalagens"], ["pronto", "Materiais prontos"]];
const pct = (n) => `${(Math.round(num(n) * 10) / 10).toLocaleString("pt-BR")}%`;
const fmt = (n, d = 2) => (Math.round(num(n) * 10 ** d) / 10 ** d).toLocaleString("pt-BR", { maximumFractionDigits: d });
const days = (d) => (d ? Math.floor((Date.now() - new Date(d).getTime()) / 864e5) : 9999);
const norm = (t) => String(t || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

export default function Quotes({ setToast, storeName = "" }) {
  const [sec, setSec] = useState("papelaria");
  const [db, setDb] = useState(null); // { cfg, insumos, papers, recipes }
  const [err, setErr] = useState("");

  async function load() {
    const [c, i, p, r] = await Promise.all([
      supabase.from("orc_config").select("data").eq("id", 1).maybeSingle(),
      supabase.from("orc_insumos").select("*").order("position").order("name"),
      supabase.from("orc_papers").select("*").order("position"),
      supabase.from("orc_recipes").select("*").order("position"),
    ]);
    const e = c.error || i.error || p.error || r.error;
    if (e) { setErr(/relation|does not exist/i.test(e.message) ? "As tabelas de orçamento ainda não foram criadas no banco (supabase/migration_orcamentos.sql)." : e.message); return; }
    setDb({ cfg: withConfig(c.data?.data), insumos: i.data || [], papers: p.data || [], recipes: r.data || [] });
  }
  useEffect(() => { load(); }, []);

  if (err) return <><h1 className="ad-h1">Orçamentos</h1><p className="ad-alert">{err}</p></>;
  if (!db) return <><h1 className="ad-h1">Orçamentos</h1><p className="ad-muted">Carregando…</p></>;
  const props = { db, setDb, reload: load, setToast, storeName };
  return (
    <>
      <h1 className="ad-h1">Orçamentos</h1>
      <div className="q-tabs" role="tablist">
        {SECTIONS.map(([k, l]) => <button key={k} role="tab" aria-selected={sec === k} className={sec === k ? "on" : ""} onClick={() => setSec(k)}>{l}</button>)}
        <button className="q-soon" disabled title="Em breve">Topo de bolo · em breve</button>
      </div>
      {sec === "papelaria" && <Papelaria {...props} />}
      {sec === "encadernacao" && <Encadernacao {...props} />}
      {sec === "insumos" && <Insumos {...props} />}
      {sec === "papeis" && <Papeis {...props} />}
      {sec === "regras" && <Regras {...props} />}
    </>
  );
}

/* ---------- desenho da folha ---------- */
function SheetSvg({ sheet, L }) {
  const W = num(sheet.w), H = num(sheet.h), a = usableArea(sheet);
  const pieces = [];
  if (L && L.per) {
    for (let r = 0; r < L.rows; r++) for (let c = 0; c < L.cols; c++) {
      const x = a.x + c * (L.pw + L.gap), y = a.y + r * (L.ph + L.gap);
      pieces.push(L.round
        ? <circle key={`${r}-${c}`} cx={x + L.pw / 2} cy={y + L.ph / 2} r={L.pw / 2} className="q-piece" />
        : <rect key={`${r}-${c}`} x={x} y={y} width={L.pw} height={L.ph} rx={1.5} className="q-piece" />);
    }
  }
  return (
    <svg className="q-sheet" viewBox={`-2 -2 ${W + 4} ${H + 4}`} role="img" aria-label="Desenho da folha com as peças">
      <rect x={0} y={0} width={W} height={H} className="q-paper" />
      <rect x={num(sheet.ml)} y={num(sheet.mt)} width={W - num(sheet.ml) - num(sheet.mr)} height={H - num(sheet.mt) - num(sheet.mb)} rx={3} className="q-safe" />
      <rect x={5} y={5} width={6} height={6} className="q-mark" />
      <path d={`M${W - 14} 5H${W - 5}V14`} className="q-markl" /><path d={`M5 ${H - 14}V${H - 5}H14`} className="q-markl" />
      {pieces}
    </svg>
  );
}

/* ---------- papelaria personalizada ---------- */
const PRODUCTS = [["adesivo", "Adesivo"], ["tag", "Tag"], ["cartao", "Cartão"]];
function Papelaria({ db, setToast, storeName }) {
  const { cfg, insumos } = db;
  const papers = db.papers.filter((p) => p.active);
  const [f, setF] = useState({ product: "adesivo", shape: "ret", w: "", h: "", qty: "", paper: papers[0]?.id || "", hole: false, customer: "", phone: "" });
  const set = (o) => setF((x) => ({ ...x, ...o }));
  const paper = papers.find((p) => p.id === f.paper) || papers[0];
  const round = f.shape === "red";
  const w = num(f.w) * 10, h = (round ? num(f.w) : num(f.h)) * 10; // cm → mm
  const L = w > 0 && h > 0 ? layout(cfg.sheet, w, h, round) : null;
  const Q = L && L.per && num(f.qty) > 0 ? sheetQuote({ qty: f.qty, per: L.per, paper, insumos, cfg }) : null;
  const [quotes, setQuotes] = useState(null);
  const loadQuotes = () => supabase.from("orc_quotes").select("*").order("created_at", { ascending: false }).limit(50).then(({ data }) => setQuotes(data || []));
  useEffect(() => { loadQuotes(); }, []);

  const prodName = PRODUCTS.find(([k]) => k === f.product)?.[1] || "";
  const size = round ? `${fmt(f.w, 1)} cm de diâmetro` : `${fmt(f.w, 1)} × ${fmt(f.h, 1)} cm`;
  const desc = Q ? `${Q.qty} ${prodName.toLowerCase()}${Q.qty > 1 ? (f.product === "cartao" ? "ões" : "s") : ""} ${round ? "redondo" + (Q.qty > 1 ? "s" : "") + " " : ""}${size}${f.product === "tag" && f.hole ? ", com furo" : ""} — ${paper?.name || ""}` : "";
  const msg = (q) => [`Olá${q.customer ? `, ${q.customer.trim()}` : ""}! 😊`, `Segue o orçamento${storeName ? ` da *${storeName}*` : ""}:`, "", `• ${q.desc}`, `*Total: ${brl(q.total)}*`, "", "Qualquer dúvida, estou à disposição."].join("\n");
  const waUrl = (q) => { const d = String(q.phone || "").replace(/\D/g, ""); return `https://wa.me/${d ? (d.length <= 11 ? "55" + d : d) : ""}?text=${encodeURIComponent(msg(q))}`; };

  async function save() {
    if (!Q) return;
    const row = { kind: "papelaria", customer: f.customer.trim(), phone: f.phone.trim(), total: round2(Q.price), sheets: Q.sheets,
      data: { desc, product: f.product, shape: f.shape, w: num(f.w), h: round ? num(f.w) : num(f.h), qty: Q.qty, hole: f.hole, paper: paper?.name, per: L.per, cols: L.cols, rows: L.rows, rotated: L.rotated, cost: round2(Q.cost), profit: round2(Q.profit) } };
    const { error } = await supabase.from("orc_quotes").insert(row);
    if (error) return setToast("Erro ao salvar: " + error.message);
    setToast("Orçamento salvo"); loadQuotes();
  }
  async function del(q) {
    if (!confirm(`Excluir o orçamento nº ${q.number}?`)) return;
    await supabase.from("orc_quotes").delete().eq("id", q.id); loadQuotes();
  }

  if (!papers.length) return <p className="ad-alert">Cadastre ao menos um papel em “Papéis por folha”.</p>;
  return (
    <>
      <div className="q-calc">
        <Card title="Novo orçamento" desc="Tamanho e quantidade do cliente. A conta respeita a área de corte do Silhouette e o espaçamento entre as peças.">
          <div className="ad-grid2">
            <Field label="Produto"><select value={f.product} onChange={(e) => set({ product: e.target.value })}>{PRODUCTS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
            <Field label="Papel"><select value={paper?.id} onChange={(e) => set({ paper: e.target.value })}>{papers.map((p) => <option key={p.id} value={p.id}>{p.name} — {brl(p.price_sheet)} a folha</option>)}</select></Field>
          </div>
          <div className="ad-seg q-shape">
            <button className={!round ? "on" : ""} onClick={() => set({ shape: "ret" })}>Retangular / quadrado</button>
            <button className={round ? "on" : ""} onClick={() => set({ shape: "red" })}>Redondo</button>
          </div>
          <div className="ad-grid2">
            {round ? <Field label="Diâmetro (cm)"><input inputMode="decimal" value={f.w} onChange={(e) => set({ w: e.target.value })} placeholder="5" /></Field> : <>
              <Field label="Largura (cm)"><input inputMode="decimal" value={f.w} onChange={(e) => set({ w: e.target.value })} placeholder="5" /></Field>
              <Field label="Altura (cm)"><input inputMode="decimal" value={f.h} onChange={(e) => set({ h: e.target.value })} placeholder="6" /></Field>
            </>}
            <Field label="Quantidade"><input inputMode="numeric" value={f.qty} onChange={(e) => set({ qty: e.target.value })} placeholder="20" /></Field>
            {f.product === "tag" && <label className="ad-check q-hole"><input type="checkbox" checked={f.hole} onChange={(e) => set({ hole: e.target.checked })} /> Tag com furo</label>}
          </div>
          <div className="ad-grid2">
            <Field label="Cliente (opcional)"><input value={f.customer} onChange={(e) => set({ customer: e.target.value })} /></Field>
            <Field label="WhatsApp (opcional)"><input inputMode="tel" value={f.phone} onChange={(e) => set({ phone: e.target.value })} placeholder="(41) 99999-9999" /></Field>
          </div>
        </Card>

        <Card title="Resultado">
          <div className="q-result">
            <SheetSvg sheet={cfg.sheet} L={L} />
            <div className="q-nums">
              {!L ? <p className="ad-muted">Informe o tamanho da peça.</p> : !L.per ? <p className="ad-alert">Essa peça não cabe na área de corte da folha ({fmt(usableArea(cfg.sheet).w / 10, 1)} × {fmt(usableArea(cfg.sheet).h / 10, 1)} cm).</p> : <>
                <p className="q-big"><strong>{L.per}</strong> por folha <span className="ad-muted">({L.cols} × {L.rows}{L.rotated ? ", peça deitada" : ""})</span></p>
                {L.alt.per !== L.per && <p className="ad-muted q-small">Na outra posição caberiam {L.alt.per}.</p>}
                {Q ? <>
                  <p className="q-big"><strong>{Q.sheets}</strong> folha{Q.sheets > 1 ? "s" : ""} <span className="ad-muted">{Q.spare > 0 ? `(sobram ${Q.spare} peça${Q.spare > 1 ? "s" : ""})` : ""}</span></p>
                  <p className="q-price">Preço ao cliente <strong>{brl(Q.price)}</strong></p>
                  <dl className="q-dl">
                    <div><dt>Materiais ({Q.sheets} × {brl(itemsCost(paper.items, insumos).total)})</dt><dd>{brl(Q.materials)}</dd></div>
                    <div><dt>Mão de obra ({Q.minutes} min)</dt><dd>{brl(Q.labor)}</dd></div>
                    <div><dt>Contas fixas ({Q.minutes} min)</dt><dd>{brl(Q.fixed)}</dd></div>
                    <div className="tot"><dt>Custo real</dt><dd>{brl(Q.cost)}</dd></div>
                    <div className={`tot ${Q.profit < 0 ? "neg" : ""}`}><dt>Lucro</dt><dd>{brl(Q.profit)} ({pct(Q.profitPct)})</dd></div>
                  </dl>
                  <p className="ad-muted q-small">O cliente vê só o preço. As folhas e o custo ficam só para você.</p>
                  <div className="ad-row">
                    <button className="ad-btn" onClick={save}>Salvar orçamento</button>
                    <a className="ad-btn ghost" href={waUrl({ ...f, desc, total: Q.price })} target="_blank" rel="noopener noreferrer">Enviar pelo WhatsApp</a>
                  </div>
                </> : <p className="ad-muted">Informe a quantidade.</p>}
              </>}
            </div>
          </div>
        </Card>
      </div>

      <Card title="Orçamentos salvos">
        {quotes === null ? <p className="ad-muted">Carregando…</p> : !quotes.length ? <p className="ad-muted">Nenhum orçamento salvo ainda.</p> : (
          <ul className="ad-plist ad-gallist">
            {quotes.map((q) => (
              <li key={q.id}>
                <div className="ad-pinfo">
                  <strong>Nº {q.number} · {brl(q.total)}{q.customer ? ` · ${q.customer}` : ""}</strong>
                  <span className="ad-muted">{q.data?.desc} · {q.sheets} folha(s) · {new Date(q.created_at).toLocaleDateString("pt-BR")}</span>
                </div>
                <div className="ad-pactions">
                  <a className="ad-btn ghost sm" href={waUrl({ ...q, desc: q.data?.desc })} target="_blank" rel="noopener noreferrer">WhatsApp</a>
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
function Encadernacao({ db, setDb, setToast }) {
  const { cfg, insumos, recipes } = db;
  const [open, setOpen] = useState(null);
  if (open) return <RecipeEditor r={open} db={db} onClose={(saved) => { setOpen(null); if (saved) setDb((d) => ({ ...d, recipes: saved === "del" ? d.recipes.filter((x) => x.id !== open.id) : open.id ? d.recipes.map((x) => (x.id === saved.id ? saved : x)) : [...d.recipes, saved] })); }} setToast={setToast} />;
  return (
    <Card title="Produtos de encadernação" desc={`Custo completo = materiais + horas × (mão de obra ${brl(rates(cfg).hour)}/h + contas fixas ${brl(rates(cfg).fixedHour)}/h). Preço sugerido com margem de ${pct(cfg.margin)} do preço.`}
      aside={<button className="ad-btn" onClick={() => setOpen({ name: "", sale_price: 0, hours: 1, items: [], margin: null, area: "encadernacao" })}>+ Novo produto</button>}>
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

function RecipeEditor({ r, db, onClose, setToast }) {
  const { cfg, insumos } = db;
  const [f, setF] = useState({ ...r, items: (r.items || []).map((i) => ({ ...i })), margin: r.margin ?? "" });
  const set = (o) => setF((x) => ({ ...x, ...o }));
  const c = recipeCost({ ...f, items: cleanItems(f.items), margin: f.margin === "" ? null : f.margin }, insumos, cfg);
  async function save() {
    if (!f.name.trim()) return setToast("Dê um nome ao produto.");
    const row = { name: f.name.trim(), sale_price: num(f.sale_price), hours: num(f.hours), margin: f.margin === "" ? null : num(f.margin), items: cleanItems(f.items), notes: f.notes || "", area: "encadernacao", updated_at: new Date().toISOString() };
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
  const old = insumos.filter((i) => days(i.updated_at) > 180).length;
  async function save(f) {
    if (!f.name.trim()) return setToast("Dê um nome ao insumo.");
    if (!(num(f.pack_qty) > 0)) return setToast("A quantidade do pacote precisa ser maior que zero.");
    const row = { name: f.name.trim(), category: f.category, pack_price: num(f.pack_price), pack_qty: num(f.pack_qty), unit: f.unit || "un", link: (f.link || "").trim(), notes: f.notes || "", updated_at: new Date().toISOString() };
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
    <Card title="Insumos" desc="Preço do pacote ÷ quantidade = custo unitário. Mudou um preço? Todos os produtos e papéis que usam o insumo se recalculam."
      aside={<button className="ad-btn" onClick={() => setEdit({ name: "", category: "material", pack_price: "", pack_qty: "", unit: "un", link: "", notes: "" })}>+ Novo insumo</button>}>
      {old > 0 && <p className="ad-alert">{old} insumo(s) sem atualização de preço há mais de 6 meses (marcados com ⚠).</p>}
      <input className="ad-input" placeholder="Buscar insumo" value={q} onChange={(e) => setQ(e.target.value)} />
      {edit && <InsumoForm f={edit} onSave={save} onCancel={() => setEdit(null)} onDel={edit.id ? () => del(edit) : null} />}
      {CATS.map(([cat, lab]) => {
        const list = insumos.filter((i) => i.category === cat && (!t || norm(i.name).includes(t)));
        if (!list.length) return null;
        return (
          <div key={cat} className="q-icat">
            <h3 className="q-h3">{lab} <small>({list.length})</small></h3>
            <div className="q-table ins">
              <div className="q-tr q-th"><span>Insumo</span><span>Pacote</span><span>Custo unitário</span><span>Atualizado</span></div>
              {list.map((i) => (
                <button key={i.id} className="q-tr" onClick={() => setEdit({ ...i })}>
                  <span><strong>{i.name}</strong>{i.notes && <em className="q-note"> · {i.notes}</em>}</span>
                  <span data-l="Pacote">{brl(i.pack_price)} / {fmt(i.pack_qty, 3)} {i.unit}</span>
                  <span data-l="Unitário"><strong>{unitCost(i) < 0.1 ? `R$ ${fmt(unitCost(i), 4)}` : brl(unitCost(i))}</strong></span>
                  <span data-l="Atualizado">{days(i.updated_at) > 180 ? "⚠ " : ""}{new Date(i.updated_at).toLocaleDateString("pt-BR")}</span>
                </button>
              ))}
            </div>
          </div>
        );
      })}
    </Card>
  );
}
function InsumoForm({ f: init, onSave, onCancel, onDel }) {
  const [f, setF] = useState({ ...init, pack_price: String(init.pack_price).replace(".", ","), pack_qty: String(init.pack_qty).replace(".", ",") });
  const set = (o) => setF((x) => ({ ...x, ...o }));
  const u = num(f.pack_qty) > 0 ? num(f.pack_price) / num(f.pack_qty) : 0;
  return (
    <div className="q-form">
      <Field label="Nome"><input value={f.name} onChange={(e) => set({ name: e.target.value })} autoFocus /></Field>
      <div className="ad-grid2">
        <Field label="Tipo"><select value={f.category} onChange={(e) => set({ category: e.target.value })}>{CATS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
        <Field label="Unidade" hint="folha, un, página, metro…"><input value={f.unit} onChange={(e) => set({ unit: e.target.value })} /></Field>
        <Field label="Preço do pacote (R$)"><input inputMode="decimal" value={f.pack_price} onChange={(e) => set({ pack_price: e.target.value })} /></Field>
        <Field label="Quantidade no pacote"><input inputMode="decimal" value={f.pack_qty} onChange={(e) => set({ pack_qty: e.target.value })} /></Field>
      </div>
      <p className="q-unit">Custo unitário: <strong>{u < 0.1 ? `R$ ${fmt(u, 4)}` : brl(u)}</strong> por {f.unit || "un"}</p>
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
    const data = { ...c, salary: num(c.salary), hours: num(c.hours), margin: num(c.margin), commission: num(c.commission), prepMinutes: num(c.prepMinutes),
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
        </div>
      </Card>
      <Card title="Área de corte (Silhouette)" desc="Medidas em milímetros. A área verde é a área segura: as peças nunca passam dela.">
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
            </div>
            <p className="q-unit">Área útil: <strong>{fmt(a.w / 10, 1)} × {fmt(a.h / 10, 1)} cm</strong> · exemplo: tag 5 × 6 cm → <strong>{L.per} por folha</strong></p>
          </div>
        </div>
      </Card>
      <div className="ad-row"><button className="ad-btn" onClick={save}>Salvar custos e regras</button></div>
    </>
  );
}
