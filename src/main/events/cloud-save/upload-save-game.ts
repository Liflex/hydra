import { CloudSync, CloudStorageProviderFactory } from "@main/services";
import { registerEvent } from "../register-event";
import type { GameShop } from "@types";
import { gamesSublevel, levelKeys } from "@main/level";
import { logger } from "@main/services";
import { WindowManager } from "@main/services";

const uploadSaveGame = async (
  _event: Electron.IpcMainInvokeEvent,
  objectId: string,
  shop: GameShop,
  downloadOptionTitle: string | null
) => {
  // Check if using self-hosted storage
  const isSelfHosted = await CloudStorageProviderFactory.isSelfHosted();

  if (isSelfHosted) {
    try {
      const game = await gamesSublevel.get(levelKeys.game(shop, objectId));
      const provider = await CloudStorageProviderFactory.getProvider();

      await provider.uploadArtifact({
        objectId,
        shop,
        downloadOptionTitle,
        winePrefixPath: game?.winePrefixPath,
      });
    } catch (err) {
      logger.error("Failed to upload save game to self-hosted storage", err);
      WindowManager.mainWindow?.webContents.send(
        `on-upload-complete-${objectId}-${shop}`,
        false
      );
      throw err;
    }
  } else {
    // Use existing Hydra Cloud upload
    return CloudSync.uploadSaveGame(
      objectId,
      shop,
      downloadOptionTitle,
      CloudSync.getBackupLabel(false)
    );
  }
};

registerEvent("uploadSaveGame", uploadSaveGame);
