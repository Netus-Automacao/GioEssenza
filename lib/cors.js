/* Imagens usadas em canvas precisam de resposta com CORS. O R2 só envia esse cabeçalho quando o
   navegador pede; se a mesma foto já estiver no cache sem ele, o canvas falha. O parâmetro separa as duas cópias. */
const BASE = (process.env.NEXT_PUBLIC_R2_PUBLIC_URL || "").replace(/\/+$/, "");
export const corsUrl = (u) => (BASE && typeof u === "string" && u.startsWith(BASE + "/") && !u.includes("?") ? `${u}?cors=1` : u);
