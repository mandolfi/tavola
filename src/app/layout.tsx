import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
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
