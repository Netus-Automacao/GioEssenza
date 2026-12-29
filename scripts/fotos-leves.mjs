// Cria no R2 as versões leves (leve/600 e leve/1200, WebP) das fotos que ainda não têm.
// Só acrescenta arquivos: nunca altera nem apaga as originais. Pode ser repetido.
import sharp from "sharp";
import { AwsClient } from "aws4fetch";
import { caminhoLeve, LARGURAS } from "../lib/fotos.js";

const need = (k) => { const v = (process.env[k] || "").trim(); if (!v) { console.error(`Falta configurar ${k}.`); process.exit(1); } return v; };
const END = (process.env.R2_ENDPOINT || `https://${need("R2_ACCOUNT_ID")}.r2.cloudflarestorage.com`) + "/" + need("R2_BUCKET");
const aws = new AwsClient({ accessKeyId: need("R2_ACCESS_KEY_ID"), secretAccessKey: need("R2_SECRET_ACCESS_KEY"), service: "s3", region: "auto", retries: 0 });
const mb = (n) => (n / 1048576).toFixed(1) + " MB";
const unxml = (s) => s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&amp;/g, "&");
async function req(url, init) {
  for (let i = 0; ; i++) {
    const r = await aws.fetch(url, init).catch((e) => ({ ok: false, status: e.message }));
    if (r.ok) return r;
    if (i >= 4 || r.status === 403 || r.status === 404) throw new Error(`R2 respondeu ${r.status}`);
    await new Promise((ok) => setTimeout(ok, 1000 * 2 ** i));
  }
}
async function list() {
  const map = new Map();
  for (let token = ""; ;) {
    const u = new URL(END); u.searchParams.set("list-type", "2");
    if (token) u.searchParams.set("continuation-token", token);
    const xml = await (await req(u.toString())).text();
    for (const [, c] of xml.matchAll(/<Contents>([\s\S]*?)<\/Contents>/g)) map.set(unxml(c.match(/<Key>([\s\S]*?)<\/Key>/)[1]), Number(c.match(/<Size>(\d+)<\/Size>/)[1]));
    if (!/<IsTruncated>true/.test(xml)) return map;
    token = unxml(xml.match(/<NextContinuationToken>([\s\S]*?)<\/NextContinuationToken>/)[1]);
  }
}
const at = (p) => `${END}/${p.split("/").map(encodeURIComponent).join("/")}`;

const all = await list();
const fotos = [...all.keys()].filter((k) => caminhoLeve(k, 600));
const todo = fotos.filter((k) => LARGURAS.some((w) => !all.has(caminhoLeve(k, w))));
console.log(`${fotos.length} fotos, ${mb(fotos.reduce((s, k) => s + all.get(k), 0))}. Sem versão leve: ${todo.length}.`);
const errors = []; let n = 0; const queue = [...todo];
await Promise.all(Array.from({ length: 4 }, async () => {
  for (let k; (k = queue.shift());) {
    try {
      const src = Buffer.from(await (await req(at(k))).arrayBuffer());
      for (const w of LARGURAS) {
        const body = await sharp(src).rotate().resize({ width: w, withoutEnlargement: true }).webp({ quality: w === 600 ? 78 : 82 }).toBuffer();
        await req(at(caminhoLeve(k, w)), { method: "PUT", body, headers: { "content-type": "image/webp", "cache-control": "public, max-age=31536000, immutable" } });
      }
    } catch (e) { errors.push(`${k}: ${e.message}`); }
    if (++n % 200 === 0) console.log(`${n}/${todo.length}`);
  }
}));
const fim = await list();
const faltam = fotos.filter((k) => LARGURAS.some((w) => !fim.has(caminhoLeve(k, w))));
errors.slice(0, 20).forEach((e) => console.error("Erro:", e));
for (const w of LARGURAS) console.log(`leve/${w}: ${mb(fotos.reduce((s, k) => s + (fim.get(caminhoLeve(k, w)) || 0), 0))}`);
console.log(`Total no R2: ${mb([...fim.values()].reduce((s, v) => s + v, 0))} em ${fim.size} arquivos.`);
console.log(faltam.length ? `INCOMPLETO: ${faltam.length} fotos sem versão leve (o site mostra a original nelas).` : `COMPLETO: ${fotos.length} fotos com versão leve.`);
process.exit(faltam.length ? 1 : 0);
