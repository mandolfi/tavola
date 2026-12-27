"use client";

import Link from "next/link";
import type { Locale } from "@/lib/core";
import { LOCALE_COOKIE, LOCALE_STORAGE_KEY } from "@/lib/locale";

/** Persist the choice immediately (cookie for server/proxy + localStorage),
 *  so root, PWA relaunch and auth redirects keep the chosen language. */
export function rememberLocale(locale: Locale) {
  document.cookie =
    `${LOCALE_COOKIE}=${locale}; path=/; max-age=${60 * 60 * 24 * 365}; samesite=lax`;
  try { localStorage.setItem(LOCALE_STORAGE_KEY, locale); } catch { /* private mode */ }
}

export default function LanguageSwitcher({
  locale, path = "", variant = "header",
}: {
  locale: Locale;
  /** suffix after the locale segment, e.g. "/login" or "/app" */
  path?: string;
  variant?: "header" | "chips";
}) {
  if (variant === "chips") {
    return (
      <div className="flex gap-2" role="group" aria-label="Language">
        {(["en", "it", "de"] as Locale[]).map((l) => (
          <Link key={l} href={`/${l}${path}`} prefetch={false} onClick={() => rememberLocale(l)}
            aria-current={l === locale ? "true" : undefined}
            className={`chip ${l === locale ? "chip-on" : ""}`}>
            {l.toUpperCase()}
          </Link>
        ))}
      </div>
    );
  }
  return (
    <div className="flex rounded-full bg-white/70 p-1 text-xs font-bold ring-1 ring-sand" aria-label="Language">
      {(["en", "it", "de"] as Locale[]).map((l) => (
        <Link key={l} href={`/${l}${path}`} prefetch={false} onClick={() => rememberLocale(l)}
          aria-current={l === locale ? "true" : undefined}
          className={`rounded-full px-2.5 py-1 ${l === locale ? "bg-terracotta text-white" : "text-deepgreen"}`}>
          {l.toUpperCase()}
        </Link>
      ))}
    </div>
  );
}
