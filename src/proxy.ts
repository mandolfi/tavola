import { NextResponse, type NextRequest } from "next/server";
import { auth, authConfigured } from "./lib/auth/server";
import type { Locale } from "./lib/core";
import {
  LOCALE_COOKIE, localeFromPath, localeRedirect, loginPath,
} from "./lib/locale";

/**
 * Locale persistence + app protection.
 * - "/" and bare paths (/app, /login, ...) redirect to the saved language
 *   (cookie), English only when the user never chose.
 * - Visiting any /{locale}/... page (re)stores that locale in the cookie,
 *   so PWA relaunch, root visits and auth bounces keep the language.
 * - Unauthenticated app visits go to the login of the SAME locale
 *   (previously hardcoded /en/login — the "suddenly English" bug).
 */
const PUBLIC_ROUTES = (["en", "it", "de"] as Locale[]).flatMap((l) => [
  `/${l}`, `/${l}/login`, `/${l}/signup`, `/${l}/privacy`, `/${l}/terms`,
]);
const neonMiddleware = Object.fromEntries(
  (["en", "it", "de"] as Locale[]).map((l) => [
    l,
    auth.middleware({ loginUrl: loginPath(l), publicRoutes: ["/", ...PUBLIC_ROUTES] }),
  ]),
) as Record<Locale, ReturnType<typeof auth.middleware>>;

function withLocaleCookie(
  response: NextResponse, locale: Locale, request: NextRequest,
): NextResponse {
  // Link prefetching (the EN/IT/DE switcher prefetches all three) must NOT
  // store a language: the last prefetched link would win over the user.
  const prefetch = request.headers.get("next-router-prefetch") === "1"
    || request.headers.get("purpose") === "prefetch"
    || request.headers.get("sec-purpose")?.includes("prefetch");
  if (prefetch) return response;
  response.cookies.set(LOCALE_COOKIE, locale, {
    path: "/", maxAge: 60 * 60 * 24 * 365, sameSite: "lax",
  });
  return response;
}

export default async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const saved = request.cookies.get(LOCALE_COOKIE)?.value;

  const target = localeRedirect(pathname, saved);
  if (target) {
    const url = request.nextUrl.clone();
    url.pathname = target;
    return NextResponse.redirect(url);
  }

  const locale = localeFromPath(pathname);
  if (!locale) return NextResponse.next();

  if (pathname === `/${locale}/app` || pathname.startsWith(`/${locale}/app/`)) {
    if (!authConfigured) return withLocaleCookie(NextResponse.next(), locale, request);
    const res = await neonMiddleware[locale](request);
    return withLocaleCookie(res as NextResponse, locale, request);
  }
  return withLocaleCookie(NextResponse.next(), locale, request);
}

export const config = {
  // Everything except API, Next internals and static files with an extension.
  matcher: ["/((?!api|_next|.*\\..*).*)"],
};
