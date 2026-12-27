import { nowSP, holidayToday } from "./holidays";
export const DAYS = ["Domingo", "Segunda-feira", "Terça-feira", "Quarta-feira", "Quinta-feira", "Sexta-feira", "Sábado"];

const weekday = (open) => ({ open, start: "09:00", end: "19:00" });

export const DEFAULT_SETTINGS = {
  active: true,
  name: "Gio Essenza",
  slogan: "Papelaria com Significado",
  whatsapp: "5541987152125",
  whatsapp_enabled: true,
  description: "Agendas, cadernetas, planners e cadernos encadernados à mão, com capa personalizada no tema que você escolher.",
  logo: "",
  logo_original: "",
  logo_size: 185,
  public_url: "",
  address: "",
  links: [{ type: "instagram", label: "Instagram", url: "https://www.instagram.com/gio.essenza" }],
  banner: { enabled: true, type: "color", color: "#55663C", image: "", title: "Ideias que ganham forma, momentos com mais significado.", subtitle: "", title_size: 26, title_color: "#FFFFFF", title_shadow: true, shadow_color: "#000000", shadow_strength: 35 },
  reviews: { enabled: true, title: "O que nossos clientes estão", highlight: "comentando", titleWeight: "400", titleFont: "body", highlightWeight: "700", highlightFont: "title", items: [],
    // quadro do Google ao lado dos comentários (nota + avaliações verificadas + botão para avaliar)
    google: { on: true, rating: "5,0", reviewUrl: "", viewUrl: "" } },
  about: { enabled: true, title: "Quem está por trás da Gio Essenza", text: "", photo: "" },
  featured: { title: "Queridinhos dos clientes 💚", subtitle: "Os que mais saem por aqui — feitos com todo carinho" },
  policies: { title: "Políticas da loja", text: "" },
  // aviso na página do produto com arte inclusa: alterações grátis por produto e valor de cada alteração extra
  artExtra: { on: true, price: 8 },
  order_msgs: {
    aprovado: "Olá, {nome}! 😊\nSeu pedido na *Gio Essenza* foi *aprovado*. Em breve iniciaremos a produção.\n\nQualquer dúvida, estou à disposição.",
    producao: "Olá, {nome}! ✨\nSeu pedido na *Gio Essenza* está *em produção*. Assim que ficar pronto, aviso você por aqui.",
    pronto: "Olá, {nome}! 🎉\nSeu pedido na *Gio Essenza* foi *concluído* e está pronto.\n\nVamos combinar o dia e o horário?",
    entregue: "Olá, {nome}! 💚\nSeu pedido foi *entregue*. Obrigada pela confiança na *Gio Essenza*!",
    cancelado: "Olá, {nome}.\nSeu pedido na *Gio Essenza* foi *cancelado*. Se tiver alguma dúvida, estou à disposição.",
  },
  payments: { show: true, pix: true, credit_link: true, debit: true, cash: true, half: true, full: true, note: "" },
  colors: { primary: "#55663C", accent: "#A9B98C", background: "#FBF7F0", text: "#3D4A2A", title: "#3F5226" },
  fonts: { title: "Playfair Display", body: "Figtree", titleWeight: "700" },
  shadow: { color: "#000000", strength: 28 },
  hours: { show: true, holiday: { show: true, open: false, start: "09:00", end: "13:00", carnaval: true, corpus: true, custom: "26/01 Aniversário de Fazenda Rio Grande\n24/12 Véspera de Natal\n31/12 Véspera de Ano-Novo" }, days: [weekday(false), weekday(true), weekday(true), weekday(true), weekday(true), weekday(true), weekday(false)] },
  delivery: {
    app: true, pickup: true,
    app_text: "Uber ou 99 Entregas, solicitado pelo cliente, de terça a sexta-feira, das 15h às 19h, com agendamento prévio.",
    pickup_text: "Retirada pessoalmente de terça a sexta-feira, das 15h às 19h, com agendamento prévio.",
  },
};

export function withDefaults(s) {
  const d = DEFAULT_SETTINGS;
  s = s || {};
  return {
    ...d, ...s,
    banner: { ...d.banner, ...(s.banner || {}) },
    colors: { ...d.colors, ...(s.colors || {}) },
    fonts: { ...d.fonts, ...(s.fonts || {}) },
    shadow: { ...d.shadow, ...(s.shadow || {}) },
    about: { ...d.about, ...(s.about || {}) },
    reviews: { ...d.reviews, ...(s.reviews || {}), google: { ...d.reviews.google, ...(s.reviews?.google || {}) } },
    policies: { ...d.policies, ...(s.policies || {}) },
    featured: { ...d.featured, ...(s.featured || {}) },
    artExtra: { ...d.artExtra, ...(s.artExtra || {}) },
    payments: { ...d.payments, ...(s.payments || {}) },
    order_msgs: { ...d.order_msgs, ...(s.order_msgs || {}) },
    hours: { ...d.hours, ...(s.hours || {}), holiday: { ...d.hours.holiday, ...(s.hours?.holiday || {}) }, days: s.hours?.days?.length === 7 ? s.hours.days : d.hours.days },
    delivery: { ...d.delivery, ...(s.delivery || {}) },
  };
}

