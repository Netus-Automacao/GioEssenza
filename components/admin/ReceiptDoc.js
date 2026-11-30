"use client";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { brl, titleFamily, bodyFamily } from "@/lib/data";
import { fmtDate, orderCode, parseMoney } from "@/lib/sales";

// Folha A4 em pixels CSS (96 dpi): 210 × 297 mm
export const PAGE_W = 794;
export const PAGE_H = 1123;
const BOTTOM = 70; // faixa inferior + aviso + número da página

export const COMPANY = {
  name: "Gio Essenza",
  slogan: "Papelaria com Significado",
  owner: "Giovana Bonemberger Moreira",
  address: "Rua João Ubaldo Ribeiro, 1177, Fazenda Rio Grande – PR",
  cep: "83825-293",
  whatsapp: "(41) 98715-2125",
  instagram: "@gio.gio.essenza",
};

const SIG_FONT = "https://fonts.googleapis.com/css2?family=Great+Vibes&display=swap";
function useSignatureFont() {
  useEffect(() => {
    if (document.querySelector(`link[href="${SIG_FONT}"]`)) return;
    const l = document.createElement("link"); l.rel = "stylesheet"; l.href = SIG_FONT; document.head.appendChild(l);
  }, []);
}

function Header({ r, brand, logo, first }) {
  if (!first) {
    return (
      <div className="rc-head-cont">
        <span>Recibo de pedido · Nº {r.number || "—"}</span><span>{r.customer} · continuação</span>
      </div>
    );
  }
  return (
    <>
      <div className="rc-band">
        <div className="rc-band-txt">
          <h1>RECIBO DE PEDIDO</h1>
          <p>{COMPANY.name} · {COMPANY.slogan}</p>
        </div>
        <div className="rc-scallops">{Array.from({ length: 19 }).map((_, i) => <i key={i} />)}</div>
        {logo && <div className="rc-logo"><img src={logo} alt="" crossOrigin="anonymous" /></div>}
      </div>
      <div className="rc-info">
        <div>
          <span className="rc-label">Identificação do cliente</span>
          <strong className="rc-client">{r.customer || "—"}</strong>
          <span className="rc-line"><b>Telefone:</b> {r.phone || "não informado"}</span>
        </div>
        <dl className="rc-meta">
          <div className="rc-num"><dt>Número</dt><dd>{r.number || "a gerar"}</dd></div>
          <div><dt>Data do pedido</dt><dd>{fmtDate(r.order_date)}</dd></div>
          <div><dt>Data de emissão</dt><dd>{fmtDate(r.issue_date)}</dd></div>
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

function Tail({ r, signature, company }) {
  const c = { ...COMPANY, ...(company || {}) };
  return (
    <div className="rc-tail">
      <div className="rc-total"><span>Total do pedido</span><strong>{brl(parseMoney(r.total))}</strong></div>
      {r.notes?.trim() && <p className="rc-notes"><b>Observações:</b> {r.notes}</p>}
      <div className="rc-foot">
        <div className="rc-company">
          <p className="rc-thanks">Obrigada pela preferência!</p>
          <p><b>{c.name} — {c.slogan}</b></p>
          <p>Responsável: {c.owner}</p>
          <p>{c.address}</p>
          <p>CEP: {c.cep}</p>
          <p>WhatsApp: {c.whatsapp} · Instagram: {c.instagram}</p>
        </div>
        <div className="rc-sign">
          <div className="rc-sign-mark">
            {signature ? <img src={signature} alt="" crossOrigin="anonymous" /> : <span className="rc-script">{c.owner}</span>}
          </div>
          <div className="rc-sign-line" />
          <strong>{c.owner}</strong>
          <span>{c.name}</span>
          <span>{c.slogan}</span>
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
        <p>Recibo comercial emitido por {COMPANY.name}. Este documento não substitui nota fiscal.{total > 1 ? `  ·  Página ${idx + 1} de ${total}` : ""}</p>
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

export default function ReceiptDocument({ r, logo, signature, company, brand, scale = 1, portal = false, onPaged }) {
  useSignatureFont();
  const vars = brandVars(brand);
  const m = useRef();
  const [pages, setPages] = useState(null);
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const items = r.items || [];
  const sig = JSON.stringify([items, r.customer, r.phone, r.notes, r.total, r.order_number, r.number, signature, company]);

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
          <Header r={r} logo={logo} first={pi === 0} />
          {(idxs.length > 0 || pi === 0) && <div className="rc-table"><THead />{idxs.map((i) => <Row key={i} it={items[i]} />)}</div>}
          {pi === all.length - 1 && <Tail r={r} signature={signature} company={company} />}
        </Page>
      ))}
    </div>
  );

  return (
    <>
      {/* medição invisível (mesma largura da página) */}
      <div className="rc-doc rc-measure" ref={m} aria-hidden="true" style={vars}>
        <section className="rc-page">
          <div className="rc-measure-first"><Header r={r} logo={logo} first /></div>
          <Header r={r} first={false} />
          <div className="rc-table rc-measure-rows"><THead />{items.map((it, i) => <Row key={i} it={it} />)}</div>
          <Tail r={r} signature={signature} company={company} />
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

/* PDF: cada página vira uma imagem nítida (2×) em uma folha A4 */
export async function buildReceiptPdf(root) {
  const [{ default: html2canvas }, { jsPDF }] = await Promise.all([import("html2canvas"), import("jspdf")]);
  await document.fonts?.ready;
  const imgs = [...root.querySelectorAll("img")];
  await Promise.all(imgs.map((im) => (im.complete ? null : new Promise((ok) => { im.onload = ok; im.onerror = ok; }))));
  const pdf = new jsPDF({ unit: "mm", format: "a4", compress: true });
  const pages = [...root.querySelectorAll(".rc-page")];
  for (let i = 0; i < pages.length; i++) {
    const canvas = await html2canvas(pages[i], { scale: 2, useCORS: true, backgroundColor: "#FFFFFF", logging: false, width: PAGE_W, height: PAGE_H, windowWidth: PAGE_W, scrollX: 0, scrollY: 0,
      onclone: (d) => { const rt = d.querySelector(".rc-print-root"); if (rt) { rt.style.left = "0"; rt.style.top = "0"; } } });
    if (i) pdf.addPage();
    pdf.addImage(canvas.toDataURL("image/jpeg", 0.93), "JPEG", 0, 0, 210, 297);
  }
  return pdf.output("blob");
}
