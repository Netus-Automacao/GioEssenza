"use client";
import { useEffect, useState } from "react";
import MioloViewer from "./MioloViewer";

// escolher o miolo numa tela própria (capas, "Folhear" e "Escolher")
export default function MioloPicker({ miolos, chosen, onPick, onClose, mark }) {
  const [view, setView] = useState(null);
  useEffect(() => { document.body.style.overflow = "hidden"; return () => { document.body.style.overflow = ""; }; }, []);
  return (
    <div className="apk" role="dialog" aria-modal="true" aria-label="Escolher o miolo">
      <div className="apk-bar">
        <button className="apk-back" onClick={onClose}>‹ Voltar ao produto</button>
        <button className="apk-x" onClick={onClose} aria-label="Fechar">✕</button>
      </div>
      <div className="apk-body">
        <h2 className="apk-title">Escolha o miolo</h2>
        <p className="apk-hint left">Toque em “Folhear” para ver as páginas por dentro e depois escolha o seu.</p>
        <div className="mi-pick">
          {miolos.map((m) => (
            <div key={m.id} className={`mi-opt${chosen?.id === m.id ? " on" : ""}`}>
              <button className="mi-opt-cover" onClick={() => setView(m)} aria-label={`Folhear ${m.name}`}>{m.pages?.[0] ? <img src={m.pages[0].thumb} alt="" draggable={false} /> : "📄"}</button>
              <div>
                {m.subtype && <small>{m.subtype}</small>}
                <strong>{m.name}</strong>
                <div className="mi-opt-btns">
                  <button className="link-btn" onClick={() => setView(m)}>Folhear</button>
                  <button className={`mi-choose${chosen?.id === m.id ? " on" : ""}`} onClick={() => onPick(m)}>{chosen?.id === m.id ? "✓ Escolhido" : "Escolher"}</button>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
      {view && <MioloViewer miolo={view} mark={mark} onClose={() => setView(null)} onChoose={(m) => { setView(null); onPick(m); }} />}
    </div>
  );
}
