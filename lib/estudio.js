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

/* Aplica a correção. aj: { luz, calor, contraste, nitidez } de -1 a 1 (nitidez de 0 a 1). */
export function aplicar(img, m, aj = {}) {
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
    a *= 1 - sat * 0.6; b *= 1 - sat;
    const fy = (l * 100 + 16) / 116, x = inv(fy + a / 500) * 0.95047, y = inv(fy), z = inv(fy - b / 200) * 1.08883;
    d[j] = g8(3.2406 * x - 1.5372 * y - 0.4986 * z);
    d[j + 1] = g8(-0.9689 * x + 1.8758 * y + 0.0415 * z);
    d[j + 2] = g8(0.0557 * x - 0.204 * y + 1.057 * z);
  }
  return img;
}

/* ---------- achar o produto na foto ---------- */
/* Serve para proteger o produto ao limpar sombras e para deixar só ele em foco. Nada é recortado. */
const ORT = "/estudio/ort/"; // onnxruntime-web 1.20.1 (MIT), servido pelo próprio site
let sessao = null;
async function baixar(url, onProgress) {
  const res = await fetch(url);
  if (!res.ok) throw new Error("Não foi possível baixar o tratamento. Verifique a internet e tente de novo.");
  if (!res.body) return new Uint8Array(await res.arrayBuffer());
  const rd = res.body.getReader(), parts = []; let got = 0;
  for (;;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); got += value.length; onProgress?.(got); }
  const out = new Uint8Array(got); let o = 0; for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
}
const TAM = { "/estudio/recorte.onnx": 44173029, "/estudio/detalhe-a.onnx": 28157093, "/estudio/detalhe-b.onnx": 16500272 };
async function pegar(url, onProgress) {
  let c = null; try { c = await caches.open("ge-estudio-1"); const r = await c.match(url); if (r) return new Uint8Array(await r.arrayBuffer()); } catch {}
  const b = await baixar(url, onProgress); try { await c?.put(url, new Response(b)); } catch {}
  return b;
}
export function prepararRecorte(onProgress) {
  if (!sessao) sessao = (async () => {
    if (!window.ort) await new Promise((ok, no) => {
      const s = document.createElement("script"); s.src = `${ORT}ort.wasm.min.js`; s.onload = ok;
      s.onerror = () => { s.remove(); no(new Error("Não foi possível carregar o tratamento. Verifique a internet.")); }; document.head.append(s);
    });
    window.ort.env.wasm.wasmPaths = `${window.location.origin}${ORT}`; window.ort.env.wasm.numThreads = 1;
    const urls = Object.keys(TAM), total = urls.reduce((t, u) => t + TAM[u], 0), out = []; let antes = 0;
    for (const u of urls) {
      out.push(await window.ort.InferenceSession.create(await pegar(u, (got) => onProgress?.(Math.min(99, Math.round(((antes + got) / total) * 100)))), { executionProviders: ["wasm"] }));
      antes += TAM[u];
    }
    return { acha: out[0], olha: out[1], corta: out[2] };
  })().catch((e) => { sessao = null; throw e; });
  return sessao;
}
export const REDE = 320;
/* entrada: foto já reduzida para 320x320. saída: máscara crua 0..1 em 320x320 */
export async function prever(img320, onProgress) {
  const { acha: s } = await prepararRecorte(onProgress), n = REDE * REDE, x = new Float32Array(3 * n), d = img320.data;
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
/* ---------- contorno preciso (MobileSAM) ----------
   A rede trabalha com a foto deitada em 684x1024; por isso ela entra girada. */
export const DEIT = { w: 1024, h: 684 };
export async function olhar(img) { // img: ImageData 1024x684, foto girada 90° no canto de cima
  const { olha } = await prepararRecorte(), n = DEIT.w * DEIT.h, x = new Float32Array(n * 3), d = img.data;
  for (let i = 0; i < n; i++) { const o = d[i * 4 + 3] ? 1 : 0; x[i * 3] = o ? d[i * 4] : 124; x[i * 3 + 1] = o ? d[i * 4 + 1] : 116; x[i * 3 + 2] = o ? d[i * 4 + 2] : 104; }
  const out = await olha.run({ [olha.inputNames[0]]: new window.ort.Tensor("float32", x, [DEIT.h, DEIT.w, 3]) });
  return Float32Array.from(out[olha.outputNames[0]].data);
}
/* cx: caixa {x,y,w,h} (ou null: só os pontos) e pts: [{x,y,ok}] em fração da foto. Devolve a certeza de cada ponto (positivo = produto), na foto em pé. */
export async function cortar(emb, w0, h0, cx, pts = []) {
  const { corta } = await prepararRecorte(), T = window.ort.Tensor, f = (a, s) => new T("float32", Float32Array.from(a), s);
  const k = Math.min(DEIT.h / w0, DEIT.w / h0), gira = (x, y) => [(1 - y) * h0 * k, x * w0 * k]; // giro de 90° para a direita
  const co = [], la = [];
  for (const p of pts) { co.push(...gira(p.x, p.y)); la.push(p.ok ? 1 : 0); }
  if (cx) { co.push(...gira(cx.x, cx.y + cx.h), ...gira(cx.x + cx.w, cx.y)); la.push(2, 3); } else { co.push(0, 0); la.push(-1); }
  const out = await corta.run({ image_embeddings: new T("float32", emb, [1, 256, 64, 64]), point_coords: f(co, [1, la.length, 2]), point_labels: f(la, [1, la.length]),
    mask_input: new T("float32", new Float32Array(65536), [1, 1, 256, 256]), has_mask_input: f([0], [1]), orig_im_size: f([DEIT.h, DEIT.w], [2]) });
  const m = (out.masks || out[corta.outputNames[0]]).data, w = Math.floor(w0 * k), h = Math.floor(h0 * k), o = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) o[y * w + x] = m[x * DEIT.w + (h - 1 - y)];
  return { m: o, w, h };
}
function ampliar(a, w, h, W, H) {
  const o = new Float32Array(W * H);
  for (let y = 0; y < H; y++) {
    const v = clamp(((y + 0.5) * h) / H - 0.5, 0, h - 1), y0 = v | 0, y1 = Math.min(h - 1, y0 + 1), fy = v - y0;
    for (let x = 0; x < W; x++) {
      const u = clamp(((x + 0.5) * w) / W - 0.5, 0, w - 1), x0 = u | 0, x1 = Math.min(w - 1, x0 + 1), fx = u - x0;
      o[y * W + x] = (a[y0 * w + x0] * (1 - fx) + a[y0 * w + x1] * fx) * (1 - fy) + (a[y1 * w + x0] * (1 - fx) + a[y1 * w + x1] * fx) * fy;
    }
  }
  return o;
}
/* conta vizinhos numa janela quadrada: base para engrossar e afinar a máscara */
const engrossa = (b, w, h, r) => { const s = blur(b, w, h, r, 1), o = new Float32Array(b.length); for (let i = 0; i < o.length; i++) o[i] = s[i] > 1e-4 ? 1 : 0; return o; };
/* certeza da rede -> máscara 0..1 no tamanho pedido */
export function mascara(c, w, h, junta = true) {
  const up = ampliar(c.m, c.w, c.h, w, h), o = new Float32Array(w * h); for (let i = 0; i < o.length; i++) o[i] = smooth(-1.5, 1.5, up[i]);
  return junta ? limparMascara(o, w, h) : o;
}

