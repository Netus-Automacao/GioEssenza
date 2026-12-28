/* PDF vetorial do recibo (qualidade de impressão gráfica).
   Textos, linhas, formas e bordas são vetores: ficam nítidos em qualquer zoom e na impressão.
   As fontes da loja vão embutidas no arquivo (TTF em /public/fonts/recibo). Somente o logotipo
   e os ícones são imagens, gravados em alta resolução e sem compressão com perda.
   O layout reproduz o recibo da tela (mesmas medidas, em px de uma folha A4 de 794 × 1123). */
import { corsUrl } from "@/lib/cors";
import { brl } from "@/lib/data";
import { fmtDate, orderCode, parseMoney, formatPhone } from "@/lib/sales";

const W = 794, H = 1123, BOTTOM = 76, LIMIT = H - BOTTOM;
// px → pt: o desenho é feito em "px" de uma folha A4 e reduzido por igual para A5
const PAPER = { a4: 595.28, a5: 419.53 };
let K = PAPER.a4 / W;
const p = (v) => v * K;

/* ---------- fontes ---------- */
const fontCache = {};
async function fontB64(file) {
  if (!fontCache[file]) {
    fontCache[file] = fetch(`/fonts/recibo/${file}`).then((r) => {
      if (!r.ok) throw new Error("Não foi possível carregar a fonte do recibo.");
      return r.arrayBuffer();
    }).then((buf) => {
      let s = ""; const b = new Uint8Array(buf);
      for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode.apply(null, b.subarray(i, i + 0x8000));
      return btoa(s);
    });
  }
  return fontCache[file];
}
const nearest = (list, w) => list.reduce((a, b) => (Math.abs(b - w) < Math.abs(a - w) ? b : a));

/* só caracteres que existem nas fontes embutidas (emojis etc. são retirados) */
const OK = /[ -~ -ÿŒœ–—‘-„•…€№]/;
function clean(t) {
  return [...String(t ?? "").replace(/[\r\t]/g, " ")].map((ch) => {
    if (ch === "\n" || OK.test(ch)) return ch;
    const base = ch.normalize("NFD").replace(/[̀-ͯ]/g, "");
    return OK.test(base) ? base : "";
  }).join("").replace(/ {2,}/g, " ");
}

/* ---------- imagens em alta resolução ---------- */
function loadImg(src) {
  return new Promise((ok, fail) => {
    const im = new Image(); im.crossOrigin = "anonymous";
    im.onload = () => ok(im); im.onerror = () => fail(new Error("Não foi possível carregar a imagem do logotipo."));
    im.src = corsUrl(src);
  });
}
/* Selo do logotipo pronto e SEM transparência: quadrado com o fundo da faixa, o anel, o círculo
   claro e o logotipo recortado em círculo. Uma imagem com borda transparente aparece com um fio
   cinza no contorno em alguns leitores de PDF (ex.: Adobe); opaca, isso não acontece.
   Medidas em px da tela: anel r=82, círculo claro r=79, logotipo r=70. */
async function logoBadge(src, { band, ring, disc }) {
  const im = await loadImg(src);
  const R = 82, IN = 70;
  const n = Math.round(Math.min(2400, Math.max(900, Math.min(im.naturalWidth, im.naturalHeight) * (R / IN))));
  const k = n / (2 * R), cx = n / 2;
  const c = document.createElement("canvas"); c.width = c.height = n;
  const g = c.getContext("2d"); g.imageSmoothingQuality = "high";
  const circle = (r, color) => { g.fillStyle = color; g.beginPath(); g.arc(cx, cx, r * k, 0, Math.PI * 2); g.fill(); };
  g.fillStyle = band; g.fillRect(0, 0, n, n);
  circle(R, ring); circle(79, disc);
  g.save(); g.beginPath(); g.arc(cx, cx, IN * k, 0, Math.PI * 2); g.clip();
  const d = 2 * IN * k, s = Math.max(d / im.naturalWidth, d / im.naturalHeight); // object-fit: cover
  const w = im.naturalWidth * s, h = im.naturalHeight * s;
  g.drawImage(im, cx - w / 2, cx - h / 2, w, h);
  g.restore();
  return c.toDataURL("image/png");
}
// ícones sobre fundo branco (o papel), sem transparência — mesmo motivo do selo do logotipo
async function svgPng(svgSrc, size = 384) {
  const im = await loadImg(svgSrc);
  const c = document.createElement("canvas"); c.width = c.height = size;
  const g = c.getContext("2d"); g.fillStyle = "#FFFFFF"; g.fillRect(0, 0, size, size);
  g.drawImage(im, 0, 0, size, size);
  return c.toDataURL("image/png");
}

