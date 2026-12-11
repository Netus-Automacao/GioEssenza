"use client";
/* Abrir conversas do WhatsApp a partir do painel.
   No celular Android, dá para escolher o app: WhatsApp Business (ateliê) ou WhatsApp pessoal.
   A escolha fica guardada só neste aparelho (localStorage). No computador e no iPhone abre o wa.me normal. */
const KEY = "wa-app"; // "business" | "personal" | "" (perguntar)
const PKG = { business: "com.whatsapp.w4b", personal: "com.whatsapp" };
const digits = (p) => { let d = String(p || "").replace(/\D/g, ""); if (d.length === 10 || d.length === 11) d = "55" + d; return d.length >= 12 ? d : ""; };
// Android, inclusive com "Versão para computador" ligada no Chrome (aí o navegador se apresenta como Linux)
export const isAndroid = () => {
  if (typeof navigator === "undefined") return false;
  const ua = navigator.userAgent || "", pf = `${navigator.userAgentData?.platform || ""} ${navigator.platform || ""}`;
  return /Android/i.test(ua) || /Android/i.test(pf) || (/Linux (arm|aarch)/i.test(pf) && navigator.maxTouchPoints > 0);
};
export const getWaApp = () => { try { return localStorage.getItem(KEY) || ""; } catch { return ""; } };
export const setWaApp = (v) => { try { v ? localStorage.setItem(KEY, v) : localStorage.removeItem(KEY); } catch {} };
export function waWebUrl(phone, text) {
  const n = digits(phone);
  // api.whatsapp.com/send direto: pelo wa.me o WhatsApp do computador troca os emojis por "�"
  return `https://api.whatsapp.com/send?${n ? `phone=${n}` : ""}${text ? `${n ? "&" : ""}text=${encodeURIComponent(text)}` : ""}`;
}
// link que abre direto no app escolhido (Android)
export function waAppUrl(phone, text, app) {
  const n = digits(phone);
  const q = [n && `phone=${n}`, text && `text=${encodeURIComponent(text)}`].filter(Boolean).join("&");
  return `intent://send/?${q}#Intent;scheme=whatsapp;package=${PKG[app] || PKG.business};S.browser_fallback_url=${encodeURIComponent(waWebUrl(phone, text))};end`;
}
export function openWaApp(phone, text, app) { window.location.href = waAppUrl(phone, text, app); }
// abre a conversa: no Android pergunta o app (ou usa o guardado); nos outros, wa.me
export function sendWa(phone, text = "") {
  if (!isAndroid()) return window.open(waWebUrl(phone, text), "_blank", "noopener");
  const app = getWaApp();
  if (app) return openWaApp(phone, text, app);
  window.dispatchEvent(new CustomEvent("wa-choose", { detail: { phone, text } }));
}
