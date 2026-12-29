import { describe, expect, it } from "vitest";
import { createPetMesh } from "../scene/pet-mesh.ts";
import { previewPoses } from "../sim/look-preview.ts";
import { cueAt, volumeAt } from "./cues.ts";
import { samplesFor, type Effect } from "./effects.ts";

const poses = previewPoses("Wubbo");

function listen(label: string, seconds: number, fps: number, speed = 0) {
  const pose = poses.find((p) => p.label === label);
  if (!pose) throw new Error("No preview for " + label);
  const pet = createPetMesh();
  pet.react(pose.reaction, 0);
  const heard: Effect[] = [];
  for (let frame = 1; frame <= seconds * fps; frame++) {
    const cue = pet.animate(pose.state, frame / fps, 1 / fps, { metres: speed / fps, turn: 0 });
    if (cue) heard.push(cue);
  }
  return heard;
}

describe("the sounds of a visit", () => {
  it.each([20, 30, 60, 120])("matches animation beats at %i frames per second", (fps) => {
    expect(listen("Walk", 2, fps, 1)).toEqual(Array<Effect>(5).fill("step"));
    expect(listen("Walk", 2, fps)).toEqual([]);
    expect(listen("Row", 5, fps)).toEqual(["splash", "splash", "splash"]);
    expect(listen("Sleeping", 6, fps)).toEqual(["snore", "snore"]);
    expect(listen("Happy", 3, fps)).toEqual(["chirp"]);
    expect(listen("Patted", 2, fps)).toEqual(["chirp"]);
    expect(listen("Surprised", 2, fps)).toEqual(["chirp"]);
    expect(listen("Fed", 2, fps)).toEqual(["munch", "munch"]);
  });

  it("handles meals and swims and skips missed cues after a pause", () => {
    expect(cueAt(0.31, 0.02, "eating", "eat", false, undefined, 0)).toBe("munch");
    expect(cueAt(0.61, 0.02, "calm", "swim", false, undefined, 0)).toBe("splash");
    expect(cueAt(0.61, 0, "calm", "swim", false, undefined, 0)).toBeNull();
    expect(cueAt(2.5, 1, "curious", "row", false, undefined, 0)).toBeNull();
  });

  it("keeps a nearby pet audible and falls silent at the edge of earshot", () => {
    expect(volumeAt(1)).toBe(1);
    expect(volumeAt(4)).toBe(1);
    expect(volumeAt(10)).toBeLessThan(0.5);
    expect(volumeAt(10)).toBeGreaterThan(volumeAt(16));
    expect(volumeAt(17)).toBe(0);
    expect(volumeAt(200)).toBe(0);
  });

  it.each([24000, 44100, 48000])("renders bounded clips with quiet ends at %i Hz", (rate) => {
    for (const effect of ["step", "splash", "snore", "chirp", "munch"] as const) {
      const samples = samplesFor(effect, rate);
      const peak = samples.reduce((max, s) => Math.max(max, Math.abs(s)), 0);
      expect(peak).toBeGreaterThan(0.03);
      expect(peak).toBeLessThan(0.5);
      expect(Math.abs(samples[0] ?? 1)).toBe(0);
      expect(Math.abs(samples.at(-1) ?? 1)).toBe(0);
    }
  });
});
