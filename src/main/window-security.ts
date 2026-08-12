/**
 * Hydra's preload bridge currently depends on Electron renderer capabilities
 * unavailable in sandboxed preload contexts. Keep Node integration disabled
 * and context isolation enabled, but do not force Chromium's renderer
 * sandbox until that bridge has been migrated and verified end-to-end.
 */
export const getTrustedWindowWebPreferences = (preload: string) => ({
  preload,
  sandbox: false,
  contextIsolation: true,
  nodeIntegration: false,
});
