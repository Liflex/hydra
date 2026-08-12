export interface InteractiveStartupSteps {
  prepare: () => Promise<void>;
  present: () => Promise<void>;
  runDeferred: () => Promise<void>;
  onDeferredError: (error: unknown) => void;
}

/**
 * Make the application interactive once its local prerequisites are ready.
 * Startup work that can involve network, downloads, or filesystem scans must
 * not delay creation of the first window.
 */
export const initializeInteractiveStartup = async ({
  prepare,
  present,
  runDeferred,
  onDeferredError,
}: InteractiveStartupSteps): Promise<void> => {
  await prepare();
  await present();
  void runDeferred().catch(onDeferredError);
};
