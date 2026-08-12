import { createHash, randomUUID } from "node:crypto";
import { promises as fs } from "node:fs";
import path from "node:path";

const invalidFolderError = () => new Error("cloud_save_local_folder_invalid");

export const getLocalFolderStorageScope = (canonicalRoot: string) =>
  `local-folder:${createHash("sha256").update(canonicalRoot).digest("hex")}`;

export const validateLocalCloudSaveFolder = async (root: string) => {
  if (!path.isAbsolute(root)) throw invalidFolderError();

  try {
    const canonicalRoot = await fs.realpath(root);
    const stats = await fs.stat(canonicalRoot);
    if (!stats.isDirectory()) throw invalidFolderError();

    const probePath = path.join(
      canonicalRoot,
      `.hydra-local-cloud-probe-${randomUUID()}`
    );
    await fs.writeFile(probePath, "probe", { encoding: "utf8", flag: "wx" });
    await fs.unlink(probePath);
    return canonicalRoot;
  } catch (error) {
    if (
      error instanceof Error &&
      error.message === "cloud_save_local_folder_invalid"
    ) {
      throw error;
    }
    throw invalidFolderError();
  }
};
