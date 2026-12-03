import Link from "next/link";
import { notFound } from "next/navigation";
import { getSettings, getMiolos } from "@/lib/server";
import { cssVars } from "@/lib/data";
import { slugify } from "@/lib/miolos";
import MioloProduct from "@/components/MioloProduct";
export const dynamic = "force-dynamic";

async function load(slug) {
  const list = await getMiolos();
  const items = list.filter((m) => slugify(m.product) === slug);
  return { items, product: items[0]?.product || "" };
}

export async function generateMetadata({ params }) {
  const { product } = await load(params.slug);
  return { title: product ? `Miolos · ${product}` : "Miolos disponíveis" };
}

export default async function Page({ params }) {
  const [s, { items, product }] = await Promise.all([getSettings(), load(params.slug)]);
  if (!items.length) notFound();
  return (
    <main className="cat" style={cssVars(s.colors, s.fonts, s.shadow)}>
      <nav className="pbar"><Link href="/miolos" className="nav-btn">Todos os miolos</Link></nav>
      <section className="block arts">
        <h1 className="sec-title">{product}</h1>
        <p className="arts-lead">{items.length} {items.length === 1 ? "modelo" : "modelos"}. Toque em um modelo para folhear as páginas.</p>
        <MioloProduct items={items} whatsapp={s.whatsapp} />
      </section>
    </main>
  );
}
