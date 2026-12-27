import { createNeonAuth } from "@neon/auth/next/server";

/**
 * Neon Auth (Better Auth hosted by Neon) — server instance.
 * Env: NEON_AUTH_BASE_URL, NEON_AUTH_COOKIE_SECRET (>= 32 chars).
 * When missing (local demo / CI), placeholders keep builds working and
 * `authConfigured` is false so the UI runs in clearly-labelled demo mode.
 * The placeholder secret is public and never used when real env is set.
 */
const baseUrl = process.env.NEON_AUTH_BASE_URL?.trim();
const cookieSecret = process.env.NEON_AUTH_COOKIE_SECRET?.trim();

export const authConfigured: boolean = Boolean(
  baseUrl && cookieSecret && cookieSecret.length >= 32,
);

export const auth = createNeonAuth({
  baseUrl: baseUrl || "https://auth.invalid",
  cookies: {
    secret:
      cookieSecret && cookieSecret.length >= 32
        ? cookieSecret
        : "local-build-placeholder-not-a-secret-0000",
  },
});

export interface SessionUser { id: string; name: string | null; email: string | null }

export async function getSessionUser(): Promise<SessionUser | null> {
  if (!authConfigured) return null;
  try {
    const { data } = await auth.getSession();
    const user = data?.user;
    if (!user?.id) return null;
    return {
      id: String(user.id),
      name: user.name ? String(user.name) : null,
      email: user.email ? String(user.email) : null,
    };
  } catch {
    return null;
  }
}
