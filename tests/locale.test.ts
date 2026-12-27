import { describe, expect, it } from "vitest";
import {
  isLocale, localeFromPath, localeRedirect, loginPath, resolveLocale,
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

  it("already-localized paths are left alone", () => {
    expect(localeRedirect("/it", "en")).toBeNull();
    expect(localeRedirect("/it/app", "en")).toBeNull();
    expect(localeRedirect("/de/login", "it")).toBeNull();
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
