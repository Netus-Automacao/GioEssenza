"use client";
import { useEffect, useRef, useState } from "react";
import { IconUpload, IconPhotoPlus, IconDownload, IconFocus2, IconShadow, IconAdjustments, IconArrowsMove, IconTrash, IconWorldUpload } from "@tabler/icons-react";
import Foto from "@/components/Foto";
import { corsUrl } from "@/lib/cors";
import { supabase, uploadImage, removeStored } from "@/lib/supabase";
import { medir, aplicar, prever, limparMascara, mascara, caixa, olhar, cortar, sombras, sombraMarcada, guardarMapa, iluminar, desfocar, REDE, DEIT } from "@/lib/estudio";
import { Card, Field } from "./ui";

/* As fotos ficam só no aparelho, enquanto esta tela está aberta. Nada é enviado até tocar em "Colocar no site". */
const PREV = 1200, ANALISE = 640, MAX_LADO = 4000, MAX_LARG = 2600;
const FORMATOS = [["3:4", "3:4 — site e feed do Instagram", 4 / 3], ["4:5", "4:5 — feed do Instagram", 5 / 4], ["1:1", "Quadrada", 1], ["9:16", "9:16 — stories", 16 / 9], ["orig", "Tamanho original", 0]];
const AJ0 = { sombra: 1, luz: 0, calor: 0, contraste: 0, nitidez: 0.25 };
const AJUSTES = [["sombra", "Tirar sombras", 0], ["luz", "Luz", -1], ["calor", "Tom quente", -1], ["contraste", "Contraste", -1], ["nitidez", "Nitidez", 0]];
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
const pausa = () => new Promise((r) => setTimeout(r, 20));

/* ---------- onde está o produto ----------
   Serve só para protegê-lo ao limpar sombras e para mantê-lo em foco. A foto não é recortada. */
async function acharProduto(prev, aoBaixar) {
  const [p, px] = tela(REDE, REDE); px.drawImage(prev, 0, 0, REDE, REDE);
  const cx = caixa(limparMascara(await prever(px.getImageData(0, 0, REDE, REDE), aoBaixar), REDE, REDE), REDE, REDE) || { x: 0.06, y: 0.06, w: 0.88, h: 0.88 }; solta(p);
  await pausa();
  const [g, gx] = tela(DEIT.w, DEIT.h), k = Math.min(DEIT.h / prev.width, DEIT.w / prev.height);
  gx.translate(prev.height * k, 0); gx.rotate(Math.PI / 2); gx.drawImage(prev, 0, 0, prev.width * k, prev.height * k); gx.setTransform(1, 0, 0, 1, 0, 0);
  const emb = await olhar(gx.getImageData(0, 0, DEIT.w, DEIT.h)); solta(g); await pausa();
  const base = { emb, cx, pts: [], extras: [] };
  return { ...base, auto: await contorno(prev, base) };
}
async function contorno(prev, r) { // canvas preto com transparência = máscara
  const W = ANALISE, H = Math.round((W * prev.height) / prev.width), m = mascara(await cortar(r.emb, prev.width, prev.height, r.cx, r.pts), W, H);
  for (const e of r.extras) { const x = mascara(await cortar(r.emb, prev.width, prev.height, null, [e]), W, H, false); let q = 0; for (const v of x) q += v; if (q < W * H * 0.6) for (let i = 0; i < m.length; i++) m[i] = Math.max(m[i], x[i]); }
  return deMascara(m, W, H);
}
function deMascara(m, W, H) { const [c, x] = tela(W, H), id = x.createImageData(W, H); for (let i = 0; i < m.length; i++) id.data[i * 4 + 3] = m[i] * 255; x.putImageData(id, 0, 0); return c; }
const alfa = (c) => { const d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data, a = new Float32Array(c.width * c.height); for (let i = 0; i < a.length; i++) a[i] = d[i * 4 + 3] / 255; return a; };
function pequena(prev) { const [c, x] = tela(ANALISE, (ANALISE * prev.height) / prev.width); x.drawImage(prev, 0, 0, c.width, c.height); const d = x.getImageData(0, 0, c.width, c.height); solta(c); return d; }
function paraMapa(G, w, h) { const [c, x] = tela(w, h); x.putImageData(guardarMapa(G, x.createImageData(w, h)), 0, 0); return c; }
const dados = (c) => c.getContext("2d").getImageData(0, 0, c.width, c.height);
/* mapas de luz: um automático e um do que ela marcou com o dedo */
const mapaAuto = (prev, mask) => { const d = pequena(prev); return paraMapa(sombras(d, alfa(mask)), d.width, d.height); };
function mapaMarcado(it, marca) {
  const d = pequena(it.prev); if (it.mapa) iluminar(d, dados(it.mapa), it.forca ?? 1);
  return paraMapa(sombraMarcada(d, it.mask ? alfa(it.mask.c) : new Float32Array(d.width * d.height), alfa(marca)), d.width, d.height);
}
/* a medida de luz e cor é feita na foto já sem as sombras */
function medidaLimpa(prev, mapa, marcado, forca) {
  const [m, x] = tela(256, (256 * prev.height) / prev.width), d = () => x.getImageData(0, 0, m.width, m.height); x.drawImage(prev, 0, 0, m.width, m.height); let img = d();
  for (const [g, f] of [[mapa, forca], [marcado, 1]]) if (g && f) { x.drawImage(g, 0, 0, m.width, m.height); iluminar(img, d(), f); }
  solta(m); return medir(img);
}

