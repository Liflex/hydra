import assert from "node:assert/strict";
import { test } from "node:test";

import { initializeInteractiveStartup } from "./startup-sequencing.js";

test("presents the application before deferred startup work settles", async () => {
  const steps: string[] = [];
  let releaseDeferredWork: (() => void) | undefined;

  await initializeInteractiveStartup({
    prepare: async () => {
      steps.push("prepare");
    },
    present: async () => {
      steps.push("present");
    },
    runDeferred: async () => {
      steps.push("deferred");
      await new Promise<void>((resolve) => {
        releaseDeferredWork = resolve;
      });
    },
    onDeferredError: () => {
      throw new Error("Deferred startup should not fail in this test");
    },
  });

  assert.deepEqual(steps, ["prepare", "present", "deferred"]);
  releaseDeferredWork?.();
});

test("reports a deferred startup failure without rejecting interactive startup", async () => {
  const failures: unknown[] = [];

  await initializeInteractiveStartup({
    prepare: async () => undefined,
    present: async () => undefined,
    runDeferred: async () => {
      throw new Error("background failure");
    },
    onDeferredError: (error) => {
      failures.push(error);
    },
  });

  await new Promise((resolve) => setImmediate(resolve));

  assert.equal((failures[0] as Error).message, "background failure");
});
