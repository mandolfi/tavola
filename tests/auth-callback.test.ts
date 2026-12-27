import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import {
  authErrorRedirectPath, cleanAuthLandingPath, isBrowserNavigation, shouldInterceptAuthError,
} from "../src/lib/auth/callback";

const htmlNav = new Headers({ accept: "text/html,application/xhtml+xml" });
const jsonFetch = new Headers({ accept: "application/json" });

describe("CR35 auth callback errors never show raw JSON", () => {
  it("intercepts browser navigations with auth errors", () => {
    expect(shouldInterceptAuthError("GET", 400, htmlNav)).toBe(true);
    expect(shouldInterceptAuthError("GET", 404, new Headers({ "sec-fetch-mode": "navigate" }))).toBe(true);
  });

  it("leaves API/fetch JSON errors and successes alone", () => {
    expect(shouldInterceptAuthError("GET", 400, jsonFetch)).toBe(false);
    expect(shouldInterceptAuthError("POST", 400, htmlNav)).toBe(true); // CR42 form_post reload
    expect(shouldInterceptAuthError("GET", 302, htmlNav)).toBe(false);
    expect(isBrowserNavigation(jsonFetch)).toBe(false);
  });

  it("redirects to app with a valid session, else clean login in saved locale", () => {
    expect(authErrorRedirectPath("it", true)).toBe("/it/app");
    expect(authErrorRedirectPath("it", false)).toBe("/it/login?auth_error=session_expired");
    expect(authErrorRedirectPath("de", false)).toBe("/de/login?auth_error=session_expired");
    expect(authErrorRedirectPath(undefined, false)).toBe("/en/login?auth_error=session_expired");
    expect(authErrorRedirectPath("xx", false)).toBe("/en/login?auth_error=session_expired");
  });

  it("explicit mobile viewport is exported from the root layout", () => {
    const layout = readFileSync("src/app/layout.tsx", "utf8");
    expect(layout).toContain("export const viewport");
    expect(layout).toContain('width: "device-width"');
    expect(layout).toContain("initialScale: 1");
  });

  it("CR42: reloaded verifier URL with session lands clean, first exchange untouched", () => {
    const v = new URLSearchParams("neon_auth_session_verifier=abc");
    expect(cleanAuthLandingPath("/it/app", v, true)).toBe("/it/app");
    expect(cleanAuthLandingPath("/it/app", v, false)).toBeNull();
    const err = new URLSearchParams("error=VERIFICATION_NOT_FOUND");
    expect(cleanAuthLandingPath("/it/app", err, true)).toBe("/it/app");
    expect(cleanAuthLandingPath("/it/app", new URLSearchParams(), true)).toBeNull();
  });

  it("Google sign-in uses absolute callback + error callback", () => {
    const form = readFileSync("src/components/AuthForm.tsx", "utf8");
    expect(form).toContain("callbackURL: `${origin}/${locale}/app`");
    expect(form).toContain("errorCallbackURL:");
    expect(form).toContain("auth_error=session_expired");
  });
});
