/* Estúdio de fotos: tudo roda no aparelho. Só luz e cor são ajustadas; o produto nunca é redesenhado. */

/* ---------- cor (sRGB <-> Lab) ---------- */
const LIN = new Float32Array(256);
for (let i = 0; i < 256; i++) { const c = i / 255; LIN[i] = c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }
const N = 4096, FW = new Float32Array(N + 2), GAM = new Uint8ClampedArray(N + 2);
for (let i = 0; i < N + 2; i++) {
  const t = i / N;
  FW[i] = t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116;
  GAM[i] = 255 * (t <= 0.0031308 ? 12.92 * t : 1.055 * t ** (1 / 2.4) - 0.055);
}
const f = (t) => { const x = Math.min(1, t) * N, i = x | 0; return FW[i] + (FW[i + 1] - FW[i]) * (x - i); };
const inv = (t) => (t > 0.2068966 ? t * t * t : (t - 16 / 116) / 7.787);
const g8 = (v) => GAM[v <= 0 ? 0 : v >= 1 ? N : (v * N + 0.5) | 0];
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

function toLab(d) {
  const n = d.length / 4, L = new Float32Array(n), A = new Float32Array(n), B = new Float32Array(n);
  for (let i = 0, j = 0; i < n; i++, j += 4) {
    const r = LIN[d[j]], g = LIN[d[j + 1]], b = LIN[d[j + 2]];
    const x = f((0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047), y = f(0.2126 * r + 0.7152 * g + 0.0722 * b), z = f((0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883);
    L[i] = 116 * y - 16; A[i] = 500 * (x - y); B[i] = 200 * (y - z);
  }
  return { L, A, B, n };
}

/* média em caixa, separável; duas passadas ficam parecidas com um desfoque gaussiano */
export function blur(src, w, h, r, passes = 2) {
  let a = src;
  for (let p = 0; p < passes; p++) {
    const t = new Float32Array(a.length), o = new Float32Array(a.length), k = 2 * r + 1;
    for (let y = 0; y < h; y++) {
      const y0 = y * w; let s = 0;
      for (let x = -r; x <= r; x++) s += a[y0 + clamp(x, 0, w - 1)];
      for (let x = 0; x < w; x++) { t[y0 + x] = s / k; s += a[y0 + Math.min(w - 1, x + r + 1)] - a[y0 + Math.max(0, x - r)]; }
    }
    for (let x = 0; x < w; x++) {
      let s = 0;
      for (let y = -r; y <= r; y++) s += t[clamp(y, 0, h - 1) * w + x];
      for (let y = 0; y < h; y++) { o[y * w + x] = s / k; s += t[Math.min(h - 1, y + r + 1) * w + x] - t[Math.max(0, y - r) * w + x]; }
    }
    a = o;
  }
  return a;
}

/* ---------- luz e cor padrão ---------- */
const ALVO = { claro: 94.5, meio: 0.745, b: 6, a: 0.2 };

/* Mede a foto (versão pequena) e calcula a correção para que todas cheguem ao mesmo ponto. */
export function medir(img) {
  const { L, A, B, n } = toLab(img.data);
  const s = Float32Array.from(L).sort();
  const p = (q) => s[Math.floor(q * (n - 1))];
  const ganho = clamp(ALVO.claro / Math.max(p(0.96), 1), 0.9, 1.9);
  const meio = clamp((p(0.5) * ganho) / 100, 0.05, 0.98);
  const gama = clamp(Math.log(ALVO.meio) / Math.log(meio), 0.55, 1.2);
  // cor da lâmpada: tons claros e quase neutros, puxados para o amarelo ou para o azul
  const lim = Math.max(35, p(0.6)), la = [], lb = [];
  for (let i = 0; i < n; i++) {
    if (L[i] < lim) continue;
    const c = Math.hypot(A[i], B[i]), h = (Math.atan2(B[i], A[i]) * 180) / Math.PI;
    if ((c < 34 && h > 50 && h < 130) || (c < 16 && (h < -60 || h > 150)) || c < 4) { la.push(A[i]); lb.push(B[i]); }
  }
  let da = 0, db = 0;
  if (la.length > n * 0.02) {
    const med = (v) => v.sort((x, y) => x - y)[v.length >> 1];
    da = clamp(med(la) - ALVO.a, -8, 8); db = clamp(med(lb) - ALVO.b, -14, 24);
  }
  return { ganho, gama, da, db };
}

/* Aplica a correção. aj: { luz, calor, contraste, nitidez } de -1 a 1 (nitidez de 0 a 1).
   produto (opcional): máscara 0..1; onde há produto a saturação não é reduzida. */
export function aplicar(img, m, aj = {}, produto = null) {
  const { width: w, height: h, data: d } = img;
  const lab = toLab(d); let { L, A, B } = lab;
  const ruido = clamp((m.ganho - 1.2) / 0.5, 0, 1); // foto escura: menos granulado
  const px = Math.max(1, Math.round(w / 1100));
  if (ruido > 0.05) {
    const a2 = blur(A, w, h, 2 * px, 1), b2 = blur(B, w, h, 2 * px, 1), l2 = blur(L, w, h, px, 1);
    for (let i = 0; i < lab.n; i++) {
      A[i] += (a2[i] - A[i]) * ruido * 0.8; B[i] += (b2[i] - B[i]) * ruido * 0.8;
      const dl = l2[i] - L[i]; L[i] += dl * ruido * 0.6 * Math.exp(-(dl * dl) / 18);
    }
  }
  const nit = 0.12 + 0.7 * (aj.nitidez ?? 0.25), base = blur(L, w, h, px, 2);
  const luz = (aj.luz || 0) * 0.35, cal = (aj.calor || 0) * 9, con = (aj.contraste || 0) * 0.35, gama = m.gama * (1 - luz);
  for (let i = 0, j = 0; i < lab.n; i++, j += 4) {
    const dl = L[i] - base[i];
    let l = L[i] + (Math.abs(dl) > 0.6 ? clamp(dl, -9, 9) * nit : 0);
    l = clamp((l * m.ganho) / 100, 0, 1.25);
    if (l > 0.9) l = 0.9 + 0.1 * (1 - Math.exp(-(l - 0.9) / 0.1)); // preserva os brancos
    l = l ** gama;
    if (con) l = clamp(l + con * (l - 0.6) * (1 - Math.abs(2 * l - 1)) * 1.4, 0, 1);
    const c = Math.hypot(A[i], B[i]);
    const claro = smooth(45, 85, l * 100) * (1 - smooth(30, 52, c)); // toalha e papel recebem a correção inteira; madeira, só parte
    const k = 0.3 + 0.62 * claro;
    let a = A[i] - m.da * k, b = B[i] - m.db * k + cal;
    const hue = (Math.atan2(b, a) * 180) / Math.PI;
    let sat = 0.26 * smooth(30, 52, c) * smooth(40, 58, hue) * (1 - smooth(128, 145, hue));
    if (produto) sat *= 1 - produto[i];
    a *= 1 - sat * 0.6; b *= 1 - sat;
    const fy = (l * 100 + 16) / 116, x = inv(fy + a / 500) * 0.95047, y = inv(fy), z = inv(fy - b / 200) * 1.08883;
    d[j] = g8(3.2406 * x - 1.5372 * y - 0.4986 * z);
    d[j + 1] = g8(-0.9689 * x + 1.8758 * y + 0.0415 * z);
    d[j + 2] = g8(0.0557 * x - 0.204 * y + 1.057 * z);
  }
  return img;
}

/* ---------- recorte ---------- */
const ORT = "/estudio/ort/"; // onnxruntime-web 1.20.1 (MIT), servido pelo próprio site
let sessao = null;
async function baixar(url, onProgress) {
  const res = await fetch(url);
  if (!res.ok) throw new Error("Não foi possível baixar o recortador. Verifique a internet e tente de novo.");
  const total = Number(res.headers.get("content-length")) || 44173029;
  if (!res.body) return new Uint8Array(await res.arrayBuffer());
  const rd = res.body.getReader(), parts = []; let got = 0;
  for (;;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); got += value.length; onProgress?.(Math.min(99, Math.round((got / total) * 100))); }
  const out = new Uint8Array(got); let o = 0; for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
}
export function prepararRecorte(onProgress) {
  if (!sessao) sessao = (async () => {
    if (!window.ort) await new Promise((ok, no) => {
      const s = document.createElement("script"); s.src = `${ORT}ort.wasm.min.js`; s.onload = ok;
      s.onerror = () => { s.remove(); no(new Error("Não foi possível carregar o recortador. Verifique a internet.")); }; document.head.append(s);
    });
    window.ort.env.wasm.wasmPaths = `${window.location.origin}${ORT}`; window.ort.env.wasm.numThreads = 1;
    let bytes; const url = "/estudio/recorte.onnx";
    try { const c = await caches.open("ge-estudio-1"); let r = await c.match(url); if (!r) { const b = await baixar(url, onProgress); await c.put(url, new Response(b)); bytes = b; } else bytes = new Uint8Array(await r.arrayBuffer()); }
    catch (e) { if (/recortador/.test(e?.message || "")) throw e; bytes = await baixar(url, onProgress); }
    return window.ort.InferenceSession.create(bytes, { executionProviders: ["wasm"] });
  })().catch((e) => { sessao = null; throw e; });
  return sessao;
}
export const REDE = 320;
/* entrada: foto já reduzida para 320x320. saída: máscara crua 0..1 em 320x320 */
export async function prever(img320, onProgress) {
  const s = await prepararRecorte(onProgress), n = REDE * REDE, x = new Float32Array(3 * n), d = img320.data;
  const me = [0.485, 0.456, 0.406], sd = [0.229, 0.224, 0.225];
  for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) x[c * n + i] = (d[i * 4 + c] / 255 - me[c]) / sd[c];
  const out = await s.run({ [s.inputNames[0]]: new window.ort.Tensor("float32", x, [1, 3, REDE, REDE]) });
  return Float32Array.from(out[s.outputNames[0]].data);
}
/* O produto é um objeto cheio: fecha buracos no meio da capa e tira manchas soltas. */
export function limparMascara(m, w, h) {
  const n = w * h, bin = new Uint8Array(n), lab = new Int32Array(n), pilha = new Int32Array(n);
  for (let i = 0; i < n; i++) bin[i] = m[i] > 0.35 ? 1 : 0;
  const viz = (i, fn) => { const x = i % w; if (x) fn(i - 1); if (x < w - 1) fn(i + 1); if (i >= w) fn(i - w); if (i < n - w) fn(i + w); };
  const area = [0];
  for (let i = 0, id = 0; i < n; i++) if (bin[i] && !lab[i]) {
    let t = 0, a = 0; pilha[t++] = i; lab[i] = ++id;
    while (t) { const p = pilha[--t]; a++; viz(p, (q) => { if (bin[q] && !lab[q]) { lab[q] = id; pilha[t++] = q; } }); }
    area.push(a);
  }
  const maior = Math.max(...area), o = Float32Array.from(m);
  for (let i = 0; i < n; i++) if (!lab[i] || area[lab[i]] < maior * 0.08) { o[i] = lab[i] ? 0 : Math.min(o[i], 0.35); bin[i] = 0; }
  const fora = new Uint8Array(n); let t = 0;
  const por = (i) => { if (!bin[i] && !fora[i]) { fora[i] = 1; pilha[t++] = i; } };
  for (let x = 0; x < w; x++) { por(x); por(n - 1 - x); } for (let y = 0; y < h; y++) { por(y * w); por(y * w + w - 1); }
  while (t) viz(pilha[--t], por);
  // miolo do produto fica 100% opaco; só a beirada continua suave
  const cheio = new Float32Array(n); for (let i = 0; i < n; i++) cheio[i] = fora[i] ? 0 : 1;
  const dentro = blur(cheio, w, h, 2, 1);
  for (let i = 0; i < n; i++) if (!fora[i]) o[i] = Math.max(o[i], dentro[i] > 0.98 ? 1 : 0.6);
  return o;
}
/* Encaixa a máscara nas bordas reais da foto (filtro guiado pela luminosidade). */
export function refinar(m, img) {
  const { width: w, height: h, data: d } = img, n = w * h, g = new Float32Array(n), r = Math.max(4, Math.round(w / 110)), e = 0.0008;
  for (let i = 0; i < n; i++) g[i] = (0.3 * d[i * 4] + 0.55 * d[i * 4 + 1] + 0.15 * d[i * 4 + 2]) / 255;
  const mul = (a, b) => { const o = new Float32Array(n); for (let i = 0; i < n; i++) o[i] = a[i] * b[i]; return o; };
  const B = (a) => blur(a, w, h, r, 1), mg = B(g), mm = B(m), cg = B(mul(g, m)), vg = B(mul(g, g)), a = new Float32Array(n), b = new Float32Array(n);
  for (let i = 0; i < n; i++) { a[i] = (cg[i] - mg[i] * mm[i]) / (vg[i] - mg[i] * mg[i] + e); b[i] = mm[i] - a[i] * mg[i]; }
  const ma = B(a), mb = B(b), o = new Float32Array(n);
  for (let i = 0; i < n; i++) { const v = ma[i] * g[i] + mb[i]; o[i] = m[i] > 0.985 && mm[i] > 0.985 ? 1 : mm[i] < 0.01 ? 0 : smooth(0.42, 0.72, v); }
  return o;
}
/* caixa do produto na máscara, e em quais bordas da foto ele encosta */
export function caixa(m, w, h) {
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (m[y * w + x] > 0.5) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  if (x1 < 0) return null;
  const f = Math.max(2, w * 0.006);
  return { x: x0 / w, y: y0 / h, w: (x1 - x0 + 1) / w, h: (y1 - y0 + 1) / h, esq: x0 < f, dir: x1 > w - 1 - f, topo: y0 < f, base: y1 > h - 1 - f };
}
