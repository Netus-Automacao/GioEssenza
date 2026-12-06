/** @type {import('next').NextConfig} */
module.exports = {
  eslint: { ignoreDuringBuilds: true },
  experimental: { staleTimes: { dynamic: 0, static: 30 } },
  // identifica a versão publicada: o painel avisa quando há uma versão nova no ar
  env: { BUILD_ID: process.env.VERCEL_GIT_COMMIT_SHA || String(Date.now()) },
};
