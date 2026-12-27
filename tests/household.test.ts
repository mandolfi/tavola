// Runs against a real, empty PostgreSQL: TEST_DATABASE_URL=postgres://… npm test
import { Client } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ensureSchema, householdOf, joinHousehold, saveState, type Sql } from "@/lib/household";

const url = process.env.TEST_DATABASE_URL;

describe.skipIf(!url)("database", () => {
  const client = new Client({ connectionString: url });
  const sql: Sql = async (strings, ...values) =>
    (await client.query(strings.reduce((q, part, i) => `${q}$${i}${part}`), values)).rows;
  const run = Date.now();
  const first = `first-${run}`, second = `second-${run}`;

  beforeAll(async () => {
    await client.connect();
    await ensureSchema(sql);
  });
  afterAll(() => client.end());

  it("creates a household on first save and refuses stale saves", async () => {
    expect(await householdOf(sql, first)).toBeNull();
    expect(await saveState(sql, first, { v: 1, n: 1 }, 0)).toBe(1);
    expect(await saveState(sql, first, { v: 1, n: 2 }, 0)).toBeNull();
    expect(await saveState(sql, first, { v: 1, n: 3 }, 1)).toBe(2);
    expect((await householdOf(sql, first))!.state).toEqual({ v: 1, n: 3 });
  });

  it("keeps the previous app's data when it is first overwritten", async () => {
    const { id } = (await householdOf(sql, first))!;
    await client.query("update household_state set state = $1, legacy = null, version = 0 where household_id = $2", [{ persons: [] }, id]);
    await saveState(sql, first, { v: 1 }, 0);
    await saveState(sql, first, { v: 1 }, 1);
    const [row] = await sql`select legacy from household_state where household_id = ${id}`;
    expect(row.legacy).toEqual({ persons: [] });
  });

  it("lets the second parent join with the code", async () => {
    const { id, inviteCode } = (await householdOf(sql, first))!;
    expect(await joinHousehold(sql, second, "nope")).toBe(false);
    await saveState(sql, second, { v: 1 }, 0);
    expect(await joinHousehold(sql, second, inviteCode.toLowerCase())).toBe(true);
    expect((await householdOf(sql, second))!.id).toBe(id);
  });

  it("can prepare the schema twice", async () => {
    await expect(ensureSchema(sql)).resolves.not.toThrow();
  });
});
