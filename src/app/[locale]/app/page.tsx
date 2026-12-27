import TavolaApp from "@/components/TavolaApp";
import { authConfigured } from "@/lib/auth/server";
import type { Locale } from "@/lib/core";
import { LOCALES } from "@/lib/i18n";
import { notFound } from "next/navigation";

export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  const { locale: raw } = await params;
  if (!LOCALES.includes(raw as Locale)) notFound();
  return <TavolaApp locale={raw as Locale} authConfigured={authConfigured} />;
}
