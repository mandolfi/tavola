import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = { title: "Tavola", robots: { index: false } };
export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#234434" };

export default function Layout({ children }: { children: React.ReactNode }) {
  return <html lang="it"><body>{children}</body></html>;
}
