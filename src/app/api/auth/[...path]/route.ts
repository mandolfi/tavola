import { NextResponse, type NextRequest } from "next/server";
import { auth, getSessionUser } from "@/lib/auth/server";
import { authErrorRedirectPath, shouldInterceptAuthError } from "@/lib/auth/callback";
import { LOCALE_COOKIE } from "@/lib/locale";

const handler = auth.handler();
type RouteContext = { params: Promise<{ path: string[] }> };

/**
 * CR35: never show raw auth JSON to a person. A reloaded Google
 * callback (verification already consumed — Chrome Android toggling
 * "Desktop site" reloads the page) returns
 * {"error":"Verification not found",...}; browser navigations are
 * redirected to the app (session still valid) or to a clean login
 * with a "session expired" message. Fetch/API calls keep JSON.
 */
async function handle(
  method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE",
  request: NextRequest,
  context: RouteContext,
) {
  const response = await handler[method](request, context);
  if (!shouldInterceptAuthError(request.method, response.status, request.headers)) {
    return response;
  }
  const user = await getSessionUser().catch(() => null);
  const target = authErrorRedirectPath(
    request.cookies.get(LOCALE_COOKIE)?.value,
    Boolean(user),
  );
  const redirect = NextResponse.redirect(new URL(target, request.url));
  // Preserve any cookies the auth handler set on the error response.
  const setCookie = response.headers.get("set-cookie");
  if (setCookie) redirect.headers.set("set-cookie", setCookie);
  return redirect;
}

export const GET = (r: NextRequest, c: RouteContext) => handle("GET", r, c);
export const POST = (r: NextRequest, c: RouteContext) => handle("POST", r, c);
export const PUT = (r: NextRequest, c: RouteContext) => handle("PUT", r, c);
export const PATCH = (r: NextRequest, c: RouteContext) => handle("PATCH", r, c);
export const DELETE = (r: NextRequest, c: RouteContext) => handle("DELETE", r, c);
