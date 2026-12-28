# Imagens no Cloudflare R2 (Gio Essenza)

Vai para o R2 só o bucket `images` (mais de 98% do espaço). `pdfs`, `referencias` e `artes-clientes` continuam no Supabase.
Enquanto `NEXT_PUBLIC_R2_PUBLIC_URL` estiver vazia, o site funciona como antes.

1. **Cloudflare:** crie um bucket, ative o acesso público (domínio próprio ou `r2.dev`) e cole a regra de CORS abaixo. Crie um token de API do R2 com *Object Read & Write* só nesse bucket.
2. **Vercel** (Settings > Environment Variables): `R2_ACCOUNT_ID`, `R2_BUCKET`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY` e `NEXT_PUBLIC_R2_PUBLIC_URL`. Publique de novo. Novos envios já vão para o R2.
3. **GitHub** (Settings > Secrets and variables > Actions): as quatro primeiras e `SUPABASE_ANON_KEY`. Em Actions, rode *Migrar imagens para o R2* com `contar` e depois com `copiar`, até aparecer `COMPLETO`.
4. **Banco:** faça backup das tabelas e rode `supabase/migration_r2.sql` com o endereço do R2.
5. Confira o site e o painel por alguns dias. Só então apague as imagens antigas pelo painel de Storage do Supabase.

CORS (a escrita continua protegida pela assinatura):

```json
[{ "AllowedOrigins": ["*"], "AllowedMethods": ["GET", "HEAD", "PUT"], "AllowedHeaders": ["content-type", "cache-control"], "MaxAgeSeconds": 3600 }]
```

Nunca coloque as chaves do R2 no código: este repositório é público.
