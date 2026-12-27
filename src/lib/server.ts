import { authConfigured, getSessionUser } from "./auth/server";
import { dbConfigured, sql } from "./db";
import { ensureSchema, type Sql } from "./household";

/** Without database and login (development) data stays in the browser. */
export const localMode = !dbConfigured && !authConfigured;

let ready: Promise<unknown> | null = null;
export async function database(): Promise<Sql> {
  if (!sql) throw new Error("database_not_configured");
  const run = sql as unknown as Sql;
  ready ??= ensureSchema(run).catch((e) => { ready = null; throw e; });
  await ready;
  return run;
}

export const currentUser = getSessionUser;
