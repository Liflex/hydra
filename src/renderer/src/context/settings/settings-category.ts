export const settingsCategoryIds = [
  "general",
  "downloads",
  "download_sources",
  "notifications",
  "content_gameplay",
  "integrations",
  "cloud_saves",
  "compatibility",
  "account_privacy",
  "big_picture",
  "emulation",
] as const;

export type SettingsCategoryId = (typeof settingsCategoryIds)[number];

export const resolveSettingsCategoryId = (
  value: string
): SettingsCategoryId | null =>
  settingsCategoryIds.includes(value as SettingsCategoryId)
    ? (value as SettingsCategoryId)
    : null;
