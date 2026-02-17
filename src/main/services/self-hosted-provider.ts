import path from "node:path";
import fs from "node:fs";
import os from "node:os";
import * as tar from "tar";
import type {
  GameShop,
  GameArtifactManifest,
  ArtifactEntry,
  GameArtifact,
  UploadArtifactParams,
  DownloadArtifactParams,
  ListArtifactsParams,
  DeleteArtifactParams,
  ToggleFreezeParams,
  StorageType,
} from "@types";
import {
  StorageUnavailableError,
  ArtifactNotFoundError,
  ArtifactFrozenError,
} from "./storage-errors";
import { logger } from "./logger";
import { CloudSync } from "./cloud-sync";
import { WindowManager } from "./window-manager";
import { backupsPath } from "@main/constants";
import { normalizePath } from "@main/helpers";
import YAML from "yaml";
import { addTrailingSlash } from "@main/helpers";
import { publicProfilePath } from "@main/constants";

export class SelfHostedProvider {
  readonly type: StorageType = "self-hosted";

  constructor(private readonly basePath: string) {}

  private getManifestPath(shop: GameShop, objectId: string): string {
    return path.join(
      this.basePath,
      "artifacts",
      shop,
      objectId,
      "manifest.json"
    );
  }

  private getGameDirectory(shop: GameShop, objectId: string): string {
    return path.join(this.basePath, "artifacts", shop, objectId);
  }

  private async readManifest(
    shop: GameShop,
    objectId: string
  ): Promise<GameArtifactManifest> {
    const manifestPath = this.getManifestPath(shop, objectId);

    if (!fs.existsSync(manifestPath)) {
      return {
        shop,
        objectId,
        artifacts: [],
        version: 1,
      };
    }

    try {
      const data = await fs.promises.readFile(manifestPath, "utf-8");
      return JSON.parse(data) as GameArtifactManifest;
    } catch (error) {
      logger.error("Failed to read manifest", { manifestPath, error });
      throw new StorageUnavailableError(
        "PATH_INVALID",
        "Failed to read manifest file"
      );
    }
  }

  private async writeManifest(
    shop: GameShop,
    objectId: string,
    manifest: GameArtifactManifest
  ): Promise<void> {
    const manifestPath = this.getManifestPath(shop, objectId);
    await fs.promises.mkdir(path.dirname(manifestPath), { recursive: true });
    await fs.promises.writeFile(
      manifestPath,
      JSON.stringify(manifest, null, 2)
    );
  }

  private async ensureGameDirectory(
    shop: GameShop,
    objectId: string
  ): Promise<string> {
    const gameDir = this.getGameDirectory(shop, objectId);
    await fs.promises.mkdir(gameDir, { recursive: true });
    return gameDir;
  }

  private entryToGameArtifact(entry: ArtifactEntry): GameArtifact {
    return {
      id: entry.id,
      artifactLengthInBytes: entry.size,
      downloadOptionTitle: entry.downloadOptionTitle,
      createdAt: entry.createdAt,
      updatedAt: entry.createdAt,
      hostname: entry.hostname,
      downloadCount: 0, // Self-hosted doesn't track downloads
      label: entry.label ?? undefined,
      isFrozen: entry.frozen,
    };
  }

  async listArtifacts(params: ListArtifactsParams): Promise<GameArtifact[]> {
    const manifest = await this.readManifest(params.shop, params.objectId);
    return manifest.artifacts.map((entry) => this.entryToGameArtifact(entry));
  }

  async uploadArtifact(params: UploadArtifactParams): Promise<GameArtifact> {
    const { objectId, shop, downloadOptionTitle, label, winePrefixPath } =
      params;

    // Create backup using Ludusavi via CloudSync
    const bundleLocation = await CloudSync.bundleBackup(
      shop,
      objectId,
      winePrefixPath ?? null
    );

    const stat = await fs.promises.stat(bundleLocation);
    const artifactId = crypto.randomUUID();
    const tarFile = `${artifactId}.tar`;

    const gameDir = await this.ensureGameDirectory(shop, objectId);
    const tarDestination = path.join(gameDir, tarFile);

    // Move the tar file to the self-hosted location
    await fs.promises.rename(bundleLocation, tarDestination);

    // Create manifest entry
    const entry: ArtifactEntry = {
      id: artifactId,
      tarFile,
      createdAt: new Date().toISOString(),
      hostname: os.hostname(),
      platform: process.platform,
      size: stat.size,
      label: label ?? null,
      frozen: false,
      winePrefixPath: winePrefixPath ? fs.realpathSync(winePrefixPath) : null,
      homeDir: CloudSync.getWindowsLikeUserProfilePath(winePrefixPath ?? null),
      downloadOptionTitle,
    };

    // Update manifest
    const manifest = await this.readManifest(shop, objectId);
    manifest.artifacts.push(entry);
    await this.writeManifest(shop, objectId, manifest);

    // Notify completion
    WindowManager.mainWindow?.webContents.send(
      `on-upload-complete-${objectId}-${shop}`,
      true
    );

    logger.info(`Artifact uploaded to self-hosted storage`, {
      artifactId,
      shop,
      objectId,
      path: tarDestination,
    });

    return this.entryToGameArtifact(entry);
  }

