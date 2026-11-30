"use client";
import { useMemo, useState } from "react";
import { waLink } from "@/lib/data";
import MioloViewer from "./MioloViewer";

export default function MioloBrowser({ list, initial, whatsapp }) {
  const products = useMemo(() => [...new Set(list.map((x) => x.product))], [list]);
  const [prod, setProd] = useState(products.includes(initial) ? initial : products[0] || "");
  const [sub, setSub] = useState("");
  const [view, setView] = useState(null);
  const inProd = list.filter((x) => x.product === prod);
  const subs = [...new Set(inProd.map((x) => x.subtype).filter(Boolean))];
  const shown = inProd.filter((x) => !sub || x.subtype === sub);

  if (!list.length) return <p className="empty">Em breve, os modelos de miolo por aqui.</p>;
  const ask = (m) => whatsapp && window.open(waLink(whatsapp, `Olá! Escolhi o miolo *${[m.product, m.subtype].filter(Boolean).join(" ")} — ${m.name}*. 😊`), "_blank");
  return (
    <>
      <nav className="chips mi-tabs" aria-label="Produtos">
        {products.map((p) => <button key={p} className={p === prod ? "on" : ""} onClick={() => { setProd(p); setSub(""); }}>{p}</button>)}
      </nav>
      {subs.length > 0 && (
        <nav className="chips mi-subs" aria-label="Tipos">
          <button className={!sub ? "on" : ""} onClick={() => setSub("")}>Todos</button>
          {subs.map((s) => <button key={s} className={s === sub ? "on" : ""} onClick={() => setSub(s)}>{s}</button>)}
        </nav>
      )}
      <div className="mi-grid">
        {shown.map((m) => (
          <article key={m.id} className="mi-card">
            <button className="mi-cover" onClick={() => setView(m)} aria-label={`Folhear ${m.name}`}>
              {m.pages?.[0] ? <img src={m.pages[0].thumb} alt="" loading="lazy" draggable={false} /> : <span>📄</span>}
              <span className="mi-count">{m.pages?.length || 0} pág.</span>
            </button>
            <div className="mi-info">
              {m.subtype && <small>{m.subtype}</small>}
              <strong>{m.name}</strong>
              {m.description && <p>{m.description}</p>}
              <button className="btn block" onClick={() => setView(m)}>Folhear</button>
            </div>
          </article>
        ))}
      </div>
      {view && <MioloViewer miolo={view} onClose={() => setView(null)} onChoose={whatsapp ? (m) => { ask(m); setView(null); } : null} />}
    </>
  );
}
