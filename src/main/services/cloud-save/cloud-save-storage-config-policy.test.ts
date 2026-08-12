import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { migrateLegacySelfHostedStorageConfig } from "./cloud-save-storage-config-policy.js";

describe("legacy self-hosted Cloud Save migration", () => {
  it("preserves the configured legacy folder as a Local folder selection", () => {
    assert.deepEqual(
      migrateLegacySelfHostedStorageConfig({
        storageType: "self-hosted",
        selfHostedPath: "C:\\Cloud Saves",
      }),
      {
        schemaVersion: 1,
        kind: "local-folder",
        localRoot: "C:\\Cloud Saves",
      }
    );
  });

  it("does not guess a folder from malformed or Hydra Cloud legacy config", () => {
    assert.equal(migrateLegacySelfHostedStorageConfig(null), null);
    assert.equal(
      migrateLegacySelfHostedStorageConfig({ storageType: "hydra-cloud" }),
      null
    );
    assert.equal(
      migrateLegacySelfHostedStorageConfig({
        storageType: "self-hosted",
        selfHostedPath: "",
      }),
      null
    );
  });
});
