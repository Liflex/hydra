import { registerEvent } from "../register-event";
import { dialog } from "electron";

interface SelectSelfHostedFolderResponse {
  canceled: boolean;
  filePaths: string[];
}

const selectSelfHostedFolder =
  async (): Promise<SelectSelfHostedFolderResponse> => {
    const result = await dialog.showOpenDialog({
      title: "Select Self-Hosted Storage Folder",
      message: "Choose a folder to store your cloud saves",
      properties: ["openDirectory", "createDirectory"],
      buttonLabel: "Select Folder",
    });

    return {
      canceled: result.canceled,
      filePaths: result.filePaths,
    };
  };

registerEvent("selectSelfHostedFolder", selectSelfHostedFolder);
