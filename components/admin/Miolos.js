"use client";
import { useEffect, useMemo, useState } from "react";
import { supabase, uploadArtFile, removeStored } from "@/lib/supabase";
import { openPdf, renderPage } from "@/lib/pdfpages";
import MioloViewer from "@/components/MioloViewer";
import { Toggle, Field, Card } from "./ui";

const EMPTY = { product: "", subtype: "", name: "", description: "", pages: [], page_from: 1, page_to: 1, pdf_pages: 0, published: false };
const MAX_PREVIEW = 60; // limite de segurança por miolo (você escolhe o intervalo dentro dele)

export default function Miolos({ settings, saveSettings, setToast }) {
  const m = settings.miolos || {};
  const mark = m.watermark ?? (settings.arts?.watermark || settings.name || "");
  const [list, setList] = useState(null);
  const [missing, setMissing] = useState(false);
  const [edit, setEdit] = useState(null);
  const [view, setView] = useState(null);
  const [folder, setFolder] = useState(null);

  async function load() {
    const { data, error } = await supabase.from("miolos").select("*").order("product").order("subtype").order("position").order("created_at");
    if (error) { setMissing(true); setList([]); return; }
    setList(data);
  }
  useEffect(() => { load(); }, []);

  const groups = useMemo(() => {
    const g = {};
    (list || []).forEach((x) => { (g[x.product || "Sem produto"] ||= []).push(x); });
    return g;
  }, [list]);

  async function patch(x, fields, msg) {
    const { data, error } = await supabase.from("miolos").update(fields).eq("id", x.id).select().single();
    if (error) return setToast(error.message);
    setList(list.map((y) => (y.id === x.id ? data : y))); if (msg) setToast(msg);
  }
  async function del(x) {
    if (!confirm(`Excluir o miolo “${x.name}”?`)) return;
    await supabase.from("miolos").delete().eq("id", x.id);
    removeStored((x.pages || []).flatMap((p) => [p.full, p.thumb]));
    setList(list.filter((y) => y.id !== x.id)); setToast("Miolo excluído");
  }

  if (edit) return <Editor initial={edit} list={list} mark={mark} setToast={setToast}
    onClose={() => setEdit(null)} onSaved={(d) => { setList(list.some((y) => y.id === d.id) ? list.map((y) => (y.id === d.id ? d : y)) : [...list, d]); setEdit(null); }} />;

  const items = folder ? groups[folder] || [] : [];
  return (
    <>
      <div className="ad-titlebar">
        <h1 className="ad-h1">Miolos disponíveis</h1>
        <button className="ad-btn" disabled={missing} onClick={() => setEdit({ ...EMPTY, product: folder && folder !== "Sem produto" ? folder : "" })}>+ Novo miolo</button>
      </div>
      {missing && <p className="ad-alert"><strong>Falta preparar o banco de dados.</strong> Rode o arquivo <b>supabase/migration_miolos.sql</b> no Supabase → SQL Editor e recarregue esta página.</p>}
      <Card title="No catálogo" desc="O cliente só vê as páginas que você escolher, como um livro folheável. O PDF nunca é enviado ao site e não pode ser baixado.">
        <Toggle label="Mostrar “Miolos disponíveis” no catálogo" checked={!!m.enabled} onChange={(v) => saveSettings({ ...settings, miolos: { ...m, enabled: v } })} />
        <Text label="Nome da aba" value={m.title || "Miolos disponíveis"} save={(title) => saveSettings({ ...settings, miolos: { ...m, title } })} />
        <Text label="Marca d'água nas páginas" hint="Aparece bem clarinha sobre cada página. Deixe vazio para não usar. Vale para os miolos gerados depois." value={mark} save={(watermark) => saveSettings({ ...settings, miolos: { ...m, watermark } })} allowEmpty />
      </Card>
      <Card title={folder ? `${folder} (${items.length})` : "Produtos"} aside={folder && <button className="ad-btn ghost sm" onClick={() => setFolder(null)}>← Todos os produtos</button>}>
        {list === null ? <p className="ad-muted">Carregando…</p> : !folder ? (
          Object.keys(groups).length === 0 ? <p className="ad-muted">Nenhum miolo ainda. Toque em “+ Novo miolo”.</p> : (
            <div className="ad-folders">
              {Object.entries(groups).map(([k, v]) => (
                <button key={k} className="ad-folder" onClick={() => setFolder(k)}>
                  <span className="ad-folder-ico" aria-hidden="true">📒</span>
                  <strong>{k}</strong>
                  <span className="ad-muted">{v.length} modelo(s){v.some((x) => !x.published) && ` · ${v.filter((x) => !x.published).length} rascunho(s)`}</span>
                </button>
              ))}
            </div>
          )
        ) : (
          <ul className="ad-plist">
            {items.map((x) => (
              <li key={x.id} className={x.published ? "" : "inactive"}>
                <div className="ad-thumb">{x.pages?.[0] ? <img src={x.pages[0].thumb} alt="" /> : <span>📄</span>}</div>
                <div className="ad-pinfo">
                  <strong>{x.name || "Sem nome"}{x.published ? <span className="ad-pill star">No catálogo</span> : <span className="ad-pill">Rascunho</span>}</strong>
                  <span className="ad-muted">{x.subtype || "—"} · {x.pages?.length || 0} página(s) de prévia (pág. {x.page_from} a {x.page_to})</span>
                </div>
                <div className="ad-pactions">
                  <button className="ad-btn ghost sm" onClick={() => setView(x)} disabled={!x.pages?.length}>Ver</button>
                  <button className="ad-btn ghost sm" onClick={() => setEdit(x)}>Editar</button>
                  {x.published
                    ? <button className="ad-btn ghost sm" onClick={() => patch(x, { published: false }, "Retirado do catálogo")}>Retirar do catálogo</button>
                    : <button className="ad-btn sm" disabled={!x.pages?.length} onClick={() => patch(x, { published: true }, "Liberado no catálogo")}>Liberar no catálogo</button>}
                  <button className="ad-btn ghost sm danger" onClick={() => del(x)}>Excluir</button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>
      {view && <MioloViewer miolo={view} onClose={() => setView(null)} />}
    </>
  );
}

function Text({ label, hint, value, save, allowEmpty }) {
  const [v, setV] = useState(value);
  useEffect(() => setV(value), [value]);
  return (
    <Field label={label} hint={hint}>
      <div style={{ display: "flex", gap: ".5rem" }}>
        <input value={v} maxLength={50} onChange={(e) => setV(e.target.value)} style={{ flex: 1 }} />
        {v !== value && (allowEmpty || v.trim()) && <button type="button" className="ad-btn sm" onClick={() => save(v.trim())}>Salvar</button>}
      </div>
    </Field>
  );
}

function Editor({ initial, list, mark, setToast, onClose, onSaved }) {
  const [f, setF] = useState(initial);
  const [pdf, setPdf] = useState(null);       // { doc, pages, close, name }
  const [range, setRange] = useState({ from: initial.page_from || 1, to: initial.page_to || 1 });
  const [busy, setBusy] = useState("");
  const [view, setView] = useState(false);
  const set = (p) => setF({ ...f, ...p });
  const products = [...new Set((list || []).map((x) => x.product).filter(Boolean))];
  const subtypes = [...new Set((list || []).filter((x) => x.product === f.product).map((x) => x.subtype).filter(Boolean))];

  useEffect(() => () => pdf?.close(), [pdf]);

  async function pick(e) {
    const file = e.target.files?.[0]; e.target.value = "";
    if (!file) return;
    setBusy("Abrindo o PDF…");
    try {
      pdf?.close();
      const p = await openPdf(file);
      setPdf({ ...p, name: file.name });
      setRange({ from: 1, to: Math.min(p.pages, 25) });
    } catch (err) { setToast(err.message || "Não foi possível abrir este PDF."); }
    setBusy("");
  }

  async function save() {
    if (!f.product.trim()) return setToast("Informe o produto (ex.: Agenda).");
    if (!f.name.trim()) return setToast("Informe o nome do modelo (ex.: Modelo 1).");
    if (!pdf && !f.pages.length) return setToast("Escolha o arquivo PDF.");
    let pages = f.pages, from = f.page_from, to = f.page_to, total = f.pdf_pages;
    if (pdf) {
      from = Math.max(1, Math.min(pdf.pages, parseInt(range.from) || 1));
      to = Math.max(from, Math.min(pdf.pages, parseInt(range.to) || from));
      if (to - from + 1 > MAX_PREVIEW) return setToast(`Escolha no máximo ${MAX_PREVIEW} páginas de prévia.`);
      const made = [];
      try {
        for (let n = from; n <= to; n++) {
          setBusy(`Preparando página ${n - from + 1} de ${to - from + 1}…`);
          const { full, thumb } = await renderPage(pdf.doc, n, mark);
          const ext = (b) => (b.type === "image/webp" ? "webp" : "jpg");
          const [fu, th] = await Promise.all([uploadArtFile(full, "miolos", ext(full)), uploadArtFile(thumb, "miolos", ext(thumb))]);
          made.push({ full: fu, thumb: th });
        }
      } catch (err) {
        removeStored(made.flatMap((p) => [p.full, p.thumb]));
        setBusy(""); return setToast("Erro ao preparar as páginas: " + (err.message || err));
      }
      if (f.pages.length) removeStored(f.pages.flatMap((p) => [p.full, p.thumb]));
      pages = made; total = pdf.pages;
    }
    setBusy("Salvando…");
    const row = { product: f.product.trim(), subtype: f.subtype.trim(), name: f.name.trim(), description: f.description, pages, page_from: from, page_to: to, pdf_pages: total, published: f.published };
    const q = f.id ? supabase.from("miolos").update(row).eq("id", f.id) : supabase.from("miolos").insert(row);
    const { data, error } = await q.select().single();
    setBusy("");
    if (error) return setToast(error.message);
    setToast(f.published ? "Miolo salvo e publicado" : "Miolo salvo como rascunho");
    onSaved(data);
  }

  const count = pdf ? Math.max(0, (parseInt(range.to) || 0) - (parseInt(range.from) || 0) + 1) : 0;
  return (
    <>
      <div className="ad-titlebar">
        <h1 className="ad-h1">{f.id ? "Editar miolo" : "Novo miolo"}</h1>
        <button className="ad-btn ghost" onClick={onClose} disabled={!!busy}>← Voltar</button>
      </div>
      <Card title="Identificação" desc="Tudo livre: escreva do jeito que quiser. Os nomes já usados aparecem como sugestão.">
        <div className="ad-grid2">
          <Field label="Produto *" hint="Ex.: Agenda, Planner, Caderno, Livro de receitas. Vira uma aba no catálogo.">
            <input list="mi-prod" value={f.product} maxLength={50} onChange={(e) => set({ product: e.target.value })} />
            <datalist id="mi-prod">{products.map((p) => <option key={p} value={p} />)}</datalist>
          </Field>
          <Field label="Tipo / subgrupo" hint="Ex.: Datada, Não datada, Horizontal, Vertical. Opcional.">
            <input list="mi-sub" value={f.subtype} maxLength={50} onChange={(e) => set({ subtype: e.target.value })} />
            <datalist id="mi-sub">{subtypes.map((p) => <option key={p} value={p} />)}</datalist>
          </Field>
          <Field label="Nome do modelo *" hint="É como o cliente vai pedir. Ex.: Modelo 1, Floral 2027."><input value={f.name} maxLength={60} onChange={(e) => set({ name: e.target.value })} /></Field>
        </div>
        <Field label="Descrição (opcional)" hint="Ex.: 1 dia por página, 400 páginas, papel offset 90 g."><textarea rows={2} value={f.description} onChange={(e) => set({ description: e.target.value })} /></Field>
      </Card>
      <Card title="Arquivo e páginas de prévia" desc="Escolha o PDF e o intervalo de páginas que o cliente poderá folhear. O PDF fica só no seu aparelho: o site recebe apenas as páginas escolhidas, como imagens.">
        <label className="ad-btn" style={{ alignSelf: "flex-start", cursor: busy ? "wait" : "pointer" }}>
          {pdf ? "Trocar PDF" : f.pages.length ? "Escolher PDF para mudar as páginas" : "Escolher PDF"}
          <input type="file" accept="application/pdf,.pdf" hidden disabled={!!busy} onChange={pick} />
        </label>
        {pdf && (
          <>
            <p className="ad-note">📄 <b>{pdf.name}</b> — {pdf.pages} páginas</p>
            <div className="ad-grid2">
              <Field label="Mostrar da página"><input type="number" inputMode="numeric" min="1" max={pdf.pages} value={range.from} onChange={(e) => setRange({ ...range, from: e.target.value })} /></Field>
              <Field label="Até a página"><input type="number" inputMode="numeric" min="1" max={pdf.pages} value={range.to} onChange={(e) => setRange({ ...range, to: e.target.value })} /></Field>
            </div>
            <p className={count > MAX_PREVIEW || count < 1 ? "ad-error" : "ad-muted"}>{count < 1 ? "Intervalo inválido." : `${count} página(s) de prévia.`}{count > MAX_PREVIEW && ` Máximo de ${MAX_PREVIEW}.`}</p>
          </>
        )}
        {!pdf && f.pages.length > 0 && (
          <p className="ad-muted">Prévia atual: páginas {f.page_from} a {f.page_to} ({f.pages.length} páginas). Para mudar o intervalo, escolha o PDF de novo. <button className="ad-btn ghost sm" onClick={() => setView(true)}>Ver prévia</button></p>
        )}
      </Card>
      <Card title="Publicação">
        <Toggle label="Publicado (visível no catálogo)" hint="Desligado = rascunho, só você vê." checked={f.published} onChange={(v) => set({ published: v })} />
      </Card>
      {busy && <p className="ad-note">{busy} Não feche esta página.</p>}
      <div className="ad-row end" style={{ marginBottom: "2rem" }}>
        <button className="ad-btn ghost" onClick={onClose} disabled={!!busy}>Cancelar</button>
        <button className="ad-btn" onClick={save} disabled={!!busy}>{busy ? "Aguarde…" : "Salvar miolo"}</button>
      </div>
      {view && <MioloViewer miolo={f} onClose={() => setView(false)} />}
    </>
  );
}
