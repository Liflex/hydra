import type { CloudSaveStorageConfig } from "@types";

export const migrateLegacySelfHostedStorageConfig = (
  value: unknown
): CloudSaveStorageConfig | null => {
  if (!value || typeof value !== "object") return null;
  const legacy = value as Record<string, unknown>;
  if (
    legacy.storageType !== "self-hosted" ||
    typeof legacy.selfHostedPath !== "string" ||
    legacy.selfHostedPath.length === 0
  ) {
    return null;
  }

  return {
    schemaVersion: 1,
    kind: "local-folder",
    localRoot: legacy.selfHostedPath,
  };
};
