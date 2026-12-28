"use client";
import { corsUrl } from "@/lib/cors";
import { useEffect, useRef, useState } from "react";
import { supabase } from "@/lib/supabase";
import { Card } from "./ui";

/* Artes para clientes: a arte original fica guardada (privada, só no painel) e,
   na hora de baixar, sai com a marca d'água por cima — mesmo tamanho, sem mexer em mais nada. */
const BUCKET = "artes-clientes";
const ALPHA = { clara: 0.16, media: 0.28, forte: 0.42 };
const SIZE = { pequena: 34, media: 24, grande: 16 }; // largura da imagem ÷ n = tamanho da letra
const ACCEPT = /^image\/(png|jpe?g|webp)$/i;
const slug = (t) => String(t).normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9.]+/g, "-").replace(/^-|-$/g, "");

export function drawMark(x, w, h, cfg) {
  const text = String(cfg.text || "").trim();
  if (!text) return;
  const fs = Math.max(12, Math.round(w / (SIZE[cfg.size] || SIZE.media)));
  const a = ALPHA[cfg.strength] ?? ALPHA.media;
  x.save();
  x.font = `600 ${fs}px system-ui, -apple-system, "Segoe UI", sans-serif`;
  x.textAlign = "center"; x.textBaseline = "middle";
  x.lineJoin = "round";
  const one = (tx, ty) => {
    x.lineWidth = Math.max(1, fs / 9); x.strokeStyle = `rgba(0,0,0,${(a * 0.55).toFixed(3)})`; x.strokeText(text, tx, ty);
    x.fillStyle = `rgba(255,255,255,${Math.min(0.9, a * 1.6).toFixed(3)})`; x.fillText(text, tx, ty);
  };
  if (cfg.mode === "centro") {
    x.translate(w / 2, h / 2); x.rotate(-Math.PI / 8);
    const big = Math.min(fs * 2.2, (w * 0.8) / Math.max(1, text.length * 0.55));
    x.font = `700 ${Math.round(big)}px system-ui, -apple-system, "Segoe UI", sans-serif`;
    x.lineWidth = Math.max(1, big / 9);
    x.strokeStyle = `rgba(0,0,0,${(a * 0.55).toFixed(3)})`; x.strokeText(text, 0, 0);
    x.fillStyle = `rgba(255,255,255,${Math.min(0.9, a * 1.6).toFixed(3)})`; x.fillText(text, 0, 0);
  } else {
    const stepX = x.measureText(text).width + fs * 3, stepY = fs * 4.2;
    x.translate(w / 2, h / 2); x.rotate(-Math.PI / 6);
    const R = Math.hypot(w, h);
    for (let yy = -R, row = 0; yy < R; yy += stepY, row++)
      for (let xx = -R + (row % 2) * stepX / 2; xx < R; xx += stepX) one(xx, yy);
  }
  x.restore();
}

const loadImg = (src) => new Promise((ok, bad) => { const i = new Image(); i.crossOrigin = "anonymous"; i.onload = () => ok(i); i.onerror = bad; i.src = corsUrl(src); });

async function markedBlob(url, type, cfg) {
  const img = await loadImg(url);
  const c = document.createElement("canvas"); c.width = img.naturalWidth; c.height = img.naturalHeight;
  const x = c.getContext("2d");
  const png = /png/i.test(type);
  if (!png) { x.fillStyle = "#fff"; x.fillRect(0, 0, c.width, c.height); } // JPG não tem transparência
  x.drawImage(img, 0, 0);
  drawMark(x, c.width, c.height, cfg);
  const out = png ? "image/png" : "image/jpeg";
  return { blob: await new Promise((ok) => c.toBlob(ok, out, 0.95)), ext: png ? "png" : "jpg", w: c.width, h: c.height };
}

