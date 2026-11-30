// Transforma páginas de um PDF em imagens, NO APARELHO da administradora.
// O PDF em si nunca é enviado ao site: só as páginas escolhidas viram imagens.
const PDFJS = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js";
const WORKER = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";

let loading;
function lib() {
  if (window.pdfjsLib) return Promise.resolve(window.pdfjsLib);
  if (!loading) loading = new Promise((ok, bad) => {
    const s = document.createElement("script"); s.src = PDFJS; s.async = true;
    s.onload = () => { window.pdfjsLib.GlobalWorkerOptions.workerSrc = WORKER; ok(window.pdfjsLib); };
    s.onerror = () => { loading = null; bad(new Error("Não foi possível carregar o leitor de PDF. Verifique a internet.")); };
    document.head.appendChild(s);
  });
  return loading;
}

export async function openPdf(file) {
  if (!/pdf$/i.test(file.type) && !/\.pdf$/i.test(file.name)) throw new Error("Escolha um arquivo PDF.");
  const pdfjs = await lib();
  const url = URL.createObjectURL(file);
  const doc = await pdfjs.getDocument({ url, disableAutoFetch: true, disableStream: false }).promise;
  return { doc, pages: doc.numPages, close: () => { doc.destroy(); URL.revokeObjectURL(url); } };
}

const toBlob = (c, type, q) => new Promise((ok) => c.toBlob(ok, type, q));
async function encode(c, q) { return (await toBlob(c, "image/webp", q)) || toBlob(c, "image/jpeg", q); }

// marca d'água discreta gravada na própria imagem (protege mesmo se alguém salvar a página)
function watermark(ctx, w, h, text) {
  if (!text) return;
  const fs = Math.round(w / 22);
  ctx.save();
  ctx.font = `600 ${fs}px system-ui, sans-serif`; ctx.textAlign = "center"; ctx.textBaseline = "middle";
  ctx.fillStyle = "rgba(120,120,120,.10)";
  ctx.translate(w / 2, h / 2); ctx.rotate(-Math.PI / 6);
  const sx = ctx.measureText(text).width + fs * 4, sy = fs * 7, R = Math.hypot(w, h);
  for (let y = -R, r = 0; y < R; y += sy, r++) for (let x = -R + (r % 2) * sx / 2; x < R; x += sx) ctx.fillText(text, x, y);
  ctx.restore();
}

// desenha uma página: imagem nítida (largura ~1500px) + miniatura
export async function renderPage(doc, n, mark) {
  const page = await doc.getPage(n);
  const base = page.getViewport({ scale: 1 });
  const scale = Math.min(1500 / base.width, 2200 / base.height, 4);
  const vp = page.getViewport({ scale });
  const c = document.createElement("canvas"); c.width = Math.round(vp.width); c.height = Math.round(vp.height);
  const ctx = c.getContext("2d"); ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, c.width, c.height);
  await page.render({ canvasContext: ctx, viewport: vp }).promise;
  watermark(ctx, c.width, c.height, mark);
  const t = document.createElement("canvas"); const ts = 360 / c.width;
  t.width = 360; t.height = Math.round(c.height * ts);
  t.getContext("2d").drawImage(c, 0, 0, t.width, t.height);
  const [full, thumb] = await Promise.all([encode(c, 0.88), encode(t, 0.8)]);
  page.cleanup();
  return { full, thumb };
}
