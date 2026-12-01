import { DEFAULT_MOCKUPS } from "./mockup";

/* pastas de artes: etiquetas (aba de etiquetas do site), canecas (mockup de caneca) e encadernação (o resto) */
export const ART_FOLDERS = [
  { id: "encadernacao", name: "Encadernação", desc: "Agendas, cadernetas, blocos e demais capas." },
  { id: "etiquetas", name: "Etiquetas escolares", desc: "Galerias da aba “Artes para etiqueta escolar”." },
  { id: "canecas", name: "Canecas", desc: "Galerias com mockup de caneca." },
];
export const folderOf = (g, types = DEFAULT_MOCKUPS) =>
  g.section === "etiquetas" ? "etiquetas" : ((types || DEFAULT_MOCKUPS).find((t) => t.id === g.mockup)?.kind === "mug" ? "canecas" : "encadernacao");
