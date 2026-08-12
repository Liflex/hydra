import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { getTrustedWindowWebPreferences } from "./window-security.js";

describe("trusted Hydra window preferences", () => {
  it("keeps the preload bridge compatible with the renderer", () => {
    assert.deepEqual(getTrustedWindowWebPreferences("preload.mjs"), {
      preload: "preload.mjs",
      sandbox: false,
      contextIsolation: true,
      nodeIntegration: false,
    });
  });
});
