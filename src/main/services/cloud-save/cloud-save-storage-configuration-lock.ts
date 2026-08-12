let activeOperations = 0;
const launchGuardScopes = new Set<string>();

/**
 * Storage selection is process-wide. Keep it stable while an operation is
 * preparing, committing, restoring, or deleting so its transport helpers
 * cannot observe different backends halfway through.
 */
export const runWithCloudSaveStorageConfigurationLock = async <T>(
  operation: () => Promise<T>
): Promise<T> => {
  activeOperations += 1;
  try {
    return await operation();
  } finally {
    activeOperations -= 1;
  }
};

export const assertCloudSaveStorageConfigurationCanChange = () => {
  if (activeOperations > 0 || launchGuardScopes.size > 0) {
    throw new Error("cloud_save_storage_change_blocked");
  }
};

export const retainCloudSaveStorageForLaunch = (scope: string) =>
  launchGuardScopes.add(scope);

export const releaseCloudSaveStorageForLaunch = (scope: string) =>
  launchGuardScopes.delete(scope);
