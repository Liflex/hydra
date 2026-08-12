import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { getTrustedWindowWebPreferences } from "./window-security.js";

describe("trusted Hydra window preferences", () => {
  it("keeps application windows in Chromium's sandbox", () => {
    assert.deepEqual(getTrustedWindowWebPreferences("preload.mjs"), {
      preload: "preload.mjs",
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
    });
  });
});
