"use client";
/* Página do produto → "Tamanho personalizado": o cliente informa medidas e quantidade e já vê o valor.
   Cálculo: quantas peças cabem na área de corte do Silhouette (Orçamentos → Custos e regras)
   → folhas necessárias × preço da folha do papel ligado ao produto. O cliente vê só o valor. */
import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import { layout, num } from "@/lib/orc";

export const customQuote = (cfg, v) => {
  if (!cfg?.paper) return null;
  const round = v.shape === "red";
  const w = num(v.w) * 10, h = (round ? num(v.w) : num(v.h)) * 10, qty = Math.floor(num(v.qty));
  if (!(w > 0 && h > 0 && qty > 0)) return null;
  const L = layout(cfg.sheet, w, h, round);
  if (!L.per) return { fits: false };
  const sheets = Math.ceil(qty / L.per);
  return { fits: true, qty, sheets, per: L.per, price: sheets * num(cfg.paper.price) };
};

/* configuração pública (área da folha e preço do papel), lida pela função orc_public() do banco */
export function useCustomCfg(paperId, on) {
  const [cfg, setCfg] = useState(null);
  useEffect(() => {
    if (!on) return;
    supabase.rpc("orc_public").then(({ data }) => {
      if (!data) return;
      const papers = data.papers || [];
      setCfg({ sheet: data.sheet, paper: papers.find((x) => x.id === paperId) || papers[0] || null });
    });
  }, [paperId, on]);
  return cfg;
}

export default function CustomSize({ v, set, round = true }) {
  return (
    <div className="csize">
      {round && (
        <div className="pills csize-shape">
          <button type="button" className={v.shape !== "red" ? "on" : ""} onClick={() => set({ shape: "ret" })}>Quadrado ou retangular</button>
          <button type="button" className={v.shape === "red" ? "on" : ""} onClick={() => set({ shape: "red" })}>Redondo</button>
        </div>
      )}
      <div className="csize-grid">
        {v.shape === "red" ? (
          <label>Diâmetro (cm)<input className="opt-input" inputMode="decimal" value={v.w} onChange={(e) => set({ w: e.target.value })} /></label>
        ) : <>
          <label>Largura (cm)<input className="opt-input" inputMode="decimal" value={v.w} onChange={(e) => set({ w: e.target.value })} /></label>
          <label>Altura (cm)<input className="opt-input" inputMode="decimal" value={v.h} onChange={(e) => set({ h: e.target.value })} /></label>
        </>}
        <label>Quantidade<input className="opt-input" inputMode="numeric" value={v.qty} onChange={(e) => set({ qty: e.target.value })} /></label>
      </div>
    </div>
  );
}
