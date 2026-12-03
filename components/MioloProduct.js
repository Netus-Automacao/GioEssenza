"use client";
import { useRef, useState } from "react";
import { waLink } from "@/lib/data";
import { productSections, shortName } from "@/lib/miolos";
import MioloViewer from "./MioloViewer";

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

const plural = (n) => `${n} ${n === 1 ? "modelo" : "modelos"}`;

// Botão que abre/fecha o conteúdo logo abaixo dele (um aberto por vez em cada nível).
function Step({ title, count, open, onToggle, level = 1, children }) {
  const ref = useRef(null);
  const click = () => {
    onToggle();
    if (!open) setTimeout(() => ref.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 60);
  };
  return (
    <div ref={ref} className={`mi-step l${level}${open ? " open" : ""}`}>
      <button type="button" className="mi-step-btn" onClick={click} aria-expanded={open}>
        <span><strong>{title}</strong><small>{plural(count)}</small></span>
        <i aria-hidden="true">{open ? "−" : "+"}</i>
      </button>
      {open && <div className="mi-step-body">{children}</div>}
    </div>
  );
}

const Grid = ({ items, fam, onOpen }) => (
  <div className="mi-grid">{items.map((m) => <Card key={m.id} m={m} label={shortName(m, fam)} onOpen={onOpen} />)}</div>
);

export default function MioloProduct({ items, whatsapp }) {
  const [view, setView] = useState(null);
  const secs = productSections(items);
  const [sec, setSec] = useState(secs.length === 1 ? 0 : -1);
  const [fam, setFam] = useState(-1);
  const ask = (m) => whatsapp && window.open(waLink(whatsapp, `Olá! Escolhi o miolo *${[m.product, m.subtype].filter(Boolean).join(" ")} — ${m.name}*. 😊`), "_blank");

  const body = (s) => s.families ? (
    <div className="mi-steps">
      {s.families.map((f, fi) => (
        <Step key={fi} level={2} title={f.name} count={f.items.length} open={fam === fi} onToggle={() => setFam(fam === fi ? -1 : fi)}>
          <Grid items={f.items} fam={f.name} onOpen={setView} />
        </Step>
      ))}
    </div>
  ) : <Grid items={s.items} onOpen={setView} />;

  return (
    <>
      {secs.length === 1 && !secs[0].name ? body(secs[0]) : (
        <>
          <p className="mi-hint">Escolha uma opção para ver os modelos:</p>
          <div className="mi-steps">
            {secs.map((s, si) => (
              <Step key={si} title={s.name || "Outros modelos"} count={s.items.length} open={sec === si}
                onToggle={() => { setSec(sec === si ? -1 : si); setFam(-1); }}>
                {body(s)}
              </Step>
            ))}
          </div>
        </>
      )}
      {view && <MioloViewer miolo={view} onClose={() => setView(null)} onChoose={whatsapp ? (m) => { ask(m); setView(null); } : null} />}
    </>
  );
}
