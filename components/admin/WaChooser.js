"use client";
import { useEffect, useState } from "react";
import { openWaApp, setWaApp } from "@/lib/wa";

/* Janela "Enviar por qual WhatsApp?" (só no celular Android, quando não há escolha guardada) */
export default function WaChooser() {
  const [req, setReq] = useState(null);
  const [remember, setRemember] = useState(true);
  useEffect(() => {
    const f = (e) => setReq(e.detail);
    window.addEventListener("wa-choose", f); return () => window.removeEventListener("wa-choose", f);
  }, []);
  if (!req) return null;
  const pick = (app) => { if (remember) setWaApp(app); const r = req; setReq(null); openWaApp(r.phone, r.text, app); };
  return (
    <div className="wa-ch-bg" onClick={() => setReq(null)}>
      <div className="wa-ch" role="dialog" aria-label="Escolher o WhatsApp" onClick={(e) => e.stopPropagation()}>
        <h2>Enviar por qual WhatsApp?</h2>
        <button className="ad-btn" onClick={() => pick("business")}>WhatsApp Business (ateliê)</button>
        <button className="ad-btn ghost" onClick={() => pick("personal")}>WhatsApp pessoal</button>
        <label className="ad-check"><input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} /> Usar sempre neste celular</label>
        <p className="ad-muted">Dá para mudar depois em Identidade da loja → WhatsApp.</p>
        <button className="ad-link" onClick={() => setReq(null)}>Cancelar</button>
      </div>
    </div>
  );
}
