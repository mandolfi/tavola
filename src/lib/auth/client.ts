"use client";
import { createAuthClient } from "@neon/auth/next";
/** Browser client; calls /api/auth on this origin, proxied to Neon Auth. */
export const authClient = createAuthClient();
