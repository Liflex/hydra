import { createHash, randomUUID } from "node:crypto";
import { createReadStream } from "node:fs";
import { promises as fs } from "node:fs";
import path from "node:path";

import type {
  DownloadedRestoreFile,
  GameShop,
  RemoteGameSnapshot,
  RemoteSnapshotSummary,
  RestoreManifestFile,
  RestoreManifestResponse,
  SnapshotFile,
  SnapshotVariant,
} from "@types";

import {
  CLOUD_SAVE_HASH_PATTERN,
  cloudSaveFileKey,
  validateCustomPathRawPaths,
  validateRestoreManifest,
  validateSnapshotFiles,
  validateSnapshotVariants,
} from "./cloud-save-contract.js";

const STORAGE_ROOT = [".hydra-local-cloud", "v1"];
const LOCAL_CONFLICT_ERROR = "cloud_save_local_conflict";
const LOCAL_BLOB_ERROR = "cloud_save_local_blob_invalid";
const LOCAL_SNAPSHOT_ID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const LOCK_STALE_AFTER_MS = 5 * 60 * 1000;
const LOCK_REFRESH_INTERVAL_MS = 10 * 1000;

interface LocalFolderGameState {
  schemaVersion: 1;
  snapshotId: string | null;
  version: number;
}

interface LocalFolderSnapshotDocument {
  schemaVersion: 1;
  snapshot: RestoreManifestResponse["snapshot"];
  createdAt: string;
  updatedAt: string;
  aggregateHash: string;
  customPathRawPaths: string[];
  variants: SnapshotVariant[];
  files: SnapshotFile[];
}

interface LocalFolderPendingSnapshot {
  schemaVersion: 1;
  objectId: string;
  shop: GameShop;
  baseVersion: number;
  variants: SnapshotVariant[];
  files: SnapshotFile[];
  customPathRawPaths: string[];
  aggregateHash: string;
}

export interface PrepareLocalFolderSnapshotInput {
  root: string;
  objectId: string;
  shop: GameShop;
  baseVersion: number;
  variants: SnapshotVariant[];
  files: SnapshotFile[];
  customPathRawPaths: string[];
  aggregateHash: string;
  sourceFiles: Array<
    Pick<
      SnapshotFile,
      "variantId" | "rawPath" | "relativePath" | "hash" | "sizeBytes"
    > & {
      absolutePath: string;
    }
  >;
}

const hashText = (value: string) =>
  createHash("sha256").update(value).digest("hex");
const gameKey = (shop: GameShop, objectId: string) =>
  hashText(JSON.stringify([shop, objectId]));
const storagePath = (root: string, ...segments: string[]) =>
  path.join(root, ...STORAGE_ROOT, ...segments);
const gameDirectory = (root: string, shop: GameShop, objectId: string) =>
  storagePath(root, "games", gameKey(shop, objectId));
const gameStatePath = (root: string, shop: GameShop, objectId: string) =>
  path.join(gameDirectory(root, shop, objectId), "state.json");
const gameLockPath = (root: string, shop: GameShop, objectId: string) =>
  storagePath(root, "locks", `${gameKey(shop, objectId)}.lock`);
const snapshotPath = (
  root: string,
  shop: GameShop,
  objectId: string,
  snapshotId: string,
  version: number
) =>
  path.join(
    gameDirectory(root, shop, objectId),
    "snapshots",
    snapshotId,
    `${version}.json`
  );
const pendingPath = (root: string, pendingSnapshotId: string) =>
  storagePath(root, "staging", `${pendingSnapshotId}.json`);
const blobPath = (root: string, hash: string) =>
  storagePath(root, "blobs", "sha256", hash);
const isLocalSnapshotId = (value: unknown): value is string =>
  typeof value === "string" && LOCAL_SNAPSHOT_ID_PATTERN.test(value);

const compareUtf8 = (left: string, right: string) =>
  Buffer.from(left).compare(Buffer.from(right));

