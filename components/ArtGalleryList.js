import Foto from "@/components/Foto";
import Link from "next/link";

// lista de galerias agrupadas por "grupo" (título por grupo); galerias sem grupo ficam por último, sem título.
// Com onOpen, os cartões viram botões (usado na escolha da arte dentro da página do produto).
export default function ArtGalleryList({ gals, unit = "modelo(s)", plain = false, onOpen }) {
  const groups = [];
  for (const g of gals) {
    const name = (g.grupo || "").trim();
    let grp = groups.find((x) => x.name === name);
    if (!grp) { grp = { name, items: [] }; groups.push(grp); }
    grp.items.push(g);
  }
  // grupos e galerias em ordem alfabética; sem grupo vai para o fim
  const abc = (a, b) => String(a || "").localeCompare(String(b || ""), "pt-BR", { sensitivity: "base", numeric: true });
  groups.sort((a, b) => (a.name ? 0 : 1) - (b.name ? 0 : 1) || abc(a.name, b.name));
  for (const g of groups) g.items.sort((a, b) => abc(a.title, b.title));
  const titled = !plain && groups.some((x) => x.name);
  return groups.map((grp) => (
    <div key={grp.name || "_"} className="art-group">
      {titled && <h2 className="art-group-title">{grp.name || "Mais artes"}</h2>}
      <div className="art-gals">
        {grp.items.map((g) => {
          const inner = (
            <>
              <div className={`art-gal-covers n${Math.min(g.covers.length, 4)}`}>
                {g.covers.length ? g.covers.map((u, i) => <Foto key={i} src={u} alt="" loading="lazy" />) : <span className="ph">{g.title.charAt(0)}</span>}
              </div>
              <strong>{g.title}</strong>
              <span>{g.count} {unit}</span>
            </>
          );
          return onOpen
            ? <button key={g.id} type="button" className="art-gal" onClick={() => onOpen(g)}>{inner}</button>
            : <Link key={g.id} href={`/artes/${g.id}`} className="art-gal">{inner}</Link>;
        })}
      </div>
    </div>
  ));
}