/* ---------- limpar sombras ----------
   Só a luz muda: o resultado é um mapa de "quanto clarear cada ponto", que multiplica a foto original.
   Nada é desenhado por cima, então a trama, os veios e a arte da capa continuam os mesmos. */
const G0 = -0.3, G1 = 1.2; // faixa guardada no mapa (em logaritmo)
const media = (v, p, w, h, r, W) => { const t = new Float32Array(v.length); for (let i = 0; i < t.length; i++) t[i] = v[i] * p[i]; const o = blur(t, w, h, r, 1); for (let i = 0; i < t.length; i++) o[i] /= W[i]; return o; };
/* alisa respeitando as bordas de I (filtro guiado), usando só os pontos com peso p */
function guiar(I, v, p, w, h, r, eps) {
  const n = I.length, W = blur(p, w, h, r, 1); for (let i = 0; i < n; i++) W[i] += 1e-4;
  const mI = media(I, p, w, h, r, W), mv = I === v ? mI : media(v, p, w, h, r, W), t = new Float32Array(n), u = new Float32Array(n);
  for (let i = 0; i < n; i++) { t[i] = I[i] * v[i]; u[i] = I[i] * I[i]; }
  const c = media(t, p, w, h, r, W), q = media(u, p, w, h, r, W);
  for (let i = 0; i < n; i++) { const a = (c[i] - mI[i] * mv[i]) / (q[i] - mI[i] * mI[i] + eps); t[i] = a; u[i] = mv[i] - a * mI[i]; }
  const A = media(t, p, w, h, r, W), B = media(u, p, w, h, r, W), o = new Float32Array(n); for (let i = 0; i < n; i++) o[i] = A[i] * I[i] + B[i];
  return o;
}
const quantil = (v, q) => { if (!v.length) return 0; const s = Float32Array.from(v).sort(); return s[Math.floor(q * (s.length - 1))]; };
const LOG = new Float32Array(256); for (let i = 0; i < 256; i++) LOG[i] = Math.log(LIN[i] + 0.004);

