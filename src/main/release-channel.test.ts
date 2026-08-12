import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { shouldEnableAutoUpdates } from "./release-channel.js";

describe("release channel", () => {
  it("disables upstream auto-updates for local fork builds", () => {
    assert.equal(shouldEnableAutoUpdates("4.1.2-local.4"), false);
  });

  it("keeps auto-updates available for official release versions", () => {
    assert.equal(shouldEnableAutoUpdates("4.1.2"), true);
  });
});
