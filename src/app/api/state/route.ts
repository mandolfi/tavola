import { NextResponse } from "next/server";
import { householdOf, saveState } from "@/lib/household";
import { currentUser, database, localMode } from "@/lib/server";
import { isState } from "@/lib/state";

export const dynamic = "force-dynamic";
const no = (error: string, status: number) => NextResponse.json({ error }, { status });

export async function GET() {
  if (localMode) return NextResponse.json({ mode: "local" });
  const user = await currentUser();
  if (!user) return no("login", 401);
  const household = await householdOf(await database(), user.id);
  return NextResponse.json({
    mode: "server", state: household?.state ?? null,
    version: household?.version ?? 0, inviteCode: household?.inviteCode ?? null,
  });
}

export async function PUT(request: Request) {
  const user = await currentUser();
  if (!user) return no("login", 401);
  const body = (await request.json().catch(() => null)) as { state?: unknown; version?: number } | null;
  if (!body || !isState(body.state) || !Number.isInteger(body.version)) return no("bad_request", 400);
  const version = await saveState(await database(), user.id, body.state, body.version!);
  return version === null ? no("conflict", 409) : NextResponse.json({ version });
}
