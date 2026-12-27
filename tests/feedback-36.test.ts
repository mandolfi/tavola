import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  nextDragTarget, sameDragTarget, shouldClearDragTarget,
} from "../src/lib/week-nav";

describe("CR36 drag flicker guards", () => {
  it("target state changes only when the cell actually changes", () => {
    const cell = { day: 2, meal: "dinner" as const };
    // Same cell again (dragover/dragenter storm): identical reference,
    // so React bails out with no render.
    expect(nextDragTarget(cell, { day: 2, meal: "dinner" })).toBe(cell);
    expect(nextDragTarget(null, null)).toBeNull();
    // Real change: new target.
    expect(nextDragTarget(cell, { day: 3, meal: "dinner" }))
      .toEqual({ day: 3, meal: "dinner" });
    expect(nextDragTarget(cell, { day: 2, meal: "lunch" }))
      .toEqual({ day: 2, meal: "lunch" });
    expect(nextDragTarget(cell, null)).toBeNull();
    expect(sameDragTarget(cell, { day: 2, meal: "dinner" })).toBe(true);
    expect(sameDragTarget(cell, null)).toBe(false);
  });

  it("dragleave crossing children or into a neighbour never clears", () => {
    expect(shouldClearDragTarget(true, true)).toBe(false); // child of cell
    expect(shouldClearDragTarget(false, true)).toBe(false); // neighbour cell
    expect(shouldClearDragTarget(false, false)).toBe(true); // left the grid
  });

  it("component: no per-pixel setState, fixed overlay, memo cells, cached validation", () => {
    const src = readFileSync("src/components/WeekGrid.tsx", "utf8");
    // dragover only preventDefaults
    const start = src.indexOf("onDragOver={(e)");
    const dragOver = src.slice(start, src.indexOf("onDragLeave={(e)", start));
    expect(dragOver).toContain("preventDefault");
    expect(dragOver).not.toContain("setTarget");
    expect(dragOver).not.toContain("setDragOver");
    // preview is a fixed overlay, never in flow (no layout shift)
    expect(src).toContain('data-testid="swap-preview"');
    expect(src).toContain("fixed inset-x-3 bottom-3");
    // memoised cells + validation cached per pending move
    expect(src).toContain("const WeekCell = memo(");
    expect(src).toContain("const moveErrors = useMemo(");
    // scroll-snap off while a move is pending; no cell transitions
    expect(src).toContain('pending ? "snap-none"');
    expect(src).not.toContain("p-2 transition");
  });
});
