"use client";
/* Escolher a arte sem sair da página do produto: galerias da pasta ligada ao produto,
   busca por nome e ampliação antes de escolher. */
import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/lib/supabase";
import { folderOf } from "@/lib/artFolders";

const norm = (t) => String(t || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
const label = (it, i) => it.name || `Modelo ${String(i + 1).padStart(2, "0")}`;

export default function ArtPicker({ folder, types, onPick, onClose }) {
  const [gals, setGals] = useState(null);
  const [gal, setGal] = useState(null);       // galeria aberta
  const [items, setItems] = useState(null);   // artes da galeria aberta
  const [q, setQ] = useState("");
  const [named, setNamed] = useState(null);   // artes com nome da pasta (para a busca)
  const [zoom, setZoom] = useState(null);     // { it, i, g }
  const t = norm(q);

  useEffect(() => {
    document.body.style.overflow = "hidden";
    const k = (e) => e.key === "Escape" && (zoom ? setZoom(null) : onClose());
    window.addEventListener("keydown", k);
    return () => { document.body.style.overflow = ""; window.removeEventListener("keydown", k); };
  }, [zoom, onClose]);

  useEffect(() => {
    supabase.from("art_galleries").select("id,title,grupo,section,mockup,position").eq("published", true).order("position")
      .then(({ data }) => setGals((data || []).filter((g) => folderOf(g, types) === folder)));
  }, [folder, types]);

  useEffect(() => {
    if (!gal) return;
    setItems(null);
    supabase.from("art_items").select("id,name,thumb,mockup").eq("gallery_id", gal.id).eq("published", true).order("position").order("created_at")
      .then(({ data }) => setItems(data || []));
  }, [gal]);

  useEffect(() => {
    if (!t || named || !gals?.length) return;
    supabase.from("art_items").select("id,gallery_id,name,thumb,mockup").in("gallery_id", gals.map((g) => g.id)).eq("published", true).neq("name", "")
      .order("position").then(({ data }) => setNamed(data || []));
  }, [t, named, gals]);

  const byId = useMemo(() => Object.fromEntries((gals || []).map((g) => [g.id, g])), [gals]);
  const groups = useMemo(() => {
    const m = new Map();
    (gals || []).forEach((g) => { const k = (g.grupo || "").trim(); if (!m.has(k)) m.set(k, []); m.get(k).push(g); });
    return [...m.entries()];
  }, [gals]);

  const hits = t && named ? named.filter((a) => norm(`${a.name} ${byId[a.gallery_id]?.title}`).includes(t)).slice(0, 80) : [];
  const shown = gal && items ? items.map((it, i) => ({ it, i })).filter(({ it, i }) => !t || norm(label(it, i)).includes(t)) : [];
  const choose = (it, i, g) => onPick({ id: it.id, label: label(it, i), gallery: g.title, galleryId: g.id, thumb: it.thumb || it.mockup });

  return (
    <div className="apk" role="dialog" aria-modal="true" aria-label="Escolher a arte">
      <div className="apk-bar">
        {gal ? <button className="apk-back" onClick={() => { setGal(null); setQ(""); }}>‹ Galerias</button> : <strong>Escolha a arte</strong>}
        <button className="apk-x" onClick={onClose} aria-label="Fechar">✕</button>
      </div>
      <div className="apk-search">
        <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={gal ? `Buscar em “${gal.title}”` : "Buscar tema ou nome da arte"} enterKeyHint="search" />
      </div>
      <div className="apk-body">
        {gals === null ? <p className="apk-hint">Carregando artes…</p> : !gal ? (
          t ? (
            !named ? <p className="apk-hint">Buscando…</p> : hits.length === 0 && !(gals.some((g) => norm(g.title).includes(t))) ? <p className="apk-hint">Nada encontrado para “{q}”.</p> : (
              <>
                {gals.filter((g) => norm(`${g.title} ${g.grupo}`).includes(t)).map((g) => (
                  <button key={g.id} className="apk-gal" onClick={() => { setGal(g); setQ(""); }}>📁 {g.title}</button>
                ))}
                <div className="apk-grid">
                  {hits.map((a) => (
                    <button key={a.id} className="apk-art" onClick={() => setZoom({ it: a, i: 0, g: byId[a.gallery_id] })}>
                      <img src={a.thumb || a.mockup} alt="" loading="lazy" />
                      <span><strong>{a.name}</strong><small>{byId[a.gallery_id]?.title}</small></span>
                    </button>
                  ))}
                </div>
              </>
            )
          ) : gals.length === 0 ? <p className="apk-hint">Ainda não há artes para este produto.</p> : groups.map(([name, list]) => (
            <div key={name || "_"} className="apk-group">
              {groups.length > 1 && <h3>{name || "Mais artes"}</h3>}
              {list.map((g) => <button key={g.id} className="apk-gal" onClick={() => setGal(g)}>📁 {g.title}<span>›</span></button>)}
            </div>
          ))
        ) : items === null ? <p className="apk-hint">Carregando…</p> : shown.length === 0 ? <p className="apk-hint">{t ? `Nada encontrado para “${q}”.` : "Galeria sem artes."}</p> : (
          <div className="apk-grid">
            {shown.map(({ it, i }) => (
              <button key={it.id} className="apk-art" onClick={() => setZoom({ it, i, g: gal })}>
                <img src={it.thumb || it.mockup} alt="" loading="lazy" />
                <span><strong>{label(it, i)}</strong></span>
              </button>
            ))}
          </div>
        )}
      </div>
      {zoom && (
        <div className="apk-zoom" onClick={() => setZoom(null)}>
          <img src={zoom.it.mockup || zoom.it.thumb} alt="" onClick={(e) => e.stopPropagation()} />
          <p>{zoom.it.name || label(zoom.it, zoom.i)} · {zoom.g?.title}</p>
          <div className="apk-zoom-btns" onClick={(e) => e.stopPropagation()}>
            <button className="apk-ghost" onClick={() => setZoom(null)}>Voltar</button>
            <button className="apk-choose" onClick={() => choose(zoom.it, zoom.i, zoom.g)}>Escolher esta arte</button>
          </div>
        </div>
      )}
    </div>
  );
}
