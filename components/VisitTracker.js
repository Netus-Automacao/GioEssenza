"use client";
import { useEffect } from "react";
import { supabase } from "@/lib/supabase";

// Conta o acesso uma vez por dia por aparelho. Não conta:
//  · o painel (/admin);
//  · aparelhos em que a administradora já entrou no painel (marcados como "da loja");
//  · quem está logado no painel neste momento.
const OWNER = "site-owner-device";
const DAY = "site-visit-day";
const today = () => new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });

export function markOwnerDevice(session) {
  try { localStorage.setItem(OWNER, "1"); } catch {}
  try {
    if (sessionStorage.getItem("site-owner-marked")) return;
    sessionStorage.setItem("site-owner-marked", "1");
  } catch {}
  if (!session?.access_token) return;
  fetch("/api/visit", { method: "POST", keepalive: true, headers: { "content-type": "application/json", authorization: `Bearer ${session.access_token}` }, body: JSON.stringify({ owner: true }) }).catch(() => {});
}

export default function VisitTracker() {
  useEffect(() => {
    const path = window.location.pathname;
    if (path.startsWith("/admin")) return;
    try {
      if (localStorage.getItem(OWNER) === "1" || localStorage.getItem(DAY) === today()) return;
    } catch {}
    if (navigator.webdriver) return;
    const t = setTimeout(async () => {
      try { const { data } = await supabase.auth.getSession(); if (data.session) return; } catch {}
      try { localStorage.setItem(DAY, today()); } catch {}
      fetch("/api/visit", { method: "POST", keepalive: true, headers: { "content-type": "application/json" }, body: JSON.stringify({ path }) }).catch(() => {});
    }, 1500);
    return () => clearTimeout(t);
  }, []);
  return null;
}
