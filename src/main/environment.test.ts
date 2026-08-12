import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { isStagingApiUrl } from "./environment.js";

describe("main environment", () => {
  it("treats a missing API URL as a non-staging build", () => {
    assert.equal(isStagingApiUrl(undefined), false);
  });

  it("recognises a staging API URL", () => {
    assert.equal(isStagingApiUrl("https://api.staging.hydralauncher.gg"), true);
  });
});