/* fonte: canvas da foto (prévia ou inteira). Devolve o canvas pronto com largura W. */
async function montar({ fonte, it, aj, razao, W }) {
  const r = razao || fonte.height / fonte.width, H = Math.round(W * r), { pos } = it, med = medidaLimpa(it.prev, it.mapa, it.marcado, aj.sombra);
  const [out, ox] = tela(W, H), k = Math.max(W / fonte.width, H / fonte.height) * pos.z, w = fonte.width * k, h = fonte.height * k;
  const x = lim((W - w) / 2 + pos.x * W, W - w, 0), y = lim((H - h) / 2 + pos.y * H, H - h, 0);
  ox.drawImage(fonte, x, y, w, h); let img = ox.getImageData(0, 0, W, H);
  for (const [g, f] of [[it.mapa, aj.sombra], [it.marcado, 1]]) if (g && f) { ox.drawImage(g, x, y, w, h); iluminar(img, ox.getImageData(0, 0, W, H), f); await pausa(); }
  ox.putImageData(aplicar(img, med, aj), 0, 0); img = null;
  if (it.foco && it.mask) {
    await pausa(); const sw = 720, q = sw / W, sh = Math.round(H * q), [s, sx] = tela(sw, sh), [m, mx] = tela(sw, sh);
    sx.drawImage(out, 0, 0, sw, sh); mx.drawImage(it.mask.c, x * q, y * q, w * q, h * q);
    sx.putImageData(desfocar(sx.getImageData(0, 0, sw, sh), alfa(m), it.foco), 0, 0); ox.imageSmoothingQuality = "high"; ox.drawImage(s, 0, 0, W, H); solta(s); solta(m);
  }
  return out;
}
const paraBlob = (c, q = 0.95) => new Promise((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error("Não foi possível gerar a foto."))), "image/jpeg", q));

/* ---------- retoque com o dedo ----------
   sombra: ela passa o dedo na sombra que ficou, e só a luz dali é igualada à da volta.
   foco: um toque inclui ou tira um objeto do foco; arrastar é pincel. */
