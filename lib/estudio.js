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
      s.onerror = () => { s.remove(); no(new Error("Não foi possível carregar o recortador. Verifique a internet.")); }; document.head.append(s);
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
/* ---------- recorte preciso (MobileSAM) ----------
   A rede trabalha com a foto deitada em 684x1024; por isso ela entra girada. */
export const DEIT = { w: 1024, h: 684 };
export async function olhar(img) { // img: ImageData 1024x684, foto girada 90° no canto de cima
  const { olha } = await prepararRecorte(), n = DEIT.w * DEIT.h, x = new Float32Array(n * 3), d = img.data;
  for (let i = 0; i < n; i++) { const o = d[i * 4 + 3] ? 1 : 0; x[i * 3] = o ? d[i * 4] : 124; x[i * 3 + 1] = o ? d[i * 4 + 1] : 116; x[i * 3 + 2] = o ? d[i * 4 + 2] : 104; }
  const out = await olha.run({ [olha.inputNames[0]]: new window.ort.Tensor("float32", x, [DEIT.h, DEIT.w, 3]) });
  return Float32Array.from(out[olha.outputNames[0]].data);
}
/* cx: caixa {x,y,w,h} e pts: [{x,y,ok}] em fração da foto. Devolve a certeza de cada ponto (positivo = produto), na foto em pé. */
export async function cortar(emb, w0, h0, cx, pts = []) {
  const { corta } = await prepararRecorte(), T = window.ort.Tensor, f = (a, s) => new T("float32", Float32Array.from(a), s);
  const k = Math.min(DEIT.h / w0, DEIT.w / h0), gira = (x, y) => [(1 - y) * h0 * k, x * w0 * k]; // giro de 90° para a direita
  const a = gira(cx.x, cx.y + cx.h), b = gira(cx.x + cx.w, cx.y), co = [], la = [];
  for (const p of pts) { co.push(...gira(p.x, p.y)); la.push(p.ok ? 1 : 0); }
  co.push(...a, ...b); la.push(2, 3);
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
const afina = (b, w, h, r) => { const s = blur(b, w, h, r, 1), o = new Float32Array(b.length); for (let i = 0; i < o.length; i++) o[i] = s[i] > 1 - 1e-4 ? 1 : 0; return o; };

/* contorno externo de cada parte (vizinhança de Moore) */
function contornos(b, w, h) {
  const vis = new Uint8Array(b.length), out = [], D = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]];
  const em = (x, y) => x >= 0 && y >= 0 && x < w && y < h && b[y * w + x] > 0.5, pilha = [];
  for (let i = 0; i < b.length; i++) {
    if (b[i] < 0.5 || vis[i]) continue;
    let area = 0; pilha.push(i); vis[i] = 1;
    while (pilha.length) { const p = pilha.pop(), x = p % w; area++; for (const q of [x && p - 1, x < w - 1 && p + 1, p - w, p + w]) if (q !== false && q !== 0 && q > 0 && q < b.length && b[q] > 0.5 && !vis[q]) { vis[q] = 1; pilha.push(q); } }
    if (area < w * w * 0.0015) continue;
    const sx = i % w, sy = (i / w) | 0, pts = []; let x = sx, y = sy, d = 6;
    for (let g = 0; g < 60000; g++) {
      pts.push([x, y]); let ok = false;
      for (let k = 0; k < 8; k++) { const e = (d + 6 + k) % 8; if (em(x + D[e][0], y + D[e][1])) { x += D[e][0]; y += D[e][1]; d = e; ok = true; break; } }
      if (!ok || (x === sx && y === sy)) break;
    }
    if (pts.length > 20) out.push(pts);
  }
  return out;
}
function rdp(p, a, b, eps, out) {
  let m = 0, k = -1; const [x0, y0] = p[a], [x1, y1] = p[b], L = Math.hypot(x1 - x0, y1 - y0) || 1;
  for (let i = a + 1; i < b; i++) { const d = Math.abs((x1 - x0) * (y0 - p[i][1]) - (x0 - p[i][0]) * (y1 - y0)) / L; if (d > m) { m = d; k = i; } }
  if (m > eps) { rdp(p, a, k, eps, out); rdp(p, k, b, eps, out); } else out.push(b);
}
/* Produto redondo (bastidor, por exemplo): a beirada vira uma elipse lisa; onde algo cobre o produto, fica o contorno original. */
function redondo(pts) {
  const n = pts.length; if (n < 200) return null;
  let cx = 0, cy = 0; for (const [x, y] of pts) { cx += x / n; cy += y / n; }
  let S = 0; for (const [x, y] of pts) S += Math.hypot(x - cx, y - cy) / n;
  const P = pts.map(([x, y]) => [(x - cx) / S, (y - cy) / S]); let bons = P.map(() => true), c = null, desvio = null;
  for (let v = 0; v < 8; v++) { // A x² + B xy + C y² + D x + E y = 1
    const M = Array.from({ length: 5 }, () => new Array(6).fill(0));
    P.forEach(([x, y], i) => { if (!bons[i]) return; const f = [x * x, x * y, y * y, x, y, 1]; for (let a = 0; a < 5; a++) for (let b = 0; b < 6; b++) M[a][b] += f[a] * f[b]; });
    for (let a = 0; a < 5; a++) { let q = a; for (let r = a + 1; r < 5; r++) if (Math.abs(M[r][a]) > Math.abs(M[q][a])) q = r; [M[a], M[q]] = [M[q], M[a]]; if (Math.abs(M[a][a]) < 1e-9) return null; for (let r = 0; r < 5; r++) if (r !== a) { const t = M[r][a] / M[a][a]; for (let b = a; b < 6; b++) M[r][b] -= t * M[a][b]; } }
    c = M.map((l, i) => l[5] / l[i]); const [A, B, C, D, E] = c, det = 4 * A * C - B * B; if (det <= 0 || A <= 0) return null;
    const ox = (B * E - 2 * C * D) / det, oy = (B * D - 2 * A * E) / det, F = 1 + A * ox * ox + B * ox * oy + C * oy * oy;
    desvio = P.map(([x, y]) => { const u = x - ox, z = y - oy, q = Math.sqrt((A * u * u + B * u * z + C * z * z) / F); return { q, x: ox + u / q, y: oy + z / q }; });
    bons = desvio.map((o) => Math.abs(o.q - 1) < (v < 3 ? 0.06 : 0.025));
    if (bons.filter(Boolean).length < n * 0.5) return null;
  }
  if (bons.filter(Boolean).length < n * 0.8) return null;
  const out = []; for (let i = 0; i < n; i += 2) out.push(bons[i] ? [desvio[i].x * S * 0.997 + cx, desvio[i].y * S * 0.997 + cy] : pts[i]);
  return out;
}
/* Lados longos viram retas de verdade, encostadas na borda que existe na foto; curvas e detalhes ficam como estão. */
function alinhar(pts, img, w, h) {
  const n = pts.length; let far = 0, md = -1; for (let i = 0; i < n; i++) { const d = (pts[i][0] - pts[0][0]) ** 2 + (pts[i][1] - pts[0][1]) ** 2; if (d > md) { md = d; far = i; } }
  const fecha = [...pts, pts[0]], ks = [0]; rdp(fecha, 0, far, w * 0.0055, ks); rdp(fecha, far, n, w * 0.0055, ks);
  // começa num canto de verdade, para não partir um lado ao meio
  let cs = ks.slice(0, -1);
  if (cs.length > 3) { const A = pts[cs[cs.length - 1]], B = pts[cs[0]], C = pts[cs[1]], a1 = Math.atan2(B[1] - A[1], B[0] - A[0]), a2 = Math.atan2(C[1] - B[1], C[0] - B[0]); if (Math.abs(Math.sin(a1 - a2)) < 0.12) cs = cs.slice(1); }
  const d = img.data, cor = (x, y) => { const i = (clamp(Math.round(y), 0, h - 1) * w + clamp(Math.round(x), 0, w - 1)) * 4; return [d[i], d[i + 1], d[i + 2]]; };
  const seg = cs.map((s, i) => {
    const e = cs[(i + 1) % cs.length], q = []; for (let j = s; ; j = (j + 1) % n) { q.push(pts[j]); if (j === e) break; if (q.length > n) break; }
    const L = Math.hypot(pts[e][0] - pts[s][0], pts[e][1] - pts[s][1]);
    if (L < w * 0.13) return { q };
    const c = q.slice(Math.floor(q.length * 0.08), Math.ceil(q.length * 0.92)), mx = c.reduce((t, p) => t + p[0], 0) / c.length, my = c.reduce((t, p) => t + p[1], 0) / c.length;
    let xx = 0, yy = 0, xy = 0; for (const [a, b] of c) { xx += (a - mx) ** 2; yy += (b - my) ** 2; xy += (a - mx) * (b - my); }
    const t = 0.5 * Math.atan2(2 * xy, xx - yy); let ux = Math.cos(t), uy = Math.sin(t); if (ux * (pts[e][0] - pts[s][0]) + uy * (pts[e][1] - pts[s][1]) < 0) { ux = -ux; uy = -uy; }
    const nx = -uy, ny = ux, borda = mx < 4 || my < 4 || mx > w - 5 || my > h - 5; let best = 0, bs = -1;
    if (!borda) for (let o = -7; o <= 7; o += 0.5) { // procura a borda real ao longo do lado inteiro
      let sc = 0, k = 0; for (let v = -0.42; v <= 0.42; v += 0.02) { const px = mx + ux * v * L + nx * o, py = my + uy * v * L + ny * o, a = cor(px + nx * 1.6, py + ny * 1.6), b = cor(px - nx * 1.6, py - ny * 1.6); sc += Math.min(60, Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2])); k++; }
      sc = (sc / k) * Math.exp(-(o * o) / 60); if (sc > bs) { bs = sc; best = o; }
    }
    return { q, r: { x: mx + nx * best, y: my + ny * best, ux, uy }, a: pts[s], b: pts[e] };
  });
  const proj = (r, p) => { const t = (p[0] - r.x) * r.ux + (p[1] - r.y) * r.uy; return [r.x + t * r.ux, r.y + t * r.uy]; };
  const out = [], N = seg.length;
  for (let i = 0; i < N; i++) {
    const s = seg[i];
    if (!s.r) { for (let j = 2; j < s.q.length - 1; j += 3) { let x = 0, y = 0, c = 0; for (let v = -3; v <= 3; v++) { const p = s.q[j + v]; if (p) { x += p[0]; y += p[1]; c++; } } out.push([x / c, y / c]); } continue; }
    // próxima reta, pulando um pedacinho de canto
    let j = (i + 1) % N, pulo = 0; while (!seg[j].r && pulo < 3 && Math.hypot(seg[j].q[seg[j].q.length - 1][0] - s.b[0], seg[j].q[seg[j].q.length - 1][1] - s.b[1]) < w * 0.035) { j = (j + 1) % N; pulo++; }
    if (!s.ini) out.push(proj(s.r, s.a));
    const t = seg[j];
    if (t.r && t !== s && (pulo === 0 || Math.hypot(t.a[0] - s.b[0], t.a[1] - s.b[1]) < w * 0.045)) {
      const det = s.r.ux * t.r.uy - s.r.uy * t.r.ux;
      if (Math.abs(det) > 0.25) {
        const k = ((t.r.x - s.r.x) * t.r.uy - (t.r.y - s.r.y) * t.r.ux) / det, X = [s.r.x + k * s.r.ux, s.r.y + k * s.r.uy];
        if (Math.hypot(X[0] - s.b[0], X[1] - s.b[1]) < w * 0.04) {
          const R = w * 0.0045; for (const f of [0, 0.25, 0.5, 0.75, 1]) { const a = [X[0] - s.r.ux * R, X[1] - s.r.uy * R], b = [X[0] + t.r.ux * R, X[1] + t.r.uy * R]; out.push([a[0] * (1 - f) ** 2 + 2 * X[0] * f * (1 - f) + b[0] * f * f, a[1] * (1 - f) ** 2 + 2 * X[1] * f * (1 - f) + b[1] * f * f]); }
          t.ini = true; for (let v = i + 1; v < i + 1 + pulo && v < N; v++) seg[v].q = []; if (j < i) { while (out.length && Math.hypot(out[0][0] - X[0], out[0][1] - X[1]) < w * 0.045 && out.length > 8 && Math.hypot(out[0][0] - out[1][0], out[0][1] - out[1][1]) < w * 0.12) out.shift(); if (seg[j].r && out.length && Math.hypot(out[0][0] - X[0], out[0][1] - X[1]) < w * 0.045) out.shift(); }
          continue;
        }
      }
    }
    out.push(proj(s.r, s.b));
  }
  return out;
}
/* Sobras fora do corpo só valem se formam uma fileira de argolas (várias, espalhadas ao longo de um lado). */
function soArgolas(resto, corpo, w, h) {
  let x0 = w, x1 = 0, y0 = h, y1 = 0; for (let i = 0; i < corpo.length; i++) if (corpo[i]) { const x = i % w, y = (i / w) | 0; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  const vis = new Uint8Array(resto.length), partes = [], pilha = [];
  for (let i = 0; i < resto.length; i++) {
    if (!resto[i] || vis[i]) continue; const px = []; pilha.push(i); vis[i] = 1;
    while (pilha.length) { const p = pilha.pop(), x = p % w; px.push(p); for (const q of [x ? p - 1 : -1, x < w - 1 ? p + 1 : -1, p - w, p + w]) if (q >= 0 && q < resto.length && resto[q] && !vis[q]) { vis[q] = 1; pilha.push(q); } }
    let sx = 0, sy = 0; for (const p of px) { sx += p % w; sy += (p / w) | 0; } sx /= px.length; sy /= px.length;
    const ds = [(sx - x0) / (x1 - x0), (x1 - sx) / (x1 - x0), (sy - y0) / (y1 - y0), (y1 - sy) / (y1 - y0)], lado = ds.indexOf(Math.min(...ds));
    partes.push({ px, lado, pos: lado < 2 ? (sy - y0) / (y1 - y0) : (sx - x0) / (x1 - x0) });
  }
  for (let l = 0; l < 4; l++) {
    const g = partes.filter((p) => p.lado === l), gr = g.filter((p) => p.px.length > w * w * 0.00006), pos = gr.map((p) => p.pos);
    if (gr.length >= 5 && Math.max(...pos) - Math.min(...pos) > 0.45) continue;
    for (const p of g) for (const q of p.px) resto[q] = 0;
  }
}
/* Junta tudo: corpo com beirada limpa + espiral vazada. quad (opcional): 4 cantos marcados à mão, em pixels. */
export function acabamento(c, img, quad = null) {
  const { width: w, height: h, data: d } = img, n = w * h, up = ampliar(c.m, c.w, c.h, w, h);
  let bin = new Float32Array(n); for (let i = 0; i < n; i++) bin[i] = up[i] > 0 ? 1 : 0;
  let polis, corpo;
  if (quad) {
    corpo = new Float32Array(n); const dentro = (x, y) => quad.every(([a, b], i) => { const [p, q] = quad[(i + 1) % 4]; return (p - a) * (y - b) - (q - b) * (x - a) >= 0; });
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) corpo[y * w + x] = dentro(x, y) ? 1 : 0;
    const perto = engrossa(corpo, w, h, Math.round(w * 0.05)); for (let i = 0; i < n; i++) bin[i] = corpo[i] || (bin[i] && perto[i]) ? 1 : 0;
    polis = [quad];
  } else {
    bin = limparMascara(bin, w, h); for (let i = 0; i < n; i++) bin[i] = bin[i] > 0.5 ? 1 : 0;
    const r = Math.max(4, Math.round(w * 0.013)), ab = engrossa(engrossa(afina(bin, w, h, r), w, h, r), w, h, Math.round(w * 0.006));
    corpo = new Float32Array(n); for (let i = 0; i < n; i++) corpo[i] = ab[i] && bin[i] ? 1 : 0;
    polis = contornos(corpo, w, h).map((p) => redondo(p) || alinhar(p, img, w, h)).filter((p) => p.length > 3);
  }
  // espiral: fica o que é mais claro que o fundo em volta; o vão entre as argolas fica transparente
  const L = new Float32Array(n), fora = new Float32Array(n), LF = new Float32Array(n), larga = engrossa(bin, w, h, 4);
  for (let i = 0; i < n; i++) { L[i] = 0.3 * d[i * 4] + 0.55 * d[i * 4 + 1] + 0.15 * d[i * 4 + 2]; fora[i] = larga[i] ? 0 : 1; LF[i] = L[i] * fora[i]; }
  const R = Math.round(w * 0.035), a = blur(LF, w, h, R, 1), b = blur(fora, w, h, R, 1), fino = new Float32Array(n), resto = new Float32Array(n);
  for (let i = 0; i < n; i++) resto[i] = bin[i] && !corpo[i] ? 1 : 0;
  soArgolas(resto, corpo, w, h);
  const zona = engrossa(resto, w, h, 3); let tot = 0, bom = 0;
  for (let i = 0; i < n; i++) if (zona[i] && !corpo[i] && up[i] > -4) { const mx = Math.max(d[i * 4], d[i * 4 + 1], d[i * 4 + 2], 1), sat = (mx - Math.min(d[i * 4], d[i * 4 + 1], d[i * 4 + 2])) / mx; // madeira tem cor, metal não
    const v = (b[i] > 0.02 ? smooth(8, 34, L[i] - a[i] / b[i]) : resto[i]) * (1 - smooth(0.3, 0.44, sat)); fino[i] = v; if (resto[i]) { tot++; if (v > 0.5) bom++; } }
  if (tot && bom / tot < 0.22) { const s = blur(resto, w, h, 1, 1); for (let i = 0; i < n; i++) fino[i] = corpo[i] ? 0 : smooth(0.35, 0.8, s[i]); }
  return { polis, fino };
}
/* caixa do produto na máscara, e em quais bordas da foto ele encosta */
export function caixa(m, w, h) {
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (m[y * w + x] > 0.5) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  if (x1 < 0) return null;
  const f = Math.max(2, w * 0.006);
  return { x: x0 / w, y: y0 / h, w: (x1 - x0 + 1) / w, h: (y1 - y0 + 1) / h, esq: x0 < f, dir: x1 > w - 1 - f, topo: y0 < f, base: y1 > h - 1 - f };
}
