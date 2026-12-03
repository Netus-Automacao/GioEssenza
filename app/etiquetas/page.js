import Link from "next/link";
import ArtSearchList from "@/components/ArtSearchList";
import { getSettings, getArtGalleries } from "@/lib/server";
import { cssVars } from "@/lib/data";
export const dynamic = "force-dynamic";
export const metadata = { title: "Artes para etiqueta escolar" };

export default async function Page() {
  const [s, gals] = await Promise.all([getSettings(), getArtGalleries("etiquetas")]);
  const title = s.etiquetas?.title || "Artes para etiqueta escolar";
  return (
    <main className="cat" style={cssVars(s.colors, s.fonts, s.shadow)}>
      <nav className="pbar"><Link href="/artes-disponiveis" className="nav-btn">Voltar</Link></nav>
      <section className="block arts">
        <h1 className="sec-title">{title}</h1>
        <p className="arts-lead">Escolha a categoria e veja os temas disponíveis para as etiquetas escolares.</p>
        {gals.length === 0 ? <p className="empty">Em breve, novas artes por aqui.</p> : (
          <ArtSearchList gals={gals} unit="tema(s)" placeholder="Buscar tema (ex.: futebol, princesa)" />
        )}
      </section>
    </main>
  );
}