/** Mirrors the native V2 aggregate identity for local manifest validation. */
export const buildLocalFolderSnapshotAggregateHash = (
  variants: SnapshotVariant[],
  files: SnapshotFile[]
) => {
  const canonicalVariants = [...variants]
    .sort((left, right) => compareUtf8(left.variantId, right.variantId))
    .map((variant) => ({
      variantId: variant.variantId,
      kind: variant.kind,
      ...(variant.kind === "steam-account"
        ? { steamId64: variant.steamId64 }
        : {}),
      ...(variant.kind === "opaque-folder"
        ? { concreteFolderId: variant.concreteFolderId }
        : {}),
    }));
  const canonicalFiles = [...files]
    .map((file) => ({
      ...file,
      rawPath: file.rawPath.replaceAll("\\", "/").normalize("NFC"),
      relativePath: file.relativePath.normalize("NFC"),
    }))
    .sort(
      (left, right) =>
        compareUtf8(left.variantId, right.variantId) ||
        compareUtf8(left.rawPath, right.rawPath) ||
        compareUtf8(left.relativePath, right.relativePath) ||
        compareUtf8(left.hash, right.hash) ||
        left.sizeBytes - right.sizeBytes
    )
    .map(({ variantId, rawPath, relativePath, hash, sizeBytes }) => ({
      variantId,
      rawPath,
      relativePath,
      hash,
      sizeBytes,
    }));
  return hashText(
    JSON.stringify({
      snapshotHashVersion: 1,
      variants: canonicalVariants,
      files: canonicalFiles,
    })
  );
};

const writeJsonAtomically = async (target: string, value: unknown) => {
  await fs.mkdir(path.dirname(target), { recursive: true });
  const temporary = `${target}.${randomUUID()}.tmp`;
  await fs.writeFile(temporary, JSON.stringify(value), "utf8");
  await fs.rename(temporary, target);
};

const readJson = async <T>(target: string): Promise<T | null> => {
  try {
    return JSON.parse(await fs.readFile(target, "utf8")) as T;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw error;
  }
};

const hashFile = (target: string) =>
  new Promise<string>((resolve, reject) => {
    const digest = createHash("sha256");
    const stream = createReadStream(target);
    stream.on("data", (chunk) => digest.update(chunk));
    stream.on("error", reject);
    stream.on("end", () => resolve(digest.digest("hex")));
  });

const assertBlob = async (
  root: string,
  file: Pick<SnapshotFile, "hash" | "sizeBytes">
) => {
  const target = blobPath(root, file.hash);
  try {
    const stats = await fs.stat(target);
    if (
      !stats.isFile() ||
      stats.size !== file.sizeBytes ||
      (await hashFile(target)) !== file.hash
    ) {
      throw new Error(LOCAL_BLOB_ERROR);
    }
  } catch (error) {
    if (error instanceof Error && error.message === LOCAL_BLOB_ERROR)
      throw error;
    throw new Error(LOCAL_BLOB_ERROR);
  }
};

const ensureBlob = async (
  root: string,
  source: PrepareLocalFolderSnapshotInput["sourceFiles"][number]
) => {
  if ((await hashFile(source.absolutePath)) !== source.hash) {
    throw new Error(LOCAL_BLOB_ERROR);
  }
  const sourceStats = await fs.stat(source.absolutePath);
  if (!sourceStats.isFile() || sourceStats.size !== source.sizeBytes) {
    throw new Error(LOCAL_BLOB_ERROR);
  }

  const target = blobPath(root, source.hash);
  try {
    await assertBlob(root, source);
    return;
  } catch (error) {
    if (error instanceof Error && error.message !== LOCAL_BLOB_ERROR)
      throw error;
  }
  await fs.mkdir(path.dirname(target), { recursive: true });
  const temporary = `${target}.${randomUUID()}.tmp`;
  try {
    await fs.copyFile(source.absolutePath, temporary);
    await assertBlobAtPath(temporary, source);
    await fs
      .rename(temporary, target)
      .catch(async (error: NodeJS.ErrnoException) => {
        if (error.code !== "EEXIST") throw error;
        await fs.unlink(temporary).catch(() => undefined);
      });
    await assertBlob(root, source);
  } finally {
    await fs.unlink(temporary).catch(() => undefined);
  }
};

