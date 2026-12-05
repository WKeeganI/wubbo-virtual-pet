import { describe, expect, it } from "vitest";
import { connectPatiently, isOutOfDate } from "./patient-connect.ts";

const noWait = () => Promise.resolve();

describe("reaching the server patiently", () => {
  it("keeps trying until the server answers, saying how many tries have failed", async () => {
    let tries = 0;
    const waiting: number[] = [];
    const pet = await connectPatiently(
      () => {
        tries++;
        return tries < 4
          ? Promise.reject(new Error("couldn't reach the Wubbo server"))
          : Promise.resolve("Wubbo");
      },
      (failures) => waiting.push(failures),
      noWait,
    );
    expect(pet).toBe("Wubbo");
    expect(waiting).toEqual([1, 2, 3]);
  });

  it("connects first time without a word when the server is there", async () => {
    const waiting: number[] = [];
    await connectPatiently(
      () => Promise.resolve("Wubbo"),
      (n) => waiting.push(n),
      noWait,
    );
    expect(waiting).toEqual([]);
  });

  it("gives up straight away if the page is out of date: only a reload fixes that", async () => {
    const outOfDate = new Error("this page is out of date. Reload it to get the latest version");
    expect(isOutOfDate(outOfDate)).toBe(true);
    await expect(
      connectPatiently(
        () => Promise.reject(outOfDate),
        () => undefined,
        noWait,
      ),
    ).rejects.toBe(outOfDate);
  });
});
