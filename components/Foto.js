"use client";
import { leve } from "@/lib/fotos";

/* <img> que usa a versão leve da foto (largura 600 ou 1200) e, se ela ainda não existir, mostra a original. */
export default function Foto({ src, w = 600, ...rest }) {
  const light = leve(src, w);
  const fallback = (img) => { if (light !== src && img.getAttribute("src") === light) img.src = src; };
  return <img key={light} src={light} {...rest}
    ref={(img) => { if (img && img.complete && img.naturalWidth === 0) fallback(img); }}
    onError={(e) => fallback(e.currentTarget)} />;
}
