import { describe, expect, it } from "vitest";
import { parseCities } from "../src/lib/geocode";

describe("city search", () => {
  it("labels each city with region and country", () => {
    expect(parseCities({ results: [{ name: "München", admin1: "Bavaria", country: "Germany", latitude: 48.137, longitude: 11.575 }] }))
      .toEqual([{ label: "München, Bavaria, Germany", lat: 48.137, lon: 11.575 }]);
  });
  it("returns nothing for an unexpected answer", () => {
    expect(parseCities({})).toEqual([]);
    expect(parseCities(null)).toEqual([]);
  });
});