const assertBlobAtPath = async (
  target: string,
  file: Pick<SnapshotFile, "hash" | "sizeBytes">
) => {
  const stats = await fs.stat(target);
  if (
    !stats.isFile() ||
    stats.size !== file.sizeBytes ||
    (await hashFile(target)) !== file.hash
  ) {
    throw new Error(LOCAL_BLOB_ERROR);
  }
};

const getLocalFolderState = async (
  root: string,
  shop: GameShop,
  objectId: string
): Promise<LocalFolderGameState> => {
  const state = await readJson<LocalFolderGameState>(
    gameStatePath(root, shop, objectId)
  );
  if (!state) return { schemaVersion: 1, snapshotId: null, version: 0 };
  if (
    state.schemaVersion !== 1 ||
    (state.snapshotId !== null && !isLocalSnapshotId(state.snapshotId)) ||
    !Number.isSafeInteger(state.version) ||
    state.version < 0
  ) {
    throw new Error("cloud_save_local_state_invalid");
  }
  return state;
};

const getSnapshotDocument = async (
  root: string,
  shop: GameShop,
  objectId: string,
  snapshotId: string,
  version: number
) => {
  const document = await readJson<LocalFolderSnapshotDocument>(
    snapshotPath(root, shop, objectId, snapshotId, version)
  );
  if (!document || document.schemaVersion !== 1) {
    throw new Error("cloud_save_local_snapshot_not_found");
  }
  await getValidatedManifest(document);
  return document;
};

const toSummary = (
  document: LocalFolderSnapshotDocument
): RemoteSnapshotSummary => ({
  id: document.snapshot.id,
  version: document.snapshot.version,
  createdAt: document.createdAt,
  updatedAt: document.updatedAt,
  fileCount: document.files.length,
  totalSizeBytes: document.files.reduce(
    (total, file) => total + file.sizeBytes,
    0
  ),
  aggregateHash: document.aggregateHash,
});

interface LocalGameLock {
  release: () => Promise<void>;
}

const acquireGameLock = async (target: string): Promise<LocalGameLock> => {
  await fs.mkdir(path.dirname(target), { recursive: true });
  const token = randomUUID();
  for (let attempt = 0; attempt < 48; attempt += 1) {
    try {
      const handle = await fs.open(target, "wx");
      await handle.writeFile(token, "utf8");
      const refresh = setInterval(() => {
        void fs.utimes(target, new Date(), new Date()).catch(() => undefined);
      }, LOCK_REFRESH_INTERVAL_MS);
      refresh.unref();
      return {
        release: async () => {
          clearInterval(refresh);
          await handle.close().catch(() => undefined);
          const owner = await fs.readFile(target, "utf8").catch(() => null);
          if (owner === token) await fs.unlink(target).catch(() => undefined);
        },
      };
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
      const stats = await fs.stat(target).catch(() => null);
      if (stats && Date.now() - stats.mtimeMs > LOCK_STALE_AFTER_MS) {
        await fs.unlink(target).catch(() => undefined);
        continue;
      }
      await new Promise((resolve) => setTimeout(resolve, 25));
    }
  }
  throw new Error(LOCAL_CONFLICT_ERROR);
};

