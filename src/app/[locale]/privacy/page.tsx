import Header from "@/components/Header";
import type { Locale } from "@/lib/core";
import { LEGAL, LOCALES, t } from "@/lib/i18n";
import { notFound } from "next/navigation";

export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  const { locale: raw } = await params;
  if (!LOCALES.includes(raw as Locale)) notFound();
  const locale = raw as Locale;
  return (
    <>
      <Header locale={locale} path="/privacy" />
      <main className="mx-auto max-w-3xl px-4 py-14">
        <h1 className="font-display text-4xl text-deepgreen">{t(locale, "legal.privacyTitle")}</h1>
        <div className="card mt-6 space-y-4 p-6">
          {LEGAL[locale].privacy.map((p) => <p key={p.slice(0, 24)} className="text-ink/80">{p}</p>)}
        </div>
      </main>
    </>
  );
}
