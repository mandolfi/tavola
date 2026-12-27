import { NextResponse, type NextRequest } from "next/server";
import { auth, authConfigured } from "./lib/auth/server";
import { SESSION_TOKEN_COOKIE, cleanAuthLandingPath } from "./lib/auth/callback";
import type { Locale } from "./lib/core";
import {
  LOCALE_COOKIE, isPrefetchRequest, localeFromPath, localeRedirect, loginPath,
} from "./lib/locale";

/**
 * Locale persistence + app protection (CR12 + CR17).
 * - The explicit choice (cookie, set ONLY by the language switcher) wins
 *   over the URL: /en/app with cookie "it" redirects to /it/app, and
 *   visiting a page never overwrites the choice.
 * - "/" and bare paths (/app, /login, ...) redirect to the saved language,
 *   English only when the user never chose.
 * - Prefetch requests are never redirected and never write anything:
 *   the switcher prefetches the other languages, and a cached redirect
 *   would bounce the explicit click back.
 * - Unauthenticated app visits go to the login of the SAME locale.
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

export default async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const saved = request.cookies.get(LOCALE_COOKIE)?.value;

  const target = isPrefetchRequest(request.headers)
    ? null
    : localeRedirect(pathname, saved);
  if (target) {
    const url = request.nextUrl.clone();
    url.pathname = target;
    return NextResponse.redirect(url);
  }

  const locale = localeFromPath(pathname);
  if (!locale) return NextResponse.next();

  // CR42: reloaded one-time verifier URL after a successful exchange
  // (Desktop-site toggle reload) must land clean, never re-exchange.
  const cleanLanding = cleanAuthLandingPath(
    pathname,
    request.nextUrl.searchParams,
    Boolean(request.cookies.get(SESSION_TOKEN_COOKIE)?.value),
  );
  if (cleanLanding) {
    return NextResponse.redirect(new URL(cleanLanding, request.url));
  }

  if (pathname === `/${locale}/app` || pathname.startsWith(`/${locale}/app/`)) {
    if (!authConfigured) return NextResponse.next();
    const res = await neonMiddleware[locale](request);
    return res as NextResponse;
  }
  return NextResponse.next();
}

export const config = {
  // Everything except API, Next internals and static files with an extension.
  matcher: ["/((?!api|_next|.*\\..*).*)"],
};
