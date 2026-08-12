/** Local fork builds must never download a binary from Hydra's official feed. */
export const shouldEnableAutoUpdates = (version: string) =>
  !version.includes("-local.");
