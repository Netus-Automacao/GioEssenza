"use client";
import { useEffect, useRef, useState } from "react";
import { IconUpload, IconPhotoPlus, IconDownload, IconScissors, IconAdjustments, IconArrowsMove, IconTrash, IconWorldUpload, IconArrowBackUp } from "@tabler/icons-react";
import Foto from "@/components/Foto";
import { corsUrl } from "@/lib/cors";
import { supabase, uploadImage } from "@/lib/supabase";
import { medir, aplicar, blur, prever, limparMascara, caixa, olhar, cortar, acabamento, REDE, DEIT } from "@/lib/estudio";
import { Card, Field } from "./ui";

/* As fotos ficam só no aparelho, enquanto esta tela está aberta. Nada é enviado até tocar em "Colocar no site". */
const PREV = 1200, MAX_LADO = 4000, MAX_LARG = 2600;
const FORMATOS = [["3:4", "3:4 — site e feed do Instagram", 4 / 3], ["4:5", "4:5 — feed do Instagram", 5 / 4], ["1:1", "Quadrada", 1], ["9:16", "9:16 — stories", 16 / 9], ["orig", "Tamanho original", 0]];
const FUNDOS = [{ id: "nada", nome: "Sem fundo (transparente)" }, { id: "cena", nome: "Madeira, toalha e planta", url: "/estudio/cena.jpg" }, { id: "pano", nome: "Só a toalha", url: "/estudio/pano.jpg" }];
const AJ0 = { luz: 0, calor: 0, contraste: 0, nitidez: 0.25 };
const POS0 = { x: 0, y: 0, z: 1 };
const lim = (v, a, b) => Math.min(b, Math.max(a, v));

function tela(w, h) { const c = document.createElement("canvas"); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); const x = c.getContext("2d", { willReadFrequently: true }); x.imageSmoothingQuality = "high"; return [c, x]; }
const solta = (c) => { if (c) c.width = c.height = 0; }; // devolve a memória no iPhone
function abrir(src) {
  return new Promise((ok, no) => { const i = new Image(); i.crossOrigin = "anonymous"; i.onload = () => ok(i); i.onerror = () => no(new Error("Não foi possível abrir esta foto.")); i.src = src; });
}
/* reduz em etapas de metade: mantém os detalhes finos */
function reduzir(img, maxW, maxL) {
  let w = img.naturalWidth || img.width, h = img.naturalHeight || img.height;
  const k = Math.min(1, maxW / w, maxL / Math.max(w, h)), tw = Math.round(w * k), th = Math.round(h * k);
  let cur = img;
  while (w / 2 > tw) { w = Math.round(w / 2); h = Math.round(h / 2); const [c, x] = tela(w, h); x.drawImage(cur, 0, 0, w, h); if (cur !== img) solta(cur); cur = c; }
  const [c, x] = tela(tw, th); x.drawImage(cur, 0, 0, tw, th); if (cur !== img) solta(cur);
  return c;
}
function medida(c) { const [m, x] = tela(256, (256 * c.height) / c.width); x.drawImage(c, 0, 0, m.width, m.height); return medir(x.getImageData(0, 0, m.width, m.height)); }
const pausa = () => new Promise((r) => setTimeout(r, 20));

/* 1) acha o produto  2) olha a foto em detalhe  3) corta e limpa a beirada */
async function recortar(prev, aoBaixar) {
  const [p, px] = tela(REDE, REDE); px.drawImage(prev, 0, 0, REDE, REDE);
  const cx = caixa(limparMascara(await prever(px.getImageData(0, 0, REDE, REDE), aoBaixar), REDE, REDE), REDE, REDE) || { x: 0.06, y: 0.06, w: 0.88, h: 0.88 };
  await pausa();
  const [g, gx] = tela(DEIT.w, DEIT.h), k = Math.min(DEIT.h / prev.width, DEIT.w / prev.height);
  gx.translate(prev.height * k, 0); gx.rotate(Math.PI / 2); gx.drawImage(prev, 0, 0, prev.width * k, prev.height * k); gx.setTransform(1, 0, 0, 1, 0, 0);
  const emb = await olhar(gx.getImageData(0, 0, DEIT.w, DEIT.h)); solta(g); solta(p); await pausa();
  const base = { emb, cx, pts: [], quad: null };
  return { ...base, c: await desenhar(prev, base) };
}
async function desenhar(prev, r) {
  const W = prev.width, H = prev.height, img = prev.getContext("2d").getImageData(0, 0, W, H);
  const { polis, fino } = acabamento(await cortar(r.emb, W, H, r.cx, r.pts), img, r.quad);
  const [m, x] = tela(W, H), id = x.createImageData(W, H); for (let i = 0; i < fino.length; i++) id.data[i * 4 + 3] = fino[i] * 255;
  const [c, y] = tela(W, H); y.fillStyle = y.strokeStyle = "#000";
  for (const p of polis) { y.beginPath(); p.forEach((q, i) => (i ? y.lineTo(q[0] + 0.5, q[1] + 0.5) : y.moveTo(q[0] + 0.5, q[1] + 0.5))); y.closePath(); y.fill(); }
  y.globalCompositeOperation = "destination-out"; y.lineJoin = "round"; y.lineWidth = Math.max(1.6, W * 0.0024); // tira o fiozinho do fundo antigo
  for (const p of polis) { y.beginPath(); p.forEach((q, i) => (i ? y.lineTo(q[0] + 0.5, q[1] + 0.5) : y.moveTo(q[0] + 0.5, q[1] + 0.5))); y.closePath(); y.stroke(); }
  x.putImageData(id, 0, 0); x.drawImage(c, 0, 0); solta(c);
  // produto que sai pela borda da foto continua até a borda
  return m;
}
const alfa = (c) => { const d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data, a = new Float32Array(c.width * c.height); for (let i = 0; i < a.length; i++) a[i] = d[i * 4 + 3] / 255; return a; };

