"use client";
import { corsUrl } from "@/lib/cors";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { brl, titleFamily, bodyFamily } from "@/lib/data";
import { fmtDate, orderCode, parseMoney, formatPhone } from "@/lib/sales";

// Folha A4 em pixels CSS (96 dpi): 210 × 297 mm
export const PAGE_W = 794;
export const PAGE_H = 1123;
const SCALLOPS = 18; // ondinhas do banner: 18 × (794 ÷ 18 px) preenchem a largura exata, simétricas nas duas pontas
const BOTTOM = 76; // faixa verde inferior + número da página (margem reservada no rodapé)

export const COMPANY = {
  name: "Gio Essenza",
  slogan: "Papelaria com Significado",
  owner: "Giovana Bonemberger Moreira",
  address: "Rua João Ubaldo Ribeiro, 1177, Jardim Veneza, Fazenda Rio Grande – PR",
  cep: "83825-293",
  whatsapp: "(41) 98715-2125",
  instagram: "@gio.essenza",
};

/* ícones redondos como imagem SVG com cores fixas (usados na tela e, em alta resolução, no PDF);
   imagem evita diferenças de alinhamento e de cor entre navegadores */
const GLYPH = {
  whatsapp: (fg) => `<path fill="${fg}" d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2Zm0 18.2a8.2 8.2 0 0 1-4.2-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2Zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8-.2-.1-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.3-.4.2-.4.7-1.4.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 0 0-.7.3 3 3 0 0 0-.9 2.2 5.2 5.2 0 0 0 1.1 2.7c.1.2 1.9 2.9 4.6 4 1.7.7 2.4.8 3.2.7.5-.1 1.5-.6 1.8-1.2.2-.6.2-1.1.1-1.2l-.5-.3Z"/>`,
  instagram: (fg) => `<g fill="none" stroke="${fg}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="12" cy="12" r="4"/></g><circle cx="17.5" cy="6.5" r="1.2" fill="${fg}"/>`,
};
const iconSrc = (type, bg, fg) => "data:image/svg+xml;charset=utf-8," + encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" width="48" height="48" viewBox="0 0 24 24"><circle cx="12" cy="12" r="12" fill="${bg}"/><g transform="translate(5.5 5.5) scale(0.5417)">${GLYPH[type](fg)}</g></svg>`);
function RoundIcon({ type, colors, size = 22 }) {
  return <img className="rc-ico" src={iconSrc(type, colors.bg, colors.fg)} width={size} height={size} alt={type === "whatsapp" ? "WhatsApp" : "Instagram"} />;
}
const handle = (v) => (v ? "@" + String(v).trim().replace(/^@+/, "").replace(/^https?:\/\/(www\.)?instagram\.com\//i, "").replace(/\/+$/, "") : "");

function Header({ r, logo, first, colors }) {
  if (!first) {
    return (
      <div className="rc-head-cont">
        <span>Recibo · Nº {r.number || "—"}</span><span>{r.customer} · continuação</span>
      </div>
    );
  }
  return (
    <>
      <div className="rc-band">
        <div className="rc-scallops">{Array.from({ length: SCALLOPS }).map((_, i) => <i key={i} />)}</div>
        <h1 className="rc-band-title">RECIBO</h1>
        {logo && <div className="rc-logo"><img src={corsUrl(logo)} alt="" crossOrigin="anonymous" /></div>}
      </div>
      <div className="rc-info">
        <div>
          <span className="rc-label">Cliente</span>
          <strong className="rc-client">{r.customer || "—"}</strong>
          {r.phone?.trim() && <span className="rc-line rc-ico-line"><RoundIcon type="whatsapp" colors={colors} />{formatPhone(r.phone)}</span>}
        </div>
        <dl className="rc-meta">
          <div className="rc-num"><dt>Número</dt><dd>{r.number || "a gerar"}</dd></div>
          <div><dt>Data do pedido</dt><dd>{fmtDate(r.order_date)}</dd></div>
          {r.order_number != null && <div><dt>Pedido</dt><dd>{orderCode(r.order_number)}</dd></div>}
        </dl>
      </div>
    </>
  );
}

const THead = () => (
  <div className="rc-tr rc-th"><span>Descrição do produto</span><span>Valor unitário</span><span>Qtd</span><span>Subtotal</span></div>
);
const Row = ({ it }) => (
  <div className="rc-tr">
    <span className="rc-desc">{it.description || "—"}</span>
    <span>{brl(parseMoney(it.unit))}</span>
    <span>{String(it.qty).replace(".", ",")}</span>
    <span>{brl(parseMoney(it.subtotal))}</span>
  </div>
);

/* a cidade (depois da última vírgula) nunca é quebrada no meio */
function splitCity(addr) {
  const i = addr.lastIndexOf(",");
  if (i < 0) return addr;
  return <>{addr.slice(0, i + 1)} <span className="rc-nowrap">{addr.slice(i + 1).trim()}</span></>;
}

function Tail({ r, company, colors }) {
  const c = { ...COMPANY, ...(company || {}) };
  const brandLine = [c.name, c.slogan].filter(Boolean).join(" ");
  return (
    <div className="rc-tail">
      <div className="rc-total"><span>Total do pedido</span><strong>{brl(parseMoney(r.total))}</strong></div>
      {r.notes?.trim() && <p className="rc-notes"><b>Observações:</b> {r.notes}</p>}
      <div className="rc-foot">
        <div className="rc-company">
          <p className="rc-nowrap"><b>{brandLine}</b></p>
          {c.address && <p>{splitCity(c.address)}</p>}
          {c.whatsapp && <p className="rc-ico-line"><RoundIcon type="whatsapp" colors={colors} />{formatPhone(c.whatsapp)}</p>}
          {c.instagram && <p className="rc-ico-line"><RoundIcon type="instagram" colors={colors} />{handle(c.instagram)}</p>}
        </div>
        <div className="rc-sign">
          <div className="rc-sign-mark" />
          <div className="rc-sign-line" />
          <strong>{c.owner}</strong>
          <span className="rc-nowrap">{brandLine}</span>
        </div>
      </div>
    </div>
  );
}

function Page({ children, r, idx, total }) {
  return (
    <section className="rc-page">
      {children}
      {r.status === "cancelado" && <div className="rc-void">CANCELADO</div>}
      <div className="rc-bottom">
        {total > 1 && <p>Página {idx + 1} de {total}</p>}
        <div />
      </div>
    </section>
  );
}

/* divide as linhas da tabela em páginas, medindo a altura real de cada uma */
export function paginate({ headFirst, headCont, thead, rows, tail, limit }) {
  const pages = [[]];
  let used = headFirst + thead;
  rows.forEach((h, i) => {
    const cur = pages[pages.length - 1];
    if (cur.length && used + h > limit) { pages.push([]); used = headCont + thead; }
    pages[pages.length - 1].push(i); used += h;
  });
  if (used + tail > limit) {
    const cur = pages[pages.length - 1];
    // leva a última linha junto com o total, para o total nunca ficar sozinho
    const moved = cur.length > 1 ? [cur.pop()] : [];
    pages.push(moved);
  }
  return pages;
}

export function brandVars(settings) {
  const c = settings?.colors || {}, f = settings?.fonts || {};
  return {
    "--rc-g": c.primary || "#55663C", "--rc-ink": c.text || "#3D4A2A", "--rc-title": c.title || c.primary || "#3F5226",
    "--rc-bg": c.background || "#FBF7F0", "--rc-accent": c.accent || "#A9B98C",
    "--rc-ft": `'${f.title ? titleFamily(f) : "Montserrat"}', Georgia, serif`, "--rc-fb": `'${f.body ? bodyFamily(f) : "Lato"}', system-ui, sans-serif`,
  };
}

export default function ReceiptDocument({ r, logo, company, brand, scale = 1, portal = false, onPaged }) {
  const vars = brandVars(brand);
  const colors = { bg: vars["--rc-g"], fg: vars["--rc-bg"] };
  const m = useRef();
  const [pages, setPages] = useState(null);
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const items = r.items || [];
  const sig = JSON.stringify([items, r.customer, r.phone, r.notes, r.total, r.order_number, r.number, company, logo]);

  useLayoutEffect(() => {
    let alive = true;
    const measure = () => {
      const el = m.current; if (!el || !alive) return;
      const h = (s) => el.querySelector(s)?.getBoundingClientRect().height || 0;
      const rows = [...el.querySelectorAll(".rc-measure-rows > .rc-tr:not(.rc-th)")].map((x) => x.getBoundingClientRect().height);
      const p = paginate({ headFirst: h(".rc-measure-first"), headCont: h(".rc-head-cont"), thead: h(".rc-th"), rows, tail: h(".rc-tail") + 12, limit: PAGE_H - BOTTOM });
      setPages(p); onPaged?.(p.length);
    };
    measure();
    document.fonts?.ready.then(measure);
    return () => { alive = false; };
  }, [sig]);

  const doc = (
    <div className={portal ? "rc-doc rc-print-root" : "rc-doc"} style={vars}>
      {(pages && pages.flat().length === items.length ? pages : [items.map((_, i) => i)]).map((idxs, pi, all) => (
        <Page key={pi} r={r} idx={pi} total={all.length}>
          <Header r={r} logo={logo} first={pi === 0} colors={colors} />
          {(idxs.length > 0 || pi === 0) && <div className="rc-table"><THead />{idxs.map((i) => <Row key={i} it={items[i]} />)}</div>}
          {pi === all.length - 1 && <Tail r={r} company={company} colors={colors} />}
        </Page>
      ))}
    </div>
  );

  return (
    <>
      {/* medição invisível (mesma largura da página) */}
      <div className="rc-doc rc-measure" ref={m} aria-hidden="true" style={vars}>
        <section className="rc-page">
          <div className="rc-measure-first"><Header r={r} logo={logo} first colors={colors} /></div>
          <Header r={r} first={false} />
          <div className="rc-table rc-measure-rows"><THead />{items.map((it, i) => <Row key={i} it={it} />)}</div>
          <Tail r={r} company={company} colors={colors} />
        </section>
      </div>
      {portal ? (mounted ? createPortal(doc, document.body) : null) : (
        <div className="rc-scale" style={{ width: PAGE_W * scale, height: ((pages && pages.flat().length === items.length ? pages.length : 1) * (PAGE_H + 16) - 16) * scale }}>
          <div style={{ transform: `scale(${scale})`, transformOrigin: "top left", width: PAGE_W }}>{doc}</div>
        </div>
      )}
    </>
  );
}

/* PDF vetorial em qualidade de impressão (ver receiptPdf.js) */
const PDF_THEME = {
  border: "scallops", line: "#E4DCCB", beige: "#F1EADC",
  fonts: { Montserrat: [500, 600, 700], Lato: [400, 600, 700] },
  fallback: { title: "Montserrat", body: "Lato" },
};
// Margem de segurança: reduz a página por igual e centraliza, para impressoras que não imprimem até a borda
const MARGIN_MM = 6;
async function withMargin(blob, title) {
  const { PDFDocument } = await import("pdf-lib");
  const src = await PDFDocument.load(await blob.arrayBuffer());
  const out = await PDFDocument.create();
  const pages = await out.embedPages(src.getPages());
  const m = (MARGIN_MM * 72) / 25.4;
  for (const ep of pages) {
    const { width: w, height: h } = ep;
    const k = Math.min((w - 2 * m) / w, (h - 2 * m) / h);
    out.addPage([w, h]).drawPage(ep, { x: (w - w * k) / 2, y: (h - h * k) / 2, xScale: k, yScale: k });
  }
  if (title) out.setTitle(title);
  return new Blob([await out.save()], { type: "application/pdf" });
}
export async function buildReceiptPdf({ r, logo, company, brand, paper = "a4", margin = false }) {
  const { buildVectorPdf } = await import("./receiptPdf");
  const vars = brandVars(brand);
  const blob = await buildVectorPdf({
    r, logo, brand, vars, theme: PDF_THEME, paper,
    company: { ...COMPANY, ...(company || {}) },
    icons: { whatsapp: iconSrc("whatsapp", vars["--rc-g"], vars["--rc-bg"]), instagram: iconSrc("instagram", vars["--rc-g"], vars["--rc-bg"]) },
  });
  return margin ? withMargin(blob, `Recibo ${r.number || ""}`.trim()) : blob;
}
