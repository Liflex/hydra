import type { CloudSaveStorageKind } from "@shared";

export type { CloudSaveStorageKind } from "@shared";

export interface CloudSaveStorageConfig {
  schemaVersion: 1;
  kind: CloudSaveStorageKind;
  localRoot: string | null;
}

export interface CloudSaveStorageSelection {
  config: CloudSaveStorageConfig;
  scope: string;
}
