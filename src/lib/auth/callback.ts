import type { Locale } from "../core";
import { resolveLocale } from "../locale";

/**
 * CR35: a consumed/expired Neon Auth verification (Google callback
 * reloaded, e.g. toggling Chrome Android "Desktop site" reloads the
 * callback URL) must never surface as raw JSON on a black page.
 * Browser navigations that hit an auth error get a clean redirect:
 * to the app when a session is still valid, otherwise to the login
 * of the saved locale with a clear "session expired" message.
 * API clients (fetch, Accept: application/json) keep the JSON error.
 */
export function isBrowserNavigation(headers: Headers): boolean {
  const accept = headers.get("accept") ?? "";
  const mode = headers.get("sec-fetch-mode");
  return accept.includes("text/html") || mode === "navigate";
}

export function authErrorRedirectPath(
  localeCookie: string | undefined | null,
  hasSession: boolean,
): string {
  const locale: Locale = resolveLocale(localeCookie);
  return hasSession
    ? `/${locale}/app`
    : `/${locale}/login?auth_error=session_expired`;
}

export function shouldInterceptAuthError(
  method: string,
  status: number,
  headers: Headers,
): boolean {
  // CR42: any method — a form_post callback reload (POST) showed the
  // same raw JSON. Fetch/API calls are still excluded by headers.
  void method;
  return status >= 400 && isBrowserNavigation(headers);
}

export const SESSION_VERIFIER_PARAM = "neon_auth_session_verifier";
export const SESSION_TOKEN_COOKIE = "__Secure-neon-auth.session_token";

/**
 * CR42: Neon lands the Google login on /{locale}/app with a one-time
 * verifier param; the middleware exchanges it and redirects clean.
 * If that URL is reloaded after the exchange (Chrome Android toggling
 * "Desktop site" reloads the page), the verifier is consumed and Neon
 * answers VERIFICATION_NOT_FOUND. When a session token cookie already
 * exists the exchange already happened: strip the one-time params and
 * land clean instead of exchanging again. Without a session token the
 * first exchange must still run (return null).
 */
export function cleanAuthLandingPath(
  pathname: string,
  searchParams: URLSearchParams,
  hasSessionToken: boolean,
): string | null {
  const hasVerifier = searchParams.has(SESSION_VERIFIER_PARAM);
  const error = searchParams.get("error");
  if (!hasVerifier && !error) return null;
  if (!hasSessionToken && hasVerifier && !error) return null;
  const clean = new URLSearchParams(searchParams);
  clean.delete(SESSION_VERIFIER_PARAM);
  clean.delete("error");
  const query = clean.toString();
  return query ? `${pathname}?${query}` : pathname;
}
