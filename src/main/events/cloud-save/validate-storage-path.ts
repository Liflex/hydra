import { registerEvent } from "../register-event";
import fs from "node:fs";
import path from "node:path";

interface ValidateStoragePathRequest {
  path: string;
}

interface ValidateStoragePathResponse {
  valid: boolean;
  error?: "NOT_DIRECTORY" | "NOT_ABSOLUTE" | "PERMISSION_DENIED" | "NOT_FOUND";
  canCreate?: boolean;
}

const validateStoragePath = async (
  _event: Electron.IpcMainInvokeEvent,
  request: ValidateStoragePathRequest
): Promise<ValidateStoragePathResponse> => {
  const { path: inputPath } = request;

  // Check if path is absolute
  if (!path.isAbsolute(inputPath)) {
    return { valid: false, error: "NOT_ABSOLUTE" };
  }

  // Check if path exists
  if (!fs.existsSync(inputPath)) {
    // Check if parent exists and is writable
    const parentPath = path.dirname(inputPath);
    if (fs.existsSync(parentPath)) {
      try {
        const testFile = path.join(parentPath, ".hydra-write-test");
        fs.writeFileSync(testFile, "test");
        fs.unlinkSync(testFile);
        return { valid: false, canCreate: true };
      } catch {
        return { valid: false, error: "PERMISSION_DENIED" };
      }
    }
    return { valid: false, error: "NOT_FOUND" };
  }

  // Check if it's a directory
  const stats = fs.statSync(inputPath);
  if (!stats.isDirectory()) {
    return { valid: false, error: "NOT_DIRECTORY" };
  }

  // Check write permissions
  try {
    const testFile = path.join(inputPath, ".hydra-write-test");
    fs.writeFileSync(testFile, "test");
    fs.unlinkSync(testFile);
  } catch {
    return { valid: false, error: "PERMISSION_DENIED" };
  }

  return { valid: true };
};

registerEvent("validateStoragePath", validateStoragePath);