export const brl = (v) => Number(v || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

export function waLink(number, text) {
  let n = String(number || "").replace(/\D/g, "");
  if (n.length === 10 || n.length === 11) n = "55" + n; // número no padrão (41) 99999-9999
  return `https://api.whatsapp.com/send?phone=${n}${text ? `&text=${encodeURIComponent(text)}` : ""}`;
}

export function hourLabel(t) {
  const [h, m] = String(t).split(":");
  return `${Number(h)}h${m && m !== "00" ? m : ""}`;
}

export function openStatus(hours, now) {
  const { wd, t } = nowSP(now);
  // em feriado vale o horário de feriado (normalmente fechado)
  const d = holidayToday(hours.holiday, now) ? hours.holiday : hours.days[wd];
  return !!(d && d.open && t >= d.start && t < d.end);
}

export const hasPromo = (p) => p.promo_price !== null && p.promo_price !== undefined && p.promo_price !== "" && Number(p.promo_price) < Number(p.price);
export const basePrice = (p) => (hasPromo(p) ? Number(p.promo_price) : Number(p.price));
export const productAvailable = (p) => !p.stock_enabled || Number(p.stock) > 0;
export const valueAvailable = (p, v) => v.available !== false && !(p.stock_enabled && v.stock !== "" && v.stock !== null && v.stock !== undefined && Number(v.stock) <= 0);

/* ---------- cores ---------- */
export function hexToRgbArr(hex) {
  const h = hex.replace("#", "");
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
}
export const hexToRgb = (hex) => `rgb(${hexToRgbArr(hex).join(", ")})`;
export function parseColor(v) {
  v = String(v).trim();
  let m = v.match(/^#?([0-9a-f]{3})$/i);
  if (m) return ("#" + m[1].split("").map((c) => c + c).join("")).toUpperCase();
  m = v.match(/^#?([0-9a-f]{6})$/i);
  if (m) return ("#" + m[1]).toUpperCase();
  m = v.match(/^(?:rgb\()?\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})\s*\)?$/i);
  if (m && m.slice(1).every((n) => Number(n) <= 255)) return ("#" + m.slice(1).map((n) => Number(n).toString(16).padStart(2, "0")).join("")).toUpperCase();
  return null;
}
function lum(hex) {
  return hexToRgbArr(hex).map((c) => { c /= 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; })
    .reduce((a, c, i) => a + c * [0.2126, 0.7152, 0.0722][i], 0);
}
export function contrast(a, b) {
  const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m);
  return (x + 0.05) / (y + 0.05);
}
export const FONTS = {
  "Tenor Sans": [400], "Playfair Display": [400, 500, 600, 700, 800], "Cormorant Garamond": [400, 500, 600, 700], "Lora": [400, 500, 600, 700],
  "Libre Baskerville": [400, 700], "Cinzel": [400, 500, 600, 700], "Marcellus": [400], "DM Serif Display": [400],
  "Montserrat": [400, 500, 600, 700, 800], "Poppins": [400, 500, 600, 700], "Raleway": [400, 500, 600, 700],
  "Quicksand": [400, 500, 600, 700], "Nunito": [400, 500, 600, 700, 800], "Figtree": [400, 500, 600, 700],
  "Lato": [400, 700], "Open Sans": [400, 500, 600, 700], "Dancing Script": [400, 500, 600, 700],
};
export const BODY_FONTS = ["Tenor Sans", "Figtree", "Nunito", "Lato", "Open Sans", "Poppins", "Montserrat", "Raleway", "Quicksand", "Lora"];
export const WEIGHT_LABEL = { 400: "Normal", 500: "Médio", 600: "Seminegrito", 700: "Negrito", 800: "Extranegrito" };
export function fontsHref(families) {
  const q = [...new Set(families)].filter((f) => FONTS[f]).map((f) => `family=${f.replace(/ /g, "+")}:wght@${FONTS[f].join(";")}`).join("&");
  return `https://fonts.googleapis.com/css2?${q}&display=swap`;
}

