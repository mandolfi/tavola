import { NextResponse, type NextRequest } from "next/server";
import { auth, authConfigured } from "./lib/auth/server";

/**
 * Protects the app area only when Neon Auth is configured.
 * In local demo mode (no env) everything stays reachable and the UI
 * labels itself as demo. Landing, auth and legal pages are public.
 */
const neonMiddleware = auth.middleware({
  loginUrl: "/en/login",
  publicRoutes: ["/", "/en", "/it", "/de", "/en/login", "/it/login", "/de/login",
    "/en/signup", "/it/signup", "/de/signup", "/en/privacy", "/it/privacy", "/de/privacy",
    "/en/terms", "/it/terms", "/de/terms"],
});

export default function proxy(request: NextRequest) {
  if (!authConfigured) return NextResponse.next();
  return neonMiddleware(request);
}

export const config = {
  matcher: ["/en/app/:path*", "/it/app/:path*", "/de/app/:path*"],
};
