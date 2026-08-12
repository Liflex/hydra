import { BrowserWindow, dialog } from "electron";

import {
  getCloudSaveStorageConfig,
  setCloudSaveStorageConfig,
} from "@main/services/cloud-save";

import { registerEvent } from "../register-event";

registerEvent(
  "selectLocalCloudSaveFolder",
  async (): Promise<Awaited<
    ReturnType<typeof getCloudSaveStorageConfig>
  > | null> => {
    const result = await dialog.showOpenDialog(
      BrowserWindow.getFocusedWindow()!,
      {
        properties: ["openDirectory", "dontAddToRecent"],
      }
    );
    const localRoot = result.filePaths[0];
    if (result.canceled || !localRoot) return null;
    return setCloudSaveStorageConfig({
      schemaVersion: 1,
      kind: "local-folder",
      localRoot,
    });
  }
);
