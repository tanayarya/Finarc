/** @type {import('next').NextConfig} */
const nextConfig = {
  output: "standalone",
  // Development only: keep built pages in memory, so each is slow on its first visit alone.
  onDemandEntries: {
    maxInactiveAge: 60 * 60 * 1000,
    pagesBufferLength: 20,
  },
  experimental: {
    serverActions: {
      bodySizeLimit: "5mb",
    },
  },
};

export default nextConfig;