/* fonte: canvas da foto (prévia ou inteira). Devolve o canvas pronto com largura W. */
async function montar({ fonte, med, mask, pos, aj, modo, razao, fundo, W }) {
  const r = razao || fonte.height / fonte.width, H = Math.round(W * r);
  const [out, ox] = tela(W, H);
  if (modo === "luz") {
    const k = Math.max(W / fonte.width, H / fonte.height) * pos.z, w = fonte.width * k, h = fonte.height * k;
    const x = lim((W - w) / 2 + pos.x * W, W - w, 0), y = lim((H - h) / 2 + pos.y * H, H - h, 0);
    ox.drawImage(fonte, x, y, w, h);
    await pausa(); ox.putImageData(aplicar(ox.getImageData(0, 0, W, H), med, aj), 0, 0);
    return out;
  }
  // fundo
  const nada = fundo.nada;
  const fk = nada ? 0 : Math.max(W / fundo.c.width, H / fundo.c.height), fw = nada ? 0 : fundo.c.width * fk, fh = nada ? 0 : fundo.c.height * fk;
  if (!nada) ox.drawImage(fundo.c, (W - fw) / 2, (H - fh) / 2, fw, fh);
  await pausa();
  const chao = nada ? null : aplicar(ox.getImageData(0, 0, W, H), fundo.med, aj);
  // produto: mesmo desenho da foto, só mudando de lugar e tamanho
  const cx = mask.caixa, pw = cx.w * fonte.width, ph = cx.h * fonte.height;
  const k = Math.min((W * (cx.esq || cx.dir ? 0.9 : 0.8)) / pw, (H * (cx.topo || cx.base ? 0.88 : 0.78)) / ph) * pos.z;
  let bx = (W - pw * k) / 2 + pos.x * W, by = (H - ph * k) * 0.55 + pos.y * H;
  if (cx.esq) bx = -1; else if (cx.dir) bx = W - pw * k + 1; // produto cortado na foto continua encostado na borda
  if (cx.topo) by = -1; else if (cx.base) by = H - ph * k + 1;
  const X = bx - cx.x * fonte.width * k, Y = by - cx.y * fonte.height * k, FW = fonte.width * k, FH = fonte.height * k;
  const [p, px] = tela(W, H); px.drawImage(fonte, X, Y, FW, FH);
  await pausa(); px.putImageData(aplicar(px.getImageData(0, 0, W, H), med, aj, UM(W * H)), 0, 0);
  px.globalCompositeOperation = "destination-in"; px.drawImage(mask.c, X, Y, FW, FH);
  if (nada) { ox.drawImage(p, 0, 0); solta(p); return out; }
  // sombra: uma de contato, curta, e outra aberta, para a direita e para baixo (a luz vem da esquerda)
  const sw = 360, sh = Math.round((360 * H) / W), pad = 60, [s, sx] = tela(sw + pad * 2, sh + pad * 2);
  sx.drawImage(mask.c, pad + (X * sw) / W, pad + (Y * sw) / W, (FW * sw) / W, (FH * sw) / W);
  const a = alfa(s), sW = s.width, s0 = blur(a, sW, s.height, 1, 1), s1 = blur(a, sW, s.height, 3, 2), s2 = blur(a, sW, s.height, 11, 2);
  const id = sx.createImageData(sw, sh);
  for (let y = 0; y < sh; y++) for (let x = 0; x < sw; x++) {
    const i = (y + pad) * sW + x + pad, v = 1 - (1 - 0.42 * s0[i - sW - 1]) * (1 - 0.4 * s1[i - 3 * sW - 2]) * (1 - 0.36 * s2[i - 9 * sW - 6]);
    const j = (y * sw + x) * 4; id.data[j] = 46; id.data[j + 1] = 30; id.data[j + 2] = 14; id.data[j + 3] = v * 255;
  }
  s.width = sw; s.height = sh; sx.putImageData(id, 0, 0);
  ox.putImageData(chao, 0, 0); ox.globalCompositeOperation = "multiply"; ox.imageSmoothingQuality = "high"; ox.drawImage(s, 0, 0, W, H);
  ox.globalCompositeOperation = "source-over";
  // a luz do cenário também cai no produto, bem de leve
  const [lz, lx] = tela(24, 32); lx.drawImage(fundo.c, 0, 0, 24, 32); const ld = lx.getImageData(0, 0, 24, 32), lum = new Float32Array(768); for (let i = 0; i < 768; i++) lum[i] = 0.3 * ld.data[i * 4] + 0.55 * ld.data[i * 4 + 1] + 0.15 * ld.data[i * 4 + 2];
  const lb = blur(lum, 24, 32, 5, 2), mx = Math.max(...lb); for (let i = 0; i < 768; i++) { const v = 255 * (1 - 0.1 * Math.min(1, (1 - lb[i] / mx) * 2)); ld.data[i * 4] = v; ld.data[i * 4 + 1] = v * 0.996; ld.data[i * 4 + 2] = v * 0.985; } lx.putImageData(ld, 0, 0);
  px.globalCompositeOperation = "source-atop"; px.imageSmoothingQuality = "high"; const [pl, plx] = tela(W, H); plx.drawImage(p, 0, 0); plx.globalCompositeOperation = "multiply"; plx.imageSmoothingQuality = "high"; plx.drawImage(lz, 0, 0, W, H); px.drawImage(pl, 0, 0); solta(pl); solta(lz);
  ox.drawImage(p, 0, 0); solta(p); solta(s);
  return out;
}
const UM = (n) => new Float32Array(n).fill(1);
const paraBlob = (c, q = 0.95, tipo = "image/jpeg") => new Promise((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error("Não foi possível gerar a foto."))), tipo, q));