/* separa a foto em luz (L) e cor (cr), e marca planta, partes coloridas e pontos aproveitáveis do cenário */
function ler(img, P) {
  const { width: w, height: h, data: d } = img, n = w * h, C = [0, 1, 2].map(() => new Float32Array(n)), L = new Float32Array(n), verde = new Float32Array(n), cor = new Float32Array(n), prod = engrossa(P.map((v) => (v > 0.35 ? 1 : 0)), w, h, 2);
  for (let i = 0; i < n; i++) {
    const r = d[i * 4], g = d[i * 4 + 1], b = d[i * 4 + 2], mx = Math.max(r, g, b), mn = Math.min(r, g, b);
    C[0][i] = LOG[r]; C[1][i] = LOG[g]; C[2][i] = LOG[b]; L[i] = Math.log((LIN[r] + LIN[g] + LIN[b]) / 3 + 0.004);
    if (g === mx && g - mn > 0.37 * mx && r < g * 0.93) verde[i] = 1;
    if (LOG[b] - LOG[g] > -0.03 && mx > 60) cor[i] = 1; // rosa, lilás, azul: pode ser outro produto, não mexe
  }
  const v2 = blur(verde, w, h, Math.round(w * 0.011), 1), c2 = blur(cor, w, h, Math.round(w * 0.011), 1), ok = new Float32Array(n);
  for (let i = 0; i < n; i++) ok[i] = !prod[i] && v2[i] < 0.18 && c2[i] < 0.45 && L[i] > -3.5 ? 1 : 0;
  return { w, h, n, C, L, ok, prod, v2 };
}
function corDe(z, p, r) { const W = blur(p, z.w, z.h, r, 1); for (let i = 0; i < z.n; i++) W[i] += 1e-3; const o = z.C.map((c) => media(c, p, z.w, z.h, r, W)); for (let i = 0; i < z.n; i++) { const m = (o[0][i] + o[1][i] + o[2][i]) / 3; o[0][i] -= m; o[1][i] -= m; o[2][i] -= m; } return o; }
/* 3 materiais (madeira, toalha, parede...) pela cor */
function materiais(z, cr) {
  const am = [], passo = Math.max(1, Math.floor(z.n / 9000)); for (let i = 0; i < z.n; i += passo) if (z.ok[i]) am.push([cr[0][i], cr[1][i], cr[2][i]]);
  if (am.length < 200) return null;
  const d2 = (a, b) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2, ord = [...am].sort((a, b) => a[2] - b[2]); let ce = [0.08, 0.5, 0.92].map((q) => ord[Math.floor(q * (ord.length - 1))].slice());
  for (let v = 0; v < 25; v++) { const s = ce.map(() => [0, 0, 0, 0]); for (const p of am) { let k = 0; for (let j = 1; j < 3; j++) if (d2(p, ce[j]) < d2(p, ce[k])) k = j; for (let c = 0; c < 3; c++) s[k][c] += p[c]; s[k][3]++; } ce = ce.map((c, k) => (s[k][3] ? s[k].slice(0, 3).map((x) => x / s[k][3]) : c)); }
  const m = ce.map(() => new Float32Array(z.n)); for (let i = 0; i < z.n; i++) { let t = 0; const p = [cr[0][i], cr[1][i], cr[2][i]]; for (let k = 0; k < 3; k++) t += m[k][i] = Math.exp(-d2(p, ce[k]) / 0.0124) + 1e-6; for (let k = 0; k < 3; k++) m[k][i] /= t; }
  return m;
}
/* luz desigual em cima da capa: uma superfície bem suave, medida só no papel. Não enxerga a arte. */
function luzDoProduto(z, P) {
  const { w, h, n, L, C } = z, id = [], out = new Float32Array(n), passo = Math.max(1, Math.floor(n / 60000)); for (let i = 0; i < n; i += passo) if (P[i] > 0.95) id.push(i);
  if (id.length < 400) return out;
  const p55 = quantil(id.map((i) => L[i]), 0.55), p25 = quantil(id.map((i) => L[i]), 0.25), cl = id.filter((i) => L[i] > p55), cc = [0, 1, 2].map((c) => quantil(cl.map((i) => C[c][i] - L[i]), 0.5));
  const us = id.filter((i) => L[i] > p25 && Math.abs(C[0][i] - L[i] - cc[0]) + Math.abs(C[1][i] - L[i] - cc[1]) + Math.abs(C[2][i] - L[i] - cc[2]) < 0.28); if (us.length < id.length * 0.25) return out;
  const f = (i) => { const x = ((i % w) / w) * 2 - 1, y = (((i / w) | 0) / h) * 2 - 1; return [1, x, y, x * x, x * y, y * y]; }, F = us.map(f), pe = us.map(() => 1); let k = null;
  for (let v = 0; v < 8; v++) {
    const M = Array.from({ length: 6 }, (_, a) => { const l = new Array(7).fill(0); l[a] = us.length * 1e-4; return l; });
    F.forEach((g, j) => { for (let a = 0; a < 6; a++) { for (let b = 0; b < 6; b++) M[a][b] += pe[j] * g[a] * g[b]; M[a][6] += pe[j] * g[a] * L[us[j]]; } });
    for (let a = 0; a < 6; a++) for (let r = 0; r < 6; r++) if (r !== a) { const t = M[r][a] / M[a][a]; for (let b = a; b < 7; b++) M[r][b] -= t * M[a][b]; }
    k = M.map((l, a) => l[6] / l[a]); F.forEach((g, j) => { const e = L[us[j]] - g.reduce((t, x, a) => t + x * k[a], 0); pe[j] = Math.exp(-((e / 0.1) ** 2)) * (e < 0 ? 0.5 : 1); });
  }
  const S = (i) => f(i).reduce((t, x, a) => t + x * k[a], 0), t = quantil(id.map(S), 0.8); for (let i = 0; i < n; i++) if (P[i] > 0) out[i] = clamp((t - S(i)) * 0.9, -0.1, 0.3);
  return out;
}
/* automático. P: máscara do produto (0..1). Devolve o mapa em 3 canais. */
export function sombras(img, P) {
  const z = ler(img, P), { w, h, n, L, ok } = z, G = [0, 1, 2].map(() => new Float32Array(n));
  const cr = corDe(z, ok, Math.round(w * 0.022)), m = materiais(z, cr), r0 = Math.max(2, Math.round(w * 0.006)), W0 = blur(ok, w, h, r0, 1); for (let i = 0; i < n; i++) W0[i] += 1e-3;
  const Ls = media(L, ok, w, h, r0, W0); for (let i = 0; i < n; i++) if (!ok[i]) Ls[i] = L[i];
  if (m) {
    const base = guiar(Ls, Ls, ok, w, h, Math.round(w * 0.035), 0.012);
    for (const mk of m) {
      const id = []; for (let i = 0; i < n; i += 3) if (ok[i] && mk[i] > 0.5) id.push(i); if (id.length * 3 < n * 0.01) continue;
      const v = id.map((i) => base[i]), t = quantil(v, 0.78), me = quantil(v, 0.55), cl = id.filter((i) => base[i] > me), cc = [0, 1, 2].map((c) => quantil(cl.map((i) => cr[c][i]), 0.5));
      for (let i = 0; i < n; i++) if (ok[i]) { const g = clamp(t - base[i], -0.1, 0.9), q = smooth(0.08, 0.4, g); for (let c = 0; c < 3; c++) G[c][i] += mk[i] * (g + clamp(cc[c] - cr[c][i], -0.12, 0.12) * q) * 0.88; }
    }
    const r = Math.round(w * 0.03), N1 = blur(ok, w, h, r, 1), um = new Float32Array(n).fill(1);
    for (let c = 0; c < 3; c++) { const s = media(G[c], ok, w, h, r, N1.map((x) => x + 1e-3)); for (let i = 0; i < n; i++) if (!ok[i]) G[c][i] = s[i] * Math.min(1, N1[i] * 4) * 0.6; G[c] = blur(guiar(Ls, G[c], um, w, h, 4, 0.01), w, h, 1, 1); }
  }
  const gp = luzDoProduto(z, P), a = blur(P, w, h, 1, 1);
  for (let c = 0; c < 3; c++) for (let i = 0; i < n; i++) G[c][i] = G[c][i] * (1 - a[i]) + gp[i] * a[i];
  return G;
}
/* sombra marcada com o dedo. img: foto já com o automático; M: onde ela passou o dedo (0..1). */
export function sombraMarcada(img, P, M) {
  const { w, h, n, C, L, v2 } = ler(img, P), G = [0, 1, 2].map(() => new Float32Array(n)), r1 = Math.round(w * 0.018), leve = blur(M, w, h, Math.round(w * 0.012), 2);
  for (const lado of [0, 1]) { // cenário e produto não se misturam
    const d = new Float32Array(n), f = new Float32Array(n); let q = 0; for (let i = 0; i < n; i++) if ((P[i] > 0.5 ? 1 : 0) === lado && v2[i] < 0.3) { if (M[i] > 0.4) { d[i] = 1; q++; } else if (M[i] < 0.05) f[i] = 1; }
    if (q < 30) continue;
    // a luz é medida no papel ou no tecido, não nas letras: pontos mais claros pesam mais
    const pesa = (p) => { const W = blur(p, w, h, r1, 1); for (let i = 0; i < n; i++) W[i] += 1e-4; const me = media(L, p, w, h, r1, W), o = new Float32Array(n); for (let i = 0; i < n; i++) o[i] = p[i] * Math.min(8, Math.exp((L[i] - me[i]) / 0.12)); return o; };
    const pd = pesa(d), pf = pesa(f), id = []; for (let i = 0; i < n; i += 2) if (d[i]) id.push(i);
    const cc = [0, 1, 2].map((c) => quantil(id.map((i) => C[c][i] - L[i]), 0.5)); for (let i = 0; i < n; i++) if (pf[i]) { const e = (C[0][i] - L[i] - cc[0]) ** 2 + (C[1][i] - L[i] - cc[1]) ** 2 + (C[2][i] - L[i] - cc[2]) ** 2; pf[i] *= Math.exp(-e / 0.05) + 1e-4; }
    const Wd = blur(pd, w, h, r1, 2).map((x) => x + 1e-5), g = [0, 1, 2].map(() => new Float32Array(n)), rs = [0.04, 0.09, 0.2, 0.45].map((k) => Math.round(w * k)), Wf = rs.map((r) => blur(pf, w, h, r, 2));
    for (let c = 0; c < 3; c++) {
      const t = new Float32Array(n), u = new Float32Array(n); for (let i = 0; i < n; i++) { t[i] = C[c][i] * pd[i]; u[i] = C[c][i] * pf[i]; }
      const den = blur(t, w, h, r1, 2), nums = rs.map((r) => blur(u, w, h, r, 2));
      for (let i = 0; i < n; i++) if (leve[i] > 0.002) { let s = 0, p = 0; rs.forEach((_, k) => { const x = Wf[k][i] * 0.12 ** k; s += (nums[k][i] / (Wf[k][i] + 1e-9)) * x; p += x; }); g[c][i] = p > 1e-9 && Wd[i] > 2e-5 ? s / p - den[i] / Wd[i] : 0; }
    }
    for (let i = 0; i < n; i++) if ((P[i] > 0.5 ? 1 : 0) === lado && leve[i] > 0.002) { const m = clamp((g[0][i] + g[1][i] + g[2][i]) / 3, 0, 0.95); for (let c = 0; c < 3; c++) G[c][i] = leve[i] * (m + clamp(g[c][i] - (g[0][i] + g[1][i] + g[2][i]) / 3, -0.1, 0.1) * smooth(0.03, 0.2, m)); }
  }
  return G.map((g) => blur(g, w, h, 1, 1));
}
/* mapa <-> imagem, para poder ampliar junto com a foto */
export function guardarMapa(G, id) { for (let i = 0; i < G[0].length; i++) { for (let c = 0; c < 3; c++) id.data[i * 4 + c] = ((G[c][i] - G0) / (G1 - G0)) * 255 + 0.5; id.data[i * 4 + 3] = 255; } return id; }
export function iluminar(img, mapa, forca = 1) {
  const T = new Float32Array(256), d = img.data, m = mapa.data; for (let i = 0; i < 256; i++) T[i] = Math.exp((G0 + (i / 255) * (G1 - G0)) * forca);
  for (let i = 0; i < d.length; i += 4) for (let c = 0; c < 3; c++) { let v = LIN[d[i + c]], g = T[m[i + c]]; if (g > 1) { const x = v * g; v = x > 0.8 ? Math.max(v, 0.8 + 0.2 * Math.tanh((x - 0.8) / 0.2)) : x; } else v *= g; d[i + c] = g8(v); }
  return img;
}

