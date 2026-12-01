import { describe, expect, it } from "vitest";
import { coalesce } from "./coalesce";

describe("coalesce", () => {
  it("starts the queued run after the current run fails", async () => {
    let runs = 0;
    let fail: ((error: Error) => void) | undefined;
    const load = coalesce(async () => {
      runs += 1;
      if (runs === 1) {
        await new Promise<void>((_resolve, reject) => {
          fail = reject;
        });
      }
    });

    const first = load();
    const queued = load();
    fail?.(new Error("read failed"));

    await expect(first).rejects.toThrow("read failed");
    await expect(queued).resolves.toBeUndefined();
    expect(runs).toBe(2);
    await expect(load()).resolves.toBeUndefined();
    expect(runs).toBe(3);
  });
});
