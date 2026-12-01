import Link from "next/link";

// lista de galerias agrupadas por "grupo" (título por grupo); galerias sem grupo ficam por último, sem título
export default function ArtGalleryList({ gals, unit = "modelo(s)", plain = false }) {
  const groups = [];
  for (const g of gals) {
    const name = (g.grupo || "").trim();
    let grp = groups.find((x) => x.name === name);
    if (!grp) { grp = { name, items: [] }; groups.push(grp); }
    grp.items.push(g);
  }
  // sem grupo vai para o fim
  groups.sort((a, b) => (a.name ? 0 : 1) - (b.name ? 0 : 1));
  const titled = !plain && groups.some((x) => x.name);
  return groups.map((grp) => (
    <div key={grp.name || "_"} className="art-group">
      {titled && <h2 className="art-group-title">{grp.name || "Mais artes"}</h2>}
      <div className="art-gals">
        {grp.items.map((g) => (
          <Link key={g.id} href={`/artes/${g.id}`} className="art-gal">
            <div className={`art-gal-covers n${Math.min(g.covers.length, 4)}`}>
              {g.covers.length ? g.covers.map((u, i) => <img key={i} src={u} alt="" loading="lazy" />) : <span className="ph">{g.title.charAt(0)}</span>}
            </div>
            <strong>{g.title}</strong>
            <span>{g.count} {unit}</span>
          </Link>
        ))}
      </div>
    </div>
  ));
}
