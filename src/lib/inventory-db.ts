// Server-side reading and writing of the at-home list inside the household document.
import { sql } from "./db";
import type { InventoryItem } from "./core";
import type { InventoryDb } from "./mcp";

export function inventoryDb(householdId: string): InventoryDb {
  const load = async () => {
    const [r] = await sql!`select state, updated_at::text as at from household_state where household_id = ${householdId}`;
    const state = r?.state as { v?: number; inventory?: InventoryItem[]; inventoryStamp?: number } | undefined;
    return state && !state.v && Array.isArray(state.inventory) ? { state, at: r.at as string } : null;
  };
  return {
    read: async () => (await load())?.state.inventory ?? null,
    async change(fn) {
      // retried if the app saved in between
      for (let attempt = 0; attempt < 4; attempt++) {
        const found = await load();
        if (!found) return null;
        const { inventory, result } = fn(found.state.inventory!);
        // the stamp keeps an open app from writing its older list back
        const stamp = Math.max(Date.now(), (found.state.inventoryStamp ?? 0) + 1);
        const patch = JSON.stringify({ inventory, inventoryStamp: stamp });
        const rows = await sql!`update household_state set state = state || ${patch}::jsonb, updated_at = now()
          where household_id = ${householdId} and updated_at::text = ${found.at} returning household_id`;
        if (rows.length) return result;
      }
      throw new Error("inventory_busy");
    },
  };
}
