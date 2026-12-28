import { NextResponse } from "next/server";
import { parseCities } from "@/lib/geocode";

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const q = (params.get("q") ?? "").trim().slice(0, 80);
  if (q.length < 2) return NextResponse.json({ cities: [] });
  const language = ["it", "de"].includes(params.get("lang") ?? "") ? params.get("lang")! : "en";
  try {
    const res = await fetch(
      `https://geocoding-api.open-meteo.com/v1/search?count=6&language=${language}&name=${encodeURIComponent(q)}`,
      { signal: AbortSignal.timeout(6000) },
    );
    if (!res.ok) return NextResponse.json({ cities: [] }, { status: 502 });
    return NextResponse.json({ cities: parseCities(await res.json()) });
  } catch {
    return NextResponse.json({ cities: [] }, { status: 502 });
  }
}
