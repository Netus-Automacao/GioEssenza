"use client";
import { useEffect, useState } from "react";
import MioloProduct, { Step } from "./MioloProduct";
import { groupMiolos } from "@/lib/miolos";

// Escolher o miolo numa tela própria, no mesmo formato de "Miolos disponíveis":
// um produto → opções (Datada / Permanente…) que abrem ao tocar; vários produtos → um botão por produto primeiro.
export default function MioloPicker({ miolos, chosen, onPick, onClose, mark }) {
  useEffect(() => { document.body.style.overflow = "hidden"; return () => { document.body.style.overflow = ""; }; }, []);
  const groups = groupMiolos(miolos);
  const many = groups.reduce((n, g) => n + g.products.length, 0) > 1;
  const [prod, setProd] = useState(chosen?.product || "");
  return (
    <div className="apk" role="dialog" aria-modal="true" aria-label="Escolher o miolo">
      <div className="apk-bar">
        <button className="apk-back" onClick={onClose}>‹ Voltar ao produto</button>
        <button className="apk-x" onClick={onClose} aria-label="Fechar">✕</button>
      </div>
      <div className="apk-body">
        <h2 className="apk-title">Escolha o miolo</h2>
        <p className="apk-hint left">Toque nas opções para ver os modelos. Use “Folhear” para ver as páginas por dentro e depois escolha o seu.</p>
        {chosen && <p className="mi-chosen">Escolhido: <strong>{[chosen.product, chosen.subtype, chosen.name].filter(Boolean).join(" · ")}</strong></p>}
        {!many ? <MioloProduct items={miolos} onPick={onPick} chosen={chosen} mark={mark} /> : groups.map((g) => (
          <div key={g.name} className="mi-pick-group">
            {groups.length > 1 && <h3 className="art-group-title">{g.name}</h3>}
            <div className="mi-steps">
              {g.products.map((p) => (
                <Step key={p.name} title={p.name} count={p.count} open={prod === p.name} onToggle={() => setProd(prod === p.name ? "" : p.name)}>
                  <MioloProduct items={miolos.filter((m) => m.product === p.name)} onPick={onPick} chosen={chosen} mark={mark} base={2} />
                </Step>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
