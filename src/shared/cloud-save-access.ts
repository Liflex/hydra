export type CloudSaveAccessAction = "sign-in" | "paywall" | "open";
export type CloudSaveStorageKind = "hydra-cloud" | "local-folder";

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
