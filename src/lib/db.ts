import { neon } from "@neondatabase/serverless";

/** Server-only Neon Postgres client. Null when DATABASE_URL is not set (demo). */
export const dbConfigured = Boolean(process.env.DATABASE_URL?.trim());
export const sql = dbConfigured ? neon(process.env.DATABASE_URL!.trim()) : null;
