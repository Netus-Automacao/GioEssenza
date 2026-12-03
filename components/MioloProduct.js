"use client";
import { useState } from "react";
import { waLink } from "@/lib/data";
import { productSections, shortName } from "@/lib/miolos";
import MioloViewer from "./MioloViewer";

const SHOW = 6;

function Card({ m, label, onOpen }) {
  return (
    <article className="mi-card">
      <button className="mi-cover" onClick={() => onOpen(m)} aria-label={`Folhear ${m.name}`}>
        {m.pages?.[0] ? <img src={m.pages[0].thumb} alt="" loading="lazy" draggable={false} /> : <span>📄</span>}
        <span className="mi-count">{m.pages?.length || 0} pág.</span>
      </button>
      <div className="mi-info">
        <strong>{label}</strong>
        {m.description && <p>{m.description}</p>}
        <button className="btn block" onClick={() => onOpen(m)}>Folhear</button>
      </div>
    </article>
  );
}

// Lista que mostra os primeiros modelos e abre o resto em "Ver todos".
function Block({ id, title, items, fam, open, toggle, onOpen, small }) {
  const all = open.has(id);
  const shown = all ? items : items.slice(0, SHOW);
  const H = small ? "h3" : "h2";
  return (
    <section className={small ? "mi-fam" : "mi-sec"}>
      {(title || items.length > SHOW) && (
        <div className="cat-sec-head">
          {title ? <H>{title}</H> : <span />}
          {items.length > SHOW && <button className="link-btn" onClick={() => toggle(id)}>{all ? "Ver menos" : `Ver todos (${items.length})`}</button>}
        </div>
      )}
      <div className="mi-grid">
        {shown.map((m) => <Card key={m.id} m={m} label={shortName(m, fam)} onOpen={onOpen} />)}
      </div>
    </section>
  );
}

export default function MioloProduct({ items, whatsapp }) {
  const [view, setView] = useState(null);
  const [open, setOpen] = useState(() => new Set());
  const toggle = (id) => setOpen((s) => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });
  const secs = productSections(items);
  const ask = (m) => whatsapp && window.open(waLink(whatsapp, `Olá! Escolhi o miolo *${[m.product, m.subtype].filter(Boolean).join(" ")} — ${m.name}*. 😊`), "_blank");

  return (
    <>
      {secs.map((s, si) => s.families ? (
        <section key={si} className="mi-sec">
          {s.name && <div className="cat-sec-head"><h2>{s.name}</h2></div>}
          {s.families.map((f, fi) => (
            <Block key={fi} id={`${si}-${fi}`} title={f.name} items={f.items} fam={f.name} open={open} toggle={toggle} onOpen={setView} small />
          ))}
        </section>
      ) : (
        <Block key={si} id={`${si}`} title={s.name} items={s.items} open={open} toggle={toggle} onOpen={setView} />
      ))}
      {view && <MioloViewer miolo={view} onClose={() => setView(null)} onChoose={whatsapp ? (m) => { ask(m); setView(null); } : null} />}
    </>
  );
}