/* ---------- acertar o recorte com o dedo ----------
   Toque: o recorte se refaz sozinho a partir daquele ponto. Arrastar: pincel, para detalhes. */
function Recorte({ item, onClose, onSave }) {
  const cv = useRef(), st = useRef(null), hist = useRef([]), gesto = useRef(null);
  const [modo, setModo] = useState("mais"), [tam, setTam] = useState(14), [pts, setPts] = useState([]), [busy, setBusy] = useState(false);
  const W = item.prev.width, H = item.prev.height;
  const copia = (c) => { const [n, x] = tela(W, H); if (c) x.drawImage(c, 0, 0); return n; };
  const final = () => { const c = copia(st.current.auto), x = c.getContext("2d"); x.drawImage(st.current.mais, 0, 0); x.globalCompositeOperation = "destination-out"; x.drawImage(st.current.menos, 0, 0); return c; };
  const pinta = (cantos = []) => {
    if (!cv.current) return; const x = cv.current.getContext("2d"), [v, vx] = tela(W, H), f = final();
    vx.fillStyle = "rgba(196,46,92,.7)"; vx.fillRect(0, 0, W, H); vx.globalCompositeOperation = "destination-out"; vx.drawImage(f, 0, 0); solta(f);
    x.globalCompositeOperation = "source-over"; x.drawImage(item.prev, 0, 0); x.drawImage(v, 0, 0); solta(v);
    x.strokeStyle = x.fillStyle = "#fff"; x.lineWidth = 5;
    if (cantos.length) { x.beginPath(); cantos.forEach(([a, b], i) => (i ? x.lineTo(a, b) : x.moveTo(a, b))); x.stroke(); cantos.forEach(([a, b]) => { x.beginPath(); x.arc(a, b, 13, 0, 7); x.fill(); }); }
  };
  useEffect(() => { const m = item.mask || {}; st.current = { auto: copia(m.auto || m.c), mais: copia(m.mais), menos: copia(m.menos), r: { emb: m.emb, cx: m.cx || { x: 0.05, y: 0.05, w: 0.9, h: 0.9 }, pts: m.pts || [], quad: m.quad || null } }; pinta(); }, []);
  const guarda = () => { const s = st.current; hist.current.push({ auto: s.auto, mais: copia(s.mais), menos: copia(s.menos), r: s.r }); if (hist.current.length > 6) hist.current.shift(); };
  const ponto = (e) => { const r = cv.current.getBoundingClientRect(); return [((e.clientX - r.left) / r.width) * W, ((e.clientY - r.top) / r.height) * H]; };
  const traco = (a, b) => { for (const [c, op] of [[st.current.mais, modo === "mais"], [st.current.menos, modo === "menos"]]) { const x = c.getContext("2d"); x.globalCompositeOperation = op ? "source-over" : "destination-out"; x.strokeStyle = "#000"; x.lineCap = x.lineJoin = "round"; x.lineWidth = tam * 2; x.beginPath(); x.moveTo(...a); x.lineTo(b[0] + 0.01, b[1]); x.stroke(); x.globalCompositeOperation = "source-over"; } };
  async function refaz(r) { if (!r.emb) return; setBusy(true); await pausa(); try { st.current = { ...st.current, r, auto: await desenhar(item.prev, r) }; } catch {} setBusy(false); pinta(); }
  const desce = (e) => {
    if (busy) return; const p = ponto(e); e.currentTarget.setPointerCapture(e.pointerId);
    if (modo === "cantos") {
      const n = [...pts, p]; if (n.length < 4) { setPts(n); return pinta(n); }
      const cx = n.reduce((s, q) => s + q[0], 0) / 4, cy = n.reduce((s, q) => s + q[1], 0) / 4;
      n.sort((a, b) => Math.atan2(a[1] - cy, a[0] - cx) - Math.atan2(b[1] - cy, b[0] - cx)); setPts([]); guarda();
      const xs = n.map((q) => q[0] / W), ys = n.map((q) => q[1] / H), v = st.current.r.cx; // a caixa só passa dos cantos onde já se via espiral
      const lado = (canto, antes, s) => { const fora = (antes - canto) * s; return Math.min(1, Math.max(0, fora > 0.004 && fora < 0.1 ? antes : canto + 0.004 * s)); };
      const x0 = lado(Math.min(...xs), v.x, -1), y0 = lado(Math.min(...ys), v.y, -1), x1 = lado(Math.max(...xs), v.x + v.w, 1), y1 = lado(Math.max(...ys), v.y + v.h, 1);
      return refaz({ ...st.current.r, quad: n, pts: [], cx: { x: x0, y: y0, w: x1 - x0, h: y1 - y0 } });
    }
    gesto.current = { ini: p, ult: p, sx: e.clientX, sy: e.clientY, arrasta: false };
  };
  const anda = (e) => { const g = gesto.current; if (!g) return; if (!g.arrasta && Math.hypot(e.clientX - g.sx, e.clientY - g.sy) < 7) return; if (!g.arrasta) { g.arrasta = true; guarda(); } const p = ponto(e); traco(g.ult, p); g.ult = p; pinta(); };
  const sobe = () => { const g = gesto.current; gesto.current = null; if (!g || g.arrasta) return; guarda(); const r = st.current.r, x = g.ini[0] / W, y = g.ini[1] / H, ok = modo === "mais", c = r.cx;
    if (!r.emb) { traco(g.ini, g.ini); return pinta(); }
    const x0 = ok ? Math.min(c.x, x - 0.02) : c.x, y0 = ok ? Math.min(c.y, y - 0.02) : c.y, x1 = ok ? Math.max(c.x + c.w, x + 0.02) : c.x + c.w, y1 = ok ? Math.max(c.y + c.h, y + 0.02) : c.y + c.h;
    refaz({ ...r, quad: null, pts: [...r.pts, { x, y, ok }], cx: { x: x0, y: y0, w: x1 - x0, h: y1 - y0 } }); };
  const volta = () => { const h = hist.current.pop(); if (!h) return; st.current = h; setPts([]); pinta(); };
  return (
    <div className="ad-modal crop" role="dialog" aria-label="Acertar recorte">
      <div className="crop-panel es-rec">
        <h2>Acertar o recorte</h2>
        <p className="ad-muted">O que está rosa sai da foto. {modo === "cantos" ? `Toque nos 4 cantos da capa (${pts.length} de 4).` : modo === "mais" ? "Dê um toque na parte do produto que faltou. Para detalhes, passe o dedo." : "Dê um toque no que sobrou do fundo. Para detalhes, passe o dedo."}</p>
        <div className="ad-seg">{[["mais", "Faltou"], ["menos", "Sobrou"], ["cantos", "4 cantos"]].map(([k, l]) => <button key={k} type="button" className={modo === k ? "on" : ""} onClick={() => { setModo(k); setPts([]); pinta(); }}>{l}</button>)}</div>
        <div className="es-area"><canvas ref={cv} width={W} height={H} onPointerDown={desce} onPointerMove={anda} onPointerUp={sobe} onPointerCancel={() => { gesto.current = null; }} />{busy && <span className="es-msg">Refazendo…</span>}</div>
        {modo !== "cantos" && <label className="ad-field"><span>Tamanho do pincel</span><input type="range" min="4" max="90" value={tam} onChange={(e) => setTam(Number(e.target.value))} /></label>}
        <div className="ad-row end"><button type="button" className="ad-btn ghost" onClick={volta} disabled={busy}>Desfazer</button><button type="button" className="ad-btn ghost" onClick={onClose}>Cancelar</button><button type="button" className="ad-btn" disabled={busy} onClick={() => { const s = st.current; onSave({ ...s.r, auto: s.auto, mais: s.mais, menos: s.menos, c: final() }); }}>Usar este recorte</button></div>
      </div>
    </div>
  );
}

