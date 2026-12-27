import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import Header from "@/components/Header";
import TavolaLogo from "@/components/TavolaLogo";
import DemoPlanner from "@/components/DemoPlanner";
import type { Locale } from "@/lib/core";
import { IMAGES } from "@/lib/images";
import { LOCALES, t, type DictKey } from "@/lib/i18n";

export function generateStaticParams() {
  return LOCALES.map((locale) => ({ locale }));
}

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const l = (LOCALES.includes(locale as Locale) ? locale : "en") as Locale;
  const base = process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000";
  return {
    title: `Tavola — ${t(l, "brand.tagline")}`,
    description: t(l, "hero.sub"),
    alternates: {
      canonical: `${base}/${l}`,
      languages: { en: `${base}/en`, it: `${base}/it`, de: `${base}/de`, "x-default": `${base}/en` },
    },
    openGraph: { title: "Tavola", description: t(l, "hero.sub"), images: [IMAGES.hero.src] },
  };
}

export default async function Landing({ params }: { params: Promise<{ locale: string }> }) {
  const { locale: raw } = await params;
  if (!LOCALES.includes(raw as Locale)) notFound();
  const locale = raw as Locale;

  const features = [
    { img: IMAGES.cooking, title: "feat.family.t", body: "feat.family.d" },
    { img: IMAGES.pantry, title: "feat.pantry.t", body: "feat.pantry.d" },
    { img: IMAGES.market, title: "feat.carts.t", body: "feat.carts.d" },
  ] as const;
  const gallery = [IMAGES.pasta, IMAGES.salad, IMAGES.oliveOil, IMAGES.salmon, IMAGES.breakfast, IMAGES.pizza, IMAGES.spices, IMAGES.bread];

  return (
    <>
      <Header locale={locale} />
      <main>
        {/* Hero */}
        <section className="relative overflow-hidden bg-deepgreen">
          <Image src={IMAGES.hero.src} alt={IMAGES.hero.alt} fill priority sizes="100vw"
            className="object-cover opacity-55" />
          <div className="relative mx-auto max-w-6xl px-4 py-20 sm:py-28">
            <p className="font-semibold uppercase tracking-widest text-parchment">{t(locale, "brand.tagline")}</p>
            <h1 className="mt-4 max-w-3xl font-display text-4xl font-bold leading-tight text-cream sm:text-6xl">
              {t(locale, "hero.title")}
            </h1>
            <p className="mt-5 max-w-2xl text-lg text-cream/90">{t(locale, "hero.sub")}</p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link href={`/${locale}/signup`} className="btn-primary">{t(locale, "hero.cta")}</Link>
              <a href="#demo" className="btn-ghost !border-cream/50 !bg-cream/10 !text-cream">{t(locale, "hero.ctaDemo")}</a>
            </div>
            <p className="mt-4 text-sm text-cream/75">{t(locale, "hero.note")}</p>
          </div>
        </section>

        {/* Demo */}
        <section id="demo" className="mx-auto max-w-6xl px-4 py-14">
          <DemoPlanner locale={locale} />
        </section>

        {/* How it works */}
        <section id="how" className="bg-parchment/60 py-14">
          <div className="mx-auto max-w-6xl px-4">
            <h2 className="font-display text-3xl text-deepgreen sm:text-4xl">{t(locale, "how.title")}</h2>
            <div className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
              {[1, 2, 3, 4].map((n) => (
                <div key={n} className="card p-5">
                  <div className="grid h-10 w-10 place-items-center rounded-full bg-terracotta font-display text-lg font-bold text-white">{n}</div>
                  <h3 className="mt-4 font-display text-xl text-deepgreen">{t(locale, `how.${n}t` as DictKey)}</h3>
                  <p className="mt-2 text-ink/75">{t(locale, `how.${n}d` as DictKey)}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Features */}
        <section className="mx-auto max-w-6xl space-y-14 px-4 py-14">
          {features.map((f, i) => (
            <div key={f.title} className={`grid items-center gap-8 md:grid-cols-2 ${i % 2 ? "md:[direction:rtl]" : ""}`}>
              <div className="relative aspect-[4/3] overflow-hidden rounded-3xl bg-sand shadow-warm [direction:ltr]">
                <Image src={f.img.src} alt={f.img.alt} fill sizes="(max-width:768px) 100vw, 50vw" className="object-cover" />
              </div>
              <div className="[direction:ltr]">
                <h2 className="font-display text-3xl text-deepgreen">{t(locale, f.title)}</h2>
                <p className="mt-3 text-lg text-ink/75">{t(locale, f.body)}</p>
              </div>
            </div>
          ))}
        </section>

        {/* Gallery */}
        <section className="mx-auto max-w-6xl px-4 pb-14" aria-label="Mediterranean kitchen">
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            {gallery.map((img) => (
              <div key={img.src} className="relative aspect-square overflow-hidden rounded-2xl bg-sand">
                <Image src={img.src} alt={img.alt} fill sizes="(max-width:768px) 50vw, 25vw" className="object-cover" />
              </div>
            ))}
          </div>
        </section>

        {/* FAQ */}
        <section id="faq" className="bg-parchment/60 py-14">
          <div className="mx-auto max-w-3xl px-4">
            <h2 className="font-display text-3xl text-deepgreen">{t(locale, "faq.title")}</h2>
            <div className="mt-6 space-y-3">
              {[1, 2, 3, 4].map((n) => (
                <details key={n} className="card p-5">
                  <summary className="cursor-pointer font-semibold text-deepgreen">{t(locale, `faq.${n}q` as DictKey)}</summary>
                  <p className="mt-2 text-ink/75">{t(locale, `faq.${n}a` as DictKey)}</p>
                </details>
              ))}
            </div>
          </div>
        </section>

        {/* CTA */}
        <section className="relative overflow-hidden bg-terracotta">
          <Image src={IMAGES.dessert.src} alt={IMAGES.dessert.alt} fill sizes="100vw" className="object-cover opacity-30" />
          <div className="relative mx-auto max-w-4xl px-4 py-16 text-center">
            <h2 className="font-display text-3xl font-bold text-cream sm:text-4xl">{t(locale, "cta.title")}</h2>
            <p className="mt-3 text-cream/90">{t(locale, "cta.sub")}</p>
            <Link href={`/${locale}/signup`} className="btn-ghost mt-7 !border-cream !bg-cream !text-clay">{t(locale, "hero.cta")}</Link>
          </div>
        </section>
      </main>
      <footer className="border-t border-sand bg-cream">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-8 text-sm text-ink/65">
          <span className="flex items-center gap-2">
            <TavolaLogo className="h-7 w-7 shrink-0" />
            <span className="font-display text-lg font-bold text-deepgreen">Tavola</span>
          </span>
          <span className="max-w-xl">{t(locale, "footer.note")}</span>
          <span className="flex gap-4 font-semibold text-deepgreen">
            <Link href={`/${locale}/privacy`}>{t(locale, "footer.privacy")}</Link>
            <Link href={`/${locale}/terms`}>{t(locale, "footer.terms")}</Link>
          </span>
        </div>
      </footer>
    </>
  );
}
