import type { Locale } from "./core";

export const LOCALE_COOKIE = "tavola-locale";
export const LOCALE_STORAGE_KEY = "tavola-locale";
export const DEFAULT_LOCALE: Locale = "en";
const LOCALES: Locale[] = ["en", "it", "de"];

/** Pages that exist under every locale; bare versions get the saved locale. */
const LOCALIZED_PATHS = ["app", "login", "signup", "privacy", "terms"];

export function isLocale(value: string | undefined | null): value is Locale {
  return !!value && (LOCALES as string[]).includes(value);
}

/** Saved choice wins; English only when the user never chose. */
export function resolveLocale(cookieValue: string | undefined | null): Locale {
  return isLocale(cookieValue) ? cookieValue : DEFAULT_LOCALE;
}

/** Locale segment of a path like /it/app, or null when there is none. */
export function localeFromPath(pathname: string): Locale | null {
  const first = pathname.split("/").filter(Boolean)[0];
  return isLocale(first) ? first : null;
}

/**
 * CR17: the explicit choice (cookie) wins over the URL.
 * - "/" and bare paths (/app, /login) go to the saved language.
 * - A localized URL in another language (/en/app with cookie "it")
 *   redirects to the same page in the saved language (/it/app).
 * - No cookie: localized URLs are left alone (shared links work) and
 *   bare paths fall back to English. Visiting a page NEVER writes the
 *   cookie — only the language switcher changes the choice, so a stray
 *   /en bookmark cannot silently flip an Italian user to English.
 * Returns null when no redirect is needed.
 */
export function localeRedirect(
  pathname: string,
  cookieValue: string | undefined | null,
): string | null {
  const saved = isLocale(cookieValue) ? cookieValue : null;
  const inPath = localeFromPath(pathname);
  if (inPath) {
    if (saved && saved !== inPath) {
      return `/${saved}${pathname.slice(inPath.length + 1)}`;
    }
    return null;
  }
  const target = saved ?? DEFAULT_LOCALE;
  if (pathname === "/" || pathname === "") return `/${target}`;
  const first = pathname.split("/").filter(Boolean)[0];
  if (first && LOCALIZED_PATHS.includes(first)) return `/${target}${pathname}`;
  return null;
}

/** Prefetch requests must neither write the cookie nor be redirected:
 *  the switcher prefetches other languages, and a cached redirect would
 *  bounce the explicit click back to the old language. */
export function isPrefetchRequest(headers: {
  get(name: string): string | null;
}): boolean {
  return headers.get("next-router-prefetch") === "1"
    || headers.get("purpose") === "prefetch"
    || (headers.get("sec-purpose")?.includes("prefetch") ?? false);
}

/** Login page for a locale — never bounce an Italian user to /en/login. */
export function loginPath(locale: Locale): string {
  return `/${locale}/login`;
}
