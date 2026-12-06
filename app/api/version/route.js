// versão publicada agora (o painel compara com a versão que está aberta no navegador)
export const dynamic = "force-dynamic";
export function GET() {
  return Response.json({ id: process.env.BUILD_ID || "" }, { headers: { "cache-control": "no-store" } });
}
