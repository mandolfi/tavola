import { NextResponse } from "next/server";
import { DEFAULT_LAT, DEFAULT_LON, fetchWeather } from "@/lib/weather";

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const lat = Number(params.get("lat") ?? DEFAULT_LAT);
  const lon = Number(params.get("lon") ?? DEFAULT_LON);
  if (!Number.isFinite(lat) || !Number.isFinite(lon)
    || Math.abs(lat) > 90 || Math.abs(lon) > 180) {
    return NextResponse.json({ weather: null }, { status: 400 });
  }
  const weather = await fetchWeather(lat, lon);
  return NextResponse.json({ weather });
}
