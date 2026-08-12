import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, it } from "node:test";

import {
  getLocalFolderStorageScope,
  validateLocalCloudSaveFolder,
} from "./local-folder-validation.js";

const createTempDirectory = () => mkdtemp(path.join(tmpdir(), "hydra-cloud-"));

describe("Local folder Cloud Save validation", () => {
  it("rejects a relative path", async () => {
    await assert.rejects(
      () => validateLocalCloudSaveFolder("relative-cloud-folder"),
      /cloud_save_local_folder_invalid/
    );
  });

  it("rejects a file instead of a folder", async () => {
    const root = await createTempDirectory();
    const file = path.join(root, "not-a-directory");
    await writeFile(file, "not a folder");

    try {
      await assert.rejects(
        () => validateLocalCloudSaveFolder(file),
        /cloud_save_local_folder_invalid/
      );
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it("returns a canonical writable folder and a stable opaque scope", async () => {
    const root = await createTempDirectory();

    try {
      const canonicalRoot = await validateLocalCloudSaveFolder(root);
      const equivalentRoot = await validateLocalCloudSaveFolder(
        path.join(root, ".")
      );

      assert.equal(canonicalRoot, equivalentRoot);
      assert.equal(
        getLocalFolderStorageScope(canonicalRoot),
        getLocalFolderStorageScope(equivalentRoot)
      );
      assert.match(
        getLocalFolderStorageScope(canonicalRoot),
        /^local-folder:[a-f0-9]{64}$/
      );
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
});
