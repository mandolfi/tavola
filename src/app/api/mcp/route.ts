// MCP endpoint (Streamable HTTP, stateless, JSON replies) for families using their own Claude.
// Claude reads the photos in the chat; these calls cost the app no AI tokens.
import { NextResponse } from "next/server";
import { householdForToken } from "@/lib/ai-store";
import { inventoryDb } from "@/lib/inventory-db";
import { handle, type Rpc } from "@/lib/mcp";

const fail = (code: number, message: string) => ({ jsonrpc: "2.0", id: null, error: { code, message } });

export async function POST(request: Request) {
  // claude.ai connectors cannot send headers: they use the address with ?token=
  const token = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "")
    ?? new URL(request.url).searchParams.get("token") ?? "";
  const household = await householdForToken(token);
  if (!household) return NextResponse.json(fail(-32001, "Missing or invalid token"), { status: 401, headers: { "WWW-Authenticate": "Bearer" } });
  let body: Rpc | Rpc[];
  try { body = await request.json(); } catch { return NextResponse.json(fail(-32700, "Parse error"), { status: 400 }); }
  const db = inventoryDb(household);
  const replies = [];
  // one after the other: two writes must not overwrite each other
  for (const m of (Array.isArray(body) ? body : [body]).slice(0, 20)) if (m?.id !== undefined) replies.push(await handle(db, m));
  if (!replies.length) return new NextResponse(null, { status: 202 });
  return NextResponse.json(Array.isArray(body) ? replies : replies[0]);
}

export async function GET() {
  return new NextResponse(null, { status: 405, headers: { Allow: "POST" } });
}
