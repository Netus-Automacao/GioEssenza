"use client";
/* Página do produto → "Tamanho personalizado": o cliente informa medidas e quantidade e já vê o valor.
   Cálculo: quantas peças cabem na área de corte do Silhouette (Orçamentos → Custos e regras)
   → folhas necessárias × preço da folha. Se o produto tem faixas (1 folha R$14, 2 folhas R$11…), o preço
   por folha sai da faixa em que o total de folhas cai e vale para todas as folhas; sem faixas, usa o preço do papel. */
import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import { layout, num } from "@/lib/orc";

/* faixas: [{ from: 1, price: 14 }, { from: 2, price: 11 }, …] → preço por folha da maior faixa com from ≤ folhas */
export const tierPrice = (tiers, sheets) => {
  const t = (tiers || []).filter((x) => num(x.from) > 0 && num(x.price) > 0).sort((a, b) => num(a.from) - num(b.from));
  let r = null; for (const x of t) if (num(x.from) <= sheets) r = num(x.price);
  return r ?? (t.length ? num(t[0].price) : null);
};
export const minTierPrice = (tiers) => tierPrice(tiers, 1);

export const customQuote = (cfg, v, tiers) => {
  if (!cfg?.paper) return null;
  const round = v.shape === "red";
  const w = num(v.w) * 10, h = (round ? num(v.w) : num(v.h)) * 10, qty = Math.floor(num(v.qty));
  if (!(w > 0 && h > 0 && qty > 0)) return null;
  const L = layout(cfg.sheet, w, h, round);
  if (!L.per) return { fits: false };
  const sheets = Math.ceil(qty / L.per);
  const T = (cfg.tiers || []).length ? cfg.tiers : tiers || []; // tabela de Custos e regras; senão a do produto
  const each = T.length ? tierPrice(T, sheets) : num(cfg.paper.price);
  return { fits: true, qty, sheets, per: L.per, each, price: sheets * each };
};

/* configuração pública (área da folha e preço do papel), lida pela função orc_public() do banco */
export function useCustomCfg(paperId, on) {
  const [cfg, setCfg] = useState(null);
  useEffect(() => {
    if (!on) return;
    supabase.rpc("orc_public").then(({ data }) => {
      if (!data) return;
      const papers = data.papers || [];
      setCfg({ sheet: data.sheet, tiers: data.tiers || [], paper: papers.find((x) => x.id === paperId) || papers[0] || null });
    });
  }, [paperId, on]);
  return cfg;
}

export default function CustomSize({ v, set, round = true, part }) {
  // part: "shape" (só o modelo), "size" (só as medidas) ou vazio (os dois)
  return (
    <div className={`csize${part ? " csize-part" : ""}`}>
      {round && part !== "size" && (
        <div className="pills csize-shape">
          <button type="button" className={v.shape !== "red" ? "on" : ""} onClick={() => set({ shape: "ret" })}>Quadrado ou retangular</button>
          <button type="button" className={v.shape === "red" ? "on" : ""} onClick={() => set({ shape: "red" })}>Redondo</button>
        </div>
      )}
      {part !== "shape" && <div className="csize-grid">
        {v.shape === "red" ? (
          <label>Diâmetro (cm)<input className="opt-input" inputMode="decimal" value={v.w} onChange={(e) => set({ w: e.target.value })} /></label>
        ) : <>
          <label>Largura (cm)<input className="opt-input" inputMode="decimal" value={v.w} onChange={(e) => set({ w: e.target.value })} /></label>
          <label>Altura (cm)<input className="opt-input" inputMode="decimal" value={v.h} onChange={(e) => set({ h: e.target.value })} /></label>
        </>}
        <label>Quantidade<input className="opt-input" inputMode="numeric" value={v.qty} onChange={(e) => set({ qty: e.target.value })} /></label>
      </div>}
    </div>
  );
}
