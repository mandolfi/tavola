import { NextResponse, type NextRequest } from "next/server";
import { auth } from "@/lib/auth/server";

const handler = auth.handler();
type Context = { params: Promise<{ path: string[] }> };

/** A person never sees raw auth JSON: failed page loads go back to the app. */
const handle = (method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE") => async (request: NextRequest, context: Context) => {
  const response = await handler[method](request, context);
  const page = request.headers.get("accept")?.includes("text/html") || request.headers.get("sec-fetch-mode") === "navigate";
  if (response.status < 400 || !page) return response;
  const redirect = NextResponse.redirect(new URL("/", request.url));
  const cookie = response.headers.get("set-cookie");
  if (cookie) redirect.headers.set("set-cookie", cookie);
  return redirect;
};

export const GET = handle("GET");
export const POST = handle("POST");
export const PUT = handle("PUT");
export const PATCH = handle("PATCH");
export const DELETE = handle("DELETE");
