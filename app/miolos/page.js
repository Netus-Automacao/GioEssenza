import Link from "next/link";
import { redirect } from "next/navigation";
import { getSettings, getMiolos } from "@/lib/server";
import { cssVars } from "@/lib/data";
import { slugify } from "@/lib/miolos";
import MioloBrowser from "@/components/MioloBrowser";
export const dynamic = "force-dynamic";
export const metadata = { title: "Miolos disponíveis" };

export default async function Page({ searchParams }) {
  if (searchParams?.p) redirect(`/miolos/${slugify(searchParams.p)}`); // links antigos (?p=Produto)
  const [s, list] = await Promise.all([getSettings(), getMiolos()]);
  const title = s.miolos?.title || "Miolos disponíveis";
  return (
    <main className="cat" style={cssVars(s.colors, s.fonts, s.shadow)}>
      <nav className="pbar"><Link href="/artes-disponiveis" className="nav-btn">Voltar</Link></nav>
      <section className="block arts">
        <h1 className="sec-title">{title}</h1>
        <p className="arts-lead">Escolha o produto para ver os modelos e folhear as páginas por dentro.</p>
        <MioloBrowser list={list} />
      </section>
    </main>
  );
}
