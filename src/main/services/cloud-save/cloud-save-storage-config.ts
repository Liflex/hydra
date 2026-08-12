import { db, levelKeys } from "@main/level";
import type {
  CloudSaveStorageConfig,
  CloudSaveStorageSelection,
  User,
} from "@types";

import {
  getLocalFolderStorageScope,
  validateLocalCloudSaveFolder,
} from "./local-folder-validation";
import { migrateLegacySelfHostedStorageConfig } from "./cloud-save-storage-config-policy";
import { assertCloudSaveStorageConfigurationCanChange } from "./cloud-save-storage-configuration-lock";

const defaultConfig: CloudSaveStorageConfig = {
  schemaVersion: 1,
  kind: "hydra-cloud",
  localRoot: null,
};

const isCloudSaveStorageConfig = (
  value: unknown
): value is CloudSaveStorageConfig => {
  if (!value || typeof value !== "object") return false;
  const config = value as Record<string, unknown>;
  return (
    config.schemaVersion === 1 &&
    (config.kind === "hydra-cloud" || config.kind === "local-folder") &&
    (config.localRoot === null || typeof config.localRoot === "string") &&
    (config.kind !== "local-folder" || typeof config.localRoot === "string")
  );
};

const readRootValue = async <T>(key: string): Promise<T | null> =>
  db.get<string, T>(key, { valueEncoding: "json" }).catch(() => null);

const migrateLegacySelfHostedConfig = async () => {
  const legacy = await readRootValue<unknown>(
    levelKeys.legacySelfHostedCloudStorageConfig
  );
  const config = migrateLegacySelfHostedStorageConfig(legacy);
  if (!config) return null;
  await db.put(levelKeys.cloudSaveStorageConfig, config, {
    valueEncoding: "json",
  });
  return config;
};

export const getCloudSaveStorageConfig =
  async (): Promise<CloudSaveStorageConfig> => {
    const current = await readRootValue<unknown>(
      levelKeys.cloudSaveStorageConfig
    );
    if (isCloudSaveStorageConfig(current)) return current;
    return (await migrateLegacySelfHostedConfig()) ?? defaultConfig;
  };

export const setCloudSaveStorageConfig = async (
  config: CloudSaveStorageConfig
): Promise<CloudSaveStorageConfig> => {
  assertCloudSaveStorageConfigurationCanChange();
  if (config.schemaVersion !== 1) {
    throw new Error("cloud_save_storage_config_invalid");
  }

  const normalized: CloudSaveStorageConfig =
    config.kind === "local-folder"
      ? {
          schemaVersion: 1,
          kind: "local-folder",
          localRoot: await validateLocalCloudSaveFolder(config.localRoot ?? ""),
        }
      : defaultConfig;

  await db.put(levelKeys.cloudSaveStorageConfig, normalized, {
    valueEncoding: "json",
  });
  return normalized;
};

export const getCloudSaveStorageSelection =
  async (): Promise<CloudSaveStorageSelection> => {
    const config = await getCloudSaveStorageConfig();
    if (config.kind === "hydra-cloud") {
      return { config, scope: "hydra-cloud" };
    }

    const localRoot = await validateLocalCloudSaveFolder(
      config.localRoot ?? ""
    );
    return {
      config: { ...config, localRoot },
      scope: getLocalFolderStorageScope(localRoot),
    };
  };

/**
 * A stable owner key for client-side Cloud Save state. Local folders never
 * require an account; the opaque folder scope prevents their state from
 * sharing anchors or custom paths with Hydra Cloud.
 */
export const getCloudSaveStorageOwnerId = async () => {
  const storage = await getCloudSaveStorageSelection();
  if (storage.config.kind === "local-folder") return storage.scope;

  const user = await db
    .get<string, User>(levelKeys.user, { valueEncoding: "json" })
    .catch(() => null);
  if (!user?.id) throw new Error("Cloud save sync requires a signed-in user");
  return user.id;
};
