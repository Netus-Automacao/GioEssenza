/* Versões leves das fotos: ao lado de cada original existe "leve/600/..." (cartões e miniaturas) e
   "leve/1200/..." (foto aberta), em WebP. A original nunca é alterada: segue valendo para enquadrar e baixar. */
const BASE = (process.env.NEXT_PUBLIC_R2_PUBLIC_URL || "").replace(/\/+$/, "");
export const LARGURAS = [600, 1200];
// fotos soltas na raiz (produtos, logotipo) e etiquetas; mockups, miniaturas e miolos já são gerados leves
const TEM_LEVE = /^(?:artes\/etiquetas\/(?:[\w-]+\/)*)?[\w-]+\.(?:jpe?g|png|webp)$/i;
export const caminhoLeve = (path, w) => (TEM_LEVE.test(path) ? `leve/${w}/${path.replace(/\.\w+$/, "")}.webp` : null);
export function leve(url, w = 600) {
  if (!BASE || typeof url !== "string" || !url.startsWith(BASE + "/")) return url;
  const p = caminhoLeve(url.slice(BASE.length + 1), w);
  return p ? `${BASE}/${p}` : url;
}
