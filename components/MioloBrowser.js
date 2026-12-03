import Link from "next/link";
import { groupMiolos } from "@/lib/miolos";

// Vitrine: grupos com título e um cartão por produto (mesmo formato de "Artes disponíveis").
export default function MioloBrowser({ list }) {
  if (!list.length) return <p className="empty">Em breve, os modelos de miolo por aqui.</p>;
  const groups = groupMiolos(list);
  return groups.map((g) => (
    <div key={g.name} className="art-group">
      <h2 className="art-group-title">{g.name}</h2>
      <div className="art-gals">
        {g.products.map((p) => (
          <Link key={p.slug} href={`/miolos/${p.slug}`} className="art-gal mi-prod">
            <div className={`art-gal-covers n${Math.min(p.covers.length, 4)}`}>
              {p.covers.length ? p.covers.map((u, i) => <img key={i} src={u} alt="" loading="lazy" draggable={false} />) : <span className="ph">{p.name.charAt(0)}</span>}
            </div>
            <strong>{p.name}</strong>
            <span>{p.count} {p.count === 1 ? "modelo" : "modelos"}</span>
          </Link>
        ))}
      </div>
    </div>
  ));
}
