"use client";
import Foto from "@/components/Foto";
import { corsUrl } from "@/lib/cors";
import { useEffect, useRef, useState } from "react";
import { supabase } from "@/lib/supabase";

// grade com carregamento progressivo: busca mais modelos quando o fim da lista aparece na tela
// baixa o modelo como JPG direto no aparelho
// marca d'água em mosaico: só no arquivo baixado, nunca nas imagens do catálogo
function watermark(x, w, h, text) {
  const fs = Math.max(14, Math.round(w / 30));
  x.save();
  x.font = `600 ${fs}px system-ui, sans-serif`;
  x.textAlign = "center"; x.textBaseline = "middle";
  const stepX = x.measureText(text).width + fs * 3, stepY = fs * 4.2;
  x.translate(w / 2, h / 2); x.rotate(-Math.PI / 6);
  const R = Math.hypot(w, h);
  for (let yy = -R, row = 0; yy < R; yy += stepY, row++) {
    for (let xx = -R + (row % 2) * stepX / 2; xx < R; xx += stepX) {
      x.lineWidth = Math.max(1, fs / 10); x.strokeStyle = "rgba(0,0,0,.10)"; x.strokeText(text, xx, yy);
      x.fillStyle = "rgba(255,255,255,.30)"; x.fillText(text, xx, yy);
    }
  }
  x.restore();
}

// legenda: nome da arte quando houver (ex.: etiquetas), senão "Modelo 01"
const label = (it, i) => it.name || `Modelo ${String(i + 1).padStart(2, "0")}`;
const slug = (t) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

async function saveImage(url, n, setMsg, mark, name = "") {
  try {
    setMsg(n);
    const img = await new Promise((ok, bad) => { const i = new Image(); i.crossOrigin = "anonymous"; i.onload = () => ok(i); i.onerror = bad; i.src = corsUrl(url); });
    const c = document.createElement("canvas"); c.width = img.naturalWidth; c.height = img.naturalHeight;
    const x = c.getContext("2d"); x.fillStyle = "#fff"; x.fillRect(0, 0, c.width, c.height); x.drawImage(img, 0, 0);
    if (mark) watermark(x, c.width, c.height, mark);
    const blob = await new Promise((ok) => c.toBlob(ok, "image/jpeg", 0.92));
    const fname = `${(name && slug(name)) || `modelo-${String(n).padStart(2, "0")}`}.jpg`;
    const file = new File([blob], fname, { type: "image/jpeg" });
    // download direto em todos os aparelhos (sem abrir a tela de compartilhar)
    const a = document.createElement("a"); a.href = URL.createObjectURL(file); a.download = fname;
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  } catch { window.open(url, "_blank"); }
  setMsg(null);
}

const norm = (t) => String(t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();

export default function ArtGallery({ galleryId, initial, total, pageSize, mark = "", initialQ = "" }) {
  const [items, setItems] = useState(initial);
  // busca dentro da galeria: carrega todos os modelos (só nomes e imagens) na primeira busca
  const [q, setQ] = useState(initialQ);
  const [all, setAll] = useState(null);
  const t = norm(q);
  useEffect(() => {
    if (!t || all || items.length >= total) return;
    supabase.from("art_items").select("id,thumb,mockup,name").eq("gallery_id", galleryId).eq("published", true)
      .order("position").order("created_at").then(({ data }) => setAll(data || []));
  }, [t, all, items.length, total, galleryId]);
  const base = all || items; // lista completa quando disponível
  const list = base.map((it, i) => ({ it, i })); // i = posição original (para "Modelo 01")
  const shown = t ? list.filter(({ it, i }) => norm(label(it, i)).includes(t)) : items.map((it, i) => ({ it, i }));
  const [loading, setLoading] = useState(false);
  const [zoom, setZoom] = useState(null);
  const [saving, setSaving] = useState(null);
  const end = useRef(null);
  const done = items.length >= total || !!t;

  useEffect(() => {
    if (done || !end.current) return;
    const io = new IntersectionObserver(async ([e]) => {
      if (!e.isIntersecting || loading) return;
      setLoading(true);
      const from = items.length;
      const { data } = await supabase.from("art_items").select("id,thumb,mockup,name").eq("gallery_id", galleryId).eq("published", true)
        .order("position").order("created_at").range(from, from + pageSize - 1);
      setItems((x) => [...x, ...(data || []).filter((d) => !x.some((y) => y.id === d.id))]);
      setLoading(false);
    }, { rootMargin: "600px" });
    io.observe(end.current);
    return () => io.disconnect();
  }, [items.length, done, loading, galleryId, pageSize]);

  useEffect(() => {
    if (zoom === null) return;
    const k = (e) => { if (e.key === "Escape") setZoom(null); if (e.key === "ArrowRight") setZoom((z) => Math.min(shown.length - 1, z + 1)); if (e.key === "ArrowLeft") setZoom((z) => Math.max(0, z - 1)); };
    window.addEventListener("keydown", k); return () => window.removeEventListener("keydown", k);
  }, [zoom, shown.length]);
  useEffect(() => setZoom(null), [t]);

  if (!items.length) return <p className="empty">Em breve, novos modelos nesta galeria.</p>;
  const z = zoom !== null ? shown[zoom] : null;
  return (
    <>
      {total > 6 && (
        <div className="art-search">
          <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar nesta galeria" aria-label="Buscar nesta galeria" enterKeyHint="search" />
          {q && <button type="button" onClick={() => setQ("")} aria-label="Limpar busca">✕</button>}
        </div>
      )}
      {t && <p className="art-hint">{!all && items.length < total ? "Buscando…" : shown.length ? `${shown.length} resultado(s) para “${q.trim()}”` : `Nada encontrado para “${q.trim()}”.`}</p>}
      <div className="art-grid">
        {shown.map(({ it, i }, k) => (
          <figure key={it.id} onClick={() => setZoom(k)}>
            <Foto src={it.thumb || it.mockup} alt={label(it, i)} loading="lazy" decoding="async" />
            <figcaption>{label(it, i)}</figcaption>
            <button type="button" className="art-save" disabled={saving === i + 1} onClick={(e) => { e.stopPropagation(); saveImage(it.mockup || it.thumb, i + 1, setSaving, mark, it.name); }}>
              {saving === i + 1 ? "Salvando…" : "⬇ Salvar imagem"}
            </button>
          </figure>
        ))}
      </div>
      {!done && <div ref={end} className="art-more">{loading ? "Carregando mais modelos…" : ""}</div>}
      {z && (
        <div className="art-zoom" onClick={() => setZoom(null)} role="dialog" aria-label={label(z.it, z.i)}>
          <Foto w={1200} src={z.it.mockup || z.it.thumb} alt={label(z.it, z.i)} onClick={(e) => e.stopPropagation()} />
          <p>{label(z.it, z.i)} — toque fora para fechar</p>
          <button type="button" className="art-save big" onClick={(e) => { e.stopPropagation(); saveImage(z.it.mockup || z.it.thumb, z.i + 1, setSaving, mark, z.it.name); }}>⬇ Salvar imagem</button>
          {zoom > 0 && <button className="gal-nav prev" onClick={(e) => { e.stopPropagation(); setZoom(zoom - 1); }} aria-label="Anterior"><svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M15 5l-7 7 7 7" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" /></svg></button>}
          {zoom < shown.length - 1 && <button className="gal-nav next" onClick={(e) => { e.stopPropagation(); setZoom(zoom + 1); }} aria-label="Próximo"><svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M9 5l7 7-7 7" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" /></svg></button>}
        </div>
      )}
    </>
  );
}
