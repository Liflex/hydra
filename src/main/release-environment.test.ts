import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  missingRequiredReleaseEnvironment,
  requiredReleaseEnvironmentKeys,
} from "./release-environment.js";

describe("release environment", () => {
  it("rejects a release with an absent required service URL", () => {
    const environment = Object.fromEntries(
      requiredReleaseEnvironmentKeys.map((key) => [key, "https://example.test"])
    );
    environment.MAIN_VITE_API_URL = "";

    assert.deepEqual(missingRequiredReleaseEnvironment(environment), [
      "MAIN_VITE_API_URL",
    ]);
  });

  it("accepts a release when every required service URL is configured", () => {
    const environment = Object.fromEntries(
      requiredReleaseEnvironmentKeys.map((key) => [key, "https://example.test"])
    );

    assert.deepEqual(missingRequiredReleaseEnvironment(environment), []);
  });

  it("does not require a remote renderer host for a fork release", () => {
    assert.equal(
      (requiredReleaseEnvironmentKeys as readonly string[]).includes(
        "MAIN_VITE_LAUNCHER_SUBDOMAIN"
      ),
      false
    );
  });
});
