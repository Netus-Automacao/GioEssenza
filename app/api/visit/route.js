// Contador de acessos. O IP do visitante não é guardado: vira um código (hash)
// para saber se é a mesma pessoa em dias diferentes, sem identificar quem é.
import { createHash } from "crypto";
import { createClient } from "@supabase/supabase-js";

export const dynamic = "force-dynamic";
const URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const BOT = /bot|crawl|spider|slurp|preview|facebookexternalhit|whatsapp|telegram|headless|lighthouse|vercel|monitor|curl|wget|python|axios/i;

function visitorOf(req) {
  const ip = (req.headers.get("x-forwarded-for") || req.headers.get("x-real-ip") || "").split(",")[0].trim();
  if (!ip) return null;
  return createHash("sha256").update(`contador-acessos:${URL}:${ip}`).digest("hex").slice(0, 32);
}

export async function POST(req) {
  try {
    if (!URL || !KEY) return new Response(null, { status: 204 });
    const ua = req.headers.get("user-agent") || "";
    const visitor = visitorOf(req);
    if (!visitor || !ua || BOT.test(ua)) return new Response(null, { status: 204 });
    const body = await req.json().catch(() => ({}));
    const auth = req.headers.get("authorization") || "";
    if (body.owner && auth.startsWith("Bearer ")) {
      // painel aberto: este IP é da administradora e não entra na contagem
      const sb = createClient(URL, KEY, { global: { headers: { Authorization: auth } }, auth: { persistSession: false } });
      await sb.rpc("mark_owner_visitor", { p_visitor: visitor });
    } else {
      const sb = createClient(URL, KEY, { auth: { persistSession: false } });
      await sb.rpc("log_visit", { p_visitor: visitor, p_path: String(body.path || "").slice(0, 200) });
    }
  } catch {}
  return new Response(null, { status: 204, headers: { "cache-control": "no-store" } });
}
