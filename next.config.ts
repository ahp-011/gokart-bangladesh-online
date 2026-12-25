import type { NextConfig } from 'next';

const config: NextConfig = {
  // The game is a static site: `npm run build` writes it to `out/`, ready for any web host.
  output: 'export',
  // Relative addresses let the build run from any folder. Vercel serves it from the root of a domain, so it needs none.
  assetPrefix: process.env.NODE_ENV === 'production' && !process.env.VERCEL ? './' : undefined,
  trailingSlash: true,
  // `next dev` would otherwise write an AGENTS.md into the project.
  agentRules: false,
};

export default config;
