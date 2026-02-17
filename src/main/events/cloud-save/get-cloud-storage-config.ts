import { registerEvent } from "../register-event";
import { CloudStorageProviderFactory } from "@main/services";
import type { CloudStorageConfig } from "@types";

const getCloudStorageConfig = async (): Promise<CloudStorageConfig> => {
  return CloudStorageProviderFactory.getConfig();
};

registerEvent("getCloudStorageConfig", getCloudStorageConfig);
