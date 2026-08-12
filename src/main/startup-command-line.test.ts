import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { getStartupCommandLineSwitches } from "./startup-command-line.js";

describe("startup command line switches", () => {
  it("does not disable Electron sandboxing on Windows", () => {
    assert.deepEqual(getStartupCommandLineSwitches("win32"), []);
  });

  it("keeps the Linux ozone platform hint", () => {
    assert.deepEqual(getStartupCommandLineSwitches("linux"), [
      ["ozone-platform-hint", "auto"],
    ]);
  });
});
