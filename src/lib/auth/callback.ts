/**
 * Google sign-in lands on /app with a one-time verifier. Reloading that URL
 * after the exchange (e.g. Android "desktop site") must not exchange it twice.
 */
export const SESSION_VERIFIER_PARAM = "neon_auth_session_verifier";
export const SESSION_TOKEN_COOKIE = "__Secure-neon-auth.session_token";

/** The clean URL to go to, or null to let the exchange run. */
export function cleanAuthLandingPath(pathname: string, params: URLSearchParams, hasSession: boolean): string | null {
  const hasVerifier = params.has(SESSION_VERIFIER_PARAM);
  const error = params.get("error");
  if (!hasVerifier && !error) return null;
  if (!hasSession && hasVerifier && !error) return null;
  const clean = new URLSearchParams(params);
  clean.delete(SESSION_VERIFIER_PARAM);
  clean.delete("error");
  return clean.size ? `${pathname}?${clean}` : pathname;
}
