import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import {
  mkdir,
  mkdtemp,
  readFile,
  rm,
  utimes,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, it } from "node:test";

import {
  buildLocalFolderSnapshotAggregateHash,
  commitLocalFolderSnapshot,
  getLocalFolderSnapshotRestoreManifest,
  listLocalFolderGameSnapshots,
  prepareLocalFolderSnapshot,
} from "./local-folder-cloud-save-storage.js";

const hash = (value: string) =>
  createHash("sha256").update(value).digest("hex");

const directories: string[] = [];
const createDirectory = async () => {
  const directory = await mkdtemp(path.join(tmpdir(), "hydra-cloud-"));
  directories.push(directory);
  return directory;
};

afterEach(async () => {
  await Promise.all(
    directories
      .splice(0)
      .map((directory) => rm(directory, { recursive: true, force: true }))
  );
});

describe("Local folder Cloud Save storage", () => {
  it("commits an immutable verified snapshot and rejects a stale base version", async () => {
    const root = await createDirectory();
    const source = path.join(root, "save.dat");
    await writeFile(source, "save-one");
    const fileHash = hash("save-one");
    const variants = [{ variantId: hash("variant"), kind: "default" as const }];
    const files = [
      {
        variantId: variants[0].variantId,
        rawPath: "<home>/saves",
        relativePath: "save.dat",
        hash: fileHash,
        sizeBytes: 8,
        lastModifiedAt: new Date().toISOString(),
      },
    ];
    const aggregateHash = buildLocalFolderSnapshotAggregateHash(
      variants,
      files
    );

    const pending = await prepareLocalFolderSnapshot({
      root,
      objectId: "42",
      shop: "steam",
      baseVersion: 0,
      variants,
      files,
      customPathRawPaths: [],
      aggregateHash,
      sourceFiles: [{ ...files[0], absolutePath: source }],
    });
    const committed = await commitLocalFolderSnapshot(root, pending);
    assert.equal(committed.version, 1);

    const snapshots = await listLocalFolderGameSnapshots(root, "42", "steam");
    assert.deepEqual(snapshots, [
      {
        id: committed.snapshotId,
        version: 1,
        fileCount: 1,
        totalSizeBytes: 8,
        aggregateHash,
        createdAt: snapshots[0].createdAt,
        updatedAt: snapshots[0].updatedAt,
      },
    ]);
    const manifest = await getLocalFolderSnapshotRestoreManifest(
      root,
      snapshots[0]
    );
    assert.equal(manifest.files[0].hash, fileHash);

    const stale = await prepareLocalFolderSnapshot({
      root,
      objectId: "42",
      shop: "steam",
      baseVersion: 0,
      variants,
      files,
      customPathRawPaths: [],
      aggregateHash,
      sourceFiles: [{ ...files[0], absolutePath: source }],
    });
    await assert.rejects(
      () => commitLocalFolderSnapshot(root, stale),
      /cloud_save_local_conflict/
    );
  });

  it("refuses a snapshot whose local blob was tampered with", async () => {
    const root = await createDirectory();
    const source = path.join(root, "save.dat");
    await writeFile(source, "save-two");
    const fileHash = hash("save-two");
    const variants = [{ variantId: hash("variant"), kind: "default" as const }];
    const files = [
      {
        variantId: variants[0].variantId,
        rawPath: "<home>/saves",
        relativePath: "save.dat",
        hash: fileHash,
        sizeBytes: 8,
        lastModifiedAt: new Date().toISOString(),
      },
    ];
    const pending = await prepareLocalFolderSnapshot({
      root,
      objectId: "42",
      shop: "steam",
      baseVersion: 0,
      variants,
      files,
      customPathRawPaths: [],
      aggregateHash: buildLocalFolderSnapshotAggregateHash(variants, files),
      sourceFiles: [{ ...files[0], absolutePath: source }],
    });
    const committed = await commitLocalFolderSnapshot(root, pending);
    await writeFile(
      path.join(root, ".hydra-local-cloud", "v1", "blobs", "sha256", fileHash),
      "tampered"
    );

    await assert.rejects(
      () =>
        getLocalFolderSnapshotRestoreManifest(root, {
          id: committed.snapshotId,
          version: committed.version,
          fileCount: committed.fileCount,
          totalSizeBytes: committed.totalSizeBytes,
          aggregateHash: committed.aggregateHash,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        }),
      /cloud_save_local_blob_invalid/
    );
    assert.equal(await readFile(source, "utf8"), "save-two");
  });

  it("does not resolve a malformed state file outside the selected folder", async () => {
    const root = await createDirectory();
    const gameDirectory = path.join(
      root,
      ".hydra-local-cloud",
      "v1",
      "games",
      hash(JSON.stringify(["steam", "42"]))
    );
    await mkdir(gameDirectory, { recursive: true });
    await writeFile(
      path.join(gameDirectory, "state.json"),
      JSON.stringify({
        schemaVersion: 1,
        snapshotId: "../../outside",
        version: 1,
      })
    );

    await assert.rejects(
      () => listLocalFolderGameSnapshots(root, "42", "steam"),
      /cloud_save_local_state_invalid/
    );
  });

  it("rejects metadata tampering even when the referenced blob remains valid", async () => {
    const root = await createDirectory();
    const source = path.join(root, "save.dat");
    await writeFile(source, "save-three");
    const fileHash = hash("save-three");
    const variants = [{ variantId: hash("variant"), kind: "default" as const }];
    const files = [
      {
        variantId: variants[0].variantId,
        rawPath: "<home>/saves",
        relativePath: "save.dat",
        hash: fileHash,
        sizeBytes: 10,
        lastModifiedAt: new Date().toISOString(),
      },
    ];
    const pending = await prepareLocalFolderSnapshot({
      root,
      objectId: "42",
      shop: "steam",
      baseVersion: 0,
      variants,
      files,
      customPathRawPaths: [],
      aggregateHash: buildLocalFolderSnapshotAggregateHash(variants, files),
      sourceFiles: [{ ...files[0], absolutePath: source }],
    });
    const committed = await commitLocalFolderSnapshot(root, pending);
    const documentPath = path.join(
      root,
      ".hydra-local-cloud",
      "v1",
      "games",
      hash(JSON.stringify(["steam", "42"])),
      "snapshots",
      committed.snapshotId,
      "1.json"
    );
    const document = JSON.parse(await readFile(documentPath, "utf8"));
    document.files[0].relativePath = "other.dat";
    await writeFile(documentPath, JSON.stringify(document));

    await assert.rejects(
      () => listLocalFolderGameSnapshots(root, "42", "steam"),
      /cloud_save_local_snapshot_invalid/
    );
  });

  it("recovers a stale commit lock without deleting the game state namespace", async () => {
    const root = await createDirectory();
    const source = path.join(root, "save.dat");
    await writeFile(source, "save-four");
    const fileHash = hash("save-four");
    const variants = [{ variantId: hash("variant"), kind: "default" as const }];
    const files = [
      {
        variantId: variants[0].variantId,
        rawPath: "<home>/saves",
        relativePath: "save.dat",
        hash: fileHash,
        sizeBytes: 9,
        lastModifiedAt: new Date().toISOString(),
      },
    ];
    const pending = await prepareLocalFolderSnapshot({
      root,
      objectId: "42",
      shop: "steam",
      baseVersion: 0,
      variants,
      files,
      customPathRawPaths: [],
      aggregateHash: buildLocalFolderSnapshotAggregateHash(variants, files),
      sourceFiles: [{ ...files[0], absolutePath: source }],
    });
    const lockPath = path.join(
      root,
      ".hydra-local-cloud",
      "v1",
      "locks",
      `${hash(JSON.stringify(["steam", "42"]))}.lock`
    );
    await mkdir(path.dirname(lockPath), { recursive: true });
    await writeFile(lockPath, "abandoned-lock");
    const stale = new Date(Date.now() - 10 * 60 * 1000);
    await utimes(lockPath, stale, stale);

    assert.equal((await commitLocalFolderSnapshot(root, pending)).version, 1);
  });
});