const getValidatedManifest = async (document: LocalFolderSnapshotDocument) => {
  if (
    document.schemaVersion !== 1 ||
    !isLocalSnapshotId(document.snapshot?.id) ||
    !CLOUD_SAVE_HASH_PATTERN.test(document.aggregateHash) ||
    typeof document.createdAt !== "string" ||
    !Number.isFinite(Date.parse(document.createdAt)) ||
    typeof document.updatedAt !== "string" ||
    !Number.isFinite(Date.parse(document.updatedAt))
  ) {
    throw new Error("cloud_save_local_snapshot_invalid");
  }
  const manifest = validateRestoreManifest({
    snapshot: document.snapshot,
    customPathRawPaths: document.customPathRawPaths,
    variants: document.variants,
    files: document.files,
  });
  if (
    buildLocalFolderSnapshotAggregateHash(manifest.variants, manifest.files) !==
    document.aggregateHash
  ) {
    throw new Error("cloud_save_local_snapshot_invalid");
  }
  return manifest;
};

const validatePendingSnapshot = (
  value: unknown
): LocalFolderPendingSnapshot => {
  if (!value || typeof value !== "object") {
    throw new Error("cloud_save_local_pending_snapshot_not_found");
  }
  const pending = value as LocalFolderPendingSnapshot;
  if (
    pending.schemaVersion !== 1 ||
    typeof pending.objectId !== "string" ||
    !pending.objectId ||
    (pending.shop !== "steam" && pending.shop !== "launchbox") ||
    !Number.isSafeInteger(pending.baseVersion) ||
    pending.baseVersion < 0 ||
    !CLOUD_SAVE_HASH_PATTERN.test(pending.aggregateHash)
  ) {
    throw new Error("cloud_save_local_pending_snapshot_invalid");
  }
  const variants = validateSnapshotVariants(pending.variants, pending.shop);
  const files = validateSnapshotFiles(pending.files, variants);
  const customPathRawPaths = validateCustomPathRawPaths(
    pending.customPathRawPaths
  );
  if (
    buildLocalFolderSnapshotAggregateHash(variants, files) !==
    pending.aggregateHash
  ) {
    throw new Error("cloud_save_local_pending_snapshot_invalid");
  }
  return { ...pending, variants, files, customPathRawPaths };
};

export const prepareLocalFolderSnapshot = async ({
  root,
  objectId,
  shop,
  baseVersion,
  variants,
  files,
  customPathRawPaths,
  aggregateHash,
  sourceFiles,
}: PrepareLocalFolderSnapshotInput) => {
  if (
    !Number.isSafeInteger(baseVersion) ||
    baseVersion < 0 ||
    !CLOUD_SAVE_HASH_PATTERN.test(aggregateHash)
  ) {
    throw new Error("cloud_save_local_snapshot_invalid");
  }
  const validatedVariants = validateSnapshotVariants(variants, shop);
  const validatedFiles = validateSnapshotFiles(files, validatedVariants);
  const validatedCustomPathRawPaths =
    validateCustomPathRawPaths(customPathRawPaths);
  if (
    buildLocalFolderSnapshotAggregateHash(validatedVariants, validatedFiles) !==
    aggregateHash
  ) {
    throw new Error("cloud_save_local_snapshot_invalid");
  }
  const sourceByIdentity = new Map(
    sourceFiles.map((file) => [cloudSaveFileKey(file), file])
  );
  if (sourceByIdentity.size !== sourceFiles.length) {
    throw new Error("cloud_save_local_snapshot_invalid");
  }
  for (const file of validatedFiles) {
    const source = sourceByIdentity.get(cloudSaveFileKey(file));
    if (
      !source ||
      source.hash !== file.hash ||
      source.sizeBytes !== file.sizeBytes
    ) {
      throw new Error("cloud_save_local_snapshot_invalid");
    }
    await ensureBlob(root, source);
  }

  const pendingSnapshotId = randomUUID();
  const pending: LocalFolderPendingSnapshot = {
    schemaVersion: 1,
    objectId,
    shop,
    baseVersion,
    variants: validatedVariants,
    files: validatedFiles,
    customPathRawPaths: validatedCustomPathRawPaths,
    aggregateHash,
  };
  await writeJsonAtomically(pendingPath(root, pendingSnapshotId), pending);
  return pendingSnapshotId;
};

