import { createClient } from "@supabase/supabase-js";
import { caminhoLeve, LARGURAS } from "@/lib/fotos";

/* "Permanecer conectado": com a opção marcada a sessão fica no localStorage (continua após fechar
   o navegador); sem ela, fica no sessionStorage e termina quando o navegador é fechado. */
const REMEMBER = "ge-remember";
const safe = (fn, fb = null) => { try { return fn(); } catch { return fb; } };
export const getRemember = () => safe(() => localStorage.getItem(REMEMBER) === "1", false);
export const setRemember = (on) => safe(() => (on ? localStorage.setItem(REMEMBER, "1") : localStorage.removeItem(REMEMBER)));
const authStorage = {
  getItem: (k) => safe(() => (getRemember() ? localStorage : sessionStorage).getItem(k)),
  setItem: (k, v) => safe(() => {
    const [keep, drop] = getRemember() ? [localStorage, sessionStorage] : [sessionStorage, localStorage];
    keep.setItem(k, v); drop.removeItem(k);
  }),
  removeItem: (k) => safe(() => { localStorage.removeItem(k); sessionStorage.removeItem(k); }),
};

// link de "Esqueci minha senha" (o Supabase limpa o endereço logo depois de ler o token)
export const recoveryAtLoad = typeof window !== "undefined" && /type=recovery/.test(window.location.hash);

export const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
  typeof window === "undefined" ? undefined : { auth: { storage: authStorage, persistSession: true, autoRefreshToken: true, detectSessionInUrl: window.location.pathname.startsWith("/admin") } });

/* Arquivos públicos do site: vão para o Cloudflare R2 quando NEXT_PUBLIC_R2_PUBLIC_URL está definida;
   sem ela, continuam no Supabase. PDFs, referências e artes de clientes ficam sempre no Supabase. */
