import type { MetadataRoute } from "next";
const base = process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000";
export default function sitemap(): MetadataRoute.Sitemap {
  const paths = ["", "/login", "/signup", "/privacy", "/terms"];
  return ["en", "it", "de"].flatMap((locale) =>
    paths.map((p) => ({
      url: `${base}/${locale}${p}`,
      alternates: { languages: { en: `${base}/en${p}`, it: `${base}/it${p}`, de: `${base}/de${p}` } },
    })),
  );
}
