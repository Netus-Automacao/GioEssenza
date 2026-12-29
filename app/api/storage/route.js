// Envio e exclusão de imagens no Cloudflare R2. Só a administradora logada pode usar.
import { createClient } from "@supabase/supabase-js";
import { r2Ready, removeObjects, signPut } from "@/lib/r2";

export const dynamic = "force-dynamic";
const TYPES = /^(image\/(jpeg|png|webp)|video\/(mp4|quicktime|webm)|font\/(woff2?|ttf|otf))$/;
const PATH = /^(?:[\w-]+\/){0,6}[\w-]+\.[a-z0-9]{2,5}$/;
const MAX = 50 * 1024 * 1024;
const json = (body, status = 200) => Response.json(body, { status, headers: { "cache-control": "no-store" } });

async function isAdmin(req) {
  const auth = req.headers.get("authorization") || "";
  if (!auth.startsWith("Bearer ")) return false;
  const sb = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    { global: { headers: { Authorization: auth } }, auth: { persistSession: false } });
  const { data, error } = await sb.rpc("is_admin");
  return !error && data === true;
}

export async function POST(req) {
  if (!r2Ready()) return json({ error: "Armazenamento R2 não configurado no servidor." }, 503);
  if (!(await isAdmin(req))) return json({ error: "Entre novamente no painel para enviar arquivos." }, 401);
  const b = await req.json().catch(() => null);
  if (b?.action === "upload") {
    if (typeof b.path !== "string" || !PATH.test(b.path)) return json({ error: "Nome de arquivo inválido." }, 400);
    if (typeof b.type !== "string" || !TYPES.test(b.type)) return json({ error: "Tipo de arquivo não aceito." }, 400);
    if (!Number.isInteger(b.size) || b.size < 1 || b.size > MAX) return json({ error: "Arquivo vazio ou maior que 50 MB." }, 400);
    return json(await signPut(b.path, b.type, b.size));
  }
  if (b?.action === "remove") {
    if (!Array.isArray(b.paths) || !b.paths.length || b.paths.length > 300 || !b.paths.every((p) => typeof p === "string" && PATH.test(p))) return json({ error: "Lista inválida." }, 400);
    const failed = await removeObjects(b.paths);
    return json({ failed }, failed.length ? 502 : 200);
  }
  return json({ error: "Ação inválida." }, 400);
}