/* ---------- desfocar em volta ----------
   img: foto pronta em tamanho pequeno; P: produto. Devolve o cenário desfocado, com transparência onde deve continuar nítido.
   Perto do produto fica nítido e vai desfocando aos poucos, como numa lente de verdade. */
export function desfocar(img, P, forca) {
  const { width: w, height: h, data: d } = img, n = w * h, dil = engrossa(P.map((v) => (v > 0.3 ? 1 : 0)), w, h, 2), fora = dil.map((v) => 1 - v), D = dil.map((v) => (v ? 0 : 1e6));
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x; if (x) D[i] = Math.min(D[i], D[i - 1] + 1); if (y) { D[i] = Math.min(D[i], D[i - w] + 1); if (x) D[i] = Math.min(D[i], D[i - w - 1] + 1.41); if (x < w - 1) D[i] = Math.min(D[i], D[i - w + 1] + 1.41); } }
  for (let y = h - 1; y >= 0; y--) for (let x = w - 1; x >= 0; x--) { const i = y * w + x; if (x < w - 1) D[i] = Math.min(D[i], D[i + 1] + 1); if (y < h - 1) { D[i] = Math.min(D[i], D[i + w] + 1); if (x < w - 1) D[i] = Math.min(D[i], D[i + w + 1] + 1.41); if (x) D[i] = Math.min(D[i], D[i + w - 1] + 1.41); } }
  const dist = blur(D, w, h, Math.round(w * 0.012), 2), fim = (0.004 + 0.016 * forca) * w, raios = [1, ...[0.3, 0.6, 1].map((k) => Math.max(1, Math.round(fim * k)))]; // do quase nítido ao mais desfocado
  const Ws = raios.map((r) => blur(fora, w, h, r, 3)), cs = [0, 1, 2].map((c) => { const t = new Float32Array(n); for (let i = 0; i < n; i++) t[i] = LIN[d[i * 4 + c]] * fora[i]; return raios.map((r) => blur(t, w, h, r, 3)); });
  for (let i = 0; i < n; i++) {
    const t = clamp((dist[i] / w - 0.008) / 0.3, 0, 1) ** 0.8, q = t * 3, k = Math.min(2, q | 0), f = q - k;
    for (let c = 0; c < 3; c++) d[i * 4 + c] = g8((cs[c][k][i] / (Ws[k][i] + 1e-4)) * (1 - f) + (cs[c][k + 1][i] / (Ws[k + 1][i] + 1e-4)) * f);
    d[i * 4 + 3] = 255 * smooth(0, 0.12, t) * (1 - dil[i]);
  }
  return img;
}
/* caixa do produto na máscara */
export function caixa(m, w, h) {
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (m[y * w + x] > 0.5) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  if (x1 < 0) return null;
  const f = Math.max(2, w * 0.006);
  return { x: x0 / w, y: y0 / h, w: (x1 - x0 + 1) / w, h: (y1 - y0 + 1) / h, esq: x0 < f, dir: x1 > w - 1 - f, topo: y0 < f, base: y1 > h - 1 - f };
}
