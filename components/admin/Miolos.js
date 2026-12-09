"use client";
import { useEffect, useMemo, useState } from "react";
import { supabase, uploadArtFile, removeStored } from "@/lib/supabase";
import { openPdf, renderPage } from "@/lib/pdfpages";
import MioloViewer from "@/components/MioloViewer";
import { Toggle, Field, Card } from "./ui";
import { folderSupported, folderState, connectFolder, allowFolder, readFromFolder, pickPdfInFolder } from "@/lib/pdfFolder";

const EMPTY = { product: "", grupo: "", subtype: "", name: "", description: "", pages: [], page_from: 1, page_to: 1, pdf_pages: 0, published: false };
const MAX_PREVIEW = 60; // limite de segurança por miolo (você escolhe o intervalo dentro dele)

// PDF fica num "cofre" privado do Supabase (bucket pdfs): o cliente nunca tem acesso
async function savePrivatePdf(file) {
  if (file.size > 50 * 1024 * 1024) return ""; // acima do limite do plano gratuito: não guarda
  const path = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}.pdf`;
  const { error } = await supabase.storage.from("pdfs").upload(path, file, { contentType: "application/pdf" });
  if (error) throw new Error(/bucket|not found/i.test(error.message) ? "Falta rodar o SQL novo dos miolos no Supabase (cofre de PDFs)." : "Não foi possível guardar o PDF: " + error.message);
  return path;
}

// "1, 2, 5-7" -> {1,2,5,6,7}
function parseSkip(txt) {
  const out = new Set();
  String(txt || "").split(/[,;\s]+/).forEach((part) => {
    const m = part.match(/^(\d+)(?:\s*[-–a]\s*(\d+))?$/i);
    if (!m) return;
    const a = +m[1], b = m[2] ? +m[2] : a;
    for (let n = Math.min(a, b); n <= Math.max(a, b) && n - Math.min(a, b) < 2000; n++) out.add(n);
  });
  return out;
}
// mostra os números de forma compacta: [1,2,3,7] -> "1-3, 7"
function skipText(nums) {
  const a = [...nums].sort((x, y) => x - y), out = [];
  for (let i = 0; i < a.length; i++) { let j = i; while (a[j + 1] === a[j] + 1) j++; out.push(j > i ? `${a[i]}-${a[j]}` : `${a[i]}`); i = j; }
  return out.join(", ");
}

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
    if (x.pdf_path && !list.some((y) => y.id !== x.id && y.pdf_path === x.pdf_path)) supabase.storage.from("pdfs").remove([x.pdf_path]);
    setList(list.filter((y) => y.id !== x.id)); setToast("Miolo excluído");
  }

  if (edit) return <Editor initial={edit} list={list} mark={mark} setToast={setToast}
    onClose={() => setEdit(null)} onSaved={(d) => { const arr = Array.isArray(d) ? d : [d]; let nl = list; for (const x of arr) nl = nl.some((y) => y.id === x.id) ? nl.map((y) => (y.id === x.id ? x : y)) : [...nl, x]; setList(nl); setEdit(null); }} />;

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
            {items.map((x, i) => (
              <li key={x.id} className={x.published ? "" : "inactive"}>
                <div className="ad-thumb">{x.pages?.[0] ? <img src={x.pages[0].thumb} alt="" /> : <span>📄</span>}</div>
                <div className="ad-pinfo">
                  <strong><span className="ad-num">{String(i + 1).padStart(2, "0")}</span>{x.name || "Sem nome"}{x.published ? <span className="ad-pill star">No catálogo</span> : <span className="ad-pill">Rascunho</span>}</strong>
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
  const [split, setSplit] = useState(false); // cada página vira um miolo (blocos: uma folha por modelo)
  const shared = (path) => !!path && (list || []).some((y) => y.id !== f.id && y.pdf_path === path);
  // páginas que ficaram de fora no último salvamento (calculadas a partir das páginas guardadas)
  const [skip, setSkip] = useState(() => {
    if (!initial.pages?.length) return ""; // miolo novo: nada excluído
    const have = new Set((initial.pages || []).map((p, i) => p.n || (initial.page_from || 1) + i));
    const miss = []; for (let n = initial.page_from || 1; n <= (initial.page_to || 0); n++) if (!have.has(n)) miss.push(n);
    return skipText(miss);
  });
  const set = (p) => setF({ ...f, ...p });
  const products = [...new Set((list || []).map((x) => x.product).filter(Boolean))];
  const subtypes = [...new Set((list || []).filter((x) => x.product === f.product).map((x) => x.subtype).filter(Boolean))];
  const grupos = [...new Set(["Agendas e planners", "Agendamentos", "Controles", "Cadernos", "Religiosos", "Bebê", "Gestante", "Pets", ...(list || []).map((x) => x.grupo).filter(Boolean)])];
  const grupoDe = (prod) => (list || []).find((x) => x.product === prod && x.grupo)?.grupo || "";

  useEffect(() => () => pdf?.close(), [pdf]);
  const [folder, setFolder] = useState({ state: "none", name: "" });
  useEffect(() => { folderState().then(setFolder); }, []);
  const canFolder = folderSupported();

  async function connect() {
    try { const name = await connectFolder(); setFolder({ state: "granted", name }); setToast(`Pasta “${name}” conectada`); }
    catch (err) { if (err?.name !== "AbortError") setToast("Não foi possível conectar a pasta: " + (err.message || err)); }
  }

  async function usePdf(file, path) {
    setBusy("Abrindo o PDF…");
    try {
      pdf?.close();
      const p = await openPdf(file);
      setPdf({ ...p, name: file.name, file, path: path || "" });
      setRange({ from: 1, to: Math.min(p.pages, 25) });
    } catch (err) { setToast(err.message || "Não foi possível abrir este PDF."); }
    setBusy("");
  }
  async function pick(e) {
    const file = e.target.files?.[0]; e.target.value = "";
    if (file) usePdf(file, "");
  }
  // Chrome/Edge: escolhe já dentro da pasta conectada e guarda o caminho (não ocupa espaço no site)
  async function pickNative(e) {
    if (!canFolder || !window.showOpenFilePicker) return; // usa o seletor comum
    e.preventDefault();
    try { const { file, path } = await pickPdfInFolder(); usePdf(file, path); }
    catch (err) { if (err?.name !== "AbortError") setToast(err.message || String(err)); }
  }

  // páginas já prontas: número da página -> imagens (reaproveitadas ao mudar o intervalo)
  const ready = () => {
    const m = {};
    (f.pages || []).forEach((p, i) => { m[p.n || (f.page_from || 1) + i] = p; });
    return m;
  };
  const total = pdf ? pdf.pages : f.pdf_pages || 0;

  async function save() {
    if (!f.product.trim()) return setToast("Informe o produto (ex.: Agenda).");
    if (!f.name.trim()) return setToast("Informe o nome do modelo (ex.: Modelo 1).");
    if (!pdf && !f.pages.length) return setToast("Escolha o arquivo PDF.");
    const max = total || Infinity;
    const from = Math.max(1, Math.min(max, parseInt(range.from) || 1));
    const to = Math.max(from, Math.min(max, parseInt(range.to) || from));
    const skipped = parseSkip(skip);
    const wanted = []; for (let n = from; n <= to; n++) if (!skipped.has(n)) wanted.push(n);
    if (!wanted.length) return setToast("Todas as páginas do intervalo foram excluídas. Deixe pelo menos uma.");
    if (!(split && !f.id) && wanted.length > MAX_PREVIEW) return setToast(`Escolha no máximo ${MAX_PREVIEW} páginas de prévia.`);

    const old = pdf ? {} : ready();               // PDF novo: refaz tudo
    const need = wanted.filter((n) => !old[n]);
    let doc = pdf?.doc, closeTemp = null, pdf_path = f.pdf_path || "", source_path = f.source_path || "";
    const made = {};
    try {
      // 1) guarda o PDF novo na área PRIVADA (só a administradora acessa)
      if (pdf && pdf.path) {
        // PDF da pasta conectada: só guarda o caminho; o arquivo continua no computador
        source_path = pdf.path;
        if (f.pdf_path && !shared(f.pdf_path)) { supabase.storage.from("pdfs").remove([f.pdf_path]); } pdf_path = "";
      } else if (pdf) {
        source_path = "";
        setBusy("Guardando o PDF em área privada…");
        const up = await savePrivatePdf(pdf.file);
        if (up) { if (f.pdf_path && f.pdf_path !== up && !shared(f.pdf_path)) supabase.storage.from("pdfs").remove([f.pdf_path]); pdf_path = up; }
        else { pdf_path = ""; setToast("PDF acima de 50 MB: as páginas serão salvas, mas para mudar o intervalo depois será preciso escolher o arquivo de novo."); }
      }
      // 2) páginas que ainda não existem: abre o PDF guardado, se preciso
      if (need.length && !doc) {
        let file = null;
        if (pdf_path) {
          setBusy("Abrindo o PDF guardado…");
          const { data, error } = await supabase.storage.from("pdfs").download(pdf_path);
          if (error) throw new Error("Não foi possível abrir o PDF guardado: " + error.message);
          file = new File([data], "miolo.pdf", { type: "application/pdf" });
        } else if (source_path) {
          if (!canFolder) throw new Error("Para gerar páginas novas deste miolo, abra o painel no Chrome ou Edge do computador (onde estão os arquivos).");
          if (folder.state === "none") throw new Error("Conecte a pasta dos arquivos (botão “Conectar pasta dos arquivos”) uma vez neste computador.");
          setBusy("Abrindo o PDF da pasta…");
          if (!(await allowFolder())) throw new Error("O navegador não liberou a pasta. Toque em Salvar de novo e escolha “Permitir”.");
          setFolder((x) => ({ ...x, state: "granted" }));
          file = await readFromFolder(source_path);
          if (!file) throw new Error(`Não achei o PDF na pasta “${folder.name}”: ${source_path.split("/").pop()}. Ele foi movido ou renomeado? Use “Trocar PDF” para escolher de novo.`);
        } else {
          throw new Error("Escolha o PDF deste miolo uma vez (botão “Trocar PDF”); depois disso dá para mudar as páginas sem escolher de novo.");
        }
        const o = await openPdf(file);
        doc = o.doc; closeTemp = o.close;
      }
      for (let k = 0; k < need.length; k++) {
        const n = need[k];
        setBusy(`Preparando página ${k + 1} de ${need.length}…`);
        const { full, thumb } = await renderPage(doc, n, mark);
        const ext = (b) => (b.type === "image/webp" ? "webp" : "jpg");
        const [fu, th] = await Promise.all([uploadArtFile(full, "miolos", ext(full)), uploadArtFile(thumb, "miolos", ext(thumb))]);
        made[n] = { n, full: fu, thumb: th };
      }
    } catch (err) {
      closeTemp?.();
      removeStored(Object.values(made).flatMap((p) => [p.full, p.thumb]));
      setBusy(""); return setToast(err.message || String(err));
    }
    closeTemp?.();
    const pages = wanted.map((n) => made[n] || { ...old[n], n });
    const keep = new Set(pages.flatMap((p) => [p.full, p.thumb]));
    removeStored((f.pages || []).flatMap((p) => [p.full, p.thumb]).filter((u) => !keep.has(u)));

    if (split && !f.id) {
      // um miolo por página: mesmo PDF, cada um mostrando só a sua página
      setBusy("Salvando…");
      const rows = pages.map((p, k) => ({ product: f.product.trim(), grupo: (f.grupo || "").trim(), subtype: f.subtype.trim(),
        name: pages.length > 1 ? `${f.name.trim()} ${k + 1}` : f.name.trim(), description: f.description, pages: [p], page_from: p.n, page_to: p.n,
        pdf_pages: total, pdf_path, source_path, published: f.published }));
      const { data, error } = await supabase.from("miolos").insert(rows).select();
      setBusy("");
      if (error) return setToast(error.message);
      setToast(`${rows.length} miolo(s) criados, um para cada página`);
      return onSaved(data);
    }
    setBusy("Salvando…");
    const row = { product: f.product.trim(), grupo: (f.grupo || "").trim(), subtype: f.subtype.trim(), name: f.name.trim(), description: f.description, pages, page_from: from, page_to: to, pdf_pages: total, pdf_path, source_path, published: f.published };
    let q = f.id ? supabase.from("miolos").update(row).eq("id", f.id) : supabase.from("miolos").insert(row);
    let { data, error } = await q.select().single();
    for (let i = 0; i < 3 && error && /pdf_path|grupo|source_path/.test(error.message); i++) { // banco ainda sem as colunas novas
      if (/source_path/.test(error.message)) delete row.source_path; else if (/pdf_path/.test(error.message)) delete row.pdf_path; else delete row.grupo;
      q = f.id ? supabase.from("miolos").update(row).eq("id", f.id) : supabase.from("miolos").insert(row);
      ({ data, error } = await q.select().single());
    }
    setBusy("");
    if (error) return setToast(error.message);
    if (!(pdf && !pdf.path && !pdf_path)) setToast(f.published ? "Miolo salvo e publicado" : "Miolo salvo como rascunho");
    onSaved(data);
  }

  const fromN = parseInt(range.from) || 0, toN = parseInt(range.to) || 0;
  const skipSet = parseSkip(skip);
  let count = 0, cut = 0; for (let n = fromN; n <= toN && n - fromN < 5000; n++) skipSet.has(n) ? cut++ : count++;
  return (
    <>
      <div className="ad-titlebar">
        <h1 className="ad-h1">{f.id ? "Editar miolo" : "Novo miolo"}</h1>
        <button className="ad-btn ghost" onClick={onClose} disabled={!!busy}>← Voltar</button>
      </div>
      <Card title="Identificação" desc="Tudo livre: escreva do jeito que quiser. Os nomes já usados aparecem como sugestão.">
        <div className="ad-grid2">
          <Field label="Produto *" hint="Ex.: Agenda, Planner, Caderno, Livro de receitas. Vira uma aba no catálogo.">
            <input list="mi-prod" value={f.product} maxLength={50} onChange={(e) => set({ product: e.target.value, grupo: f.grupo || grupoDe(e.target.value) })} />
            <datalist id="mi-prod">{products.map((p) => <option key={p} value={p} />)}</datalist>
          </Field>
          <Field label="Grupo na vitrine" hint="Título onde o produto aparece em Miolos disponíveis. Ex.: Agendas e planners, Cadernos.">
            <input list="mi-grupo" value={f.grupo || ""} maxLength={40} onChange={(e) => set({ grupo: e.target.value })} />
            <datalist id="mi-grupo">{grupos.map((p) => <option key={p} value={p} />)}</datalist>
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
        {canFolder && (
          <div className="ad-folderbar">
            {folder.state === "none"
              ? <span>📁 Conecte a pasta dos arquivos (ex.: “3 - ENCADERNAÇÃO”) para o painel achar os PDFs sozinho.</span>
              : <span>📁 Pasta conectada: <b>{folder.name}</b></span>}
            <button type="button" className="ad-btn ghost sm" disabled={!!busy} onClick={connect}>{folder.state === "none" ? "Conectar pasta dos arquivos" : "Trocar pasta"}</button>
          </div>
        )}
        <label className="ad-btn" style={{ alignSelf: "flex-start", cursor: busy ? "wait" : "pointer" }} onClick={pickNative}>
          {pdf || f.pages.length ? "Trocar PDF" : "Escolher PDF"}
          <input type="file" accept="application/pdf,.pdf" hidden disabled={!!busy} onChange={pick} />
        </label>
        {pdf && <p className="ad-note">📄 <b>{pdf.name}</b> — {pdf.pages} páginas{pdf.path ? " · da pasta conectada (não ocupa espaço no site)" : ""}</p>}
        {!pdf && f.pdf_path && <p className="ad-note">📄 PDF guardado em área privada — {f.pdf_pages} páginas. Pode mudar o intervalo abaixo sem escolher o arquivo de novo.</p>}
        {!pdf && !f.pdf_path && f.source_path && <p className="ad-note">📄 PDF na pasta do computador — {f.pdf_pages} páginas: <b>{f.source_path.split("/").pop()}</b>. Pode mudar o intervalo abaixo à vontade; o painel abre o arquivo sozinho{folder.state === "none" ? " depois que a pasta for conectada" : ""}.</p>}
        {!pdf && !f.pdf_path && !f.source_path && f.pages.length > 0 && <p className="ad-muted">Para <b>aumentar</b> o intervalo, escolha o PDF uma vez. Para <b>diminuir</b>, pode mudar direto.</p>}
        {(pdf || f.pages.length > 0) && (
          <>
            <div className="ad-grid2">
              <Field label="Mostrar da página"><input type="number" inputMode="numeric" min="1" max={total || undefined} value={range.from} onChange={(e) => setRange({ ...range, from: e.target.value })} /></Field>
              <Field label={total ? `Até a página (o PDF tem ${total})` : "Até a página"}><input type="number" inputMode="numeric" min="1" max={total || undefined} value={range.to} onChange={(e) => setRange({ ...range, to: e.target.value })} /></Field>
            </div>
            {!f.id && (
              <Toggle label="Cada página vira um miolo separado" hint={`Para blocos de anotação e arquivos com um modelo por página: o cliente vê e escolhe uma página por vez. Com o nome “${f.name.trim() || "Bloco"}”, ficam “${f.name.trim() || "Bloco"} 1”, “${f.name.trim() || "Bloco"} 2”…`} checked={split} onChange={setSplit} />
            )}
            <Field label="Exceto as páginas (opcional)" hint="Páginas do intervalo que o cliente NÃO vai ver, como calendários de anos anteriores. Separe por vírgula e use hífen para sequências. Ex.: 1, 2, 5-7">
              <input value={skip} inputMode="text" placeholder="Ex.: 3, 4, 10-12" onChange={(e) => setSkip(e.target.value)} />
            </Field>
            <p className={(count > MAX_PREVIEW && !(split && !f.id)) || count < 1 ? "ad-error" : "ad-muted"}>{count < 1 ? "Nenhuma página para mostrar." : `${count} página(s) de prévia${cut ? ` (${cut} excluída(s))` : ""}.`}{split && !f.id ? ` Vão ser criados ${count} miolos, um por página.` : count > MAX_PREVIEW ? ` Máximo de ${MAX_PREVIEW}.` : ""} As páginas que já existem são reaproveitadas; só as novas são preparadas.</p>
            {f.pages.length > 0 && <button className="ad-btn ghost sm" style={{ alignSelf: "flex-start" }} onClick={() => setView(true)}>Ver prévia atual</button>}
          </>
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
