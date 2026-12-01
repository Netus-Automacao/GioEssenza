import Link from "next/link";
import ArtGalleryList from "@/components/ArtGalleryList";
import { getSettings, getArtGalleries } from "@/lib/server";
import { cssVars } from "@/lib/data";
export const dynamic = "force-dynamic";
export const metadata = { title: "Artes disponíveis" };

export default async function Page() {
  const [s, gals] = await Promise.all([getSettings(), getArtGalleries()]);
  const title = s.arts?.title || "Artes disponíveis";
  return (
    <main className="cat" style={cssVars(s.colors, s.fonts, s.shadow)}>
      <nav className="pbar"><Link href="/" className="nav-btn">Voltar</Link></nav>
      <section className="block arts">
        <h1 className="sec-title">{title}</h1>
        <p className="arts-lead">Escolha a galeria e veja os modelos disponíveis para personalização.</p>
        {gals.length === 0 ? <p className="empty">Em breve, novas artes por aqui.</p> : (
          <ArtGalleryList gals={gals} unit="modelo(s)" />
        )}
      </section>
    </main>
  );
}
