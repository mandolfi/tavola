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
  return method === "GET" && status >= 400 && isBrowserNavigation(headers);
}