/* ---------- escolher fotos que já estão no site ---------- */
function DoSite({ prods, onClose, onPick }) {
  const [sel, setSel] = useState([]);
  const alterna = (p, u) => setSel((s) => (s.some((x) => x.url === u && x.pid === p.id) ? s.filter((x) => !(x.url === u && x.pid === p.id)) : [...s, { pid: p.id, nome: p.name, url: u }]));
  return (
    <div className="ad-modal" role="dialog" aria-label="Fotos do site">
      <div className="ad-modal-bar"><strong>Fotos do site</strong><div className="ad-row"><button type="button" className="ad-btn ghost sm" onClick={onClose}>Cancelar</button><button type="button" className="ad-btn sm" disabled={!sel.length} onClick={() => onPick(sel)}>Usar {sel.length || ""}</button></div></div>
      <div className="ad-modal-body es-site">
        {prods.filter((p) => p.photos?.length).map((p) => (
          <section key={p.id}><h3>{p.name}</h3><div>{p.photos.map((u) => { const on = sel.some((x) => x.url === u && x.pid === p.id); return <button key={u} type="button" className={on ? "on" : ""} aria-pressed={on} onClick={() => alterna(p, u)}><Foto src={u} alt="" loading="lazy" /></button>; })}</div></section>
        ))}
      </div>
    </div>
  );
}

