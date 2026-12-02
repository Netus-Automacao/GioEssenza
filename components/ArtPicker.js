"use client";
/* Escolher a arte numa tela própria, por cima do produto: galerias da pasta ligada ao produto,
   cada uma com uma faixa de miniaturas (desliza para o lado) e "Ver todas"; busca no topo;
   toque na arte → amplia → "Escolher esta arte". */
import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/lib/supabase";
import { folderOf } from "@/lib/artFolders";

const norm = (t) => String(t || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
const label = (it, i) => it.name || `Modelo ${String(i + 1).padStart(2, "0")}`;
const STRIP = 10; // miniaturas por faixa

export default function ArtPicker({ folder, types, onPick, onClose }) {
  const [gals, setGals] = useState(null);
  const [items, setItems] = useState(null); // todas as artes da pasta (id, nome, miniatura)
  const [gal, setGal] = useState(null);     // galeria aberta em "Ver todas"
  const [q, setQ] = useState("");
  const [zoom, setZoom] = useState(null);   // { it, i, g }
  const t = norm(q);

  useEffect(() => {
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = ""; };
  }, []);

  useEffect(() => {
    supabase.from("art_galleries").select("id,title,grupo,section,mockup,position").eq("published", true).order("position")
      .then(({ data }) => {
        const g = (data || []).filter((x) => folderOf(x, types) === folder);
        setGals(g);
        if (!g.length) { setItems([]); return; }
        supabase.from("art_items").select("id,gallery_id,name,thumb,mockup,position").in("gallery_id", g.map((x) => x.id)).eq("published", true)
          .order("position").order("created_at").then(({ data: it }) => setItems(it || []));
      });
  }, [folder, types]);

  // artes por galeria, com a posição original (para "Modelo 01")
  const byGal = useMemo(() => {
    const m = {};
    (items || []).forEach((it) => { (m[it.gallery_id] ||= []).push(it); });
    return m;
  }, [items]);
  const groups = useMemo(() => {
    const m = new Map();
    (gals || []).filter((g) => byGal[g.id]?.length).forEach((g) => { const k = (g.grupo || "").trim(); if (!m.has(k)) m.set(k, []); m.get(k).push(g); });
    return [...m.entries()];
  }, [gals, byGal]);

  const all = useMemo(() => (gals || []).flatMap((g) => (byGal[g.id] || []).map((it, i) => ({ it, i, g }))), [gals, byGal]);
  const hits = t ? all.filter(({ it, i, g }) => norm(`${label(it, i)} ${g.title} ${g.grupo || ""}`).includes(t)).slice(0, 120) : [];
  const galList = gal ? (byGal[gal.id] || []).map((it, i) => ({ it, i, g: gal })) : [];

  const Thumb = ({ x, strip }) => (
    <button className={`apk-art${strip ? " strip" : ""}`} onClick={() => setZoom(x)}>
      <img src={x.it.thumb || x.it.mockup} alt="" loading="lazy" decoding="async" />
      <span><strong>{label(x.it, x.i)}</strong>{t && !gal && <small>{x.g.title}</small>}</span>
    </button>
  );

  return (
    <div className="apk" role="dialog" aria-modal="true" aria-label="Escolher a arte">
      <div className="apk-bar">
        {gal ? <button className="apk-back" onClick={() => setGal(null)}>‹ Todas as galerias</button>
          : <button className="apk-back" onClick={onClose}>‹ Voltar ao produto</button>}
        <button className="apk-x" onClick={onClose} aria-label="Fechar">✕</button>
      </div>
      {!gal && (
        <div className="apk-search">
          <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar tema ou nome da arte" enterKeyHint="search" />
        </div>
      )}
      <div className="apk-body">
        {items === null ? <p className="apk-hint">Carregando artes…</p>
          : gal ? (
            <>
              <h2 className="apk-title">{gal.title} <small>({galList.length})</small></h2>
              <div className="apk-grid">{galList.map((x) => <Thumb key={x.it.id} x={x} />)}</div>
            </>
          ) : t ? (
            hits.length ? <div className="apk-grid">{hits.map((x) => <Thumb key={x.it.id} x={x} />)}</div>
              : <p className="apk-hint">Nada encontrado para “{q}”. Tente outra palavra.</p>
          ) : !groups.length ? <p className="apk-hint">Ainda não há artes para este produto.</p> : groups.map(([name, list]) => (
            <section key={name || "_"} className="apk-group">
              {groups.length > 1 && <h3>{name || "Mais artes"}</h3>}
              {list.map((g) => {
                const arr = byGal[g.id];
                return (
                  <div key={g.id} className="apk-galrow">
                    <div className="apk-galhead">
                      <strong>{g.title}</strong>
                      <button onClick={() => setGal(g)}>Ver todas ({arr.length}) ›</button>
                    </div>
                    <div className="apk-strip">
                      {arr.slice(0, STRIP).map((it, i) => <Thumb key={it.id} x={{ it, i, g }} strip />)}
                      {arr.length > STRIP && <button className="apk-more" onClick={() => setGal(g)}>+{arr.length - STRIP}<small>ver todas</small></button>}
                    </div>
                  </div>
                );
              })}
            </section>
          ))}
      </div>
      {zoom && (
        <div className="apk-zoom" onClick={() => setZoom(null)}>
          <img src={zoom.it.mockup || zoom.it.thumb} alt="" onClick={(e) => e.stopPropagation()} />
          <p>{label(zoom.it, zoom.i)} · {zoom.g.title}</p>
          <div className="apk-zoom-btns" onClick={(e) => e.stopPropagation()}>
            <button className="apk-ghost" onClick={() => setZoom(null)}>Voltar</button>
            <button className="apk-choose" onClick={() => onPick({ id: zoom.it.id, label: label(zoom.it, zoom.i), gallery: zoom.g.title, galleryId: zoom.g.id, thumb: zoom.it.thumb || zoom.it.mockup })}>Escolher esta arte</button>
          </div>
        </div>
      )}
    </div>
  );
}
