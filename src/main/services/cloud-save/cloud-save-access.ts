import {
  getCloudSaveAccessAction,
  SubscriptionRequiredError,
  UserNotLoggedInError,
} from "@shared";

import { HydraApi } from "../hydra-api";
import { getCloudSaveStorageSelection } from "./cloud-save-storage-config";

export const canAccessCloudSaves = (
  isLoggedIn: boolean,
  hasActiveSubscription: boolean
) => getCloudSaveAccessAction(isLoggedIn, hasActiveSubscription) === "open";

export const assertCloudSaveSubscription = (
  isLoggedIn = HydraApi.isLoggedIn(),
  hasActiveSubscription = HydraApi.hasActiveSubscription()
) => {
  if (!isLoggedIn) {
    throw new UserNotLoggedInError();
  }
  if (!hasActiveSubscription) {
    throw new SubscriptionRequiredError();
  }
};

export const assertCloudSaveStorageAccess = async () => {
  const storage = await getCloudSaveStorageSelection();
  if (storage.config.kind === "hydra-cloud") assertCloudSaveSubscription();
  return storage;
};

export const canAccessConfiguredCloudSaves = async () => {
  try {
    await assertCloudSaveStorageAccess();
    return true;
  } catch {
    return false;
  }
};
