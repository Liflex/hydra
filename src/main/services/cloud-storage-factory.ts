import type {
  CloudStorageConfig,
  StorageType,
  GameArtifact,
  UploadArtifactParams,
  DownloadArtifactParams,
  ListArtifactsParams,
  DeleteArtifactParams,
  ToggleFreezeParams,
} from "@types";
import { db, levelKeys } from "@main/level";
import { SelfHostedProvider } from "./self-hosted-provider";
import { StorageUnavailableError } from "./storage-errors";
import { HydraApi } from "./hydra-api";
import { logger } from "./logger";

/**
 * Interface for cloud storage providers
 */
export interface CloudStorageProvider {
  readonly type: StorageType;
  uploadArtifact(params: UploadArtifactParams): Promise<GameArtifact>;
  downloadArtifact(params: DownloadArtifactParams): Promise<void>;
  listArtifacts(params: ListArtifactsParams): Promise<GameArtifact[]>;
  deleteArtifact(params: DeleteArtifactParams): Promise<void>;
  toggleFreeze(params: ToggleFreezeParams): Promise<void>;
}

/**
 * Hydra Cloud provider implementation using the existing API
 */
export class HydraCloudProvider implements CloudStorageProvider {
  readonly type: StorageType = "hydra-cloud";

  async uploadArtifact(_params: UploadArtifactParams): Promise<GameArtifact> {
    // Hydra Cloud upload is handled by CloudSync.uploadSaveGame
    // This is a placeholder that throws - the actual implementation
    // continues to use the existing CloudSync class directly
    throw new Error(
      "HydraCloudProvider.uploadArtifact should use CloudSync directly"
    );
  }

  async downloadArtifact(_params: DownloadArtifactParams): Promise<void> {
    // Hydra Cloud download is handled by download-game-artifact.ts
    // This is a placeholder that throws - the actual implementation
    // continues to use the existing code directly
    throw new Error(
      "HydraCloudProvider.downloadArtifact should use existing handlers"
    );
  }

  async listArtifacts(params: ListArtifactsParams): Promise<GameArtifact[]> {
    const queryParams = new URLSearchParams({
      objectId: params.objectId,
      shop: params.shop,
    });

    try {
      const results = await HydraApi.get<GameArtifact[]>(
        `/profile/games/artifacts?${queryParams.toString()}`
      );
      return results;
    } catch (error) {
      logger.error("Failed to list artifacts from Hydra Cloud", error);
      return [];
    }
  }

  async deleteArtifact(params: DeleteArtifactParams): Promise<void> {
    await HydraApi.delete(`/profile/games/artifacts/${params.artifactId}`);
  }

  async toggleFreeze(params: ToggleFreezeParams): Promise<void> {
    const endpoint = params.freeze ? "freeze" : "unfreeze";
    await HydraApi.put(
      `/profile/games/artifacts/${params.artifactId}/${endpoint}`
    );
  }
}

/**
 * Factory for getting the appropriate cloud storage provider
 */
export class CloudStorageProviderFactory {
  private static selfHostedProvider: SelfHostedProvider | null = null;

  /**
   * Get the current cloud storage configuration
   */
  static async getConfig(): Promise<CloudStorageConfig> {
    try {
      const config = await db.get<string, CloudStorageConfig>(
        levelKeys.cloudStorageConfig,
        { valueEncoding: "json" }
      );
      return config ?? { storageType: "hydra-cloud", selfHostedPath: null };
    } catch {
      return { storageType: "hydra-cloud", selfHostedPath: null };
    }
  }

  /**
   * Set the cloud storage configuration
   */
  static async setConfig(config: CloudStorageConfig): Promise<void> {
    await db.put(levelKeys.cloudStorageConfig, config, {
      valueEncoding: "json",
    });

    // Reset self-hosted provider if path changed
    if (
      config.storageType === "hydra-cloud" ||
      config.selfHostedPath === null
    ) {
      this.selfHostedProvider = null;
    }
  }

  /**
   * Get the appropriate provider based on current configuration
   */
  static async getProvider(): Promise<CloudStorageProvider> {
    const config = await this.getConfig();

    if (config.storageType === "self-hosted") {
      if (!config.selfHostedPath) {
        throw new StorageUnavailableError(
          "PATH_NOT_SET",
          "Self-hosted path is not configured"
        );
      }
      return this.getSelfHostedProvider(config.selfHostedPath);
    }

    return new HydraCloudProvider();
  }

  /**
   * Get or create a self-hosted provider for a specific path
   */
  private static getSelfHostedProvider(basePath: string): SelfHostedProvider {
    if (
      !this.selfHostedProvider ||
      this.selfHostedProvider["basePath"] !== basePath
    ) {
      this.selfHostedProvider = new SelfHostedProvider(basePath);
    }
    return this.selfHostedProvider;
  }

  /**
   * Check if current config uses self-hosted storage
   */
  static async isSelfHosted(): Promise<boolean> {
    const config = await this.getConfig();
    return (
      config.storageType === "self-hosted" && config.selfHostedPath !== null
    );
  }
}
