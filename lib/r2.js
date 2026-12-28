// Cloudflare R2 (somente servidor): assina envios e apaga arquivos. As chaves nunca vão para o navegador.
import { AwsClient, AwsV4Signer } from "aws4fetch";

const cfg = () => ({
  account: process.env.R2_ACCOUNT_ID, bucket: process.env.R2_BUCKET,
  accessKeyId: process.env.R2_ACCESS_KEY_ID, secretAccessKey: process.env.R2_SECRET_ACCESS_KEY,
});
export const r2Ready = () => Object.values(cfg()).every(Boolean);
// R2_ENDPOINT é opcional (buckets com jurisdição, ex.: UE, usam outro endereço)
const objectUrl = (c, path) => `${process.env.R2_ENDPOINT || `https://${c.account}.r2.cloudflarestorage.com`}/${c.bucket}/${path}`;

// Endereço temporário (5 min) que aceita só este arquivo, com este tipo e este tamanho
export async function signPut(path, type, size) {
  const c = cfg();
  const url = new URL(objectUrl(c, path));
  url.searchParams.set("X-Amz-Expires", "300");
  const headers = { "content-type": type, "cache-control": "public, max-age=31536000, immutable" };
  const signed = await new AwsV4Signer({
    method: "PUT", url: url.toString(), headers: { ...headers, "content-length": String(size) },
    accessKeyId: c.accessKeyId, secretAccessKey: c.secretAccessKey,
    service: "s3", region: "auto", signQuery: true, allHeaders: true,
  }).sign();
  return { url: signed.url.toString(), headers };
}

export async function removeObjects(paths) {
  const c = cfg();
  const aws = new AwsClient({ accessKeyId: c.accessKeyId, secretAccessKey: c.secretAccessKey, service: "s3", region: "auto", retries: 2 });
  const failed = [];
  for (let i = 0; i < paths.length; i += 10) {
    await Promise.all(paths.slice(i, i + 10).map(async (p) => {
      const r = await aws.fetch(objectUrl(c, p), { method: "DELETE" }).catch(() => null);
      if (!r?.ok) failed.push(p);
    }));
  }
  return failed;
}
