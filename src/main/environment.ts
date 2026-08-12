export const isStagingApiUrl = (apiUrl: string | undefined): boolean =>
  apiUrl?.includes("staging") ?? false;
