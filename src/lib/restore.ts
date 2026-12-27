import { sql } from "./db";

let done: Promise<unknown> | null = null;

/**
 * A short-lived rewrite (27/12/2026) saved data in another format and kept the
 * original in household_state.legacy. Put the original back, once.
 */
export function restoreLegacyState() {
  if (!sql) return Promise.resolve();
  done ??= sql`
    update household_state set state = legacy
    where legacy is not null and state->>'v' is not null`
    // no `legacy` column: the rewrite never touched this database
    .catch((e) => { if (e?.code !== "42703") { done = null; throw e; } });
  return done;
}
