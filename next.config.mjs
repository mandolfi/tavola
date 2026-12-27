/** @type {import('next').NextConfig} */
const nextConfig = {
  // Serve Unsplash images directly from their CDN (already sized via URL
  // params). Avoids the optimizer, which also fails on networks where the
  // image host resolves to a private/proxy IP.
  images: {
    unoptimized: true,
    remotePatterns: [{ protocol: "https", hostname: "images.unsplash.com" }],
  },
};
export default nextConfig;
