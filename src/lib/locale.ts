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
 * Where a locale-less URL should go, given the saved choice.
 * "/" -> "/it", "/app" -> "/it/app", "/login" -> "/it/login".
 * Returns null when no redirect is needed (already localized / unknown).
 */
export function localeRedirect(
  pathname: string,
  cookieValue: string | undefined | null,
): string | null {
  if (localeFromPath(pathname)) return null;
  const saved = resolveLocale(cookieValue);
  if (pathname === "/" || pathname === "") return `/${saved}`;
  const first = pathname.split("/").filter(Boolean)[0];
  if (first && LOCALIZED_PATHS.includes(first)) return `/${saved}${pathname}`;
  return null;
}

/** Login page for a locale — never bounce an Italian user to /en/login. */
export function loginPath(locale: Locale): string {
  return `/${locale}/login`;
}
