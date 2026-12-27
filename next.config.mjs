/** @type {import('next').NextConfig} */
const nextConfig = {
  output: 'export',
  images: { unoptimized: true },
  trailingSlash: true,
  reactStrictMode: true,
  poweredByHeader: false,
  // the home folder has other lockfiles; pin the root so Next does not guess
  outputFileTracingRoot: import.meta.dirname,
};
export default nextConfig;
