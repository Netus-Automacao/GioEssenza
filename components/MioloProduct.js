"use client";
import { useRef, useState } from "react";
import { waLink } from "@/lib/data";
import { productSections, shortName } from "@/lib/miolos";
import MioloViewer from "./MioloViewer";

function Card({ m, label, onOpen, onPick, chosen }) {
  return (
    <article className="mi-card">
      <button className="mi-cover" onClick={() => onOpen(m)} aria-label={`Folhear ${m.name}`}>
        {m.pages?.[0] ? <img src={m.pages[0].thumb} alt="" loading="lazy" draggable={false} /> : <span>📄</span>}
        <span className="mi-count">{m.pages?.length || 0} pág.</span>
      </button>
      <div className="mi-info">
        <strong>{label}</strong>
        {m.description && <p>{m.description}</p>}
        {onPick ? (
          <div className="mi-card-btns">
            <button className="btn ghost" onClick={() => onOpen(m)}>Folhear</button>
            <button className={`btn${chosen ? " on" : ""}`} onClick={() => onPick(m)}>{chosen ? "✓ Escolhido" : "Escolher"}</button>
          </div>
        ) : <button className="btn block" onClick={() => onOpen(m)}>Folhear</button>}
      </div>
    </article>
  );
}

const plural = (n) => `${n} ${n === 1 ? "modelo" : "modelos"}`;

// Botão que abre/fecha o conteúdo logo abaixo dele (um aberto por vez em cada nível).
export function Step({ title, count, open, onToggle, level = 1, children }) {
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

const Grid = ({ items, fam, onOpen, onPick, chosen }) => (
  <div className="mi-grid">{items.map((m) => <Card key={m.id} m={m} label={shortName(m, fam)} onOpen={onOpen} onPick={onPick} chosen={chosen?.id === m.id} />)}</div>
);

// onPick: modo "escolher" (página do produto); sem ele, botão do WhatsApp no folheador.
// base: nível inicial dos botões (quando fica dentro de outro botão).
export default function MioloProduct({ items, whatsapp, onPick, chosen, mark, base = 1 }) {
  const [view, setView] = useState(null);
  const secs = productSections(items);
  const [sec, setSec] = useState(secs.length === 1 ? 0 : -1);
  const [fam, setFam] = useState(-1);
  const ask = (m) => whatsapp && window.open(waLink(whatsapp, `Olá! Escolhi o miolo *${[m.product, m.subtype].filter(Boolean).join(" ")} — ${m.name}*. 😊`), "_blank");

  const body = (s) => s.families ? (
    <div className="mi-steps">
      {s.families.map((f, fi) => (
        <Step key={fi} level={base + 1} title={f.name} count={f.items.length} open={fam === fi} onToggle={() => setFam(fam === fi ? -1 : fi)}>
          <Grid items={f.items} fam={f.name} onOpen={setView} onPick={onPick} chosen={chosen} />
        </Step>
      ))}
    </div>
  ) : <Grid items={s.items} onOpen={setView} onPick={onPick} chosen={chosen} />;

  return (
    <>
      {secs.length === 1 && !secs[0].name ? body(secs[0]) : (
        <>
          <p className="mi-hint">Escolha uma opção para ver os modelos:</p>
          <div className="mi-steps">
            {secs.map((s, si) => (
              <Step key={si} level={base} title={s.name || "Outros modelos"} count={s.items.length} open={sec === si}
                onToggle={() => { setSec(sec === si ? -1 : si); setFam(-1); }}>
                {body(s)}
              </Step>
            ))}
          </div>
        </>
      )}
      {view && <MioloViewer miolo={view} mark={mark} onClose={() => setView(null)}
        onChoose={onPick ? (m) => { setView(null); onPick(m); } : whatsapp ? (m) => { ask(m); setView(null); } : null} />}
    </>
  );
}
