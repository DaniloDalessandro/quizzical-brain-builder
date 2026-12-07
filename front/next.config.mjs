import path from 'path';
import { fileURLToPath } from 'url';
import { readFileSync } from 'fs';
import { withSentryConfig } from '@sentry/nextjs';

// Versao semantica unica: front/package.json (exibida no rodape)
const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'));

const __dirname = path.dirname(fileURLToPath(import.meta.url));

/** @type {import('next').NextConfig} */
const nextConfig = {
  output: 'standalone',
  env: { NEXT_PUBLIC_APP_SEMVER: pkg.version },
  typescript: { ignoreBuildErrors: true },
  eslint: { ignoreDuringBuilds: true },
  transpilePackages: ['@react-oauth/google'],
  webpack(config) {
    config.resolve.alias['@react-oauth/google'] = path.resolve(
      __dirname,
      'node_modules/@react-oauth/google/dist/index.js'
    );
    return config;
  },
};

export default withSentryConfig(nextConfig, {
  // Org e project do Sentry (necessario para upload de source maps)
  org: process.env.SENTRY_ORG,
  project: process.env.SENTRY_PROJECT,
  authToken: process.env.SENTRY_AUTH_TOKEN,

  // Silencia logs do plugin durante o build
  silent: !process.env.CI,

  // Envia source maps maiores para melhor stack traces
  widenClientFileUpload: true,

  // Oculta source maps do bundle publico (seguranca)
  hideSourceMaps: true,

  // Remove logs do Sentry SDK do bundle de producao
  disableLogger: true,

  // Tunnel para evitar bloqueio por ad blockers
  tunnelRoute: '/monitoring-tunnel',

  // Sem monitoramento de crons Vercel (nao usamos Vercel)
  automaticVercelMonitors: false,
});
