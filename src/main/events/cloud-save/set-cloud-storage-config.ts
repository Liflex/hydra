import { registerEvent } from "../register-event";
import { CloudStorageProviderFactory } from "@main/services";
import type { CloudStorageConfig } from "@types";
import fs from "node:fs";
import path from "node:path";

interface SetCloudStorageConfigRequest {
  storageType: "hydra-cloud" | "self-hosted";
  selfHostedPath?: string;
}

interface SetCloudStorageConfigResponse {
  success: boolean;
  error?: string;
}

const setCloudStorageConfig = async (
  _event: Electron.IpcMainInvokeEvent,
  config: SetCloudStorageConfigRequest
): Promise<SetCloudStorageConfigResponse> => {
  try {
    // Validate self-hosted path if provided
    if (config.storageType === "self-hosted") {
      if (!config.selfHostedPath) {
        return { success: false, error: "PATH_REQUIRED" };
      }

      // Check if path is absolute
      if (!path.isAbsolute(config.selfHostedPath)) {
        return { success: false, error: "NOT_ABSOLUTE" };
      }

      // Check if path exists and is a directory
      if (!fs.existsSync(config.selfHostedPath)) {
        return { success: false, error: "NOT_FOUND" };
      }

      const stats = fs.statSync(config.selfHostedPath);
      if (!stats.isDirectory()) {
        return { success: false, error: "NOT_DIRECTORY" };
      }

      // Check write permissions by trying to create a test file
      try {
        const testFile = path.join(config.selfHostedPath, ".hydra-write-test");
        fs.writeFileSync(testFile, "test");
        fs.unlinkSync(testFile);
      } catch {
        return { success: false, error: "PERMISSION_DENIED" };
      }
    }

    const fullConfig: CloudStorageConfig = {
      storageType: config.storageType,
      selfHostedPath:
        config.storageType === "self-hosted"
          ? (config.selfHostedPath ?? null)
          : null,
    };

    await CloudStorageProviderFactory.setConfig(fullConfig);

    return { success: true };
  } catch (error) {
    return { success: false, error: "UNKNOWN_ERROR" };
  }
};

registerEvent("setCloudStorageConfig", setCloudStorageConfig);