/* ---------- cores ---------- */
const hex = (v, fb = "#000000") => (/^#[0-9a-f]{6}$/i.test(String(v || "").trim()) ? String(v).trim() : fb);
function mix(a, b, t) { // a·t + b·(1−t)
  const x = parseInt(a.slice(1), 16), y = parseInt(b.slice(1), 16);
  const ch = (s) => Math.round(((x >> s) & 255) * t + ((y >> s) & 255) * (1 - t));
  return "#" + [16, 8, 0].map((s) => ch(s).toString(16).padStart(2, "0")).join("");
}

/**
 * Monta o PDF.
 * @param o.r        recibo
 * @param o.logo     URL do logotipo (opcional)
 * @param o.company  dados do rodapé (já mesclados com o padrão)
 * @param o.vars     variáveis de cor/fonte (brandVars)
 * @param o.brand    configurações da loja (fontes)
 * @param o.theme    { border: "scallops" | "wave", line, beige, fonts: { Família: [pesos] }, fallback: { title, body } }
 * @param o.paper    "a4" (padrão) | "a5": mesma arte, reduzida por igual
 * @param o.icons    { whatsapp: svgDataUrl, instagram: svgDataUrl }
 */
export async function buildVectorPdf(o) {
  const { jsPDF } = await import("jspdf");
  const { r, company: c, vars, brand, theme, icons } = o;
  const items = r.items || [];

  const G = hex(vars["--rc-g"], "#55663C"), INK = hex(vars["--rc-ink"], "#3D4A2A"), TITLE = hex(vars["--rc-title"], G);
  const BG = hex(vars["--rc-bg"], "#FBF7F0"), ON = hex(vars["--rc-on"] || vars["--rc-bg"], BG), STRONG = hex(vars["--rc-strong"] || vars["--rc-g"], G);
  const LINE = hex(theme.line, "#E4DCCB"), BEIGE = hex(theme.beige, "#F1EADC"), MUTED = "#7A7F6E";

  const paper = o.paper === "a5" ? "a5" : "a4";
  K = PAPER[paper] / W;
  const doc = new jsPDF({ unit: "pt", format: paper, compress: true, putOnlyUsedFonts: true });
  doc.setProperties({ title: `Recibo ${r.number || ""} — ${c.name || ""}`.trim(), author: c.name || "", creator: c.name || "" });

  /* fontes: título e texto da loja, com o peso mais próximo disponível */
  const fonts = theme.fonts, fam = (name, fb) => (fonts[name] ? name : fb);
  const f = brand?.fonts || {};
  const TF = fam(f.titleFile ? "" : f.title, theme.fallback.title), BF = fam(f.bodyFile ? "" : f.body, theme.fallback.body);
  for (const name of new Set([TF, BF])) {
    for (const w of fonts[name]) {
      const file = `${name}-${w}.ttf`;
      doc.addFileToVFS(file, await fontB64(file));
      doc.addFont(file, name, `w${w}`);
    }
  }
  const font = (name, w, size, color) => {
    doc.setFont(name, `w${nearest(fonts[name], w)}`); doc.setFontSize(p(size));
    if (color) doc.setTextColor(color);
  };
  const tw = (s, cs = 0) => doc.getTextWidth(s) / K + cs * Math.max(0, s.length - 1); // largura em px
  // texto: y = centro da linha (ou a linha de base, com base: true); align left | right | center;
  // cs = espaçamento entre letras (px)
  const text = (s, x, y, { align = "left", cs = 0, base = false } = {}) => {
    s = clean(s); if (!s) return;
    const w = tw(s, cs);
    const x0 = align === "right" ? x - w : align === "center" ? x - w / 2 : x;
    doc.text(s, p(x0), p(y), { baseline: base ? "alphabetic" : "middle", charSpace: cs ? p(cs) : 0 });
  };
  const wrap = (s, width) => doc.splitTextToSize(clean(s), p(width)).map(String);
  const rect = (x, y, w, h, color) => { doc.setFillColor(color); doc.rect(p(x), p(y), p(w), p(h), "F"); };
  const hline = (x1, x2, y, color, wpx = 1) => { doc.setDrawColor(color); doc.setLineWidth(p(wpx)); doc.line(p(x1), p(y), p(x2), p(y)); };
  const vline = (x, y1, y2, color) => { doc.setDrawColor(color); doc.setLineWidth(p(1)); doc.line(p(x), p(y1), p(x), p(y2)); };
  // retângulo com só os cantos de cima (top) ou de baixo (bottom) arredondados
  const halfRound = (x, y, w, h, rad, which, color) => {
    doc.setFillColor(color); doc.roundedRect(p(x), p(y), p(w), p(h), p(rad), p(rad), "F");
    rect(x, which === "top" ? y + h - rad : y, w, rad, color);
  };

  /* imagens */
  const logoPng = o.logo ? await logoBadge(o.logo, { band: G, ring: mix(BG, G, 0.55), disc: BG }).catch(() => null) : null;
  const iconPng = {};
  for (const k of ["whatsapp", "instagram"]) iconPng[k] = await svgPng(icons[k]);
  const icon = (k, x, y, size = 22) => doc.addImage(iconPng[k], "PNG", p(x), p(y), p(size), p(size), `ico-${k}`, "SLOW");

  /* ---------- medidas (px) ---------- */
  const LH = (size, k = 1.2) => size * k;
  const INFO_X = 64, INFO_LW = 794 - 128 - 28 - 250, META_X = 64 + INFO_LW + 28;
  font(TF, 600, 21);
  const clientLines = wrap(r.customer || "—", INFO_LW);
  const leftH = LH(11.5) + 6 + clientLines.length * 21 * 1.25 + (r.phone?.trim() ? 6 + 22 : 0);
  const metaRows = [["Data do pedido", fmtDate(r.order_date)]];
  if (r.order_number != null) metaRows.push(["Pedido", orderCode(r.order_number)]);
  const numH = LH(17) + 6 + 1;
  const rightH = numH + 2 + metaRows.length * (7 + LH(13.5));
  const headFirst = 200 + 64 + Math.max(leftH, rightH) + 26;
  const headCont = 22 * 2 + LH(13) + 22;
  const THEAD = 15 * 2 + LH(11.5);

  // tabela: colunas
  const TX = 48, TW = 698, PADX = 16, COLW = { desc: 666 - 128 - 58 - 128 - 36 };
  const C_DESC = TX + PADX, C_UNIT_R = C_DESC + COLW.desc + 12 + 128, C_QTD_C = C_UNIT_R + 12 + 29, C_SUB_R = TX + TW - PADX;
  font(BF, 400, 14);
  const rowLines = items.map((it) => wrap(it.description || "—", COLW.desc));
  const rowH = rowLines.map((ls) => 26 + Math.max(ls.length * 14 * 1.45, LH(14)) + 1);

  // rodapé (empresa + assinatura)
  const CO_X = 64, CO_W = 794 - 96 - 32 - 28 - 290, SG_X = CO_X + CO_W + 28, SG_C = SG_X + 145;
  const brandLine = [c.name, c.slogan].filter(Boolean).join(" ");
  font(BF, 400, 12.5);
  let addrLines = [];
  if (c.address) {
    const i = c.address.lastIndexOf(","); // a cidade nunca é quebrada no meio
    const one = wrap(c.address, CO_W);
    if (one.length === 1 || i < 0) addrLines = one;
    else { const head = wrap(c.address.slice(0, i + 1), CO_W); addrLines = [...head, c.address.slice(i + 1).trim()]; }
  }
  const handle = (v) => (v ? "@" + String(v).trim().replace(/^@+/, "").replace(/^https?:\/\/(www\.)?instagram\.com\//i, "").replace(/\/+$/, "") : "");
  const L125 = 12.5 * 1.45;
  const compH = (L125 + 4) + addrLines.length * L125 + (addrLines.length ? 4 : 0) + (c.whatsapp ? 6 + 22 + 4 : 0) + (c.instagram ? 6 + 22 + 4 : 0);
  const signH = 74 + 2 + 13 + 2 + LH(13) + 2 + LH(12);
  const footH = 38 + Math.max(compH, signH);
  const TOTAL_H = 2 + 20 + LH(26) + 20;
  font(BF, 400, 13);
  const noteText = r.notes?.trim() ? clean(r.notes.trim()) : "";
  const noteLines = noteText ? wrapWithPrefix("Observações: ", noteText, 666) : [];
  function wrapWithPrefix(prefix, t, width) {
    font(BF, 700, 13); const pw = tw(prefix);
    font(BF, 400, 13);
    const first = doc.splitTextToSize(t, p(width - pw))[0] || "";
    const rest = t.slice(first.length).trim();
    return [first, ...(rest ? wrap(rest, width) : [])];
  }
  const notesH = noteLines.length ? 16 + noteLines.length * 13 * 1.5 : 0;
  const tailH = TOTAL_H + notesH + footH + 12;

  /* ---------- paginação (mesma regra da tela) ---------- */
  const pages = [[]];
  let used = headFirst + THEAD;
  rowH.forEach((h, i) => {
    const cur = pages[pages.length - 1];
    if (cur.length && used + h > LIMIT) { pages.push([]); used = headCont + THEAD; }
    pages[pages.length - 1].push(i); used += h;
  });
  if (used + tailH > LIMIT) { const cur = pages[pages.length - 1]; pages.push(cur.length > 1 ? [cur.pop()] : []); }

  /* ---------- desenho ---------- */
  pages.forEach((idxs, pi) => {
    if (pi) doc.addPage();
    let y;
    if (pi === 0) {
      // faixa do topo
      rect(0, 0, W, 200, G);
      if (theme.border === "wave") {
        // 4 ondas na largura da folha (mesmo desenho do topo do site)
        const sx = W / 800, sy = 30 / 28, X = (v) => p(v * sx), Y = (v) => p(199 + v * sy);
        doc.setFillColor(G); doc.moveTo(X(0), Y(0)); doc.lineTo(X(800), Y(0)); doc.lineTo(X(800), Y(14));
        for (const x of [600, 400, 200, 0]) {
          doc.curveTo(X(x + 167), Y(26), X(x + 133), Y(26), X(x + 100), Y(14));
          doc.curveTo(X(x + 67), Y(2), X(x + 33), Y(2), X(x), Y(14));
        }
        doc.close(); doc.fill();
      } else {
        const d = W / 18; doc.setFillColor(G);
        for (let i = 0; i < 18; i++) doc.circle(p(d / 2 + i * d), p(200), p(d / 2), "F");
      }
      // "RECIBO" + logotipo, centralizados lado a lado
      font(TF, 500, 62, ON);
      const cs = 62 * 0.2, tW = tw("RECIBO", cs), total = tW + (logoPng ? 48 + 158 : 0), x0 = (W - total) / 2, cy = 96;
      text("RECIBO", x0, cy, { cs });
      if (logoPng) {
        const lx = x0 + tW + 48 + 79;
        doc.addImage(logoPng, "PNG", p(lx - 82), p(cy - 82), p(164), p(164), "logo", "SLOW");
      }
      // cliente
      let ly = 264;
      font(TF, 700, 11.5, TITLE); text("CLIENTE", INFO_X, ly + LH(11.5) / 2, { cs: 11.5 * 0.2 }); ly += LH(11.5) + 6;
      font(TF, 600, 21, INK);
      clientLines.forEach((l) => { text(l, INFO_X, ly + 21 * 1.25 / 2); ly += 21 * 1.25; });
      if (r.phone?.trim()) { ly += 6; icon("whatsapp", INFO_X, ly); font(BF, 400, 14, INK); text(formatPhone(r.phone.trim()), INFO_X + 30, ly + 11); }
      // número e datas
      let my = 264;
      vline(META_X, my, my + rightH, LINE);
      const MX = META_X + 22, MR = META_X + 250;
      font(TF, 700, 12, TITLE); text("NÚMERO", MX, my + LH(17) / 2, { cs: 12 * 0.14 });
      font(TF, 700, 17, TITLE); text(r.number || "a gerar", MR, my + LH(17) / 2, { align: "right", cs: 17 * 0.04 });
      my += LH(17) + 6; hline(MX, MR, my + 0.5, LINE); my += 1 + 2;
      metaRows.forEach(([k, v]) => {
        my += 7;
        font(BF, 400, 13.5, MUTED); text(k, MX, my + LH(13.5) / 2);
        font(BF, 600, 13.5, INK); text(v, MR, my + LH(13.5) / 2, { align: "right" });
        my += LH(13.5);
      });
      y = headFirst;
    } else {
      rect(0, 0, W, 22 * 2 + LH(13), G);
      font(TF, 500, 13, ON);
      text(`RECIBO · Nº ${r.number || "—"}`, 64, 22 + LH(13) / 2, { cs: 1.3 });
      text(`${(r.customer || "").toUpperCase()} · CONTINUAÇÃO`, W - 64, 22 + LH(13) / 2, { align: "right", cs: 1.3 });
      y = headCont;
    }

    // tabela
    if (idxs.length > 0 || pi === 0) {
      halfRound(TX, y, TW, THEAD, 10, "top", G);
      font(TF, 700, 11.5, ON);
      const hy = y + THEAD / 2, cs = 11.5 * 0.14;
      text("DESCRIÇÃO DO PRODUTO", C_DESC, hy, { cs });
      text("VALOR UNITÁRIO", C_UNIT_R, hy, { align: "right", cs });
      text("QTD", C_QTD_C, hy, { align: "center", cs });
      text("SUBTOTAL", C_SUB_R, hy, { align: "right", cs });
      y += THEAD;
      idxs.forEach((i) => {
        const it = items[i], top = y + 13, first = top + 14 * 1.45 / 2;
        font(BF, 400, 14, INK);
        rowLines[i].forEach((l, j) => text(l, C_DESC, first + j * 14 * 1.45));
        text(brl(parseMoney(it.unit)), C_UNIT_R, first, { align: "right" });
        text(String(it.qty).replace(".", ","), C_QTD_C, first, { align: "center" });
        text(brl(parseMoney(it.subtotal)), C_SUB_R, first, { align: "right" });
        y += rowH[i];
        hline(TX, TX + TW, y - 0.5, LINE);
      });
    }

    // total, observações, empresa e assinatura (última página)
    if (pi === pages.length - 1) {
      halfRound(TX, y, TW, TOTAL_H, 10, "bottom", BEIGE);
      rect(TX, y, TW, 2, G);
      const base = y + 2 + 20 + LH(26) / 2 + 26 * 0.35; // linha de base comum (valor e rótulo alinhados)
      font(TF, 700, 26, STRONG); const val = brl(parseMoney(r.total)), vw = tw(val);
      text(val, TX + TW - 32, base, { align: "right", base: true });
      font(TF, 700, 12.5, TITLE); text("TOTAL DO PEDIDO", TX + TW - 32 - vw - 28, base, { align: "right", cs: 12.5 * 0.2, base: true });
      y += TOTAL_H;
      if (noteLines.length) {
        y += 16; const nx = 64;
        noteLines.forEach((l, j) => {
          const cy = y + 13 * 1.5 / 2;
          if (j === 0) { font(BF, 700, 13, INK); const pw = tw("Observações: "); text("Observações:", nx, cy); font(BF, 400, 13, INK); text(l, nx + pw, cy); }
          else { font(BF, 400, 13, INK); text(l, nx, cy); }
          y += 13 * 1.5;
        });
      }
      // rodapé encostado no fim da página
      const bottom = LIMIT;
      let cy2 = bottom - compH;
      font(BF, 700, 12.5, INK); text(brandLine, CO_X, cy2 + L125 / 2); cy2 += L125 + 4;
      font(BF, 400, 12.5, INK);
      addrLines.forEach((l) => { text(l, CO_X, cy2 + L125 / 2); cy2 += L125; });
      if (addrLines.length) cy2 += 4;
      if (c.whatsapp) { cy2 += 6; icon("whatsapp", CO_X, cy2); text(formatPhone(c.whatsapp), CO_X + 30, cy2 + 11); cy2 += 22 + 4; }
      if (c.instagram) { cy2 += 6; icon("instagram", CO_X, cy2); text(handle(c.instagram), CO_X + 30, cy2 + 11); cy2 += 22 + 4; }
      let sy = bottom - signH + 74 + 2 + 6;
      hline(SG_C - 125, SG_C + 125, sy + 0.5, "#9AA08C"); sy += 1 + 6 + 2;
      font(BF, 700, 13, INK); text(c.owner || "", SG_C, sy + LH(13) / 2, { align: "center" }); sy += LH(13) + 2;
      font(BF, 400, 12, INK); text(brandLine, SG_C, sy + LH(12) / 2, { align: "center" });
    }

    // faixa inferior e número da página
    rect(0, H - 26, W, 26, G);
    if (pages.length > 1) { font(BF, 400, 10.5, "#8A8E7E"); text(`Página ${pi + 1} de ${pages.length}`, W / 2, H - 26 - 12 - LH(10.5) / 2, { align: "center" }); }

    // carimbo de cancelado
    if (r.status === "cancelado") {
      doc.saveGraphicsState();
      doc.setGState(new doc.GState({ opacity: 0.16, "stroke-opacity": 0.16 }));
      // girado 28° no sentido anti-horário, centralizado na folha, com moldura
      const size = 84, cs = size * 0.12, s = "CANCELADO";
      font(TF, 700, size, "#9B3B2A");
      const sw = tw(s, cs), a = (-28 * Math.PI) / 180, cx = W / 2, cyy = H * 0.45;
      const dir = [Math.cos(a), Math.sin(a)], nrm = [-Math.sin(a), Math.cos(a)], capH = size * 0.7;
      const sx = cx - (sw / 2) * dir[0] + (capH / 2) * nrm[0], sy = cyy - (sw / 2) * dir[1] + (capH / 2) * nrm[1];
      doc.text(s, p(sx), p(sy), { baseline: "alphabetic", angle: 28, charSpace: p(cs) });
      const hw = sw / 2 + 36, hh = capH / 2 + 30;
      const pts = [[-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh]].map(([u, v]) => [cx + u * dir[0] + v * nrm[0], cyy + u * dir[1] + v * nrm[1]]);
      doc.setDrawColor("#9B3B2A"); doc.setLineWidth(p(7)); doc.setLineJoin("round");
      doc.moveTo(p(pts[0][0]), p(pts[0][1])); pts.slice(1).forEach(([x, y]) => doc.lineTo(p(x), p(y))); doc.close(); doc.stroke();
      doc.restoreGraphicsState();
    }
  });

  return doc.output("blob");
}
