/** @type {import('next').NextConfig} */
const nextConfig = {
  // Self-hostable: emit a standalone Node server (.next/standalone) - no Vercel needed.
  output: 'standalone',
  reactStrictMode: true,
  // Self-hosting: serve images as-is, no optimizer/sharp dependency in the container.
  images: { unoptimized: true },
  // The monorepo lives above this package; trace files from the workspace root.
  outputFileTracingRoot: new URL('../../', import.meta.url).pathname,
};

export default nextConfig;
