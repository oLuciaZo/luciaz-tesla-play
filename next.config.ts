import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  output: 'standalone',
  images: {
    unoptimized: true,
  },
  // youtubei.js resolves its Node platform build at runtime; keep it out of the server bundle.
  serverExternalPackages: ['youtubei.js', 'bgutils-js', 'jsdom', '@napi-rs/canvas'],
};

export default nextConfig;
