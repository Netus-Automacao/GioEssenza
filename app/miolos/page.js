import Link from "next/link";
import { getSettings, getMiolos } from "@/lib/server";
import { cssVars } from "@/lib/data";
import MioloBrowser from "@/components/MioloBrowser";
export const dynamic = "force-dynamic";
export const metadata = { title: "Miolos disponíveis" };

export default async function Page({ searchParams }) {
  const [s, list] = await Promise.all([getSettings(), getMiolos()]);
  const title = s.miolos?.title || "Miolos disponíveis";
  return (
    <main className="cat" style={cssVars(s.colors, s.fonts, s.shadow)}>
      <nav className="pbar"><Link href="/" className="nav-btn">Voltar</Link></nav>
      <section className="block arts">
        <h1 className="sec-title">{title}</h1>
        <p className="arts-lead">Escolha o produto, abra o modelo e folheie as páginas para ver como é por dentro.</p>
        <MioloBrowser list={list} initial={searchParams?.p || ""} whatsapp={s.whatsapp} />
      </section>
    </main>
  );
}