const R2_URL = (process.env.NEXT_PUBLIC_R2_PUBLIC_URL || "").replace(/\/+$/, "");
async function storageApi(body) {
  const { data: { session } } = await supabase.auth.getSession();
  const res = await fetch("/api/storage", { method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${session?.access_token || ""}` }, body: JSON.stringify(body) });
  const out = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(out.error || "Não foi possível acessar o armazenamento agora.");
  return out;
}
async function putPublic(path, file, type) {
  if (!R2_URL) {
    const { error } = await supabase.storage.from("images").upload(path, file, { cacheControl: "31536000", contentType: type || undefined });
    if (error) throw error;
    return supabase.storage.from("images").getPublicUrl(path).data.publicUrl;
  }
  const { url, headers } = await storageApi({ action: "upload", path, type, size: file.size });
  const res = await fetch(url, { method: "PUT", headers, body: file }).catch(() => null);
  if (!res?.ok) throw new Error("Não foi possível enviar o arquivo agora. Verifique a internet e tente de novo.");
  return `${R2_URL}/${path}`;
}

/* Versões leves da foto, feitas no próprio navegador. Se falhar, o site usa a original. */
async function putLight(path, file) {
  if (!R2_URL || !caminhoLeve(path, LARGURAS[0])) return;
  try {
    const bmp = await createImageBitmap(file);
    for (const w of LARGURAS) {
      const k = Math.min(1, w / bmp.width);
      const c = document.createElement("canvas");
      c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
      const ctx = c.getContext("2d"); ctx.imageSmoothingQuality = "high"; ctx.drawImage(bmp, 0, 0, c.width, c.height);
      let blob = await new Promise((r) => c.toBlob(r, "image/webp", 0.8));
      // Safari não grava WebP: fotos vão em JPEG; PNG (pode ter transparência) fica como o navegador devolveu
      if (blob?.type !== "image/webp" && file.type === "image/jpeg") blob = await new Promise((r) => c.toBlob(r, "image/jpeg", 0.82));
      if (blob) await putPublic(caminhoLeve(path, w), blob, blob.type);
    }
    bmp.close?.();
  } catch {}
}

// light = false para a foto original, guardada só para reenquadrar
export async function uploadImage(file, light = true) {
  if (!/^image\/(jpeg|png|webp)$/.test(file.type)) throw new Error("Use imagens JPG, PNG ou WebP.");
  if (file.size > 8 * 1024 * 1024) throw new Error("A imagem precisa ter até 8 MB.");
  const ext = file.name.split(".").pop().toLowerCase();
  const path = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
  const url = await putPublic(path, file, file.type);
  if (light) await putLight(path, file);
  return url;
}

export async function uploadFont(file) {
  const ext = file.name.split(".").pop().toLowerCase();
  const types = { woff2: "font/woff2", woff: "font/woff", ttf: "font/ttf", otf: "font/otf" };
  if (!types[ext]) throw new Error("Use um arquivo de fonte .woff2, .woff, .ttf ou .otf.");
  if (file.size > 5 * 1024 * 1024) throw new Error("O arquivo da fonte precisa ter até 5 MB.");
  const path = `fontes/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
  return putPublic(path, file, types[ext]);
}

export async function uploadVideo(file) {
  if (!/^video\/(mp4|quicktime|webm)$/.test(file.type)) throw new Error("Use vídeos MP4, MOV ou WebM.");
  if (file.size > 50 * 1024 * 1024) throw new Error("O vídeo precisa ter até 50 MB. Grave mais curto ou reduza a qualidade.");
  const ext = (file.name.split(".").pop() || "mp4").toLowerCase();
  const path = `videos/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
  return putPublic(path, file, file.type);
}

// Artes disponíveis: originais preservados (até 25 MB), mockups e miniaturas gerados no painel
const ART_TYPES = { jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp" };
export async function uploadArtFile(fileOrBlob, folder, ext) {
  if (fileOrBlob.size > 25 * 1024 * 1024) throw new Error("Cada arte precisa ter até 25 MB.");
  const e = ext || (fileOrBlob.name?.split(".").pop() || "jpg").toLowerCase();
  const path = `artes/${folder}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${e}`;
  return putPublic(path, fileOrBlob, fileOrBlob.type || ART_TYPES[e]);
}
export async function removeStored(urls) {
  const list = urls.filter(Boolean);
  const paths = list.map((u) => u.split("/object/public/images/")[1]).filter(Boolean);
  if (paths.length) await supabase.storage.from("images").remove(paths).catch(() => {});
  const r2 = R2_URL ? list.filter((u) => u.startsWith(R2_URL + "/")).map((u) => u.slice(R2_URL.length + 1).split("?")[0])
    .flatMap((p) => [p, ...LARGURAS.map((w) => caminhoLeve(p, w))]).filter(Boolean) : [];
  for (let i = 0; i < r2.length; i += 200) await storageApi({ action: "remove", paths: r2.slice(i, i + 200) }).catch(() => {});
}

/* Foto de referência enviada pelo cliente (topo de bolo). Reduz para até 1600 px em JPEG
   antes de enviar, para caber em qualquer celular e não pesar no armazenamento. */
export async function uploadReference(file, original = false) {
  if (!/^image\//.test(file.type)) throw new Error("Envie uma imagem (JPG, PNG ou WebP).");
  if (file.size > 25 * 1024 * 1024) throw new Error("A imagem precisa ter até 25 MB.");
  let blob = file;
  if (original) { // arte pronta para impressão: vai como está, sem reduzir
    if (file.size > 20 * 1024 * 1024) throw new Error("Essa arte passa de 20 MB. Salve em PNG ou JPG menor e tente de novo.");
  } else try {
    const bmp = await createImageBitmap(file);
    const k = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
    const c = document.createElement("canvas");
    c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
    c.getContext("2d").drawImage(bmp, 0, 0, c.width, c.height);
    blob = await new Promise((r) => c.toBlob(r, "image/jpeg", 0.85));
  } catch { /* formato que o navegador não lê (ex.: HEIC): envia o original */ }
  if (!blob || blob.size > 8 * 1024 * 1024) throw new Error("Não foi possível enviar essa imagem. Tente uma captura de tela ou outra foto.");
  const ext = blob.type === "image/jpeg" ? "jpg" : (file.name.split(".").pop() || "jpg").toLowerCase();
  const d = new Date();
  const path = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
  let res;
  try { res = await supabase.storage.from("referencias").upload(path, blob, { contentType: blob.type || "image/jpeg", cacheControl: "31536000" }); } catch { res = { error: true }; }
  if (res.error) throw new Error("Não foi possível enviar a imagem agora. Verifique a internet e tente de novo.");
  return supabase.storage.from("referencias").getPublicUrl(path).data.publicUrl;
}
