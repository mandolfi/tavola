import { NextResponse, type NextRequest } from "next/server";
import { cleanAuthLandingPath, SESSION_TOKEN_COOKIE } from "./lib/auth/callback";
import { auth, authConfigured } from "./lib/auth/server";

const protect = auth.middleware({ loginUrl: "/" });

export default async function proxy(request: NextRequest) {
  if (!authConfigured) return NextResponse.next();
  const { pathname, searchParams } = request.nextUrl;
  const clean = cleanAuthLandingPath(pathname, searchParams, request.cookies.has(SESSION_TOKEN_COOKIE));
  if (clean) return NextResponse.redirect(new URL(clean, request.url));
  return protect(request);
}

export const config = { matcher: ["/app"] };
