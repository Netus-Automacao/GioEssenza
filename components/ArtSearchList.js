"use client";
import Foto from "@/components/Foto";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { supabase } from "@/lib/supabase";
import ArtGalleryList from "./ArtGalleryList";

const norm = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();

// busca nas páginas de artes: filtra as galerias pelo nome/grupo e mostra as artes cujo nome combina
export default function ArtSearchList({ gals, unit = "modelo(s)", placeholder = "Buscar arte, tema ou galeria" }) {
  const [q, setQ] = useState("");
  const [arts, setArts] = useState(null); // carregadas na primeira busca
  const t = norm(q);
  const byId = useMemo(() => Object.fromEntries(gals.map((g) => [g.id, g])), [gals]);

  useEffect(() => {
    if (!t || arts) return;
    supabase.from("art_items").select("id,gallery_id,name,thumb,mockup").in("gallery_id", gals.map((g) => g.id)).eq("published", true).neq("name", "")
      .order("position").then(({ data }) => setArts(data || []));
  }, [t, arts, gals]);

  const galHits = t ? gals.filter((g) => norm(`${g.title} ${g.grupo || ""} ${g.description || ""}`).includes(t)) : gals;
  const artHits = t && arts ? arts.filter((a) => norm(a.name).includes(t)).slice(0, 60) : [];

  return (
    <>
      <div className="art-search">
        <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={placeholder} aria-label={placeholder} enterKeyHint="search" />
        {q && <button type="button" onClick={() => setQ("")} aria-label="Limpar busca">✕</button>}
      </div>
      {t && (
        <div className="art-results">
          {!arts ? <p className="art-hint">Buscando…</p> : artHits.length === 0 && galHits.length === 0 ? (
            <p className="art-hint">Nada encontrado para “{q}”. Tente outra palavra ou veja todas as galerias.</p>
          ) : artHits.length > 0 && (
            <>
              <h2 className="art-group-title">Artes encontradas</h2>
              <div className="art-grid">
                {artHits.map((a) => (
                  <Link key={a.id} href={`/artes/${a.gallery_id}?q=${encodeURIComponent(q.trim())}`} className="art-hit">
                    <Foto src={a.thumb || a.mockup} alt={a.name} loading="lazy" decoding="async" />
                    <span><strong>{a.name}</strong><small>{byId[a.gallery_id]?.title}</small></span>
                  </Link>
                ))}
              </div>
            </>
          )}
          {galHits.length > 0 && <h2 className="art-group-title" style={{ marginTop: artHits.length ? "2rem" : 0 }}>Galerias</h2>}
        </div>
      )}
      {galHits.length > 0 && <ArtGalleryList gals={galHits} unit={unit} plain={!!t} />}
    </>
  );
}