  async downloadArtifact(params: DownloadArtifactParams): Promise<void> {
    const { objectId, shop, artifactId, winePrefixPath } = params;

    const manifest = await this.readManifest(shop, objectId);
    const entry = manifest.artifacts.find((a) => a.id === artifactId);

    if (!entry) {
      throw new ArtifactNotFoundError(artifactId);
    }

    const gameDir = this.getGameDirectory(shop, objectId);
    const tarLocation = path.join(gameDir, entry.tarFile);
    const backupPath = path.join(backupsPath, `${shop}-${objectId}`);

    if (!fs.existsSync(tarLocation)) {
      throw new ArtifactNotFoundError(artifactId);
    }

    // Clean existing backup path
    if (fs.existsSync(backupPath)) {
      await fs.promises.rm(backupPath, { recursive: true, force: true });
    }

    // Extract tar
    await tar.x({
      file: tarLocation,
      cwd: backupPath,
    });

    // Restore using Ludusavi restore logic (similar to download-game-artifact.ts)
    this.restoreLudusaviBackup(
      backupPath,
      objectId,
      normalizePath(entry.homeDir ?? ""),
      winePrefixPath ?? null,
      entry.winePrefixPath
    );

    WindowManager.mainWindow?.webContents.send(
      `on-backup-download-complete-${objectId}-${shop}`,
      true
    );

    logger.info(`Artifact restored from self-hosted storage`, {
      artifactId,
      shop,
      objectId,
    });
  }

  private restoreLudusaviBackup(
    backupPath: string,
    title: string,
    homeDir: string,
    winePrefixPath?: string | null,
    artifactWinePrefixPath?: string | null
  ): void {
    const gameBackupPath = path.join(backupPath, title);
    const mappingYamlPath = path.join(gameBackupPath, "mapping.yaml");

    if (!fs.existsSync(mappingYamlPath)) {
      logger.error("Mapping.yaml not found in backup", { mappingYamlPath });
      return;
    }

    const data = fs.readFileSync(mappingYamlPath, "utf8");
    const manifest = YAML.parse(data) as {
      backups: Array<{ files: Record<string, unknown> }>;
      drives: Record<string, string>;
    };

    const userProfilePath =
      CloudSync.getWindowsLikeUserProfilePath(winePrefixPath);

    manifest.backups.forEach((backup) => {
      Object.keys(backup.files).forEach((key) => {
        const sourcePathWithDrives = Object.entries(manifest.drives).reduce(
          (prev, [driveKey, driveValue]) => {
            return prev.replace(driveValue, driveKey);
          },
          key
        );

        const sourcePath = path.join(gameBackupPath, sourcePathWithDrives);

        logger.info(`Source path: ${sourcePath}`);

        let destinationPath = key;

        // Transform paths for wine prefix if needed
        if (artifactWinePrefixPath) {
          destinationPath = destinationPath
            .replace(
              artifactWinePrefixPath
                ? addTrailingSlash(artifactWinePrefixPath)
                : "",
              ""
            )
            .replace("drive_c", "C:");
        }

        destinationPath = destinationPath
          .replace(
            homeDir,
            addTrailingSlash(
              winePrefixPath
                ? path.join(
                    winePrefixPath,
                    userProfilePath.replace("C:", "drive_c")
                  )
                : userProfilePath
            )
          )
          .replace(
            publicProfilePath,
            addTrailingSlash(
              winePrefixPath
                ? path.join(
                    winePrefixPath,
                    publicProfilePath.replace("C:", "drive_c")
                  )
                : publicProfilePath
            )
          );

        logger.info(`Moving ${sourcePath} to ${destinationPath}`);

        fs.mkdirSync(path.dirname(destinationPath), { recursive: true });

        if (fs.existsSync(destinationPath)) {
          fs.unlinkSync(destinationPath);
        }

        fs.renameSync(sourcePath, destinationPath);
      });
    });
  }

  async deleteArtifact(params: DeleteArtifactParams): Promise<void> {
    const { objectId, shop, artifactId } = params;

    const manifest = await this.readManifest(shop, objectId);
    const entryIndex = manifest.artifacts.findIndex((a) => a.id === artifactId);

    if (entryIndex === -1) {
      throw new ArtifactNotFoundError(artifactId);
    }

    const entry = manifest.artifacts[entryIndex];

    if (entry.frozen) {
      throw new ArtifactFrozenError(artifactId);
    }

    // Delete tar file
    const gameDir = this.getGameDirectory(shop, objectId);
    const tarLocation = path.join(gameDir, entry.tarFile);

    if (fs.existsSync(tarLocation)) {
      await fs.promises.unlink(tarLocation);
    }

    // Update manifest
    manifest.artifacts.splice(entryIndex, 1);
    await this.writeManifest(shop, objectId, manifest);

    logger.info(`Artifact deleted from self-hosted storage`, {
      artifactId,
      shop,
      objectId,
    });
  }

  async toggleFreeze(params: ToggleFreezeParams): Promise<void> {
    const { objectId, shop, artifactId, freeze } = params;

    const manifest = await this.readManifest(shop, objectId);
    const entry = manifest.artifacts.find((a) => a.id === artifactId);

    if (!entry) {
      throw new ArtifactNotFoundError(artifactId);
    }

    entry.frozen = freeze;
    await this.writeManifest(shop, objectId, manifest);

    logger.info(`Artifact freeze state toggled`, {
      artifactId,
      shop,
      objectId,
      frozen: freeze,
    });
  }
}