function Deslizante({ label, v, min = -1, max = 1, onChange }) {
  return <label className="ad-field"><span>{label}</span><input type="range" min={min} max={max} step="0.05" value={v} onChange={(e) => onChange(Number(e.target.value))} /></label>;
}

/* ---------- uma foto ---------- */
function FotoEstudio({ it, opts, fundo, patch, remover, salvar, noSite, voltar, fila }) {
  const cv = useRef(), arr = useRef(null);
  const [erro, setErro] = useState(""), [pronto, setPronto] = useState(false), [antes, setAntes] = useState(false), [abre, setAbre] = useState(""), [rec, setRec] = useState(false), [pct, setPct] = useState(null), [ocup, setOcup] = useState("");
  const razao = opts.razao || (it.prev ? it.prev.height / it.prev.width : 4 / 3);
  const aj = it.aj || opts.aj;
  const precisa = opts.modo === "fundo" && !it.mask;
  useEffect(() => { // recorte automático, uma foto por vez
    if (!precisa || !it.prev) return; let vivo = true; setErro("");
    fila(async () => { if (!vivo) return; try { const r = await recortar(it.prev, (p) => vivo && setPct(p)); if (!vivo) return; const cx = caixa(alfa(r.c), r.c.width, r.c.height); patch({ mask: { ...r, caixa: cx || { x: 0, y: 0, w: 1, h: 1 }, vazio: !cx } }); if (!cx) setErro("Não encontrei o produto. Toque em Recorte e marque os 4 cantos."); } catch (e) { if (vivo) setErro(e.message); } if (vivo) setPct(null); });
    return () => { vivo = false; };
  }, [precisa, it.prev]);
  useEffect(() => {
    if (!it.prev || precisa || (opts.modo === "fundo" && !fundo)) return; let vivo = true;
    const t = setTimeout(() => fila(async () => {
      if (!vivo) return;
      try { const c = await montar({ fonte: it.prev, med: it.med, mask: it.mask, pos: it.pos, aj, modo: opts.modo, razao: opts.razao, fundo, W: 720 });
        if (vivo && cv.current) { cv.current.width = c.width; cv.current.height = c.height; cv.current.getContext("2d").drawImage(c, 0, 0); setPronto(true); } solta(c); } catch (e) { if (vivo) setErro(e.message); }
    }), 60);
    return () => { vivo = false; clearTimeout(t); };
  }, [it.prev, it.mask, it.pos, aj, opts.modo, opts.razao, fundo, precisa]);
  const desce = (e) => { if (abre !== "pos") return; e.currentTarget.setPointerCapture(e.pointerId); arr.current = [e.clientX, e.clientY, it.pos]; };
  const anda = (e) => { const a = arr.current; if (!a) return; const r = e.currentTarget.getBoundingClientRect(); patch({ pos: { ...it.pos, x: lim(a[2].x + (e.clientX - a[0]) / r.width, -1, 1), y: lim(a[2].y + (e.clientY - a[1]) / r.height, -1, 1) } }); };
  const faz = (nome, fn) => async () => { setOcup(nome); setErro(""); try { await fn(); } catch (e) { setErro(e.message || "Algo não deu certo. Tente de novo."); } setOcup(""); };
  const ok = pronto && !precisa;
  return (
    <article className="es-foto">
      <div className={`es-tela${abre === "pos" ? " mover" : ""}${opts.modo === "fundo" && fundo?.nada ? " vazio" : ""}`} style={{ aspectRatio: `1 / ${razao}` }} onPointerDown={desce} onPointerMove={anda} onPointerUp={() => { arr.current = null; }} onPointerCancel={() => { arr.current = null; }}>
        <canvas ref={cv} style={{ opacity: ok ? 1 : 0 }} aria-label={`Foto pronta: ${it.nome}`} />
        {antes && it.prevUrl && <img src={it.prevUrl} alt="Foto original" />}
        {!ok && !erro && <span className="es-msg">{pct != null ? `Baixando o recortador, só na primeira vez… ${pct}%` : precisa ? "Recortando o produto…" : "Preparando…"}</span>}
        {it.prevUrl && <button type="button" className="es-antes" onPointerDown={(e) => { e.stopPropagation(); setAntes(true); }} onPointerUp={() => setAntes(false)} onPointerLeave={() => setAntes(false)} onContextMenu={(e) => e.preventDefault()}>{antes ? "Original" : "Segure para ver antes"}</button>}
      </div>
      <strong className="es-nome">{it.nome}</strong>
      {erro && <p className="ad-err">{erro}</p>}
      <div className="es-ferr">
        {opts.modo === "fundo" && <button type="button" onClick={() => setRec(true)} disabled={!it.prev}><IconScissors size={18} />Recorte</button>}
        <button type="button" className={abre === "pos" ? "on" : ""} onClick={() => setAbre(abre === "pos" ? "" : "pos")}><IconArrowsMove size={18} />Posição</button>
        <button type="button" className={abre === "luz" ? "on" : ""} onClick={() => setAbre(abre === "luz" ? "" : "luz")}><IconAdjustments size={18} />Ajuste</button>
        <button type="button" onClick={remover}><IconTrash size={18} />Tirar</button>
      </div>
      {abre === "pos" && <div className="es-aj"><p className="ad-muted">Arraste a foto com o dedo para mudar de lugar.</p><Deslizante label="Tamanho" v={it.pos.z} min={opts.modo === "fundo" ? 0.4 : 1} max={opts.modo === "fundo" ? 1.6 : 3} onChange={(z) => patch({ pos: { ...it.pos, z } })} /><button type="button" className="ad-link" onClick={() => patch({ pos: POS0 })}>Voltar ao padrão</button></div>}
      {abre === "luz" && <div className="es-aj"><p className="ad-muted">Vale só para esta foto.</p>{[["luz", "Luz"], ["calor", "Tom quente"], ["contraste", "Contraste"], ["nitidez", "Nitidez"]].map(([k, l]) => <Deslizante key={k} label={l} min={k === "nitidez" ? 0 : -1} v={aj[k]} onChange={(v) => patch({ aj: { ...aj, [k]: v } })} />)}<button type="button" className="ad-link" onClick={() => patch({ aj: null })}>Voltar ao padrão</button></div>}
      <div className="ad-row">
        <button type="button" className="ad-btn" disabled={!ok || !!ocup} onClick={faz("salvar", () => salvar(it))}><IconDownload size={18} />{ocup === "salvar" ? "Gerando…" : it.arquivo ? "Guardar no aparelho" : "Salvar foto"}</button>
        {it.site && !it.troca && !(opts.modo === "fundo" && fundo?.nada) && <button type="button" className="ad-btn ghost" disabled={!ok || !!ocup} onClick={faz("site", () => noSite(it))}><IconWorldUpload size={18} />{ocup === "site" ? "Enviando…" : "Colocar no site"}</button>}
        {it.troca && <button type="button" className="ad-btn ghost" disabled={!!ocup} onClick={faz("volta", () => voltar(it))}><IconArrowBackUp size={18} />{ocup === "volta" ? "Voltando…" : "Voltar a foto antiga"}</button>}
      </div>
      {rec && <Recorte item={it} onClose={() => setRec(false)} onSave={(r) => { const cx = caixa(alfa(r.c), r.c.width, r.c.height); if (!cx) return setErro("O recorte ficou vazio."); setErro(""); patch({ mask: { ...r, caixa: cx } }); setRec(false); }} />}
    </article>
  );
}

