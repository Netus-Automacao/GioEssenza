"use client";
import { useEffect, useRef, useState } from "react";

// Visualizador "folheável": uma página por vez, deslizar/setas, sem opção de baixar.
export default function MioloViewer({ miolo, onClose, onChoose, mark }) {
  const pages = miolo.pages || [];
  const [i, setI] = useState(0);
  const [dir, setDir] = useState(0);
  const [zoom, setZoom] = useState(false);
  const touch = useRef(null);
  const n = pages.length;
  const go = (d) => { const j = i + d; if (j < 0 || j >= n) return; setDir(d); setI(j); setZoom(false); };

  useEffect(() => {
    const k = (e) => { if (e.key === "Escape") onClose(); if (e.key === "ArrowRight") go(1); if (e.key === "ArrowLeft") go(-1); };
    window.addEventListener("keydown", k); document.body.style.overflow = "hidden";
    return () => { window.removeEventListener("keydown", k); document.body.style.overflow = ""; };
  });
  useEffect(() => { [i + 1, i + 2].forEach((j) => { if (pages[j]) { const im = new Image(); im.src = pages[j].full; } }); }, [i]);

  const title = [miolo.product, miolo.subtype].filter(Boolean).join(" · ");
  return (
    <div className="mv" role="dialog" aria-label={`Miolo ${miolo.name}`}>
      <header className="mv-top">
        <div><small>{title}</small><strong>{miolo.name}</strong></div>
        <button className="mv-x" onClick={onClose} aria-label="Fechar">✕</button>
      </header>
      <div className="mv-stage"
        onTouchStart={(e) => { if (e.touches.length === 1 && !zoom) touch.current = e.touches[0].clientX; }}
        onTouchEnd={(e) => { if (touch.current == null) return; const dx = e.changedTouches[0].clientX - touch.current; touch.current = null; if (Math.abs(dx) > 45) go(dx < 0 ? 1 : -1); }}>
        {n === 0 ? <p className="mv-empty">Prévia indisponível.</p> : (
          <div key={i} className={`mv-page${dir > 0 ? " fwd" : dir < 0 ? " back" : ""}${zoom ? " zoom" : ""}`} onDoubleClick={() => setZoom(!zoom)}>
            <img src={pages[i].full} alt={`Página ${i + 1}`} draggable={false} />
            {mark && <span className="mv-mark" aria-hidden="true">{Array.from({ length: 12 }, () => mark).join("   ")}</span>}
          </div>
        )}
        {i > 0 && <button className="mv-nav prev" onClick={() => go(-1)} aria-label="Página anterior">‹</button>}
        {i < n - 1 && <button className="mv-nav next" onClick={() => go(1)} aria-label="Próxima página">›</button>}
      </div>
      <footer className="mv-foot">
        <span>Página {Math.min(i + 1, n)} de {n}</span>
        <input type="range" min="1" max={Math.max(1, n)} value={i + 1} onChange={(e) => { const j = Number(e.target.value) - 1; setDir(j > i ? 1 : -1); setI(j); }} aria-label="Ir para página" />
        {onChoose && <button className="btn" onClick={() => onChoose(miolo)}>Escolher este miolo</button>}
      </footer>
      <p className="mv-hint">Deslize para o lado ou use as setas para folhear. Toque duas vezes para ampliar.</p>
    </div>
  );
}