export default function ClientArts({ settings, saveSettings, setToast }) {
  const cfg0 = settings.client_marks || {};
  const [cfg, setCfg] = useState({ text: cfg0.text ?? (settings.name || ""), strength: cfg0.strength || "media", size: cfg0.size || "media", mode: cfg0.mode || "mosaico" });
  const [files, setFiles] = useState(null);
  const [urls, setUrls] = useState({});
  const [busy, setBusy] = useState("");
  const [sel, setSel] = useState(null);
  const [q, setQ] = useState("");
  const input = useRef(null);
  const prev = useRef(null);
  const lastName = useRef("");
  const dirty = JSON.stringify(cfg) !== JSON.stringify({ text: cfg0.text ?? (settings.name || ""), strength: cfg0.strength || "media", size: cfg0.size || "media", mode: cfg0.mode || "mosaico" });

  async function load() {
    const { data, error } = await supabase.storage.from(BUCKET).list("", { limit: 1000, sortBy: { column: "created_at", order: "desc" } });
    if (error) { setFiles([]); return setToast(/bucket|not found/i.test(error.message) ? "Falta atualizar o banco: rode supabase/migration_artes_clientes.sql." : error.message); }
    const list = (data || []).filter((f) => f.name && !f.name.startsWith("."));
    setFiles(list);
    if (list.length) {
      const { data: s } = await supabase.storage.from(BUCKET).createSignedUrls(list.map((f) => f.name), 60 * 60);
      setUrls(Object.fromEntries((s || []).map((x) => [x.path, x.signedUrl])));
    }
  }
  useEffect(() => { load(); }, []);

  // prévia da marca d'água na arte escolhida
  useEffect(() => {
    const f = sel && files?.find((x) => x.name === sel);
    const c = prev.current; if (!f || !c || !urls[f.name]) return;
    let off = false;
    loadImg(urls[f.name]).then((img) => {
      if (off) return;
      const W = Math.min(900, img.naturalWidth), H = Math.round(img.naturalHeight * (W / img.naturalWidth));
      c.width = W; c.height = H;
      const x = c.getContext("2d"); x.clearRect(0, 0, W, H); x.drawImage(img, 0, 0, W, H);
      drawMark(x, W, H, cfg);
    }).catch(() => {});
    return () => { off = true; };
  }, [sel, cfg, urls, files]);

  // Ctrl+V em qualquer lugar da aba: o recorte da tela (print) vira arte, sem precisar salvar o arquivo
  useEffect(() => {
    const onPaste = (e) => {
      if (e.target?.closest?.("input, textarea")) return; // colando texto num campo
      const imgs = [...(e.clipboardData?.items || [])].filter((i) => i.kind === "file" && ACCEPT.test(i.type)).map((i) => i.getAsFile()).filter(Boolean);
      if (!imgs.length) return;
      e.preventDefault(); upload(imgs, true);
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  });
  async function pasteButton() {
    try {
      const items = await navigator.clipboard.read();
      const imgs = [];
      for (const it of items) { const t = it.types.find((x) => ACCEPT.test(x)); if (t) imgs.push(new File([await it.getType(t)], "print.png", { type: t })); }
      if (!imgs.length) return setToast("Não há imagem copiada. Recorte a tela (Windows + Shift + S) e tente de novo.");
      upload(imgs, true);
    } catch { setToast("Use Ctrl + V nesta página para colar o recorte."); }
  }
  async function upload(list, pasted = false) {
    const stamp = () => new Date().toLocaleString("sv-SE", { timeZone: "America/Sao_Paulo" }).replace(/\D/g, "").slice(0, 14);
    const ok = [...list].filter((f) => ACCEPT.test(f.type)).map((f, i) => (pasted ? new File([f], `recorte-${stamp()}${i ? `-${i + 1}` : ""}.${/jpe?g/i.test(f.type) ? "jpg" : /webp/i.test(f.type) ? "webp" : "png"}`, { type: f.type }) : f));
    if (!ok.length) return setToast("Envie imagens PNG, JPG ou WEBP.");
    setBusy(`Enviando ${ok.length} arte(s)…`);
    for (const f of ok) {
      const name = `${Date.now().toString(36)}-${slug(f.name) || "arte"}`;
      lastName.current = name;
      const { error } = await supabase.storage.from(BUCKET).upload(name, f, { contentType: f.type, upsert: false });
      if (error) { setBusy(""); return setToast("Não foi possível enviar: " + error.message); }
    }
    setBusy(""); setToast(pasted ? "Recorte colado e salvo — toque em “Baixar com marca”" : ok.length > 1 ? `${ok.length} artes salvas` : "Arte salva");
    if (input.current) input.current.value = "";
    await load();
    if (ok.length === 1) setSel(lastName.current);
  }
  async function download(f) {
    try {
      setBusy("Preparando o arquivo…");
      const { blob, ext } = await markedBlob(urls[f.name], f.metadata?.mimetype || f.name, cfg);
      const base = f.name.replace(/^[a-z0-9]+-/, "").replace(/\.(png|jpe?g|webp)$/i, "");
      const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = `${base || "arte"}-marca-dagua.${ext}`;
      document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    } catch { setToast("Não foi possível gerar a arte. Atualize a página e tente de novo."); }
    setBusy("");
  }
  async function remove(f) {
    if (!confirm("Apagar esta arte do painel?")) return;
    const { error } = await supabase.storage.from(BUCKET).remove([f.name]);
    if (error) return setToast(error.message);
    if (sel === f.name) setSel(null);
    setFiles(files.filter((x) => x.name !== f.name)); setToast("Arte apagada");
  }
  const nice = (n) => n.replace(/^[a-z0-9]+-/, "");
  const shown = (files || []).filter((f) => !q.trim() || nice(f.name).includes(slug(q)));

  return (
    <>
      <Card title="Marca d'água" desc="Vale para todas as artes desta aba. A arte guardada continua sem marca; a marca entra só no arquivo baixado, no mesmo tamanho da arte original.">
        <div className="ad-grid2">
          <label className="ad-field"><span>Texto da marca d'água</span>
            <input className="ad-input" value={cfg.text} onChange={(e) => setCfg({ ...cfg, text: e.target.value })} placeholder="Ex.: Gio Essenza Papelaria" maxLength={60} />
          </label>
          <label className="ad-field"><span>Como aparece</span>
            <select className="ad-input" value={cfg.mode} onChange={(e) => setCfg({ ...cfg, mode: e.target.value })}>
              <option value="mosaico">Repetida pela arte toda (mais segura)</option>
              <option value="centro">Uma vez, grande, no meio</option>
            </select>
          </label>
          <label className="ad-field"><span>Intensidade</span>
            <select className="ad-input" value={cfg.strength} onChange={(e) => setCfg({ ...cfg, strength: e.target.value })}>
              <option value="clara">Clarinha</option><option value="media">Média</option><option value="forte">Forte</option>
            </select>
          </label>
          {cfg.mode === "mosaico" && <label className="ad-field"><span>Tamanho da letra</span>
            <select className="ad-input" value={cfg.size} onChange={(e) => setCfg({ ...cfg, size: e.target.value })}>
              <option value="pequena">Pequena</option><option value="media">Média</option><option value="grande">Grande</option>
            </select>
          </label>}
        </div>
        {dirty && <div className="ad-row"><button className="ad-btn" onClick={async () => { await saveSettings({ ...settings, client_marks: cfg }); }}>Salvar marca d'água</button><span className="ad-muted">A prévia abaixo já mostra como fica.</span></div>}
      </Card>

      <Card title="Artes para clientes" desc="Jogue aqui as artes prontas (PNG, JPG ou WEBP). Elas ficam guardadas só no painel. Toque numa arte para ver a prévia com a marca d'água e baixar."
        aside={<div className="ad-row"><button className="ad-btn ghost" onClick={pasteButton} disabled={!!busy}>Colar recorte</button><button className="ad-btn" onClick={() => input.current?.click()} disabled={!!busy}>+ Enviar artes</button></div>}>
        <input ref={input} type="file" accept="image/png,image/jpeg,image/webp" multiple hidden onChange={(e) => upload(e.target.files)} />
        <div className={`ca-drop${busy ? " busy" : ""}`} onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); upload(e.dataTransfer.files); }} onClick={() => !busy && input.current?.click()}>
          {busy || <>Arraste as artes para cá, toque para escolher ou <b>cole um recorte da tela com Ctrl + V</b></>}
        </div>
        {files && files.length > 6 && <input className="ad-input" style={{ width: "100%", margin: ".6rem 0" }} type="search" placeholder="Pesquisar pelo nome do arquivo" value={q} onChange={(e) => setQ(e.target.value)} />}
        {files === null ? <p className="ad-muted">Carregando…</p> : !files.length ? <p className="ad-muted">Nenhuma arte enviada ainda.</p> : (
          <ul className="ca-grid">
            {shown.map((f) => (
              <li key={f.name} className={sel === f.name ? "on" : ""}>
                <button className="ca-thumb" onClick={() => setSel(sel === f.name ? null : f.name)} title={nice(f.name)}>
                  {urls[f.name] ? <img src={urls[f.name]} alt="" loading="lazy" /> : <span />}
                </button>
                <span className="ca-name">{nice(f.name)}</span>
                <div className="ca-actions">
                  <button className="ad-btn sm" onClick={() => download(f)} disabled={!!busy || !cfg.text.trim()}>Baixar com marca</button>
                  <button className="ad-icon danger" onClick={() => remove(f)} aria-label="Apagar arte">✕</button>
                </div>
              </li>
            ))}
          </ul>
        )}
        {sel && (
          <div className="ca-preview">
            <p className="ad-muted">Prévia de “{nice(sel)}” (o arquivo baixado sai no tamanho original):</p>
            <canvas ref={prev} />
          </div>
        )}
      </Card>
    </>
  );
}
