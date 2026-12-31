# Catálogo Gio Essenza — Papelaria com Significado

Catálogo virtual com área administrativa. Next.js 14 + Supabase, hospedado na Vercel.

- **Catálogo público:** `/`, `/produto/[id]` e `/carrinho`
- **Painel:** `/admin/login`, `/admin/dashboard`, `/admin/recibos`, `/admin/vendas`, `/admin/loja`, `/admin/banner`, `/admin/cores`, `/admin/horarios`, `/admin/entrega`, `/admin/categorias`, `/admin/produtos`

## 1. Supabase (banco, login e imagens)
1. Crie um projeto em https://supabase.com (plano gratuito).
2. **SQL Editor** → rode `supabase/schema.sql`. Depois, opcionalmente:
   - `supabase/seed.sql` — os 13 produtos reais do catálogo de encadernação, com preços, variações e especificações. Entram **inativos** (sem foto); publique cada um após enviar as fotos.
   - `supabase/seed_teste.sql` — os 2 produtos de teste (Agenda e Kit de fotos), inativos e com preço zero.
   - Já rodou a versão 1? Rode só `supabase/migration_v2.sql`.
3. **Authentication → Users → Add user**: crie o usuário da Gio (e-mail + senha, marque *Auto Confirm*).
4. **IMPORTANTE — Authentication → Sign In / Providers → desative "Allow new users to sign up".** Sem isso, qualquer pessoa poderia criar uma conta e editar o catálogo.
5. **Project Settings → API**: copie a *Project URL* e a *anon public key*.

## 2. Rodar localmente
```bash
cp .env.example .env.local   # preencha as duas variáveis
npm install
npm run dev                  # http://localhost:3000 e /admin
```

## 3. Publicar na Vercel
1. Importe o repositório `Netus-Automacao/GioEssenza` em https://vercel.com/new.
2. Em *Environment Variables*, adicione `NEXT_PUBLIC_SUPABASE_URL` e `NEXT_PUBLIC_SUPABASE_ANON_KEY`.
3. Deploy. Cada `git push` na `main` publica de novo.

**Domínio próprio:** registre o domínio (ex.: registro.br), adicione em Vercel → Settings → Domains e siga as instruções de DNS. Depois cole o endereço em Painel → Identidade da loja → Endereço público.

## Regras de preço
- Cada produto tem preço normal e promocional (opcional).
- Em cada grupo de variação, a Gio escolhe se o preço da opção **substitui** o preço do produto (ex.: 400 páginas = R$ 105) ou **soma** a ele (ex.: + R$ 5). Opção sem preço = preço do produto.
- Opções adicionais somam o acréscimo cadastrado. Nenhum frete ou taxa é adicionado.

## Personalização em kits
A Gio cadastra os campos (nome, frase…), o limite de caracteres e as frases sugeridas. Em um kit, o **cliente escolhe** se usa o mesmo texto para o kit todo ou um texto para cada unidade. Itens com personalizações diferentes ficam separados no carrinho.

## Estoque
Como o pedido é concluído no WhatsApp, o site não sabe quando a venda foi confirmada: **a Gio atualiza o estoque no painel após cada venda.** O carrinho não deixa passar da quantidade disponível.

## Carrinho
Fica salvo no navegador do cliente. Os dados da loja e dos produtos ficam sempre no banco (Supabase).

## Recibos e Gestão de vendas
Rode **uma vez** `supabase/migration_recibos_gestao.sql` no SQL Editor (pode rodar de novo sem duplicar nada). Ele cria:
- `receipts`, `receipt_counters`, `receipt_events` — recibos com numeração anual automática (0001/26, 0002/26… reinicia em 0001/27), gerada no banco e segura com dois recibos ao mesmo tempo. Recibo não é excluído, só cancelado; o número cancelado não volta a ser usado.
- Em `orders`: `number` (nº do pedido), `source` (`site`/`manual`), `client_ref` (impede o mesmo envio do carrinho virar dois pedidos), `updated_at`, e `order_events` (histórico de situação e edições).
- `search_logs` e `product_views` — buscas e visualizações do catálogo, anônimas (sem nome, IP ou identificação).
- `admins` + função `is_admin()` — pedidos, recibos e relatórios só abrem para quem está nessa lista. As contas que já existem entram automaticamente. **Se criar outra conta de administradora**, adicione no SQL Editor: `insert into admins (user_id) select id from auth.users where email = 'email@exemplo.com';`
- `admin_settings` — dados do rodapé do recibo (não ficam públicos).

O faturamento da Gestão de vendas é a soma dos pedidos não cancelados. O site não registra pagamentos, então esse valor não é o valor recebido.

## Artes para etiqueta escolar
Rode **uma vez** `supabase/migration_etiquetas.sql` no SQL Editor. Ele cria a coluna `section` nas galerias de artes e `name` nas artes.
- Em **Painel → Artes disponíveis**, cada galeria tem o campo **“Aparece na aba”**: *Artes disponíveis* ou *Artes para etiqueta escolar*.
- A aba de etiquetas (`/etiquetas`) é ligada no card **“Aba Artes para etiqueta escolar”** da mesma tela.
- Quando a arte tem nome, ele aparece na legenda e no arquivo baixado no lugar de “Modelo 01”.

## Estúdio de fotos (painel)
Em **Painel → Estúdio de fotos** a Gio deixa as fotos com a mesma luz e cor, tira sombras e, se quiser, desfoca o que está em volta do produto. Tudo é feito no próprio aparelho: nada é enviado até tocar em **Colocar no site**. Não há IA criando imagem nem recorte: a sombra sai multiplicando a foto original por um mapa de luz.
- `lib/estudio.js`: luz, cor, sombras e desfoque. `components/admin/Estudio.js`: a tela.
- Redes que localizam o produto (para protegê-lo e mantê-lo em foco): `public/estudio/recorte.onnx` (Silueta, família U²-Net, do projeto rembg) e `detalhe-a.onnx`/`detalhe-b.onnx` (MobileSAM, Apache-2.0). `public/estudio/ort/` é o onnxruntime-web 1.20.1 (MIT). São ~100 MB, baixados só na primeira foto e guardados no navegador.
- O padrão fica em `settings.data.estudio`. Ao colocar uma foto no site, a antiga é apagada do armazenamento, a não ser que ainda apareça em outro produto, pedido ou recibo.
