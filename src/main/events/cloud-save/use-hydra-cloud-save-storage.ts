import {
  assertCloudSaveSubscription,
  setCloudSaveStorageConfig,
} from "@main/services/cloud-save";

import { registerEvent } from "../register-event";

registerEvent("useHydraCloudSaveStorage", () => {
  assertCloudSaveSubscription();
  return setCloudSaveStorageConfig({
    schemaVersion: 1,
    kind: "hydra-cloud",
    localRoot: null,
  });
});
