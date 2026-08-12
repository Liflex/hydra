import { getCloudSaveStorageConfig } from "@main/services/cloud-save";

import { registerEvent } from "../register-event";

registerEvent("getCloudSaveStorageConfig", () => getCloudSaveStorageConfig());
