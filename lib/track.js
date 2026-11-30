"use client";
// Registro anônimo de buscas e visualizações do catálogo (sem nome, IP ou identificação).
// Cada termo/produto é contado uma vez por visita; a administradora logada não é contada.
import { supabase } from "./supabase";

function once(key) {
  try {
    const k = "gio-essenza-track";
    const seen = JSON.parse(sessionStorage.getItem(k) || "[]");
    if (seen.includes(key)) return false;
    seen.push(key); sessionStorage.setItem(k, JSON.stringify(seen.slice(-300)));
    return true;
  } catch { return true; }
}
async function isAdmin() {
  try { const { data } = await supabase.auth.getSession(); return !!data.session; } catch { return false; }
}

export async function logSearch(term, results) {
  const t = String(term || "").trim().replace(/\s+/g, " ").slice(0, 80);
  if (t.length < 2 || !once("s:" + t.toLowerCase()) || (await isAdmin())) return;
  supabase.from("search_logs").insert({ term: t, results: Math.max(0, Math.min(10000, results | 0)) }).then(() => {}, () => {});
}

export async function logView(productId) {
  if (!productId || !once("v:" + productId) || (await isAdmin())) return;
  supabase.from("product_views").insert({ product_id: productId }).then(() => {}, () => {});
}
