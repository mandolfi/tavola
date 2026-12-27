/** CR25 weather from MET Norway (api.met.no, free, no key).
 *  Solid source only: if the fetch fails we return null and the planner
 *  simply has no weather influence — temperatures are never invented. */

export interface WeatherResult {
  source: "MET Norway";
  updatedAt: string;
  /** Max temp °C per plan day, 0 = Monday .. 6 = Sunday (null = no data). */
  tempsByWeekday: (number | null)[];
}

interface MetTimeseries {
  time: string;
  data?: { instant?: { details?: { air_temperature?: number } } };
}

/** Parse a MET locationforecast/2.0/compact payload into weekday maxima. */
export function parseMetForecast(payload: unknown): WeatherResult | null {
  const p = payload as {
    properties?: {
      meta?: { updated_at?: string };
      timeseries?: MetTimeseries[];
    };
  };
  const series = p?.properties?.timeseries;
  if (!Array.isArray(series) || !series.length) return null;
  const temps: (number | null)[] = Array(7).fill(null);
  for (const entry of series) {
    const temp = entry.data?.instant?.details?.air_temperature;
    if (typeof temp !== "number") continue;
    const date = new Date(entry.time);
    if (Number.isNaN(date.getTime())) continue;
    const weekday = (date.getUTCDay() + 6) % 7; // Mon=0
    temps[weekday] = temps[weekday] == null ? temp : Math.max(temps[weekday]!, temp);
  }
  if (temps.every((t) => t == null)) return null;
  return {
    source: "MET Norway",
    updatedAt: p.properties?.meta?.updated_at ?? "",
    tempsByWeekday: temps.map((t) => (t == null ? null : Math.round(t * 10) / 10)),
  };
}

export const DEFAULT_LAT = 48.137; // Munich, configurable in Account
export const DEFAULT_LON = 11.575;

export async function fetchWeather(
  lat = DEFAULT_LAT, lon = DEFAULT_LON,
): Promise<WeatherResult | null> {
  try {
    const url = `https://api.met.no/weatherapi/locationforecast/2.0/compact?lat=${lat.toFixed(3)}&lon=${lon.toFixed(3)}`;
    const res = await fetch(url, {
      headers: { "User-Agent": "Tavola/1.0 github.com/mandolfi/tavola" },
      signal: AbortSignal.timeout(6000),
      next: { revalidate: 1800 },
    } as RequestInit);
    if (!res.ok) return null;
    return parseMetForecast(await res.json());
  } catch {
    return null;
  }
}
