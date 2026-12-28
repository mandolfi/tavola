/** City search on Open-Meteo's geocoding API (free, no key). */
export interface City { label: string; lat: number; lon: number }

export function parseCities(payload: unknown): City[] {
  const results = (payload as { results?: {
    name?: string; admin1?: string; country?: string; latitude?: number; longitude?: number;
  }[] } | null)?.results;
  if (!Array.isArray(results)) return [];
  return results.flatMap((r) =>
    r.name && typeof r.latitude === "number" && typeof r.longitude === "number"
      ? [{ label: [r.name, r.admin1, r.country].filter(Boolean).join(", "), lat: r.latitude, lon: r.longitude }]
      : []);
}
