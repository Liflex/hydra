import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  getCloudSaveAccessAction,
  isCloudSaveStorageSupportedForShop,
} from "./cloud-save-access.js";

const getAccessAction = getCloudSaveAccessAction as unknown as (
  storageKind: "hydra-cloud" | "local-folder",
  isAuthenticated: boolean,
  hasActiveSubscription: boolean
) => ReturnType<typeof getCloudSaveAccessAction>;

describe("cloud save access", () => {
  it("opens Local folder saves without an account", () => {
    assert.equal(getAccessAction("local-folder", false, false), "open");
  });

  it("sends unauthenticated Hydra Cloud users to sign in", () => {
    assert.equal(getAccessAction("hydra-cloud", false, false), "sign-in");
  });

  it("sends Hydra Cloud users without a subscription to the paywall", () => {
    assert.equal(getAccessAction("hydra-cloud", true, false), "paywall");
  });

  it("opens Hydra Cloud only for active subscribers", () => {
    assert.equal(getAccessAction("hydra-cloud", true, true), "open");
  });

  it("keeps Hydra Cloud Steam-only but supports Local folder saves for every library shop", () => {
    assert.equal(
      isCloudSaveStorageSupportedForShop("hydra-cloud", "steam"),
      true
    );
    assert.equal(
      isCloudSaveStorageSupportedForShop("hydra-cloud", "custom"),
      false
    );
    assert.equal(
      isCloudSaveStorageSupportedForShop("local-folder", "steam"),
      true
    );
    assert.equal(
      isCloudSaveStorageSupportedForShop("local-folder", "launchbox"),
      true
    );
    assert.equal(
      isCloudSaveStorageSupportedForShop("local-folder", "custom"),
      true
    );
  });
});
