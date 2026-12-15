import { describe, expect, it } from "vitest";
import { createSerialRunner } from "../shared/serialRunner";

function deferred() {
  let resolve!: () => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<void>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe("createSerialRunner", () => {
  it("never runs the task concurrently and coalesces calls made during a run", async () => {
    const gates = [deferred(), deferred()];
    let active = 0;
    let maxActive = 0;
    let started = 0;
    const run = createSerialRunner(async () => {
      const gate = gates[started++];
      active++;
      maxActive = Math.max(maxActive, active);
      await gate.promise;
      active--;
    });

    const first = run();
    const second = run();
    const third = run();
    expect(second).toBe(third);
    expect(started).toBe(1);

    gates[0].resolve();
    await first;
    await Promise.resolve();
    expect(started).toBe(2);

    gates[1].resolve();
    await second;
    expect(started).toBe(2);
    expect(maxActive).toBe(1);
  });

  it("starts the follow-up run even when the active run fails", async () => {
    const gate = deferred();
    let started = 0;
    const run = createSerialRunner(async () => {
      started++;
      if (started === 1) await gate.promise;
    });

    const first = run();
    const second = run();
    gate.reject(new Error("upload failed"));

    await expect(first).rejects.toThrow("upload failed");
    await expect(second).resolves.toBeUndefined();
    expect(started).toBe(2);
  });

  it("starts a fresh run once the previous run has settled", async () => {
    let started = 0;
    const run = createSerialRunner(async () => {
      started++;
    });

    await run();
    await run();

    expect(started).toBe(2);
  });
});
