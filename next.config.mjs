/** Addresses of the previous version (bookmarks, home-screen icons). */
const nextConfig = {
  async redirects() {
    return [
      { source: "/:lang(en|it|de)/app", destination: "/app", permanent: false },
      { source: "/:lang(en|it|de)/:rest*", destination: "/", permanent: false },
    ];
  },
};
export default nextConfig;
