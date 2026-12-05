import { DEFAULT_MOCKUPS } from "./mockup";

/* pastas de artes: etiquetas (aba de etiquetas do site), canecas (mockup de caneca) e encadernação (o resto) */
export const ART_FOLDERS = [
  { id: "encadernacao", name: "Encadernação", desc: "Agendas, cadernetas, blocos e demais capas.", art: "a arte da capa" },
  { id: "etiquetas", name: "Etiquetas escolares", desc: "Galerias da aba “Artes para etiqueta escolar”.", art: "a arte das etiquetas" },
  { id: "canecas", name: "Canecas", desc: "Galerias com mockup de caneca.", art: "a arte da caneca" },
];
export const folderOf = (g, types = DEFAULT_MOCKUPS) =>
  g.section === "etiquetas" ? "etiquetas" : ((types || DEFAULT_MOCKUPS).find((t) => t.id === g.mockup)?.kind === "mug" ? "canecas" : "encadernacao");

/* texto da escolha de arte na página do produto: o do cadastro (“Texto da escolha de arte”) ou o padrão da pasta */
export const artWhat = (specs) => String(specs?.art_label || "").trim() || ART_FOLDERS.find((f) => f.id === specs?.art_folder)?.art || "a arte";
export const artTitle = (what) => { const t = what.replace(/^(a|o|as|os)\s+/i, ""); return t.charAt(0).toUpperCase() + t.slice(1); };