export const commitLocalFolderSnapshot = async (
  root: string,
  pendingSnapshotId: string
): Promise<{
  snapshotId: string;
  version: number;
  fileCount: number;
  totalSizeBytes: number;
  aggregateHash: string;
}> => {
  if (!isLocalSnapshotId(pendingSnapshotId)) {
    throw new Error("cloud_save_local_pending_snapshot_not_found");
  }
  const pending = await readJson<LocalFolderPendingSnapshot>(
    pendingPath(root, pendingSnapshotId)
  );
  const validatedPending = validatePendingSnapshot(pending);
  const lock = await acquireGameLock(
    gameLockPath(root, validatedPending.shop, validatedPending.objectId)
  );
  try {
    const state = await getLocalFolderState(
      root,
      validatedPending.shop,
      validatedPending.objectId
    );
    if (state.version !== validatedPending.baseVersion)
      throw new Error(LOCAL_CONFLICT_ERROR);
    for (const file of validatedPending.files) await assertBlob(root, file);

    const now = new Date().toISOString();
    const snapshotId = state.snapshotId ?? randomUUID();
    const version = state.version + 1;
    const document: LocalFolderSnapshotDocument = {
      schemaVersion: 1,
      snapshot: {
        id: snapshotId,
        version,
        shop: validatedPending.shop,
        objectId: validatedPending.objectId,
      },
      createdAt: state.snapshotId
        ? (
            await getSnapshotDocument(
              root,
              validatedPending.shop,
              validatedPending.objectId,
              snapshotId,
              state.version
            )
          ).createdAt
        : now,
      updatedAt: now,
      aggregateHash: validatedPending.aggregateHash,
      customPathRawPaths: validatedPending.customPathRawPaths,
      variants: validatedPending.variants,
      files: validatedPending.files,
    };
    await getValidatedManifest(document);
    await writeJsonAtomically(
      snapshotPath(
        root,
        validatedPending.shop,
        validatedPending.objectId,
        snapshotId,
        version
      ),
      document
    );
    await writeJsonAtomically(
      gameStatePath(root, validatedPending.shop, validatedPending.objectId),
      { schemaVersion: 1, snapshotId, version } satisfies LocalFolderGameState
    );
    await fs
      .unlink(pendingPath(root, pendingSnapshotId))
      .catch(() => undefined);
    return {
      snapshotId,
      version,
      fileCount: document.files.length,
      totalSizeBytes: document.files.reduce(
        (total, file) => total + file.sizeBytes,
        0
      ),
      aggregateHash: document.aggregateHash,
    };
  } finally {
    await lock.release();
  }
};

export const listLocalFolderGameSnapshots = async (
  root: string,
  objectId: string,
  shop: GameShop
): Promise<RemoteSnapshotSummary[]> => {
  const state = await getLocalFolderState(root, shop, objectId);
  if (!state.snapshotId) return [];
  return [
    toSummary(
      await getSnapshotDocument(
        root,
        shop,
        objectId,
        state.snapshotId,
        state.version
      )
    ),
  ];
};

export const getLocalFolderSnapshotRestoreManifestById = async (
  root: string,
  snapshotId: string,
  snapshotVersion: number
): Promise<RestoreManifestResponse> => {
  if (
    !isLocalSnapshotId(snapshotId) ||
    !Number.isSafeInteger(snapshotVersion)
  ) {
    throw new Error("cloud_save_local_snapshot_not_found");
  }
  const gameStateRoot = storagePath(root, "games");
  const entries = await fs
    .readdir(gameStateRoot, { withFileTypes: true })
    .catch(() => []);
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    const state = await readJson<LocalFolderGameState>(
      path.join(gameStateRoot, entry.name, "state.json")
    );
    if (
      !state ||
      state.snapshotId !== snapshotId ||
      state.version !== snapshotVersion
    )
      continue;
    const document = await readJson<LocalFolderSnapshotDocument>(
      path.join(
        gameStateRoot,
        entry.name,
        "snapshots",
        snapshotId,
        `${snapshotVersion}.json`
      )
    );
    if (!document) continue;
    const manifest = await getValidatedManifest(document);
    for (const file of manifest.files) await assertBlob(root, file);
    return manifest;
  }
  throw new Error("cloud_save_local_snapshot_not_found");
};

