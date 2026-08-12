import type { GameShop, SyncGameCloudSaveResult } from "@types";

import {
  releaseCloudSaveStorageForLaunch,
  retainCloudSaveStorageForLaunch,
} from "./cloud-save-storage-configuration-lock.js";

export interface CloudSaveLaunchGuard {
  environmentId: string;
  baseRemoteHash: string | null;
  uploadAllowed: boolean;
  createdAt: string;
  storageScope?: string;
}

const guards = new Map<string, CloudSaveLaunchGuard>();

const getKey = (objectId: string, shop: GameShop) =>
  JSON.stringify([shop, objectId]);

export const setCloudSaveLaunchGuard = (
  objectId: string,
  shop: GameShop,
  guard: CloudSaveLaunchGuard
) => {
  const key = getKey(objectId, shop);
  const previous = guards.get(key);
  if (previous?.storageScope) {
    releaseCloudSaveStorageForLaunch(previous.storageScope);
  }
  guards.set(key, guard);
  if (guard.storageScope) retainCloudSaveStorageForLaunch(guard.storageScope);
};

export const consumeCloudSaveLaunchGuard = (
  objectId: string,
  shop: GameShop
) => {
  const key = getKey(objectId, shop);
  const guard = guards.get(key) ?? null;
  guards.delete(key);
  return guard;
};

export const releaseConsumedCloudSaveLaunchGuard = (
  guard: CloudSaveLaunchGuard | null
) => {
  if (guard?.storageScope) releaseCloudSaveStorageForLaunch(guard.storageScope);
};

export const clearCloudSaveLaunchGuard = (objectId: string, shop: GameShop) => {
  const key = getKey(objectId, shop);
  const guard = guards.get(key);
  guards.delete(key);
  if (guard?.storageScope) releaseCloudSaveStorageForLaunch(guard.storageScope);
};

export const canUploadCloudSaveAfterLaunch = (
  guard: CloudSaveLaunchGuard | null,
  currentEnvironmentId: string
) =>
  guard?.uploadAllowed === true && guard.environmentId === currentEnvironmentId;

export const canCreateCloudSaveUploadGuard = (
  preparationSafe: boolean,
  environmentId: string,
  preLaunchResult: SyncGameCloudSaveResult | null
) =>
  preparationSafe &&
  preLaunchResult !== null &&
  preLaunchResult.trigger === "pre-launch" &&
  preLaunchResult.environmentId === environmentId &&
  preLaunchResult.action !== "conflict" &&
  preLaunchResult.finalState !== "partial";

export const shouldBlockGameLaunchForCloudSave = (
  preLaunchResult: SyncGameCloudSaveResult | null,
  restoreFailed = false
) =>
  restoreFailed ||
  (preLaunchResult?.trigger === "pre-launch" &&
    preLaunchResult.action === "conflict");
