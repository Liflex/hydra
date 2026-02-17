import { registerEvent } from "../register-event";
import { CloudStorageProviderFactory } from "@main/services";
import type { GameShop, GameArtifact } from "@types";
import { logger } from "@main/services";

const getGameArtifacts = async (
  _event: Electron.IpcMainInvokeEvent,
  objectId: string,
  shop: GameShop
): Promise<GameArtifact[]> => {
  try {
    const isSelfHosted = await CloudStorageProviderFactory.isSelfHosted();

    if (isSelfHosted) {
      const provider = await CloudStorageProviderFactory.getProvider();
      return provider.listArtifacts({ objectId, shop });
    }

    // For Hydra Cloud, this returns empty array - the frontend should use hydraApi directly
    return [];
  } catch (error) {
    logger.error("Failed to get game artifacts", error);
    return [];
  }
};

registerEvent("getGameArtifacts", getGameArtifacts);
