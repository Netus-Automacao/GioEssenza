"use client";
// Pasta dos arquivos no computador da administradora (Chrome/Edge no computador).
// O painel guarda só a "autorização" da pasta neste navegador; nenhum PDF sai do computador.

const DB = "gio-pdf-folder", STORE = "h", KEY = "root";

export const folderSupported = () => typeof window !== "undefined" && "showDirectoryPicker" in window;

function idb() {
  return new Promise((res, rej) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE);
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}
async function idbGet() {
  const db = await idb();
  return new Promise((res) => { const t = db.transaction(STORE).objectStore(STORE).get(KEY); t.onsuccess = () => res(t.result || null); t.onerror = () => res(null); });
}
async function idbSet(v) {
  const db = await idb();
  return new Promise((res) => { const t = db.transaction(STORE, "readwrite").objectStore(STORE).put(v, KEY); t.onsuccess = () => res(); t.onerror = () => res(); });
}

export const getFolder = () => (folderSupported() ? idbGet().catch(() => null) : Promise.resolve(null));

// "granted" | "prompt" | "none"
export async function folderState() {
  const h = await getFolder();
  if (!h) return { state: "none", name: "" };
  try { return { state: await h.queryPermission({ mode: "read" }), name: h.name }; } catch { return { state: "prompt", name: h.name }; }
}

export async function connectFolder() {
  const h = await window.showDirectoryPicker({ id: "gio-miolos", mode: "read" });
  await idbSet(h);
  return h.name;
}

// Pede a permissão de leitura (precisa vir de um toque/clique)
export async function allowFolder() {
  const h = await getFolder();
  if (!h) return false;
  if ((await h.queryPermission({ mode: "read" })) === "granted") return true;
  return (await h.requestPermission({ mode: "read" })) === "granted";
}

const norm = (s) => (s || "").normalize("NFC").toLowerCase();

async function walk(dir, segs) {
  let d = dir;
  for (let i = 0; i < segs.length - 1; i++) d = await d.getDirectoryHandle(segs[i]);
  const fh = await d.getFileHandle(segs[segs.length - 1]);
  return fh.getFile();
}

// Acha o arquivo pelo caminho guardado (ex.: "1 - ARQUIVOS TRABALHOS/3 - ENCADERNAÇÃO/.../x.pdf"),
// valendo para a pasta escolhida ser a de cima, a do meio ou uma de dentro.
export async function readFromFolder(sourcePath) {
  const h = await getFolder();
  if (!h || !sourcePath) return null;
  const segs = sourcePath.split("/").filter(Boolean);
  const tries = [];
  const at = segs.findIndex((s) => norm(s) === norm(h.name));
  if (at >= 0) tries.push(segs.slice(at + 1));
  for (let i = 0; i < segs.length - 1; i++) tries.push(segs.slice(i));
  for (const t of tries) {
    if (!t.length) continue;
    try { return await walk(h, t); } catch { /* tenta o próximo */ }
  }
  return null;
}

// Caminho de um arquivo escolhido dentro da pasta conectada (para achar de novo depois)
export async function pathInFolder(fileHandle) {
  const h = await getFolder();
  if (!h || !fileHandle) return "";
  try { const r = await h.resolve(fileHandle); return r ? [h.name, ...r].join("/") : ""; } catch { return ""; }
}

// Escolher o PDF já abrindo dentro da pasta conectada (guarda o caminho)
export async function pickPdfInFolder() {
  const h = await getFolder();
  const [fh] = await window.showOpenFilePicker({ id: "gio-miolo-pdf", startIn: h || "documents", types: [{ description: "PDF", accept: { "application/pdf": [".pdf"] } }] });
  const file = await fh.getFile();
  return { file, path: await pathInFolder(fh) };
}
