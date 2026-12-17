/* Link curto da foto de referência enviada no pedido de topo de bolo.
   No WhatsApp, este endereço vira uma prévia com a própria foto (og:image). */
import { notFound } from "next/navigation";

const src = (parts) => {
  const p = (parts || []).join("/");
  if (!/^[\w-]+\/[\w.-]+\.(jpe?g|png|webp|gif|heic|heif)$/i.test(p)) return null;
  return `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/referencias/${p}`;
};

export function generateMetadata({ params }) {
  const url = src(params.path);
  if (!url) return {};
  return {
    title: "Foto de referência do pedido",
    robots: { index: false },
    openGraph: { title: "Foto de referência do pedido", description: "Topo de bolo", images: [{ url }] },
    twitter: { card: "summary_large_image", images: [url] },
  };
}

export default function Page({ params }) {
  const url = src(params.path);
  if (!url) notFound();
  return (
    <main className="ref-page">
      <p>Foto de referência do pedido</p>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={url} alt="Foto de referência enviada pelo cliente" />
      <a className="btn ghost" href={`${url}?download=`} download>Baixar a imagem</a>
    </main>
  );
}
