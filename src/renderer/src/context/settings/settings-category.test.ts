import assert from "node:assert/strict";
import { describe, it } from "node:test";

// @ts-ignore The Node ESM test runner requires the source extension.
import { resolveSettingsCategoryId } from "./settings-category.ts";

describe("settings category resolution", () => {
  it("accepts the global cloud saves route without authentication state", () => {
    assert.equal(resolveSettingsCategoryId("cloud_saves"), "cloud_saves");
  });

  it("rejects unknown settings routes", () => {
    assert.equal(resolveSettingsCategoryId("unknown"), null);
  });
});
