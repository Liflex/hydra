export const requiredReleaseEnvironmentKeys = [
  "MAIN_VITE_API_URL",
  "MAIN_VITE_AUTH_URL",
  "MAIN_VITE_CHECKOUT_URL",
  "MAIN_VITE_EXTERNAL_RESOURCES_URL",
  "MAIN_VITE_LAUNCHER_SUBDOMAIN",
  "RENDERER_VITE_EXTERNAL_RESOURCES_URL",
] as const;

export const missingRequiredReleaseEnvironment = (
  environment: Record<string, string | undefined>
): string[] =>
  requiredReleaseEnvironmentKeys.filter((key) => !environment[key]?.trim());
