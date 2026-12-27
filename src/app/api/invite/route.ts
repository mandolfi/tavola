import { NextResponse } from "next/server";
import { joinHousehold } from "@/lib/household";
import { currentUser, database } from "@/lib/server";

export async function POST(request: Request) {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "login" }, { status: 401 });
  const { code } = (await request.json().catch(() => ({}))) as { code?: string };
  if (!(await joinHousehold(await database(), user.id, String(code ?? "")))) {
    await new Promise((r) => setTimeout(r, 1000)); // slows down guessing
    return NextResponse.json({ error: "invalid_code" }, { status: 404 });
  }
  return NextResponse.json({ ok: true });
}
