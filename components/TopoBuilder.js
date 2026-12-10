"use client";
/* Página do produto → orçamento de topo de bolo: foto de referência, descrição do pedido,
   tamanho do bolo (botões por peso ou "outro tamanho"), formato, modelo do topo e papel.
   O valor estimado vem da tabela topo_config (lib/topo.js). */
import { useState } from "react";
import { brl } from "@/lib/data";
import { uploadReference } from "@/lib/supabase";

export default function TopoBuilder({ t, v, set }) {
  const [busy, setBusy] = useState(false);
  const [upErr, setUpErr] = useState("");
  const s = v.size === "outro" ? null : t.sizes[v.size];

  async function pick(e) {
    const f = e.target.files?.[0]; e.target.value = "";
    if (!f) return;
    setBusy(true); setUpErr("");
    try { set({ photo: await uploadReference(f) }); } catch (er) { setUpErr(er.message); }
    setBusy(false);
  }

  return (
    <div className="topo">
      <fieldset className="pick">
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

      <fieldset className="pick">
        <legend>Idade e nome no topo <em>(opcional)</em></legend>
        <div className="topo-extras">
          <div className={`topo-extra${v.ageOn ? " on" : ""}`}>
            <button type="button" className={v.ageOn ? "on" : ""} aria-pressed={v.ageOn} onClick={() => set({ ageOn: !v.ageOn })}>
              Idade{t.ageExtra > 0 && <small>+ {brl(t.ageExtra)}</small>}
            </button>
            {v.ageOn && <input className="opt-input" value={v.age} onChange={(e) => set({ age: e.target.value })} maxLength={40} placeholder="Ex.: 5 anos, 1 aninho, 6 meses" aria-label="Idade que vai no topo" autoFocus />}
          </div>
          <div className={`topo-extra${v.nameOn ? " on" : ""}`}>
            <button type="button" className={v.nameOn ? "on" : ""} aria-pressed={v.nameOn} onClick={() => set({ nameOn: !v.nameOn })}>
              Nome{t.nameExtra > 0 && <small>+ {brl(t.nameExtra)}</small>}
            </button>
            {v.nameOn && <input className="opt-input" value={v.name} onChange={(e) => set({ name: e.target.value })} maxLength={60} placeholder="Nome como vai no topo" aria-label="Nome que vai no topo" autoFocus />}
          </div>
        </div>
        <small className="hint">Marque o que vai escrito no topo. O valor é por topo, mesmo em bolo de mais de um andar.</small>
      </fieldset>

      <fieldset className="pick">
        <legend>Formato do bolo</legend>
        <div className="pills">
          {t.shapes.map((f) => <button key={f} type="button" className={v.shape === f ? "on" : ""} onClick={() => set({ shape: f })}>{f}</button>)}
        </div>
      </fieldset>

      <fieldset className="pick">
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

      <fieldset className="pick">
        <legend>Quantos andares tem o bolo?</legend>
        <div className="pills">
          {Array.from({ length: t.tiers }, (_, i) => i + 1).map((n) => (
            <button key={n} type="button" className={v.tiers === n ? "on" : ""} onClick={() => set({ tiers: n })}>{n} {n > 1 ? "andares" : "andar"}</button>
          ))}
        </div>
      </fieldset>

      <fieldset className="pick">
        <legend>Tem aplique na lateral do bolo?</legend>
        <div className="pills">
          <button type="button" className={!v.side ? "on" : ""} onClick={() => set({ side: false })}>Não</button>
          <button type="button" className={v.side ? "on" : ""} onClick={() => set({ side: true })}>
            Sim<small>{t.sideExtra > 0 ? `+ ${brl(t.sideExtra)} por andar` : "com proteção de acetato"}</small>
          </button>
        </div>
        <small className="hint">Os apliques da lateral levam proteção de acetato atrás, para não estragar com a umidade do bolo.</small>
      </fieldset>

      {t.metals.length > 0 && (
        <fieldset className="pick">
          <legend>Papel especial</legend>
          <div className="pills">
            <button type="button" className={!v.metal ? "on" : ""} aria-pressed={!v.metal} onClick={() => set({ metal: "" })}>Não precisa</button>
            {t.metals.map((m) => (
              <button key={m} type="button" className={v.metal === m ? "on" : ""} aria-pressed={v.metal === m} onClick={() => set({ metal: m })}>
                {m}{t.metalExtra > 0 && <small>+ {brl(t.metalExtra)} por andar</small>}
              </button>
            ))}
          </div>
        </fieldset>
      )}

      {t.note && <p className="topo-note" role="note"><strong>Atenção:</strong> {t.note}</p>}
    </div>
  );
}
