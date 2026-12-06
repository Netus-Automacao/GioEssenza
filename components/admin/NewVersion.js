"use client";
/* Avisa quando o site foi atualizado e o painel aberto ainda está na versão antiga
   (a prévia dos produtos e as telas só mostram as novidades depois de recarregar). */
import { useEffect, useState } from "react";

export default function NewVersion() {
  const [stale, setStale] = useState(false);
  useEffect(() => {
    const mine = process.env.BUILD_ID;
    const check = () => fetch("/api/version", { cache: "no-store" }).then((r) => r.json())
      .then((d) => { if (d.id && mine && d.id !== mine) setStale(true); }).catch(() => {});
    check();
    const t = setInterval(check, 3 * 60 * 1000);
    const onVis = () => document.visibilityState === "visible" && check();
    document.addEventListener("visibilitychange", onVis);
    return () => { clearInterval(t); document.removeEventListener("visibilitychange", onVis); };
  }, []);
  if (!stale) return null;
  return (
    <div className="ad-newver" role="status">
      <span><strong>O site foi atualizado.</strong> Recarregue o painel para ver as telas e a prévia na versão nova. Salve antes o que estiver editando.</span>
      <button className="ad-btn sm" onClick={() => window.location.reload()}>Recarregar agora</button>
    </div>
  );
}
