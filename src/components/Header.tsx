import Link from "next/link";
import type { Locale } from "@/lib/core";
import { t } from "@/lib/i18n";
import LanguageSwitcher from "./LanguageSwitcher";
import TavolaLogo from "./TavolaLogo";

export default function Header({ locale, path = "" }: { locale: Locale; path?: string }) {
  return (
    <header className="sticky top-0 z-40 border-b border-sand/70 bg-cream/90 backdrop-blur">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3">
        <Link href={`/${locale}`} className="flex items-center gap-2" aria-label="Tavola">
          <TavolaLogo className="h-9 w-9 shrink-0" />
          <span className="font-display text-2xl font-bold text-deepgreen">Tavola</span>
        </Link>
        <nav className="hidden items-center gap-5 text-sm font-semibold text-deepgreen md:flex">
          <a href={`/${locale}#how`}>{t(locale, "nav.how")}</a>
          <a href={`/${locale}#demo`}>{t(locale, "nav.demo")}</a>
          <a href={`/${locale}#faq`}>{t(locale, "nav.faq")}</a>
        </nav>
        <div className="flex items-center gap-2">
          <LanguageSwitcher locale={locale} path={path} />
          <Link href={`/${locale}/login`} className="hidden font-semibold text-deepgreen sm:block">{t(locale, "nav.login")}</Link>
          <Link href={`/${locale}/signup`} className="btn-primary !px-4 !py-2 text-sm">{t(locale, "nav.signup")}</Link>
        </div>
      </div>
    </header>
  );
}
