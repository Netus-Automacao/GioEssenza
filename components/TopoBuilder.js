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
        <textarea className="opt-input" rows={4} maxLength={800} value={v.desc} onChange={(e) => set({ desc: e.target.value })}
          placeholder="Ex.: Tema Baby Looney Tunes, nome Heitor e “1 ano”. Quero todos os personagens da foto, mas sem o Taz. Cores azul e amarelo." />
        <small className="hint">Diga o tema, nome, idade e o que quer manter ou mudar em relação à foto.</small>
      </fieldset>

      <fieldset className="pick">
        <legend>Tamanho do bolo</legend>
        <div className="pills">
          {t.sizes.map((z, i) => (
            <button key={i} type="button" className={v.size === i ? "on" : ""} onClick={() => set({ size: i })}>
              {z.label}{z.hint && <small>{z.hint}</small>}
            </button>
          ))}
          <button type="button" className={v.size === "outro" ? "on" : ""} onClick={() => set({ size: "outro" })}>Outro tamanho<small>vou descrever</small></button>
        </div>
        {v.size === "outro" && (
          <input className="opt-input" value={v.other} onChange={(e) => set({ other: e.target.value })} maxLength={200}
            placeholder="Ex.: bolo de 2 andares, 20 cm embaixo e 15 cm em cima, 12 cm de altura" />
        )}
      </fieldset>

      <fieldset className="pick">
        <legend>Formato do bolo</legend>
        <div className="pills">
          {t.shapes.map((f) => <button key={f} type="button" className={v.shape === f ? "on" : ""} onClick={() => set({ shape: f })}>{f}</button>)}
        </div>
      </fieldset>

      <fieldset className="pick">
        <legend>Modelo do topo</legend>
        <div className="pills topo-levels">
          {t.levels.map((l, i) => (
            <button key={i} type="button" className={v.level === i ? "on" : ""} onClick={() => set({ level: i })}>
              <span className="topo-lv">{l.name}{s && <b>{brl(Number(s.prices?.[i]) || 0)}</b>}</span>
              {l.desc && <small>{l.desc}</small>}
            </button>
          ))}
        </div>
        <small className="hint">Na dúvida, escolha o mais parecido com a foto. A gente confere antes de confirmar.</small>
      </fieldset>

      {t.metals.length > 0 && (
        <fieldset className="pick">
          <legend>Referência de papel especial <em>(opcional)</em></legend>
          <div className="pills">
            <button type="button" className={!v.metal ? "on" : ""} onClick={() => set({ metal: "" })}>Não precisa<small>só papel fotográfico</small></button>
            {t.metals.map((m) => (
              <button key={m} type="button" className={v.metal === m ? "on" : ""} onClick={() => set({ metal: m })}>
                {m}<small>{s ? `lamicote · + ${brl(Number(s.lami) || 0)}` : "lamicote"}</small>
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