/* fontes enviadas pela loja (arquivo próprio) */
export const titleFamily = (f) => (f.titleFile ? "GioTitulo" : f.title);
export const bodyFamily = (f) => (f.bodyFile ? "GioTexto" : f.body);
export function fontFaceCss(f = {}) {
  const fmt = (u) => ({ woff2: "woff2", woff: "woff", ttf: "truetype", otf: "opentype" }[u.split("?")[0].split(".").pop().toLowerCase()] || "truetype");
  return [f.titleFile && `@font-face{font-family:'GioTitulo';src:url('${f.titleFile}') format('${fmt(f.titleFile)}');font-display:swap}`,
    f.bodyFile && `@font-face{font-family:'GioTexto';src:url('${f.bodyFile}') format('${fmt(f.bodyFile)}');font-display:swap}`].filter(Boolean).join("");
}

export function cssVars(c, f = DEFAULT_SETTINGS.fonts, sh = DEFAULT_SETTINGS.shadow) {
  const [r, g, b] = hexToRgbArr(sh.color || "#000000");
  const a = Math.max(0, Math.min(100, Number(sh.strength) || 0)) / 100;
  return {
    "--sh1": `rgba(${r},${g},${b},${a.toFixed(3)})`, "--sh2": `rgba(${r},${g},${b},${(a * 0.45).toFixed(3)})`,
    "--f-display": `'${titleFamily(f)}', Georgia, serif`, "--f-body": `'${bodyFamily(f)}', system-ui, sans-serif`,
    "--title-weight": f.titleWeight, "--title": c.title || c.primary,
    "--primary": c.primary, "--accent": c.accent, "--bg": c.background, "--text": c.text,
    "--on-primary": contrast(c.primary, "#FFFFFF") >= contrast(c.primary, "#1F2416") ? "#FFFFFF" : "#1F2416",
  };
}

/* ---------- v2: preço, estoque, venda, especificações ---------- */
export const filled = (v) => v !== undefined && v !== null && v !== false && String(v).trim() !== "" && String(v).trim() !== "0";

export function unitPrice(p, sel = {}, opt = {}) {
  let v = basePrice(p);
  (p.variations || []).forEach((g, gi) => {
    const val = g.values[sel[gi]];
    if (val && val.price !== "" && val.price != null) v = g.price_mode === "add" ? v + Number(val.price) : Number(val.price);
  });
  (p.options || []).forEach((g, gi) => (opt[gi] || []).forEach((ci) => { v += Number(g.choices[ci]?.extra || 0); }));
  return Math.max(0, v);
}

export function maxQty(p, sel = {}) {
  if (!p.stock_enabled) return null;
  let m = Number(p.stock) || 0;
  (p.variations || []).forEach((g, gi) => {
    const v = g.values[sel[gi]];
    if (v && v.stock !== "" && v.stock != null) m = Math.min(m, Number(v.stock));
  });
  return m;
}

export const kitUnit = (p) => (p.kit_unit || p.specs?.kit?.unit || "unidades").trim() || "unidades";
export const kitOptions = (p) => (p.specs?.kit?.options || []).filter((o) => Number(o.qty) > 0);
export function saleLabel(p, qty = 1) {
  if (p.sale_type === "kit" && Number(p.kit_qty) > 0) return `${qty} kit${qty > 1 ? "s" : ""} com ${p.kit_qty} ${kitUnit(p)}`;
  if (p.sale_type === "other" && filled(p.sale_note)) return `${qty} × ${p.sale_note}`;
  return `${qty} unidade${qty > 1 ? "s" : ""}`;
}
export function saleBadge(p) {
  if (p.sale_type === "kit") {
    const ops = kitOptions(p);
    if (ops.length > 1) return `Kits com ${ops.map((o) => o.qty).join(", ").replace(/, (\d+)$/, " ou $1")} ${kitUnit(p)}`;
    const q = ops[0]?.qty || p.kit_qty;
    if (Number(q) > 0) return `Kit com ${q} ${kitUnit(p)}`;
  }
  return p.sale_type === "other" && filled(p.sale_note) ? p.sale_note : "";
}

