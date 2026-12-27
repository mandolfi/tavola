import type { Metadata, Viewport } from "next";
import "./globals.css";

/** CR35: explicit mobile viewport so phones stay in the mobile layout
 * after login; browser "Desktop site" only widens the layout viewport,
 * the responsive breakpoints handle 360/768/1280 without breaking. */
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export const metadata: Metadata = {
  other: { "mobile-web-app-capable": "yes" },
  title: "Tavola — weekly meal planning & optimized groceries",
  description: "Plan your family's week of meals and fill your real Picnic cart with real prices.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
