// Copia o bucket público "images" do Supabase para o Cloudflare R2, mantendo os mesmos caminhos.
// Não altera nem apaga nada no Supabase. Pode ser repetido: o que já foi copiado é pulado.
//   node scripts/migrar-r2.mjs contar   -> só lista e soma, sem baixar
//   node scripts/migrar-r2.mjs copiar   -> copia o que falta e confere no fim
import { createHash } from "node:crypto";
import { AwsClient } from "aws4fetch";

const need = (k) => { const v = (process.env[k] || "").trim(); if (!v) { console.error(`Falta configurar ${k}.`); process.exit(1); } return v; };
const mode = process.argv[2] || "contar";
if (!["contar", "copiar"].includes(mode)) { console.error("Use: contar ou copiar."); process.exit(1); }
const SB = need("SUPABASE_URL").replace(/\/+$/, ""), KEY = need("SUPABASE_ANON_KEY");
const BUCKET = need("R2_BUCKET");
const END = (process.env.R2_ENDPOINT || `https://${need("R2_ACCOUNT_ID")}.r2.cloudflarestorage.com`) + "/" + BUCKET;
const aws = new AwsClient({ accessKeyId: need("R2_ACCESS_KEY_ID"), secretAccessKey: need("R2_SECRET_ACCESS_KEY"), service: "s3", region: "auto", retries: 0 });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const mb = (n) => (n / 1048576).toFixed(1) + " MB";

async function retry(fn, label) {
  for (let i = 0; ; i++) {
    try { return await fn(); } catch (e) {
      if (e.fatal || i >= 4) throw new Error(`${label}: ${e.message}`);
      await wait(1000 * 2 ** i);
    }
  }
}
const httpError = (r, where) => Object.assign(
  new Error(r.status === 402 ? `${where} respondeu 402: a organização do Supabase está restrita por excesso de uso e bloqueou os downloads.` : `${where} respondeu ${r.status}`),
  { fatal: r.status >= 400 && r.status < 500 && r.status !== 429 && r.status !== 408 });

async function listSupabase(prefix = "") {
  const out = [];
  for (let offset = 0; ; offset += 1000) {
    const page = await retry(async () => {
      const r = await fetch(`${SB}/storage/v1/object/list/images`, { method: "POST", headers: { apikey: KEY, authorization: `Bearer ${KEY}`, "content-type": "application/json" }, body: JSON.stringify({ prefix, limit: 1000, offset, sortBy: { column: "name", order: "asc" } }) });
      if (!r.ok) throw httpError(r, "Supabase (lista)");
      return r.json();
    }, `Listando ${prefix || "raiz"}`);
    for (const x of page) {
      const name = prefix ? `${prefix}/${x.name}` : x.name;
      if (x.id) out.push({ name, size: Number(x.metadata?.size), type: x.metadata?.mimetype || "application/octet-stream" });
      else out.push(...(await listSupabase(name)));
    }
    if (page.length < 1000) return out;
  }
}
const unxml = (s) => s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&amp;/g, "&");
async function listR2() {
  const map = new Map();
  for (let token = ""; ;) {
    const u = new URL(END); u.searchParams.set("list-type", "2");
    if (token) u.searchParams.set("continuation-token", token);
    const xml = await retry(async () => { const r = await aws.fetch(u.toString()); if (!r.ok) throw httpError(r, "R2 (lista)"); return r.text(); }, "Listando o R2");
    for (const [, c] of xml.matchAll(/<Contents>([\s\S]*?)<\/Contents>/g)) map.set(unxml(c.match(/<Key>([\s\S]*?)<\/Key>/)[1]), Number(c.match(/<Size>(\d+)<\/Size>/)[1]));
    if (!/<IsTruncated>true/.test(xml)) return map;
    token = unxml(xml.match(/<NextContinuationToken>([\s\S]*?)<\/NextContinuationToken>/)[1]);
  }
}
async function copy(f) {
  const path = f.name.split("/").map(encodeURIComponent).join("/");
  const body = await retry(async () => {
    const r = await fetch(`${SB}/storage/v1/object/public/images/${path}`);
    if (!r.ok) throw httpError(r, "Supabase");
    const b = Buffer.from(await r.arrayBuffer());
    if (b.length !== f.size) throw new Error(`tamanho diferente (${b.length} em vez de ${f.size})`);
    return b;
  }, f.name);
  // Content-MD5: o R2 recusa o arquivo se algum byte chegar diferente
  await retry(async () => {
    const r = await aws.fetch(`${END}/${path}`, { method: "PUT", body, headers: { "content-type": f.type, "cache-control": "public, max-age=31536000, immutable", "content-md5": createHash("md5").update(body).digest("base64") } });
    if (!r.ok) throw httpError(r, "R2");
  }, f.name);
}

const files = await listSupabase();
const done = await listR2();
const todo = files.filter((f) => done.get(f.name) !== f.size);
const sum = (l) => l.reduce((s, f) => s + (f.size || 0), 0);
console.log(`Supabase: ${files.length} arquivos, ${mb(sum(files))}. Faltam no R2: ${todo.length}, ${mb(sum(todo))}.`);
if (!files.length) { console.error("Nenhum arquivo encontrado no Supabase: confira SUPABASE_URL e SUPABASE_ANON_KEY."); process.exit(1); }
if (mode === "contar") process.exit(0);

const errors = []; let n = 0, stop = false; const queue = [...todo];
await Promise.all(Array.from({ length: 6 }, async () => {
  for (let f; !stop && (f = queue.shift());) {
    try { await copy(f); } catch (e) { errors.push(e.message); if (/402|respondeu 40[13]/.test(e.message)) stop = true; }
    if (++n % 250 === 0) console.log(`${n}/${todo.length}`);
  }
}));
const after = await listR2();
const missing = files.filter((f) => after.get(f.name) !== f.size);
errors.slice(0, 20).forEach((e) => console.error("Erro:", e));
console.log(missing.length ? `INCOMPLETO: faltam ${missing.length} de ${files.length}. Rode de novo para continuar.` : `COMPLETO: ${files.length} arquivos conferidos no R2.`);
process.exit(missing.length ? 1 : 0);