function Retoque({ tipo, it, aj, onClose, onSave }) {
  const cv = useRef(), st = useRef(null), hist = useRef([]), gesto = useRef(null), pronta = useRef(null);
  const [modo, setModo] = useState("mais"), [tam, setTam] = useState(tipo === "sombra" ? 34 : 14), [busy, setBusy] = useState(true), [, conta] = useState(0);
  const som = tipo === "sombra", w = ANALISE, h = Math.round((w * it.prev.height) / it.prev.width), W = Math.min(900, it.prev.width), H = Math.round((W * h) / w);
  const copia = (c) => { const [n, x] = tela(w, h); if (c) x.drawImage(c, 0, 0, w, h); return n; };
  const final = () => { const c = copia(st.current.auto), x = c.getContext("2d"); x.drawImage(st.current.mais, 0, 0); x.globalCompositeOperation = "destination-out"; x.drawImage(st.current.menos, 0, 0); return c; };
  const pinta = () => {
    if (!cv.current || !pronta.current) return; const x = cv.current.getContext("2d"); x.drawImage(pronta.current, 0, 0, W, H);
    const [v, vx] = tela(w, h);
    if (som) { if (!gesto.current) return solta(v); vx.drawImage(st.current.marca, 0, 0); vx.globalCompositeOperation = "source-in"; vx.fillStyle = "rgba(196,46,92,.45)"; vx.fillRect(0, 0, w, h); }
    else { const f = final(); vx.fillStyle = "rgba(196,46,92,.6)"; vx.fillRect(0, 0, w, h); vx.globalCompositeOperation = "destination-out"; vx.drawImage(f, 0, 0); solta(f); }
    x.drawImage(v, 0, 0, W, H); solta(v);
  };
  async function refoto() { solta(pronta.current); pronta.current = await montar({ fonte: it.prev, it: { ...it, pos: POS0, foco: 0, marcado: som ? st.current.marcado : it.marcado }, aj, razao: 0, W }); }
  useEffect(() => { let vivo = true; const m = it.mask || {};
    st.current = som ? { marca: copia(it.marca), marcado: it.marcado || null } : { auto: copia(m.auto), mais: copia(m.mais), menos: copia(m.menos), r: { emb: m.emb, cx: m.cx || null, pts: m.pts || [], extras: m.extras || [] } };
    (async () => { await pausa(); await refoto(); if (vivo) { pinta(); setBusy(false); } })(); return () => { vivo = false; }; }, []);
  const guarda = () => { const s = st.current; hist.current.push(som ? { marca: copia(s.marca), marcado: s.marcado } : { ...s, mais: copia(s.mais), menos: copia(s.menos) }); if (hist.current.length > 8) hist.current.shift(); conta((n) => n + 1); };
  const ponto = (e) => { const r = cv.current.getBoundingClientRect(); return [((e.clientX - r.left) / r.width) * w, ((e.clientY - r.top) / r.height) * h]; };
  const risca = (c, a, b, põe) => { const x = c.getContext("2d"); x.globalCompositeOperation = põe ? "source-over" : "destination-out"; x.strokeStyle = "#000"; x.lineCap = x.lineJoin = "round"; x.lineWidth = tam * 2; x.beginPath(); x.moveTo(...a); x.lineTo(b[0] + 0.01, b[1]); x.stroke(); x.globalCompositeOperation = "source-over"; };
  const traco = (a, b) => { if (som) risca(st.current.marca, a, b, modo === "mais"); else { risca(st.current.mais, a, b, modo === "mais"); risca(st.current.menos, a, b, modo === "menos"); } };
  const espera = async (fn) => { setBusy(true); await pausa(); try { await fn(); } catch {} setBusy(false); pinta(); };
  const refazSombra = () => espera(async () => { st.current.marcado = alfa(st.current.marca).some((v) => v > 0.4) ? mapaMarcado({ ...it, forca: aj.sombra }, st.current.marca) : null; await refoto(); });
  const desce = (e) => { if (busy) return; const p = ponto(e); e.currentTarget.setPointerCapture(e.pointerId); gesto.current = { ini: p, ult: p, sx: e.clientX, sy: e.clientY, arrasta: false }; };
  const comeca = (g) => { g.arrasta = true; guarda(); };
  const anda = (e) => { const g = gesto.current; if (!g) return; if (!g.arrasta && Math.hypot(e.clientX - g.sx, e.clientY - g.sy) < 6) return; if (!g.arrasta) comeca(g); const p = ponto(e); traco(g.ult, p); g.ult = p; pinta(); };
  const sobe = () => {
    const g = gesto.current; if (!g) return;
    if (som) { if (!g.arrasta) { comeca(g); traco(g.ini, g.ini); } gesto.current = null; return refazSombra(); }
    gesto.current = null; if (g.arrasta) return; guarda();
    const s = st.current, r = s.r, x = g.ini[0] / w, y = g.ini[1] / h, ok = modo === "mais", c = r.cx, longe = !c || x < c.x - 0.03 || y < c.y - 0.03 || x > c.x + c.w + 0.03 || y > c.y + c.h + 0.03;
    if (!r.emb || (longe && !ok)) { traco(g.ini, g.ini); return pinta(); }
    const n = longe ? { ...r, extras: [...r.extras, { x, y, ok }] } : { ...r, pts: [...r.pts, { x, y, ok }] };
    espera(async () => { st.current = { ...st.current, r: n, auto: await contorno(it.prev, n) }; });
  };
  const volta = () => { const u = hist.current.pop(); if (!u) return; st.current = u; conta((n) => n + 1); if (som) espera(refoto); else pinta(); };
  const usar = () => { const s = st.current; onSave(som ? { marca: s.marca, marcado: s.marcado } : { ...s.r, auto: s.auto, mais: s.mais, menos: s.menos, c: final() }); };
  return (
    <div className="ad-modal crop" role="dialog" aria-label={som ? "Tirar sombra com o dedo" : "Escolher o que fica em foco"}>
      <div className="crop-panel es-rec">
        <h2>{som ? "Tirar sombra com o dedo" : "O que fica em foco"}</h2>
        <p className="ad-muted">{som ? (modo === "mais" ? "Passe o dedo em cima da sombra inteira, um pouquinho além da beirada, e solte." : "Passe o dedo onde quer voltar como estava.") : `O que está rosa pode desfocar. ${modo === "mais" ? "Toque no produto que ficou rosa." : "Toque no que não deve ficar em foco."} Para detalhes, passe o dedo.`}</p>
        <div className="ad-seg">{(som ? [["mais", "Tirar sombra"], ["menos", "Voltar como era"]] : [["mais", "Pôr em foco"], ["menos", "Tirar do foco"]]).map(([k, l]) => <button key={k} type="button" className={modo === k ? "on" : ""} onClick={() => setModo(k)}>{l}</button>)}</div>
        <div className="es-area"><canvas ref={cv} width={W} height={H} onPointerDown={desce} onPointerMove={anda} onPointerUp={sobe} onPointerCancel={() => { gesto.current = null; }} />{busy && <span className="es-msg">Um instante…</span>}</div>
        <label className="ad-field"><span>Tamanho do dedo</span><input type="range" min="4" max="90" value={tam} onChange={(e) => setTam(Number(e.target.value))} /></label>
        <div className="ad-row end"><button type="button" className="ad-btn ghost" onClick={volta} disabled={busy || !hist.current.length}>Desfazer</button><button type="button" className="ad-btn ghost" onClick={onClose}>Cancelar</button><button type="button" className="ad-btn" disabled={busy} onClick={usar}>Usar assim</button></div>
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
function FotoEstudio({ it, opts, patch, remover, salvar, noSite, fila }) {
  const cv = useRef(), arr = useRef(null);
  const [erro, setErro] = useState(""), [pronto, setPronto] = useState(false), [antes, setAntes] = useState(false), [abre, setAbre] = useState(""), [ret, setRet] = useState(""), [pct, setPct] = useState(null), [ocup, setOcup] = useState("");
  const razao = opts.razao || (it.prev ? it.prev.height / it.prev.width : 4 / 3);
  const aj = { ...opts.aj, ...(it.aj || {}) }, chave = JSON.stringify(aj);
  const falta = !it.mask && !it.falha && (aj.sombra > 0 || it.foco > 0);
  useEffect(() => { // acha o produto e limpa as sombras, uma foto por vez
    if (!falta || !it.prev) return; let vivo = true; setErro("");
    fila(async () => { if (!vivo) return; try { const r = await acharProduto(it.prev, (p) => vivo && setPct(p)); if (!vivo) return; await pausa(); patch({ mask: { ...r, c: r.auto }, mapa: mapaAuto(it.prev, r.auto) }); } catch { if (vivo) { patch({ falha: true, foco: 0 }); setErro("Não consegui limpar as sombras nesta foto. Ela está só com a luz e a cor ajustadas. Verifique a internet e coloque a foto de novo."); } } if (vivo) setPct(null); });
    return () => { vivo = false; };
  }, [falta, it.prev]);
  useEffect(() => {
    if (!it.prev || falta) return; let vivo = true;
    const t = setTimeout(() => fila(async () => {
      if (!vivo) return;
      try { const c = await montar({ fonte: it.prev, it, aj, razao: opts.razao, W: 720 });
        if (vivo && cv.current) { cv.current.width = c.width; cv.current.height = c.height; cv.current.getContext("2d").drawImage(c, 0, 0); setPronto(true); } solta(c); } catch (e) { if (vivo) setErro(e.message); }
    }), 60);
    return () => { vivo = false; clearTimeout(t); };
  }, [it.prev, it.mask, it.mapa, it.marcado, it.foco, it.pos, chave, opts.razao, falta]);
  const desce = (e) => { if (abre !== "pos") return; e.currentTarget.setPointerCapture(e.pointerId); arr.current = [e.clientX, e.clientY, it.pos]; };
  const anda = (e) => { const a = arr.current; if (!a) return; const r = e.currentTarget.getBoundingClientRect(); patch({ pos: { ...it.pos, x: lim(a[2].x + (e.clientX - a[0]) / r.width, -1, 1), y: lim(a[2].y + (e.clientY - a[1]) / r.height, -1, 1) } }); };
  const faz = (nome, fn) => async () => { setOcup(nome); setErro(""); try { await fn(); } catch (e) { setErro(e.message || "Algo não deu certo. Tente de novo."); } setOcup(""); };
  const ok = pronto && !falta;
  return (
    <article className="es-foto">
      <div className={`es-tela${abre === "pos" ? " mover" : ""}`} style={{ aspectRatio: `1 / ${razao}` }} onPointerDown={desce} onPointerMove={anda} onPointerUp={() => { arr.current = null; }} onPointerCancel={() => { arr.current = null; }}>
        <canvas ref={cv} style={{ opacity: ok ? 1 : 0 }} aria-label={`Foto pronta: ${it.nome}`} />
        {antes && it.prevUrl && <img src={it.prevUrl} alt="Foto original" />}
        {!ok && !erro && <span className="es-msg">{pct != null ? `Baixando o tratamento, só na primeira vez… ${pct}%` : falta && it.prev ? "Limpando as sombras…" : "Preparando…"}</span>}
        {it.prevUrl && <button type="button" className="es-antes" onPointerDown={(e) => { e.stopPropagation(); setAntes(true); }} onPointerUp={() => setAntes(false)} onPointerLeave={() => setAntes(false)} onContextMenu={(e) => e.preventDefault()}>{antes ? "Original" : "Segure para ver antes"}</button>}
      </div>
      <strong className="es-nome">{it.nome}</strong>
      {erro && <p className="ad-err">{erro}</p>}
      <div className="es-ferr">
        <button type="button" onClick={() => setRet("sombra")} disabled={!ok}><IconShadow size={18} />Sombra</button>
        <button type="button" className={abre === "foco" ? "on" : ""} disabled={!ok || !it.mask} onClick={() => { if (abre === "foco") return setAbre(""); setAbre("foco"); if (!it.foco) patch({ foco: 0.5 }); }}><IconFocus2 size={18} />Desfocar</button>
        <button type="button" className={abre === "pos" ? "on" : ""} onClick={() => setAbre(abre === "pos" ? "" : "pos")}><IconArrowsMove size={18} />Posição</button>
        <button type="button" className={abre === "luz" ? "on" : ""} onClick={() => setAbre(abre === "luz" ? "" : "luz")}><IconAdjustments size={18} />Ajuste</button>
        <button type="button" onClick={remover}><IconTrash size={18} />Tirar</button>
      </div>
      {abre === "pos" && <div className="es-aj"><p className="ad-muted">Arraste a foto com o dedo para mudar de lugar.</p><Deslizante label="Tamanho" v={it.pos.z} min={1} max={3} onChange={(z) => patch({ pos: { ...it.pos, z } })} /><button type="button" className="ad-link" onClick={() => patch({ pos: POS0 })}>Voltar ao padrão</button></div>}
      {abre === "foco" && it.mask && <div className="es-aj"><p className="ad-muted">Só o que está em volta desfoca. O produto continua nítido.</p><Deslizante label="Quanto desfocar" min={0} v={it.foco || 0} onChange={(foco) => patch({ foco })} /><div className="ad-row"><button type="button" className="ad-link" onClick={() => setRet("foco")}>Escolher o que fica em foco</button><button type="button" className="ad-link" onClick={() => { patch({ foco: 0 }); setAbre(""); }}>Tirar o desfoque</button></div></div>}
      {abre === "luz" && <div className="es-aj"><p className="ad-muted">Vale só para esta foto.</p>{AJUSTES.map(([k, l, m]) => <Deslizante key={k} label={l} min={m} v={aj[k]} onChange={(v) => patch({ aj: { ...aj, [k]: v } })} />)}<button type="button" className="ad-link" onClick={() => patch({ aj: null })}>Voltar ao padrão</button></div>}
      <div className="ad-row">
        <button type="button" className="ad-btn" disabled={!ok || !!ocup} onClick={faz("salvar", () => salvar(it))}><IconDownload size={18} />{ocup === "salvar" ? "Gerando…" : it.arquivo ? "Guardar no aparelho" : "Salvar foto"}</button>
        {it.site && <button type="button" className="ad-btn ghost" disabled={!ok || !!ocup || it.noAr} onClick={faz("site", () => noSite(it))}><IconWorldUpload size={18} />{ocup === "site" ? "Enviando…" : it.noAr ? "Já está no site" : "Colocar no site"}</button>}
      </div>
      {ret && <Retoque tipo={ret} it={it} aj={aj} onClose={() => setRet("")} onSave={(r) => { patch(ret === "sombra" ? r : { mask: r, mapa: mapaAuto(it.prev, r.c) }); setRet(""); }} />}
    </article>
  );
}

const lerCfg = (e) => ({ formato: e?.formato || "3:4", aj: { ...AJ0, ...(e?.aj || {}) } });
export default function Estudio({ settings, saveSettings, prods, setProds, setToast }) {
  const inp = useRef(), cadeia = useRef(Promise.resolve()), nid = useRef(0);
  const [cfg, setCfg] = useState(() => lerCfg(settings.estudio));
  const [itens, setItens] = useState([]), [site, setSite] = useState(false), [busy, setBusy] = useState(""), [erro, setErro] = useState("");
  const fila = (fn) => (cadeia.current = cadeia.current.then(fn, fn));
  const razao = FORMATOS.find(([k]) => k === cfg.formato)?.[2] ?? 4 / 3;
  const opts = { razao, aj: cfg.aj };
  const muda = (p) => setCfg((c) => ({ ...c, ...p }));
  const patch = (id, p) => setItens((l) => l.map((x) => (x.id === id ? { ...x, ...p, arquivo: null, noAr: false } : x)));
  const mudou = JSON.stringify(lerCfg(settings.estudio)) !== JSON.stringify(cfg);

  useEffect(() => { setItens((l) => l.map((x) => ({ ...x, arquivo: null, noAr: false }))); }, [cfg]);

  function juntar(lista) { // [{ nome, blob } | { nome, url, site }]
    const novos = lista.map((x) => ({ id: ++nid.current, pos: POS0, aj: null, ...x }));
    setItens((l) => [...l, ...novos]);
    novos.forEach((n) => fila(async () => {
      try {
        const src = n.blob ? URL.createObjectURL(n.blob) : corsUrl(n.url), img = await abrir(src), prev = reduzir(img, PREV, 2200);
        if (n.blob) URL.revokeObjectURL(src);
        const prevUrl = prev.toDataURL("image/jpeg", 0.85);
        setItens((l) => l.map((x) => (x.id === n.id ? { ...x, prev, prevUrl } : x)));
      } catch { setErro(`Não foi possível abrir “${n.nome}”. Use JPG, PNG ou WebP.`); setItens((l) => l.filter((x) => x.id !== n.id)); }
    }));
  }
  async function gerar(it, maxW = 2160, q = 0.95) {
    const src = it.blob ? URL.createObjectURL(it.blob) : corsUrl(it.url), img = await abrir(src), fonte = reduzir(img, MAX_LARG, MAX_LADO);
    if (it.blob) URL.revokeObjectURL(src);
    const natural = Math.min(fonte.width, fonte.height / (razao || fonte.height / fonte.width)) / it.pos.z;
    const c = await montar({ fonte, it, aj: { ...cfg.aj, ...(it.aj || {}) }, razao, W: Math.round(Math.min(maxW, Math.max(1080, natural))) });
    solta(fonte); const b = await paraBlob(c, q); solta(c); return b;
  }
  const nomeArq = (it) => `${(it.nome || "foto").normalize("NFD").replace(/[^\w ]/g, "").trim().replace(/\s+/g, "-").toLowerCase() || "foto"}-${it.id}.jpg`;
  const celular = () => /iphone|ipad|android/i.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && /mac/i.test(navigator.platform));
  function baixar(files) { files.forEach((f, i) => setTimeout(() => { const a = document.createElement("a"), u = URL.createObjectURL(f); a.href = u; a.download = f.name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 60000); }, i * 400)); setToast(files.length > 1 ? "Fotos salvas" : "Foto salva"); }
  async function entregar(files) {
    if (celular() && navigator.canShare?.({ files })) { try { await navigator.share({ files }); return true; } catch (e) { if (e?.name === "AbortError") return true; return false; } }
    baixar(files); return true;
  }
  async function salvar(it) {
    if (it.arquivo) { if (!(await entregar([it.arquivo]))) baixar([it.arquivo]); return; }
    const f = new File([await fila(() => gerar(it))], nomeArq(it), { type: "image/jpeg" });
    // se o celular recusar abrir a janela por ter demorado, a foto fica pronta e basta tocar de novo
    if (!(await entregar([f]))) { setItens((l) => l.map((x) => (x.id === it.id ? { ...x, arquivo: f } : x))); setToast("Foto pronta. Toque em Guardar no aparelho."); }
  }
  const [lote, setLote] = useState(null);
  useEffect(() => setLote(null), [itens, cfg]);
  const prontos = itens.filter((x) => x.prev && (x.mask || x.falha || !({ ...cfg.aj, ...(x.aj || {}) }.sombra > 0)));
  async function salvarTodas() {
    if (lote) { if (!(await entregar(lote))) baixar(lote); return; }
    const fs = []; setErro("");
    try { for (const [i, it] of prontos.entries()) { setBusy(`Gerando ${i + 1} de ${prontos.length}…`); fs.push(new File([await fila(() => gerar(it))], nomeArq(it), { type: "image/jpeg" })); } if (!(await entregar(fs))) { setLote(fs); setToast("Fotos prontas. Toque em Guardar todas."); } } catch (e) { setErro(e.message); }
    setBusy("");
  }
  /* põe a foto nova no lugar da antiga, na mesma posição. Devolve os arquivos que sobraram. */
  async function trocar(pid, de, para) {
    const { data: p, error } = await supabase.from("products").select("*").eq("id", pid).maybeSingle();
    if (error || !p) throw new Error("Não foi possível abrir o produto agora.");
    if (!(p.photos || []).includes(de)) throw new Error("Esta foto não está mais no produto. Atualize a página e tente de novo.");
    const orig = { ...(p.specs?._originais || {}) }, antiga = orig[de]; delete orig[de];
    const row = { photos: p.photos.map((u) => (u === de ? para : u)), variations: (p.variations || []).map((g) => ({ ...g, values: (g.values || []).map((v) => (v.photo === de ? { ...v, photo: para } : v)) })), specs: { ...(p.specs || {}), _originais: orig } };
    const { data: ok, error: e2 } = await supabase.from("products").update(row).eq("id", pid).select().maybeSingle();
    if (e2 || !ok) throw new Error("Não foi possível trocar a foto no site.");
    setProds((l) => l.map((x) => (x.id === pid ? ok : x)));
    return [de, antiga].filter(Boolean);
  }
  /* apaga de vez a foto antiga, menos se ela ainda aparece em outro lugar (outro produto, pedido, recibo...). Na dúvida, não apaga. */
  async function apagarAntigas(urls) {
    const onde = [["products", "photos,variations,options,specs,custom_fields,description"], ["orders", "items"], ["receipts", "items"], ["settings", "data"], ["admin_settings", "data"], ["topo_config", "data"], ["orc_quotes", "data"]];
    const r = await Promise.all(onde.map(([t, c]) => supabase.from(t).select(c, { count: "exact" })));
    if (r.some((x) => x.error || !x.data || x.count == null || x.data.length < x.count)) return;
    const usado = JSON.stringify(r.map((x) => x.data));
    await removeStored([...new Set(urls)].filter((u) => { const nome = u.split("?")[0].split("/").pop(); return nome && !usado.includes(nome); }));
  }
  async function noSite(it) {
    if (!window.confirm(`Colocar esta foto em “${it.nome}” no lugar da antiga?\n\nA antiga sai do site e é apagada de vez.`)) return;
    let { blob } = it;
    if (!blob) { const res = await fetch(corsUrl(it.url)).catch(() => null); if (!res?.ok) throw new Error("Não foi possível abrir esta foto agora. Tente de novo."); blob = await res.blob(); } // fica só na tela, para continuar ajustando
    const url = await uploadImage(new File([await fila(() => gerar(it, 1600, 0.92))], "foto.jpg", { type: "image/jpeg" }));
    const sobra = await trocar(it.site, it.url, url);
    setItens((l) => l.map((x) => (x.id === it.id ? { ...x, blob, url, noAr: true } : x))); setToast("Foto trocada no site");
    await apagarAntigas(sobra).catch(() => {});
  }

  return (
    <>
      <h1 className="ad-h1">Estúdio de fotos</h1>
      <Card title="Fotos" desc="As fotos são tratadas aqui no seu aparelho e não ficam guardadas. A luz fica igual em todas e as sombras saem. O seu produto não é redesenhado nem recortado.">
        <div className="ad-row">
          <button type="button" className="ad-btn" onClick={() => inp.current.click()}><IconUpload size={18} />Escolher do aparelho</button>
          <button type="button" className="ad-btn ghost" onClick={() => setSite(true)}><IconPhotoPlus size={18} />Usar fotos do site</button>
        </div>
        <input ref={inp} type="file" multiple accept="image/jpeg,image/png,image/webp" hidden onChange={(e) => { setErro(""); juntar([...e.target.files].map((f) => ({ nome: f.name.replace(/\.\w+$/, ""), blob: f }))); e.target.value = ""; }} />
      </Card>
      <Card title="Seu padrão" desc="Vale para todas as fotos, para a grade ficar igual." aside={mudou && <button type="button" className="ad-btn ghost sm" onClick={() => saveSettings({ ...settings, estudio: cfg })}>Guardar como meu padrão</button>}>
        <div className="ad-grid2"><Field label="Formato"><select value={cfg.formato} onChange={(e) => muda({ formato: e.target.value })}>{FORMATOS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field></div>
        <details className="es-geral"><summary>Ajuste fino para todas</summary><div className="ad-grid2">{AJUSTES.map(([k, l, m]) => <Deslizante key={k} label={l} min={m} v={cfg.aj[k]} onChange={(v) => muda({ aj: { ...cfg.aj, [k]: v } })} />)}</div><button type="button" className="ad-link" onClick={() => muda({ aj: AJ0 })}>Voltar ao padrão</button></details>
      </Card>
      {erro && <p className="ad-err">{erro}</p>}
      {itens.length > 0 && <div className="ad-row es-todas"><strong>{itens.length} {itens.length === 1 ? "foto" : "fotos"}</strong>{itens.length > 1 && <button type="button" className="ad-btn" disabled={!!busy || !prontos.length} onClick={salvarTodas}><IconDownload size={18} />{busy || (lote ? "Guardar todas" : `Salvar ${prontos.length === itens.length ? "todas" : prontos.length}`)}</button>}<button type="button" className="ad-btn ghost" disabled={!!busy} onClick={() => setItens([])}>Limpar tela</button></div>}
      <div className="es-grade">{itens.map((it) => <FotoEstudio key={it.id} it={it} opts={opts} fila={fila} patch={(p) => patch(it.id, p)} remover={() => setItens((l) => l.filter((x) => x.id !== it.id))} salvar={salvar} noSite={noSite} />)}</div>
      {site && <DoSite prods={prods} onClose={() => setSite(false)} onPick={(s) => { setSite(false); setErro(""); juntar(s.map((x) => ({ nome: x.nome, url: x.url, site: x.pid }))); }} />}
    </>
  );
}
