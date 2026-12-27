import { describe, expect, it } from "vitest";
import {
  isLocale, isPrefetchRequest, localeFromPath, localeRedirect, loginPath,
  resolveLocale,
} from "../src/lib/locale";

describe("CR12 locale persistence", () => {
  it("saved choice wins, English only when never chosen", () => {
    expect(resolveLocale("it")).toBe("it");
    expect(resolveLocale("de")).toBe("de");
    expect(resolveLocale(undefined)).toBe("en");
    expect(resolveLocale("fr")).toBe("en");
    expect(resolveLocale("")).toBe("en");
  });

  it("root redirects to the saved language (PWA relaunch / home visit)", () => {
    expect(localeRedirect("/", "it")).toBe("/it");
    expect(localeRedirect("/", "de")).toBe("/de");
    expect(localeRedirect("/", undefined)).toBe("/en");
  });

  it("bare paths get the saved language, never hardcoded English", () => {
    expect(localeRedirect("/app", "it")).toBe("/it/app");
    expect(localeRedirect("/login", "it")).toBe("/it/login");
    expect(localeRedirect("/signup", "de")).toBe("/de/signup");
    expect(localeRedirect("/privacy", "it")).toBe("/it/privacy");
  });

  it("CR17: explicit choice wins over the URL, both ways", () => {
    expect(localeRedirect("/en/app", "it")).toBe("/it/app");
    expect(localeRedirect("/it/app", "en")).toBe("/en/app");
    expect(localeRedirect("/en", "it")).toBe("/it");
    expect(localeRedirect("/de/login", "it")).toBe("/it/login");
    expect(localeRedirect("/it/app", "it")).toBeNull();
    // no choice yet: shared localized links are left alone
    expect(localeRedirect("/it/app", undefined)).toBeNull();
    expect(localeRedirect("/unknown", "it")).toBeNull();
  });

  it("auth bounce stays in the same locale", () => {
    expect(loginPath("it")).toBe("/it/login");
    expect(loginPath("de")).toBe("/de/login");
    expect(loginPath("en")).toBe("/en/login");
  });

  it("localeFromPath / isLocale", () => {
    expect(localeFromPath("/it/app")).toBe("it");
    expect(localeFromPath("/app")).toBeNull();
    expect(localeFromPath("/")).toBeNull();
    expect(isLocale("it")).toBe(true);
    expect(isLocale("fr")).toBe(false);
    expect(isLocale(null)).toBe(false);
  });
});

describe("CR17 prefetch safety", () => {
  const headers = (h: Record<string, string>) => ({
    get: (n: string) => h[n] ?? null,
  });
  it("prefetch requests are recognised (never redirected, never stored)", () => {
    expect(isPrefetchRequest(headers({ "next-router-prefetch": "1" }))).toBe(true);
    expect(isPrefetchRequest(headers({ purpose: "prefetch" }))).toBe(true);
    expect(isPrefetchRequest(headers({ "sec-purpose": "prefetch;prerender" }))).toBe(true);
    expect(isPrefetchRequest(headers({}))).toBe(false);
  });
});
