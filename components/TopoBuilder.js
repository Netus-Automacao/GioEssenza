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
        <legend>Conte como você quer o topo</legend>
        <textarea className="opt-input" rows={4} maxLength={800} value={v.desc} onChange={(e) => set({ desc: e.target.value })} />
        <small className="hint">Diga o tema, nome, idade e o que quer manter ou mudar em relação à foto de referência.</small>
      </fieldset>

      <fieldset className="pick">
        <legend>Formato do bolo</legend>
        <div className="pills">
          {t.shapes.map((f) => <button key={f} type="button" className={v.shape === f ? "on" : ""} onClick={() => set({ shape: f })}>{f}</button>)}
        </div>
      </fieldset>

      <fieldset className="pick">
        <legend>Tamanho do bolo</legend>
        <div className="pills">
          {t.sizes.map((z, i) => (
            <button key={i} type="button" className={v.size === i ? "on" : ""} onClick={() => set({ size: i })}>
              {z.label}<small>{[z.hint, brl(Number(z.price) || 0)].filter(Boolean).join(" · ")}</small>
            </button>
          ))}
          <button type="button" className={v.size === "outro" ? "on" : ""} onClick={() => set({ size: "outro" })}>Outro tamanho<small>vou descrever</small></button>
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
          <legend>Referência de papel especial <em>(opcional)</em></legend>
          <div className="pills">
            <button type="button" className={!v.metal ? "on" : ""} onClick={() => set({ metal: "" })}>Não precisa<small>só papel fotográfico</small></button>
            {t.metals.map((m) => (
              <button key={m} type="button" className={v.metal === m ? "on" : ""} onClick={() => set({ metal: m })}>
                {m}<small>{s ? `+ ${brl(Number(s.lami) || 0)}` : "lamicote"}</small>
              </button>
            ))}
          </div>
          <small className="hint">Todo topo é feito em {String(t.paper || "").toLowerCase()}. Marque o papel especial (lamicote) só se a referência tiver partes {t.metals.length > 1 ? `em ${t.metals.map((m) => m.toLowerCase()).join(", ").replace(/, ([^,]*)$/, " ou $1")}` : `em ${t.metals[0].toLowerCase()}`}.</small>
        </fieldset>
      )}

      {t.note && <p className="topo-note" role="note"><strong>Atenção:</strong> {t.note}</p>}
    </div>
  );
}