export const getLocalFolderSnapshotRestoreManifest = async (
  root: string,
  snapshot: RemoteSnapshotSummary | RemoteGameSnapshot
): Promise<RestoreManifestResponse> => {
  const manifest = await getLocalFolderSnapshotRestoreManifestById(
    root,
    snapshot.id,
    snapshot.version
  );
  const document = await getSnapshotDocument(
    root,
    manifest.snapshot.shop,
    manifest.snapshot.objectId,
    snapshot.id,
    snapshot.version
  );
  const summary = toSummary(document);
  if (
    summary.fileCount !== snapshot.fileCount ||
    summary.totalSizeBytes !== snapshot.totalSizeBytes ||
    summary.aggregateHash !== snapshot.aggregateHash
  ) {
    throw new Error("cloud_save_local_snapshot_invalid");
  }
  return manifest;
};

export const deleteLocalFolderGameSnapshots = async (
  root: string,
  objectId: string,
  shop: GameShop
) => {
  const directory = gameDirectory(root, shop, objectId);
  const lock = await acquireGameLock(gameLockPath(root, shop, objectId));
  try {
    await fs.rm(directory, { recursive: true, force: true });
  } finally {
    await lock.release();
  }
};

export const downloadLocalFolderSnapshotToTemp = async (
  root: string,
  snapshot: RemoteSnapshotSummary | RemoteGameSnapshot,
  requestedFiles: RestoreManifestFile[] | undefined,
  tempRoot: string,
  onProgress?: (processedFiles: number, totalFiles: number) => void
): Promise<DownloadedRestoreFile[]> => {
  const manifest = await getLocalFolderSnapshotRestoreManifestById(
    root,
    snapshot.id,
    snapshot.version
  );
  const requestedByKey = requestedFiles
    ? new Map(
        requestedFiles.map((file) => [cloudSaveFileKey(file), file] as const)
      )
    : null;
  const selected = requestedByKey
    ? manifest.files.filter((file) =>
        requestedByKey.has(cloudSaveFileKey(file))
      )
    : manifest.files;
  if (requestedByKey && selected.length !== requestedByKey.size)
    throw new Error("Missing restore file in local snapshot");
  const targetRoot = path.join(
    tempRoot,
    "hydra-local-cloud",
    snapshot.id,
    String(snapshot.version)
  );
  await fs.mkdir(targetRoot, { recursive: true });
  const copiedByBlob = new Map<string, string>();
  let processed = 0;
  const result: DownloadedRestoreFile[] = [];
  for (const file of selected) {
    const key = JSON.stringify([file.hash, file.sizeBytes]);
    let tempPath = copiedByBlob.get(key);
    if (!tempPath) {
      await assertBlob(root, file);
      tempPath = path.join(targetRoot, file.hash);
      await fs.copyFile(blobPath(root, file.hash), tempPath);
      await assertBlobAtPath(tempPath, file);
      copiedByBlob.set(key, tempPath);
    }
    result.push({ ...file, tempPath });
    processed += 1;
    onProgress?.(processed, selected.length);
  }
  return result;
};

export const cleanupLocalFolderSnapshotTemp = async (
  tempRoot: string,
  snapshotId: string,
  snapshotVersion: number
) => {
  await fs.rm(
    path.join(
      tempRoot,
      "hydra-local-cloud",
      snapshotId,
      String(snapshotVersion)
    ),
    { recursive: true, force: true }
  );
};
