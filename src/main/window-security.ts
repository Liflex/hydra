/**
 * Application-owned renderer windows use the typed preload bridge and do not
 * need Node in the renderer. Keep their Chromium sandbox enabled by default.
 */
export const getTrustedWindowWebPreferences = (preload: string) => ({
  preload,
  sandbox: true,
  contextIsolation: true,
  nodeIntegration: false,
});
