import type { GameShop } from "@types";

export type CloudSaveAccessAction = "sign-in" | "paywall" | "open";
export type CloudSaveStorageKind = "hydra-cloud" | "local-folder";

/**
 * Local-folder storage first uses manifest-based discovery and exposes a
 * manually selected path only as a fallback. It works for every library shop;
 * the paid Hydra Cloud contract remains Steam-only.
 */
export const isCloudSaveStorageSupportedForShop = (
  storageKind: CloudSaveStorageKind,
  shop: GameShop
) => storageKind === "local-folder" || shop === "steam";

export function getCloudSaveAccessAction(
  storageKind: CloudSaveStorageKind,
  isAuthenticated: boolean,
  hasActiveSubscription: boolean
): CloudSaveAccessAction;
export function getCloudSaveAccessAction(
  isAuthenticated: boolean,
  hasActiveSubscription: boolean
): CloudSaveAccessAction;
export function getCloudSaveAccessAction(
  storageKindOrIsAuthenticated: CloudSaveStorageKind | boolean,
  isAuthenticatedOrHasActiveSubscription: boolean,
  hasActiveSubscription = false
): CloudSaveAccessAction {
  const storageKind =
    typeof storageKindOrIsAuthenticated === "string"
      ? storageKindOrIsAuthenticated
      : "hydra-cloud";
  const isAuthenticated =
    typeof storageKindOrIsAuthenticated === "string"
      ? isAuthenticatedOrHasActiveSubscription
      : storageKindOrIsAuthenticated;
  const subscriptionIsActive =
    typeof storageKindOrIsAuthenticated === "string"
      ? hasActiveSubscription
      : isAuthenticatedOrHasActiveSubscription;

  if (storageKind === "local-folder") return "open";
  if (!isAuthenticated) return "sign-in";
  if (!subscriptionIsActive) return "paywall";
  return "open";
}
