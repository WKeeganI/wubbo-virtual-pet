import { Box3, Vector3 } from "three/webgpu";
import { describe, expect, it } from "vitest";
import { createBoat, SEAT, STROKE_SECONDS, strokeAt } from "./boat.ts";

describe("rowing", () => {
  it("pulls the handles in as the blades push water astern, then recovers above water", () => {
    const catchStroke = strokeAt(0);
    const pull = strokeAt(STROKE_SECONDS / 4);
    const release = strokeAt(STROKE_SECONDS / 2);
    const recover = strokeAt((3 * STROKE_SECONDS) / 4);
    expect(catchStroke.grip.z).toBeGreaterThan(release.grip.z);
    expect(catchStroke.lean).toBeGreaterThan(release.lean);
    expect(catchStroke.direction.z).toBeLessThan(release.direction.z);
    expect(pull.feather).toBeLessThan(0.05);
    expect(recover.feather).toBeGreaterThan(1.5);
    const boat = createBoat();
    const oars = boat.group.children.filter((c) => c.name === "oar");
    expect(oars).toHaveLength(2);
    for (const stroke of [pull, recover]) {
      boat.row(stroke);
      for (const oar of oars) {
        const bounds = new Box3().setFromObject(oar, true);
        if (stroke === pull) expect(bounds.min.y).toBeLessThan(0);
        else expect(bounds.min.y).toBeGreaterThan(0.1);
      }
    }
  });

  it("keeps both grips on their shafts and the rowlocks fixed through the full stroke", () => {
    const boat = createBoat();
    for (let i = 0; i <= 48; i++) {
      const stroke = strokeAt((i / 48) * STROKE_SECONDS);
      boat.row(stroke);
      for (const oar of boat.group.children.filter((c) => c.name === "oar")) {
        const side = Math.sign(oar.position.x);
        const grip = new Vector3(side * stroke.grip.x, stroke.grip.y + SEAT, stroke.grip.z);
        const local = oar.worldToLocal(grip);
        expect(local.x).toBeCloseTo(-0.245);
        expect(local.y).toBeCloseTo(0);
        expect(local.z).toBeCloseTo(0);
      }
    }
  });
});
