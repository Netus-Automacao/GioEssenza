"use client";
/* Página do produto → orçamento de topo de bolo: foto de referência, descrição do pedido,
   tamanho do bolo (botões por peso ou "outro tamanho"), formato, modelo do topo e papel.
   O valor estimado vem da tabela topo_config (lib/topo.js). */
import { useState } from "react";
import { brl } from "@/lib/data";
import { topoMissing } from "@/lib/topo";
import { uploadReference } from "@/lib/supabase";

export default function TopoBuilder({ t, v, set, tried = false }) {
  const [busy, setBusy] = useState(false);
  const [upErr, setUpErr] = useState("");
  const s = v.size === "outro" ? null : t.sizes[v.size];
  const miss = tried ? new Set(topoMissing(t, v).map(([k]) => k)) : new Set();
  const fs = (k) => `pick${miss.has(k) ? " need" : ""}`;

  async function pick(e) {
    const f = e.target.files?.[0]; e.target.value = "";
    if (!f) return;
    setBusy(true); setUpErr("");
    try { set({ photo: await uploadReference(f) }); } catch (er) { setUpErr(er.message); }
    setBusy(false);
  }

  return (
    <div className="topo">
      <fieldset className={fs("photo")} id="topo-photo">
        <legend>Foto de referência</legend>
        {v.photo ? (
          <div className="topo-ref">
            <img src={v.photo} alt="Referência enviada" />
            <div>
              <strong>Imagem enviada ✓</strong>
              <label className="btn ghost sm">Trocar imagem<input type="file" accept="image/*" onChange={pick} hidden /></label>
              <button type="button" className="link" onClick={() => set({ photo: "" })}>Remover</button>
            </div>
          </div>
        ) : (
          <label className={`topo-drop${busy ? " busy" : ""}`}>
            <input type="file" accept="image/*" onChange={pick} hidden disabled={busy} />
            <span className="topo-ico" aria-hidden="true">📷</span>
            <strong>{busy ? "Enviando a imagem…" : "Enviar a imagem do topo que você quer"}</strong>
            <small>Pode ser print do Pinterest, Instagram ou foto de outro topo.</small>
          </label>
        )}
        {upErr && <p className="err" role="alert">{upErr}</p>}
      </fieldset>

      <fieldset className={fs("age")} id="topo-age">
        <legend>Vai idade no topo?</legend>
        <div className="pills">
          <button type="button" className={v.ageOn === false ? "on" : ""} aria-pressed={v.ageOn === false} onClick={() => set({ ageOn: false })}>Não</button>
          <button type="button" className={v.ageOn === true ? "on" : ""} aria-pressed={v.ageOn === true} onClick={() => set({ ageOn: true })}>
            Sim{t.ageExtra > 0 && <small>+ {brl(t.ageExtra)}</small>}
          </button>
        </div>
        {v.ageOn && <input className="opt-input" value={v.age} onChange={(e) => set({ age: e.target.value })} maxLength={40} placeholder="Ex.: 5 anos, 1 aninho, 6 meses" aria-label="Vai idade no topo?" autoFocus />}
      </fieldset>
      <fieldset className={fs("name")} id="topo-name">
        <legend>Vai nome no topo?</legend>
        <div className="pills">
          <button type="button" className={v.nameOn === false ? "on" : ""} aria-pressed={v.nameOn === false} onClick={() => set({ nameOn: false })}>Não</button>
          <button type="button" className={v.nameOn === true ? "on" : ""} aria-pressed={v.nameOn === true} onClick={() => set({ nameOn: true })}>
            Sim{t.nameExtra > 0 && <small>+ {brl(t.nameExtra)}</small>}
          </button>
        </div>
        {v.nameOn && <input className="opt-input" value={v.name} onChange={(e) => set({ name: e.target.value })} maxLength={60} placeholder="Nome como vai no topo" aria-label="Vai nome no topo?" autoFocus />}
      </fieldset>

      <fieldset className={fs("shape")} id="topo-shape">
        <legend>Formato do bolo</legend>
        <div className="pills">
          {t.shapes.map((f) => <button key={f} type="button" className={v.shape === f ? "on" : ""} onClick={() => set({ shape: f })}>{f}</button>)}
        </div>
      </fieldset>

      <fieldset className={fs("size")} id="topo-size">
        <legend>Tamanho do bolo</legend>
        <div className="pills topo-sizes">
          {t.sizes.map((z, i) => (
            <button key={i} type="button" className={v.size === i ? "on" : ""} onClick={() => set({ size: i })}>
              {z.label}
            </button>
          ))}
          <button type="button" className={v.size === "outro" ? "on" : ""} onClick={() => set({ size: "outro" })}>Outro tamanho</button>
        </div>
        {v.size === "outro" && (
          <input className="opt-input" value={v.other} onChange={(e) => set({ other: e.target.value })} maxLength={200} aria-label="Descreva o tamanho do bolo" />
        )}
        {v.size === "outro" && <small className="hint">Descreva o tamanho (peso ou medidas). O valor será confirmado pelo WhatsApp.</small>}
      </fieldset>

      <fieldset className={fs("tiers")} id="topo-tiers">
        <legend>Quantos andares tem o bolo?</legend>
        <div className="pills">
          {Array.from({ length: t.tiers }, (_, i) => i + 1).map((n) => (
            <button key={n} type="button" className={v.tiers === n ? "on" : ""} onClick={() => set({ tiers: n })}>{n} {n > 1 ? "andares" : "andar"}</button>
          ))}
        </div>
      </fieldset>

      {t.sideAsk !== false && (
        <fieldset className={fs("side")} id="topo-side">
          <legend>Tem aplique na lateral do bolo?</legend>
          <div className="pills">
            <button type="button" className={v.side === false ? "on" : ""} onClick={() => set({ side: false })}>Não</button>
            <button type="button" className={v.side === true ? "on" : ""} onClick={() => set({ side: true })}>
              Sim<small>{t.sideExtra > 0 ? `+ ${brl(t.sideExtra)} por andar` : "com proteção de acetato"}</small>
            </button>
          </div>
          <small className="hint">Os apliques da lateral levam proteção de acetato atrás, para não estragar com a umidade do bolo.</small>
        </fieldset>
      )}

      {t.metals.length > 0 && (
        <fieldset className={fs("metal")} id="topo-metal">
          <legend>Papel especial</legend>
          <div className="pills">
            <button type="button" className={v.metal === "" ? "on" : ""} aria-pressed={v.metal === ""} onClick={() => set({ metal: "" })}>Não precisa</button>
            {t.metals.map((m) => (
              <button key={m} type="button" className={v.metal === m ? "on" : ""} aria-pressed={v.metal === m} onClick={() => set({ metal: m })}>
                {m}{t.metalExtra > 0 && <small>+ {brl(t.metalExtra)} por andar</small>}
              </button>
            ))}
          </div>
        </fieldset>
      )}

      {miss.size > 0 && <p className="topo-miss" role="alert">Escolha todas as opções do topo. Falta: {topoMissing(t, v).map(([, l]) => l).join(", ")}.</p>}

      {t.note && <p className="topo-note" role="note"><strong>Atenção:</strong> {t.note}</p>}
    </div>
  );
}