export function specSections(s = {}) {
  const out = [];
  const d = s.dimensions || {};
  const dims = [["Altura", "altura"], ["Largura", "largura"], ["Profundidade", "profundidade"], ["Comprimento", "comprimento"], ["Diâmetro", "diametro"], ["Espessura", "espessura"]]
    .filter(([, k]) => filled(d[k])).map(([l, k]) => `${l}: ${String(d[k]).replace(".", ",")} cm`);
  if (filled(d.outras)) dims.push(d.outras);
  if (dims.length) out.push({ title: "Dimensões", items: dims });

  const mat = [];
  const paper = (label, m, extra = []) => {
    if (!m || m.uses === false) return;
    const parts = [m.tipo, filled(m.gramatura) && `${m.gramatura} g/m²`, ...extra.map(([l, v]) => filled(v) && (l ? `${l}: ${v}` : v))].filter(filled);
    if (parts.length || filled(m.obs)) mat.push(`${label}: ${parts.join(", ")}${filled(m.obs) ? `${parts.length ? " — " : ""}${m.obs}` : ""}`);
  };
  paper("Miolo", s.miolo, [["", s.miolo?.aplicacao]]);
  paper("Capa", s.capa, [["", s.capa?.aplicacao]]);
  // materiais: só o que foi escrito, sem o nome dos campos
  const mats = [...(s.materiais || []), ...(s.principal && !(s.materiais || []).length ? [s.principal] : [])];
  mats.forEach((m) => {
    const t = [m.tipo, filled(m.gramatura) && `${m.gramatura} g/m²`, m.finalidade, m.obs].filter(filled).join(", ");
    if (t) mat.push(t);
  });
  if (mat.length) out.push({ title: "Materiais", items: mat });

  const fin = [];
  const L = s.laminacao || {};
  if (L.has === "sim") fin.push(`Laminação ${(LAM_TIPOS[L.tipo] || LAM_TIPOS.fosca).toLowerCase()}${filled(L.obs) ? ` — ${L.obs}` : ""}`);
  if (filled(s.estrutura)) fin.push(s.estrutura);
  const E = s.encadernacao || {};
  if (filled(E.tipo)) fin.push(`${E.tipo}${filled(E.cor) ? ` ${E.cor}` : ""}`);
  (s.acessorios || []).filter(filled).forEach((a) => fin.push(a));
  if (filled(s.outros_acabamentos)) fin.push(s.outros_acabamentos);
  if (fin.length) out.push({ title: "Acabamento", items: fin });

  const A = s.arte || {};
  const art = [];
  if (A.tipo === "inclusa") art.push(`Arte inclusa${filled(A.alteracoes) ? `, com até ${A.alteracoes} ${Number(A.alteracoes) === 1 ? "alteração" : "alterações"}` : ""}`);
  if (A.tipo === "nao") art.push("Arte não inclusa");
  if (filled(A.obs)) art.push(A.obs);
  if (art.length) out.push({ title: "Arte", items: art });
  return out;
}

export const DEFAULT_IMPORTANT = "Pode haver variação de cores de até 10% em relação ao monitor do computador, tablet ou celular, o que não caracteriza defeito de impressão.";
export const importantText = (p) => (p.specs?.importante === undefined ? DEFAULT_IMPORTANT : p.specs.importante);

export function paymentLists(p) {
  const methods = [p.pix && "Pix", p.credit_link && "Cartão de crédito via link de pagamento (possui taxa da operadora)", p.debit && "Cartão de débito", p.cash && "Dinheiro"].filter(Boolean);
  const conditions = [p.half && "Sinal de 50% na confirmação do pedido e 50% na retirada", p.full && "Pagamento integral na confirmação do pedido"].filter(Boolean);
  return { methods, conditions };
}
export const PRAZO_NOTE = "É necessário verificar a disponibilidade da agenda da semana.";

// link de avaliação do Google: o do quadro de avaliações ou, se vazio, o botão "Nos avalie no Google" dos links
export const isGoogleLink = (l) => l?.type === "avaliacao" || (l?.type === "link" && /avali|review|google|g\.page/i.test(`${l.label} ${l.url}`));
export function googleReview(s) {
  const g = s.reviews?.google || {};
  const review = (g.reviewUrl || (s.links || []).find((l) => l.url && isGoogleLink(l))?.url || "").trim();
  const view = (g.viewUrl || review.replace(/\/review\/?$/, "")).trim();
  return { on: g.on !== false && !!review, rating: g.rating || "5,0", review, view };
}

// tipos de laminação (cadastro do produto); sem tipo = fosca. "soft" é o antigo "fosca soft touch".
export const LAM_TIPOS = { fosca: "Fosca", brilho: "Brilho comum", glitter: "Glitter", holografica: "Holográfica" };

// aviso de alterações de arte (produto com arte inclusa)
// "Cliente envia a arte": a arte pronta vem do cliente (pelo site ou WhatsApp); criar a arte é cobrado à parte
export function artSend(p) {
  const A = p?.specs?.arte || {};
  if (A.tipo !== "envio") return null;
  const num = (v, d) => (v === "" || v == null || isNaN(Number(v)) ? d : Number(v));
  return { fee: num(A.fee, 12), n: Math.max(0, parseInt(A.alteracoes, 10) || 2), extra: num(A.extra, 8) };
}

export function artExtraNote(p, s) {
  const A = p?.specs?.arte || {}, X = s?.artExtra || {};
  if (A.tipo !== "inclusa" || X.on === false) return null;
  const n = Math.max(1, parseInt(A.alteracoes, 10) || 2), price = Number(X.price) || 0;
  return { n, next: n + 1, price };
}

