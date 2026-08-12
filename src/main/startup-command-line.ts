export type StartupCommandLineSwitch = readonly [name: string, value?: string];

export const getStartupCommandLineSwitches = (
  platform: NodeJS.Platform
): readonly StartupCommandLineSwitch[] =>
  platform === "linux" ? [["ozone-platform-hint", "auto"]] : [];