const PADRAO = { modo: "luz", formato: "3:4", fundo: "cena", aj: AJ0, fundos: [] };
export default function Estudio({ settings, saveSettings, prods, setProds, setToast }) {
  const inp = useRef(), inpF = useRef(), cadeia = useRef(Promise.resolve()), nid = useRef(0);
  const [cfg, setCfg] = useState({ ...PADRAO, ...(settings.estudio || {}), aj: { ...AJ0, ...(settings.estudio?.aj || {}) } });
  const [itens, setItens] = useState([]), [site, setSite] = useState(false), [fundo, setFundo] = useState(null), [busy, setBusy] = useState(""), [erro, setErro] = useState("");
  const fila = (fn) => (cadeia.current = cadeia.current.then(fn, fn));
  const fundos = [...FUNDOS, ...(cfg.fundos || [])], sel = fundos.find((f) => f.id === cfg.fundo) || FUNDOS[1];
  const razao = FORMATOS.find(([k]) => k === cfg.formato)?.[2] ?? 4 / 3;
  const opts = { modo: cfg.modo, razao, aj: cfg.aj };
  const semFundo = cfg.modo === "fundo" && sel.id === "nada", tipo = semFundo ? "image/png" : "image/jpeg";
  const muda = (p) => setCfg((c) => ({ ...c, ...p }));
  const patch = (id, p) => setItens((l) => l.map((x) => (x.id === id ? { ...x, ...p, arquivo: null } : x)));
  const mudou = JSON.stringify({ ...PADRAO, ...(settings.estudio || {}), aj: { ...AJ0, ...(settings.estudio?.aj || {}) } }) !== JSON.stringify(cfg);

  useEffect(() => { setItens((l) => l.map((x) => ({ ...x, arquivo: null }))); }, [cfg]);
  useEffect(() => { let vivo = true; setFundo(null); if (cfg.modo !== "fundo") return; if (sel.id === "nada") { setFundo({ nada: true }); return; }
    abrir(corsUrl(sel.url)).then((i) => { if (!vivo) return; const c = reduzir(i, 2200, 3400); setFundo({ c, med: medida(c) }); }).catch(() => vivo && setErro("Não foi possível abrir este fundo.")); return () => { vivo = false; }; }, [sel.id, sel.url, cfg.modo]);

  function juntar(lista) { // [{ nome, blob } | { nome, url, site }]
    const novos = lista.map((x) => ({ id: ++nid.current, pos: POS0, aj: null, ...x }));
    setItens((l) => [...l, ...novos]);
    novos.forEach((n) => fila(async () => {
      try {
        const src = n.blob ? URL.createObjectURL(n.blob) : corsUrl(n.url), img = await abrir(src), prev = reduzir(img, PREV, 2200);
        if (n.blob) URL.revokeObjectURL(src);
        const prevUrl = prev.toDataURL("image/jpeg", 0.85);
        setItens((l) => l.map((x) => (x.id === n.id ? { ...x, prev, prevUrl, med: medida(prev) } : x)));
      } catch { setErro(`Não foi possível abrir “${n.nome}”. Use JPG, PNG ou WebP.`); setItens((l) => l.filter((x) => x.id !== n.id)); }
    }));
  }
  async function gerar(it, maxW = 2160, q = 0.95) {
    const src = it.blob ? URL.createObjectURL(it.blob) : corsUrl(it.url), img = await abrir(src), fonte = reduzir(img, MAX_LARG, MAX_LADO);
    if (it.blob) URL.revokeObjectURL(src);
    const natural = cfg.modo === "luz" ? Math.min(fonte.width, fonte.height / (razao || fonte.height / fonte.width)) / it.pos.z : fonte.width;
    const c = await montar({ fonte, med: it.med, mask: it.mask, pos: it.pos, aj: it.aj || cfg.aj, modo: cfg.modo, razao, fundo, W: Math.round(Math.min(maxW, Math.max(1080, natural))) });
    solta(fonte); const b = await paraBlob(c, q, semFundo ? "image/png" : "image/jpeg"); solta(c); return b;
  }
  const nomeArq = (it) => `${(it.nome || "foto").normalize("NFD").replace(/[^\w ]/g, "").trim().replace(/\s+/g, "-").toLowerCase() || "foto"}-${it.id}.${semFundo ? "png" : "jpg"}`;
  const celular = () => /iphone|ipad|android/i.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && /mac/i.test(navigator.platform));
  function baixar(files) { files.forEach((f, i) => setTimeout(() => { const a = document.createElement("a"), u = URL.createObjectURL(f); a.href = u; a.download = f.name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 60000); }, i * 400)); setToast(files.length > 1 ? "Fotos salvas" : "Foto salva"); }
  async function entregar(files) {
    if (celular() && navigator.canShare?.({ files })) { try { await navigator.share({ files }); return true; } catch (e) { if (e?.name === "AbortError") return true; return false; } }
    baixar(files); return true;
  }
  async function salvar(it) {
    if (it.arquivo) { if (!(await entregar([it.arquivo]))) baixar([it.arquivo]); return; }
    const f = new File([await fila(() => gerar(it))], nomeArq(it), { type: tipo });
    // se o celular recusar abrir a janela por ter demorado, a foto fica pronta e basta tocar de novo
    if (!(await entregar([f]))) { setItens((l) => l.map((x) => (x.id === it.id ? { ...x, arquivo: f } : x))); setToast("Foto pronta. Toque em Guardar no aparelho."); }
  }
  const [lote, setLote] = useState(null);
  useEffect(() => setLote(null), [itens, cfg]);
  const prontos = itens.filter((x) => x.prev && (cfg.modo === "luz" || (x.mask && !x.mask.vazio && fundo)));
  async function salvarTodas() {
    if (lote) { if (!(await entregar(lote))) baixar(lote); return; }
    const fs = []; setErro("");
    try { for (const [i, it] of prontos.entries()) { setBusy(`Gerando ${i + 1} de ${prontos.length}…`); fs.push(new File([await fila(() => gerar(it))], nomeArq(it), { type: tipo })); } if (!(await entregar(fs))) { setLote(fs); setToast("Fotos prontas. Toque em Guardar todas."); } } catch (e) { setErro(e.message); }
    setBusy("");
  }
  /* troca o endereço da foto no produto, sem mexer em mais nada */
  async function trocar(pid, de, para, original) {
    const { data: p, error } = await supabase.from("products").select("*").eq("id", pid).maybeSingle();
    if (error || !p) throw new Error("Não foi possível abrir o produto agora.");
    if (!(p.photos || []).includes(de)) throw new Error("Esta foto não está mais no produto. Atualize a página e tente de novo.");
    const orig = { ...(p.specs?._originais || {}) }, antiga = orig[de]; delete orig[de]; if (original) orig[para] = original;
    const row = { photos: p.photos.map((u) => (u === de ? para : u)), variations: (p.variations || []).map((g) => ({ ...g, values: (g.values || []).map((v) => (v.photo === de ? { ...v, photo: para } : v)) })), specs: { ...(p.specs || {}), _originais: orig } };
    const { data: ok, error: e2 } = await supabase.from("products").update(row).eq("id", pid).select().maybeSingle();
    if (e2 || !ok) throw new Error("Não foi possível trocar a foto no site.");
    setProds((l) => l.map((x) => (x.id === pid ? ok : x)));
    return antiga;
  }
  async function noSite(it) {
    if (!window.confirm(`Trocar esta foto em “${it.nome}” no site? A foto antiga fica guardada e dá para voltar.`)) return;
    const url = await uploadImage(new File([await fila(() => gerar(it, 1600, 0.92))], "foto.jpg", { type: "image/jpeg" }));
    const antiga = await trocar(it.site, it.url, url, it.url);
    setItens((l) => l.map((x) => (x.id === it.id ? { ...x, troca: { nova: url, antiga } } : x))); setToast("Foto trocada no site");
  }
  async function voltar(it) { await trocar(it.site, it.troca.nova, it.url, it.troca.antiga); setItens((l) => l.map((x) => (x.id === it.id ? { ...x, troca: null } : x))); setToast("A foto antiga voltou"); }

  async function novoFundo(e) {
    const f = e.target.files?.[0]; e.target.value = ""; if (!f) return; setBusy("Enviando fundo…"); setErro("");
    try { const u = URL.createObjectURL(f), c = reduzir(await abrir(u), 1800, 2600); URL.revokeObjectURL(u); const url = await uploadImage(new File([await paraBlob(c, 0.9)], "fundo.jpg", { type: "image/jpeg" })); solta(c);
      const id = `f${Date.now()}`, next = { ...cfg, modo: "fundo", fundo: id, fundos: [...(cfg.fundos || []), { id, nome: `Meu fundo ${(cfg.fundos || []).length + 1}`, url }] }; setCfg(next); await saveSettings({ ...settings, estudio: next }); } catch (x) { setErro(x.message); }
    setBusy("");
  }
  async function tiraFundo(id) { if (!window.confirm("Remover este fundo?")) return; const next = { ...cfg, fundo: cfg.fundo === id ? "cena" : cfg.fundo, fundos: cfg.fundos.filter((f) => f.id !== id) }; setCfg(next); await saveSettings({ ...settings, estudio: next }); }

  return (
    <>
      <h1 className="ad-h1">Estúdio de fotos</h1>
      <Card title="Fotos" desc="As fotos são tratadas aqui no seu aparelho e não ficam guardadas. Só luz e cor mudam: o seu produto não é redesenhado.">
        <div className="ad-row">
          <button type="button" className="ad-btn" onClick={() => inp.current.click()}><IconUpload size={18} />Escolher do aparelho</button>
          <button type="button" className="ad-btn ghost" onClick={() => setSite(true)}><IconPhotoPlus size={18} />Usar fotos do site</button>
        </div>
        <input ref={inp} type="file" multiple accept="image/jpeg,image/png,image/webp" hidden onChange={(e) => { setErro(""); juntar([...e.target.files].map((f) => ({ nome: f.name.replace(/\.\w+$/, ""), blob: f }))); e.target.value = ""; }} />
      </Card>
      <Card title="O que fazer" desc="Vale para todas as fotos, para a grade ficar no mesmo padrão." aside={mudou && <button type="button" className="ad-btn ghost sm" onClick={() => saveSettings({ ...settings, estudio: cfg })}>Guardar como meu padrão</button>}>
        <div className="ad-seg"><button type="button" className={cfg.modo === "luz" ? "on" : ""} onClick={() => muda({ modo: "luz" })}>Só melhorar a foto</button><button type="button" className={cfg.modo === "fundo" ? "on" : ""} onClick={() => muda({ modo: "fundo" })}>Trocar o fundo</button></div>
        {cfg.modo === "fundo" && <div className="es-fundos">
          {fundos.map((f) => <div key={f.id}><button type="button" className={sel.id === f.id ? "on" : ""} aria-pressed={sel.id === f.id} onClick={() => muda({ fundo: f.id })}>{f.url ? <img src={f.url} alt="" /> : <b className="vazio" />}<span>{f.nome}</span></button>{!FUNDOS.includes(f) && <button type="button" className="ad-link" onClick={() => tiraFundo(f.id)}>Remover</button>}</div>)}
          <div><button type="button" className="novo" onClick={() => inpF.current.click()}><b>+</b><span>Enviar meu fundo</span></button></div>
          <input ref={inpF} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={novoFundo} />
        </div>}
        <div className="ad-grid2"><Field label="Formato"><select value={cfg.formato} onChange={(e) => muda({ formato: e.target.value })}>{FORMATOS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field></div>
        <details className="es-geral"><summary>Ajuste fino para todas</summary><div className="ad-grid2">{[["luz", "Luz"], ["calor", "Tom quente"], ["contraste", "Contraste"], ["nitidez", "Nitidez"]].map(([k, l]) => <Deslizante key={k} label={l} min={k === "nitidez" ? 0 : -1} v={cfg.aj[k]} onChange={(v) => muda({ aj: { ...cfg.aj, [k]: v } })} />)}</div><button type="button" className="ad-link" onClick={() => muda({ aj: AJ0 })}>Voltar ao padrão</button></details>
      </Card>
      {erro && <p className="ad-err">{erro}</p>}
      {itens.length > 0 && <div className="ad-row es-todas"><strong>{itens.length} {itens.length === 1 ? "foto" : "fotos"}</strong>{itens.length > 1 && <button type="button" className="ad-btn" disabled={!!busy || !prontos.length} onClick={salvarTodas}><IconDownload size={18} />{busy || (lote ? "Guardar todas" : `Salvar ${prontos.length === itens.length ? "todas" : prontos.length}`)}</button>}<button type="button" className="ad-btn ghost" disabled={!!busy} onClick={() => setItens([])}>Limpar tela</button></div>}
      <div className="es-grade">{itens.map((it) => <FotoEstudio key={it.id} it={it} opts={opts} fundo={fundo} fila={fila} patch={(p) => patch(it.id, p)} remover={() => setItens((l) => l.filter((x) => x.id !== it.id))} salvar={salvar} noSite={noSite} voltar={voltar} />)}</div>
      {site && <DoSite prods={prods} onClose={() => setSite(false)} onPick={(s) => { setSite(false); setErro(""); juntar(s.map((x) => ({ nome: x.nome, url: x.url, site: x.pid }))); }} />}
    </>
  );
}
