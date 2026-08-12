# Local Cloud Save V2 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Rebase the fork on Hydra 4.1.1 and add a no-account Local folder backend to Cloud Save V2 while preserving paid Hydra Cloud behavior and safe recovery of old `.tar` backups.

**Architecture:** Keep the upstream Cloud Save V2 scan, hash, merge, restore, conflict, and lifecycle logic. Introduce a storage boundary with Hydra Cloud and Local folder implementations; only remote snapshot list/prepare/transfer/commit/manifest/download operations go through it. Local data is an atomically published, content-addressed repository, while old `.tar` data is migrated only as read-only manual recovery data.

**Tech Stack:** Electron 40, TypeScript, Node.js `node:test`, LevelDB, Rust native addon, React, i18next, YAML, `tar`.

## Global Constraints

- Start implementation from `upstream/main` commit `b9e125aede149c68cb8a358fb6b1a136ff897e94`.
- Preserve upstream Hydra Cloud API/authentication/subscription behavior byte-for-byte unless a storage dispatch replaces the call site.
- Local folder mode must work with no Hydra account and no subscription.
- Never switch storage mode implicitly or fall back between storage backends after an error.
- Key automatic-sync state, sync anchors, and pending-operation state by backend scope.
- New local snapshots use `<root>/.hydra-local-cloud/v1`; do not create new legacy `.tar` backups.
- Legacy `artifacts/<shop>/<objectId>/*.tar` data is manual, read-only recovery only; migration must not move, delete, or auto-restore it.
- Keep user-visible errors free of absolute file paths.
- Version and release tag: `4.1.2-local.1`.
- Preserve unrelated untracked paths: `.claude/`, `.idea/`, `.specify/`, `specs/`, and both `tsconfig*.tsbuildinfo` files.
- Use evidence-backed-development and risk-based-test-selection during execution; record each check in the final handoff.

---

## File structure

| Path | Responsibility |
| --- | --- |
| `src/types/cloud-save-storage.types.ts` | Public storage configuration, backend scope, and transport DTOs. |
| `src/main/services/cloud-save/cloud-save-storage-config.ts` | Persistent mode/root configuration, validation, IPC-facing migration, and backend scope derivation. |
| `src/main/services/cloud-save/cloud-save-storage.ts` | Storage interface and resolver for the selected backend. |
| `src/main/services/cloud-save/hydra-cloud-storage.ts` | Narrow adapter around existing Hydra API and native HTTP transfers. |
| `src/main/services/cloud-save/local-folder-cloud-storage.ts` | Local content-addressed snapshots, atomic publish, and verified blob staging. |
| `src/main/services/cloud-save/local-folder-cloud-storage.test.ts` | Unit/integration-style tests for Local folder repository invariants. |
| `src/main/services/cloud-save/cloud-save-storage-config.test.ts` | Configuration, no-account access, and legacy-config migration tests. |
| `src/main/services/cloud-save/legacy-local-artifact-recovery.ts` | Read-only inspection and guarded manual restore for 3.9.x `.tar` data. |
| `src/main/services/cloud-save/legacy-local-artifact-recovery.test.ts` | Legacy detection, validation failure, and no-mutation recovery tests. |
| `src/main/services/cloud-save/sync-anchor.ts` and `src/main/level/sublevels/*.ts` | Backend-scoped anchor and automatic-sync persistence. |
| `src/main/events/cloud-save/*.ts` and `src/preload/index.ts` | Typed main-process events for storage config, local folder selection, and legacy recovery. |
| `src/renderer/src/pages/settings/settings-account.tsx` | Storage selector, folder picker, validation feedback, and clear active-mode copy. |
| `src/renderer/src/pages/game-details/cloud-save-v2/*` | Active-backend label, no-account V2 access, and legacy recovery entry point. |
| `src/locales/en/translation.json`, `src/locales/ru/translation.json` | Exact Local folder and legacy-recovery copy. |
| `docs/architecture/local-cloud-save-v2.md` | Canonical runtime documentation for the selected-backend rule, local schema, and isolation requirement. |
| `AGENTS.md` | Add the architecture rule when a project-level instruction file exists after the upstream update. |

## Task 1: Create a clean 4.1.1 integration baseline

**Files:**

- Modify: Git refs/worktree only; copy `docs/superpowers/specs/2026-08-12-local-cloud-save-v2-design.md` and this plan into the integration branch.
- Modify: `package.json` and release metadata only after the source implementation is verified.
- Test: upstream typecheck and selected Cloud Save V2 tests.

**Interfaces:**

- Consumes: `upstream/main` commit `b9e125aede149c68cb8a358fb6b1a136ff897e94` and the approved design commit `547ac7728ccd2e3997115e81e0feb2bb007a043f`.
- Produces: an isolated `codex/local-cloud-save-v4` integration branch based on upstream 4.1.1, with no unrelated local files in its index.

- [ ] **Step 1: Create a worktree branch from the fetched upstream commit.**

  Run:

  ```powershell
  git worktree add -b codex/local-cloud-save-v4 ..\hydra-local-cloud-v4 b9e125aede149c68cb8a358fb6b1a136ff897e94
  git -C ..\hydra-local-cloud-v4 checkout main -- docs/superpowers/specs/2026-08-12-local-cloud-save-v2-design.md docs/superpowers/plans/2026-08-12-local-cloud-save-v2.md
  git -C ..\hydra-local-cloud-v4 add docs/superpowers
  git -C ..\hydra-local-cloud-v4 commit -m "docs: retain local cloud save design"
  ```

  Expected: the new worktree has the upstream source plus the approved specification; no `.idea`, `.claude`, build-info, or other unrelated untracked path is staged.

- [ ] **Step 2: Prove the integration baseline before modifying it.**

  Run:

  ```powershell
  yarn --cwd ..\hydra-local-cloud-v4 typecheck
  node --import ..\hydra-local-cloud-v4\scripts\register-ts-node.mjs --test ..\hydra-local-cloud-v4\src\shared\cloud-save-access.test.ts
  ```

  Expected: typecheck passes, and the upstream access test proves the paid mode still has its original sign-in/paywall/open behavior.

- [ ] **Step 3: Record the exact upstream base.**

  Add this release-note source line when the release note is created:

  ```markdown
  Upstream base: hydralauncher/hydra `b9e125aede149c68cb8a358fb6b1a136ff897e94` (4.1.1 line).
  ```

- [ ] **Step 4: Confirm that the baseline contains only the design-document commit.**

  Run:

  ```powershell
  git -C ..\hydra-local-cloud-v4 status --short
  ```

  Expected: the only branch-specific commit is `docs: retain local cloud save design`; the first product change begins in Task 2.

## Task 2: Define selected-storage configuration and access policy

**Files:**

- Create: `src/types/cloud-save-storage.types.ts`
- Create: `src/main/services/cloud-save/cloud-save-storage-config.ts`
- Create: `src/main/services/cloud-save/cloud-save-storage-config.test.ts`
- Modify: `src/types/index.ts`
- Modify: `src/main/services/cloud-save/index.ts`
- Modify: `src/main/services/cloud-save/cloud-save-access.ts`
- Modify: `src/shared/cloud-save-access.ts`
- Modify: `src/shared/cloud-save-access.test.ts`
- Modify: `src/main/level/sublevels/keys.ts`
- Modify: `src/main/level/sublevels/index.ts`

**Interfaces:**

- Consumes: upstream `getCloudSaveAccessAction(isAuthenticated, hasActiveSubscription)` and LevelDB key helpers.
- Produces:

  ```ts
  export type CloudSaveStorageKind = "hydra-cloud" | "local-folder";

  export interface CloudSaveStorageConfig {
    schemaVersion: 1;
    kind: CloudSaveStorageKind;
    localRoot: string | null;
  }

  export interface CloudSaveStorageSelection {
    config: CloudSaveStorageConfig;
    scope: string;
  }

  export const getCloudSaveAccessAction = (
    storageKind: CloudSaveStorageKind,
    isAuthenticated: boolean,
    hasActiveSubscription: boolean
  ): CloudSaveAccessAction => {
    if (storageKind === "local-folder") return "open";
    if (!isAuthenticated) return "sign-in";
    return hasActiveSubscription ? "open" : "paywall";
  };
  ```

- [ ] **Step 1: Write failing access-policy tests.**

  Add these cases to `src/shared/cloud-save-access.test.ts`:

  ```ts
  assert.equal(getCloudSaveAccessAction("local-folder", false, false), "open");
  assert.equal(getCloudSaveAccessAction("hydra-cloud", false, false), "sign-in");
  assert.equal(getCloudSaveAccessAction("hydra-cloud", true, false), "paywall");
  assert.equal(getCloudSaveAccessAction("hydra-cloud", true, true), "open");
  ```

- [ ] **Step 2: Run the focused test and confirm the old signature fails.**

  Run:

  ```powershell
  node --import ./scripts/register-ts-node.mjs --test src/shared/cloud-save-access.test.ts
  ```

  Expected: FAIL because the original helper does not accept a storage kind.

- [ ] **Step 3: Implement the pure policy and persistent config.**

  Implement the exact policy:

  ```ts
  if (storageKind === "local-folder") return "open";
  if (!isAuthenticated) return "sign-in";
  return hasActiveSubscription ? "open" : "paywall";
  ```

  In `cloud-save-storage-config.ts`, persist a JSON `CloudSaveStorageConfig`
  at one dedicated LevelDB key. Default it to `{ schemaVersion: 1, kind:
  "hydra-cloud", localRoot: null }`. Reject a Local folder selection unless
  `path.isAbsolute(root)`, `stat.isDirectory()`, and a create/write/remove probe
  inside the chosen directory all succeed. Derive a local scope as
  `local-folder:<sha256(realpath(root))>`; the scope must never be rendered in
  the UI.

- [ ] **Step 4: Add config tests before wiring UI.**

  Add `cloud-save-storage-config.test.ts` cases that assert an invalid relative
  path and a non-directory are rejected, a writable temp directory is accepted,
  and the normalized local scope is stable for equivalent paths. Mock the
  configuration store boundary rather than opening the application database.

- [ ] **Step 5: Run the focused tests.**

  Run:

  ```powershell
  node --import ./scripts/register-ts-node.mjs --test src/shared/cloud-save-access.test.ts src/main/services/cloud-save/cloud-save-storage-config.test.ts
  ```

  Expected: PASS; Local folder opens anonymously and paid Hydra behavior remains unchanged.

- [ ] **Step 6: Commit the configuration boundary.**

  Run:

  ```powershell
  git add src/types src/shared/cloud-save-access.ts src/shared/cloud-save-access.test.ts src/main/services/cloud-save/cloud-save-access.ts src/main/services/cloud-save/cloud-save-storage-config.ts src/main/services/cloud-save/cloud-save-storage-config.test.ts src/main/services/cloud-save/index.ts src/main/level
  git commit -m "feat: add cloud save storage selection"
  ```

## Task 3: Add the storage transport contract and safe Local folder repository

**Files:**

- Create: `src/main/services/cloud-save/cloud-save-storage.ts`
- Create: `src/main/services/cloud-save/hydra-cloud-storage.ts`
- Create: `src/main/services/cloud-save/local-folder-cloud-storage.ts`
- Create: `src/main/services/cloud-save/local-folder-cloud-storage.test.ts`
- Modify: `src/main/services/cloud-save/index.ts`
- Modify: `src/types/cloud-save-storage.types.ts`

**Interfaces:**

- Consumes: `PrepareSnapshotRequest`, `PrepareSnapshotResponse`,
  `CommitSnapshotResponse`, `RestoreManifestResponse`, `RemoteSnapshotSummary`,
  `SnapshotFile`, and the storage selection from Task 2.
- Produces:

  ```ts
  export interface CloudSaveStorage {
    readonly scope: string;
    listSnapshots(game: CloudSaveGameId): Promise<RemoteSnapshotSummary[]>;
    getManifest(snapshot: RemoteSnapshotSummary): Promise<RestoreManifestResponse>;
    prepareSnapshot(request: PrepareSnapshotRequest): Promise<CloudSavePreparedSnapshot>;
    transferPreparedBlob(input: CloudSavePreparedBlobTransfer): Promise<void>;
    commitSnapshot(pendingSnapshotId: string): Promise<CommitSnapshotResponse>;
    materializeBlobToTemp(input: LocalBlobMaterialization): Promise<string>;
  }

  export interface CloudSavePreparedSnapshot {
    pendingSnapshotId: string;
    snapshotHash: string;
    files: CloudSavePreparedSnapshotFile[];
  }

  export interface CloudSavePreparedSnapshotFile {
    file: SnapshotFile;
    status: "skip" | "upload";
  }

  export interface CloudSavePreparedBlobTransfer {
    pendingSnapshotId: string;
    sourcePath: string;
    file: SnapshotFile;
  }

  export interface LocalBlobMaterialization {
    snapshot: RemoteSnapshotSummary;
    file: RestoreManifestFile;
    tempRoot: string;
  }
  ```

  `CloudSavePreparedSnapshotFile` is discriminated by `status: "skip"` or
  `status: "upload"`; upload transport is selected inside the storage adapter,
  never by renderer code.

- [ ] **Step 1: Write Local folder repository tests.**

  Add tests using a unique OS temp directory. They must assert:

  ```ts
  // First commit creates version 1 and an active snapshot.
  assert.equal((await storage.listSnapshots(game))[0].version, 1);

  // Commit prepared with stale baseVersion fails and leaves state.json unchanged.
  await assert.rejects(() => storage.commitSnapshot(stalePendingId), /base version/i);

  // A partial staging directory is not returned by listSnapshots().
  assert.deepEqual(await storage.listSnapshots(otherGame), []);
  ```

  Include a test that `materializeBlobToTemp` rejects a tampered blob whose
  SHA-256 differs from the manifest and does not return a temp path.

- [ ] **Step 2: Run the test to prove the repository does not yet exist.**

  Run:

  ```powershell
  node --import ./scripts/register-ts-node.mjs --test src/main/services/cloud-save/local-folder-cloud-storage.test.ts
  ```

  Expected: FAIL because `LocalFolderCloudSaveStorage` is not defined.

- [ ] **Step 3: Implement immutable metadata and staged transfer.**

  Use this exact repository layout and write order:

  ```text
  .hydra-local-cloud/v1/staging/<pending-id>/metadata.json
  .hydra-local-cloud/v1/staging/<pending-id>/blobs/<sha256>
  .hydra-local-cloud/v1/blobs/sha256/<sha256>
  .hydra-local-cloud/v1/snapshots/<shop>/<object-id>/<snapshot-id>.json
  .hydra-local-cloud/v1/games/<shop>/<object-id>/state.json
  ```

  `transferPreparedBlob()` copies to a staging file, hashes the completed file,
  compares it to the requested SHA-256, then renames it into the immutable blob
  location. `commitSnapshot()` rereads `state.json`, requires its version to
  equal the request base version, writes the immutable snapshot JSON, then
  writes a temporary `state.json` and atomically renames it over the old state.
  If the version differs, leave the active state untouched and throw
  `cloud_save_snapshot_version_conflict`.

- [ ] **Step 4: Implement the Hydra adapter without changing its protocol.**

  Move existing calls to `/profile/cloud-saves/snapshots`,
  `/prepare-snapshot`, `/commit-snapshot`, restore-manifest endpoints, and
  snapshot-download URLs behind `HydraCloudStorage`. Its upload/download
  transfer methods retain the existing native-addon HTTP operations and
  `needsAuth: true, needsSubscription: true` options.

- [ ] **Step 5: Run repository and contract tests.**

  Run:

  ```powershell
  node --import ./scripts/register-ts-node.mjs --test src/main/services/cloud-save/local-folder-cloud-storage.test.ts src/main/services/cloud-save/cloud-save-contract.test.ts
  ```

  Expected: PASS; staging data is invisible, stale commits do not overwrite,
  and an altered blob cannot be materialized.

- [ ] **Step 6: Commit the storage implementations.**

  Run:

  ```powershell
  git add src/main/services/cloud-save/cloud-save-storage.ts src/main/services/cloud-save/hydra-cloud-storage.ts src/main/services/cloud-save/local-folder-cloud-storage.ts src/main/services/cloud-save/local-folder-cloud-storage.test.ts src/main/services/cloud-save/index.ts src/types/cloud-save-storage.types.ts
  git commit -m "feat: add local cloud save storage backend"
  ```

## Task 4: Route Cloud Save V2 through the selected storage

**Files:**

- Modify: `src/main/services/cloud-save/list-remote-game-snapshots.ts`
- Modify: `src/main/services/cloud-save/create-remote-snapshot-from-local-state.ts`
- Modify: `src/main/services/cloud-save/upload-local-game-snapshot.ts`
- Modify: `src/main/services/cloud-save/download-remote-snapshot-to-temp.ts`
- Modify: `src/main/services/cloud-save/resolve-remote-snapshot-targets.ts`
- Modify: `src/main/services/cloud-save/restore-remote-snapshot.ts`
- Modify: `src/main/services/cloud-save/analyze-cloud-save-state.ts`
- Test: `src/main/services/cloud-save/cloud-save-contract.test.ts` and new `src/main/services/cloud-save/cloud-save-storage-routing.test.ts`

**Interfaces:**

- Consumes: `resolveCloudSaveStorage()` from Task 3.
- Produces: all V2 remote operations derive their snapshot/manifest/blob data
  from the active storage; no cloud-save core service calls `HydraApi` directly.

- [ ] **Step 1: Write routing tests with fake storages.**

  Add a fake storage with a unique `scope`, list result, manifest, and transfer
  spies. Assert that a Local selection calls the fake Local storage and that a
  Hydra selection calls the fake Hydra storage:

  ```ts
  assert.equal(localStorage.listCalls, 1);
  assert.equal(hydraStorage.listCalls, 0);
  assert.equal(await downloadRemoteSnapshotToTemp(snapshot.id, snapshot.version), expectedFiles);
  ```

- [ ] **Step 2: Run the focused routing test before refactoring.**

  Run:

  ```powershell
  node --import ./scripts/register-ts-node.mjs --test src/main/services/cloud-save/cloud-save-storage-routing.test.ts
  ```

  Expected: FAIL because current V2 services call `HydraApi` directly.

- [ ] **Step 3: Replace direct remote operations with the resolver.**

  Each function first resolves the storage once per operation and passes it to
  nested calls. The replacement shape is:

  ```ts
  const storage = await resolveCloudSaveStorage();
  const snapshots = await storage.listSnapshots({ objectId, shop });
  const manifest = await storage.getManifest(snapshot);
  ```

  `uploadLocalGameSnapshot()` calls `storage.prepareSnapshot()`, uses
  `storage.transferPreparedBlob()` for each upload file, and preserves its
  eight-worker concurrency and progress counting. `downloadRemoteSnapshotToTemp()`
  calls `storage.materializeBlobToTemp()` and then uses the existing core hash
  verification before any restore mutation.

- [ ] **Step 4: Make access checks storage-aware.**

  Replace unconditional `assertCloudSaveSubscription()` in sync and restore
  entry points with `assertCloudSaveStorageAccess(selection)`: return for a
  validated Local selection; execute the original account/subscription guard for
  Hydra selection. Do not alter executable, game-running, environment, or
  restore-target guards.

- [ ] **Step 5: Run focused sync contract tests.**

  Run:

  ```powershell
  node --import ./scripts/register-ts-node.mjs --test src/main/services/cloud-save/cloud-save-storage-routing.test.ts src/main/services/cloud-save/cloud-save-contract.test.ts src/main/services/cloud-save/sync-game/planner.test.ts
  ```

  Expected: PASS; both storage implementations use the same V2 analysis and
  restore protections, and only transport differs.

- [ ] **Step 6: Commit the storage routing.**

  Run:

  ```powershell
  git add src/main/services/cloud-save
  git commit -m "refactor: route cloud save v2 through storage backends"
  ```

## Task 5: Scope automatic sync and anchors by backend

**Files:**

- Modify: `src/main/services/cloud-save/sync-anchor.ts`
- Modify: `src/main/services/cloud-save/sync-anchor-key.ts`
- Modify: `src/main/services/cloud-save/automatic-sync-settings.ts`
- Modify: `src/main/services/cloud-save/automatic-sync.ts`
- Modify: `src/main/services/cloud-save/sync-game-cloud-save.ts`
- Modify: `src/main/services/cloud-save/get-cloud-save-overview.ts`
- Modify: `src/main/level/sublevels/cloud-save-sync-anchors.ts`
- Modify: `src/main/level/sublevels/cloud-save-automatic-sync-settings.ts`
- Test: `src/main/services/cloud-save/sync-anchor.test.ts`
- Test: `src/main/services/cloud-save/automatic-sync-mode.test.ts`
- Create: `src/main/services/cloud-save/cloud-save-backend-isolation.test.ts`

**Interfaces:**

- Consumes: `CloudSaveStorage.scope` from Task 3.
- Produces: all persisted V2 state is addressed by `(storageScope, shop,
  objectId, environmentId)` rather than by game/environment alone.

- [ ] **Step 1: Write isolation tests.**

  Add a test that saves different anchors and automatic sync settings for the
  same Steam game under `hydra-cloud` and `local-folder:<hash>` scopes:

  ```ts
  assert.equal(await getCloudSaveSyncAnchor("hydra-cloud", "steam", "814380", environmentId), hydraAnchor);
  assert.equal(await getCloudSaveSyncAnchor(localScope, "steam", "814380", environmentId), localAnchor);
  assert.notDeepEqual(hydraAnchor, localAnchor);
  ```

- [ ] **Step 2: Run the test and confirm existing keys collide.**

  Run:

  ```powershell
  node --import ./scripts/register-ts-node.mjs --test src/main/services/cloud-save/cloud-save-backend-isolation.test.ts
  ```

  Expected: FAIL because the upstream key omits storage scope.

- [ ] **Step 3: Thread the scope through every V2 operation.**

  Extend anchor-key and automatic-setting key builders to include the opaque
  storage scope as their first serialized segment. Resolve storage once at the
  operation boundary and pass that `CloudSaveStorage` to analyze, sync, restore,
  overview, and automatic lifecycle functions. Do not persist unnormalized
  paths in keys or events.

- [ ] **Step 4: Preserve default behavior for existing Hydra users.**

  Read legacy unscoped V2 anchors/settings only when the selected scope is
  `hydra-cloud`; write them back using the scoped key after a successful read.
  Local folder never consumes an unscoped Hydra record.

- [ ] **Step 5: Run lifecycle tests.**

  Run:

  ```powershell
  node --import ./scripts/register-ts-node.mjs --test src/main/services/cloud-save/cloud-save-backend-isolation.test.ts src/main/services/cloud-save/sync-anchor.test.ts src/main/services/cloud-save/automatic-sync-mode.test.ts src/main/services/cloud-save/automatic-sync-default-migration.test.ts
  ```

  Expected: PASS; backend changes cannot reuse each other's anchor or automatic mode.

- [ ] **Step 6: Commit backend isolation.**

  Run:

  ```powershell
  git add src/main/services/cloud-save src/main/level/sublevels
  git commit -m "fix: isolate cloud save state by storage backend"
  ```

## Task 6: Expose Local folder mode through typed IPC and V2 UI

**Files:**

- Create: `src/main/events/cloud-save/get-cloud-save-storage-config.ts`
- Create: `src/main/events/cloud-save/set-cloud-save-storage-config.ts`
- Create: `src/main/events/cloud-save/select-cloud-save-local-folder.ts`
- Modify: `src/main/events/cloud-save/index.ts`
- Modify: `src/preload/index.ts`
- Modify: `src/renderer/src/declaration.d.ts`
- Modify: `src/renderer/src/pages/settings/settings-account.tsx`
- Modify: `src/renderer/src/pages/game-details/cloud-save-v2/cloud-save-v2-context.tsx`
- Modify: `src/renderer/src/pages/game-details/cloud-save-v2/cloud-save-modal.tsx`
- Modify: `src/renderer/src/pages/game-details/cloud-save-v2/cloud-save-presentation.ts`
- Modify: `src/renderer/src/pages/game-details/cloud-save-v2/cloud-save-presentation.test.ts`
- Modify: `src/locales/en/translation.json`
- Modify: `src/locales/ru/translation.json`

**Interfaces:**

- Consumes: `getCloudSaveStorageConfig()`, `setCloudSaveStorageConfig(config)`,
  and `selectCloudSaveLocalFolder()` IPC methods backed by Task 2.
- Produces: renderer state is read-only relative to LevelDB and presents the
  active storage label with correct anonymous behavior.

- [ ] **Step 1: Add presentation tests before UI changes.**

  Extend the V2 presentation test with:

  ```ts
  assert.equal(getCloudSaveAccessAction("local-folder", false, false), "open");
  assert.equal(getCloudSaveAccessAction("hydra-cloud", false, false), "sign-in");
  ```

  Add a pure helper returning the exact label key:

  ```ts
  getCloudSaveStorageLabelKey("local-folder") === "cloud_save_storage_local_folder";
  getCloudSaveStorageLabelKey("hydra-cloud") === "cloud_save_storage_hydra_cloud";
  ```

- [ ] **Step 2: Run the focused presentation tests.**

  Run:

  ```powershell
  node --import ./scripts/register-ts-node.mjs --test src/renderer/src/pages/game-details/cloud-save-v2/cloud-save-presentation.test.ts src/shared/cloud-save-access.test.ts
  ```

  Expected: FAIL until the new label helper and access inputs are wired.

- [ ] **Step 3: Implement main-process events and preload declarations.**

  `selectCloudSaveLocalFolder` calls Electron's directory picker only. The
  main-process `set` event reuses Task 2 validation; preload exposes a typed
  promise. It must not expose a generic LevelDB write for this feature.

- [ ] **Step 4: Implement settings and game-page behavior.**

  In Settings, show radio choices for Local folder and Hydra Cloud, a `Select
  folder` action only for Local folder, the resolved folder name, and a `Change
  folder` action. In the V2 game modal, display the selected mode label. Derive
  `canUseCloudSaves` from the storage-aware access action so an anonymous Local
  user can open/sync V2, while anonymous Hydra mode retains upstream sign-in
  behavior.

- [ ] **Step 5: Add exact translation entries.**

  Add these English strings and matching Russian strings:

  ```json
  {
    "cloud_save_storage_local_folder": "Local folder",
    "cloud_save_storage_hydra_cloud": "Hydra Cloud",
    "cloud_save_select_local_folder": "Select folder",
    "cloud_save_change_local_folder": "Change folder",
    "cloud_save_local_folder_unavailable": "The selected local save folder is unavailable. Choose another folder to continue."
  }
  ```

  Russian values:

  ```json
  {
    "cloud_save_storage_local_folder": "Локальная папка",
    "cloud_save_storage_hydra_cloud": "Hydra Cloud",
    "cloud_save_select_local_folder": "Выбрать папку",
    "cloud_save_change_local_folder": "Изменить папку",
    "cloud_save_local_folder_unavailable": "Выбранная папка локальных сохранений недоступна. Выберите другую папку, чтобы продолжить."
  }
  ```

- [ ] **Step 6: Run focused renderer and type tests.**

  Run:

  ```powershell
  node --import ./scripts/register-ts-node.mjs --test src/renderer/src/pages/game-details/cloud-save-v2/cloud-save-presentation.test.ts
  yarn typecheck
  ```

  Expected: PASS; no renderer code writes a game or cloud-save setting directly to LevelDB.

- [ ] **Step 7: Commit UI and IPC integration.**

  Run:

  ```powershell
  git add src/main/events/cloud-save src/preload/index.ts src/renderer/src/declaration.d.ts src/renderer/src/pages/settings/settings-account.tsx src/renderer/src/pages/game-details/cloud-save-v2 src/locales/en/translation.json src/locales/ru/translation.json
  git commit -m "feat: expose local cloud save folder in v2 ui"
  ```

## Task 7: Migrate legacy configuration and retain guarded `.tar` recovery

**Files:**

- Create: `src/main/services/cloud-save/legacy-local-artifact-recovery.ts`
- Create: `src/main/services/cloud-save/legacy-local-artifact-recovery.test.ts`
- Create: `src/main/events/cloud-save/list-legacy-local-artifacts.ts`
- Create: `src/main/events/cloud-save/recover-legacy-local-artifact.ts`
- Modify: `src/main/services/cloud-save/cloud-save-storage-config.ts`
- Modify: `src/main/services/cloud-save/cloud-save-storage-config.test.ts`
- Modify: `src/main/events/cloud-save/index.ts`
- Modify: `src/preload/index.ts`
- Modify: `src/renderer/src/declaration.d.ts`
- Modify: `src/renderer/src/pages/game-details/cloud-save-v2/cloud-save-modal.tsx`
- Modify: `src/locales/en/translation.json`
- Modify: `src/locales/ru/translation.json`

**Interfaces:**

- Consumes: legacy LevelDB value `{ storageType: "self-hosted", selfHostedPath: string }`
  and legacy files `artifacts/<shop>/<objectId>/manifest.json` plus `.tar` blobs.
- Produces:

  ```ts
  export interface LegacyLocalArtifact {
    id: string;
    label: string | null;
    createdAt: string;
    sizeBytes: number;
  }

  export const listLegacyLocalArtifacts = (game: CloudSaveGameId) => Promise<LegacyLocalArtifact[]>;
  export const recoverLegacyLocalArtifact = (game: CloudSaveGameId, artifactId: string) => Promise<void>;
  ```

- [ ] **Step 1: Write migration and recovery failure tests.**

  Add cases that assert legacy config migrates to:

  ```ts
  { schemaVersion: 1, kind: "local-folder", localRoot: legacyRoot }
  ```

  without any rename or removal inside `legacyRoot/artifacts`. Add a malicious
  archive entry such as `../../outside-save` and assert recovery rejects it and
  leaves a prepared target save file byte-identical. Add a missing manifest blob
  test with the same no-mutation assertion.

- [ ] **Step 2: Run the tests before adding compatibility code.**

  Run:

  ```powershell
  node --import ./scripts/register-ts-node.mjs --test src/main/services/cloud-save/cloud-save-storage-config.test.ts src/main/services/cloud-save/legacy-local-artifact-recovery.test.ts
  ```

  Expected: FAIL because 4.1.1 does not recognize the fork's old config or artifact manifest.

- [ ] **Step 3: Implement one-time configuration migration.**

  At config read, if the v2 config key is absent and the old self-hosted record
  has a non-empty absolute path, write the Local folder config with that exact
  root. Do not create, move, rewrite, or delete `artifacts/` during this step.
  Record migration completion in the v2 config key so subsequent reads do not
  inspect or change legacy values.

- [ ] **Step 4: Implement explicit guarded recovery only.**

  Parse `manifest.json` as untrusted input and resolve archive paths below a
  per-operation temp directory. Reject an artifact when its ID/tar filename is
  not a safe filename, its archive contains an absolute or `..` path, mapping
  metadata is invalid, or target resolution escapes the approved restore root.
  Reuse the upstream restore-target checks where possible. Do not register this
  service with automatic sync and do not provide create/delete/freeze actions.

- [ ] **Step 5: Add the recovery UI as a secondary manual path.**

  Show `Legacy backups` only when `listLegacyLocalArtifacts()` returns entries.
  The action text is `Recover legacy backup`; its confirmation states it is a
  backup from the previous format. A failed recovery keeps the modal open and
  refreshes no V2 snapshot state.

- [ ] **Step 6: Run migration and recovery tests.**

  Run:

  ```powershell
  node --import ./scripts/register-ts-node.mjs --test src/main/services/cloud-save/cloud-save-storage-config.test.ts src/main/services/cloud-save/legacy-local-artifact-recovery.test.ts
  ```

  Expected: PASS; legacy bytes remain untouched during migration and no failed
  archive can mutate a restore target.

- [ ] **Step 7: Commit legacy recovery.**

  Run:

  ```powershell
  git add src/main/services/cloud-save src/main/events/cloud-save src/preload/index.ts src/renderer/src/declaration.d.ts src/renderer/src/pages/game-details/cloud-save-v2 src/locales/en/translation.json src/locales/ru/translation.json
  git commit -m "feat: migrate legacy local cloud save archives"
  ```

## Task 8: Verify, document, review, and release the fork patch

**Files:**

- Modify: `package.json`
- Create: `docs/releases/4.1.2-local.1.md`
- Create: `docs/architecture/local-cloud-save-v2.md`
- Modify: root `AGENTS.md` when present after Task 1
- Test: selected Cloud Save V2 suite, typecheck, format, package build, and visible application acceptance

**Interfaces:**

- Consumes: the selected-storage implementation, all focused tests, and the
  approved architecture specification.
- Produces: verified `4.1.2-local.1` source, release notes, a tag, and a release
  artifact only after the checks below pass.

- [ ] **Step 1: Write a release regression checklist as executable commands.**

  Run:

  ```powershell
  yarn format-check
  yarn typecheck
  node --import ./scripts/register-ts-node.mjs --test src/shared/cloud-save-access.test.ts src/main/services/cloud-save/cloud-save-storage-config.test.ts src/main/services/cloud-save/local-folder-cloud-storage.test.ts src/main/services/cloud-save/cloud-save-storage-routing.test.ts src/main/services/cloud-save/cloud-save-backend-isolation.test.ts src/main/services/cloud-save/legacy-local-artifact-recovery.test.ts src/main/services/cloud-save/sync-game/planner.test.ts src/main/services/cloud-save/sync-anchor.test.ts src/main/services/cloud-save/automatic-sync-mode.test.ts
  ```

  Expected: every listed check passes. If a native-addon test requires the
  packaged binary, record that as an unrun integration gate instead of claiming
  it passed.

- [ ] **Step 2: Perform visible acceptance in a running Electron build.**

  Verify and capture evidence for these exact states:

  1. Signed out: choose a writable Local folder and open the V2 save modal.
  2. Signed out: switch to Hydra Cloud and see the existing sign-in action.
  3. Signed in without subscription: Local folder remains usable and Hydra
     Cloud retains the paywall state.
  4. Two changed Local folder versions: conflict UI offers local/remote choices
     without changing save files before confirmation.
  5. A detected old `.tar` appears only as manual recovery.

- [ ] **Step 3: Run two independent reviews.**

  Assign one reviewer the data-integrity boundary: staging, atomic state,
  version conflict, archive traversal, migration no-mutation, and secret/path
  exposure. Assign a second reviewer the V2 regression boundary: auth/paywall
  preservation, IPC typing, automatic lifecycle, anchors, renderer access, and
  upstream compatibility. Fix every confirmed issue and rerun the affected
  tests; record declined findings with evidence.

- [ ] **Step 4: Update architecture documentation.**

  Create `docs/architecture/local-cloud-save-v2.md` and add the selected-backend
  rule, `.hydra-local-cloud/v1` schema, no-fallback behavior, backend-scoped
  anchor rule, and legacy-recovery limitation. If `AGENTS.md` exists at the
  repository root after Task 1, add a concise pointer to this document and the
  rule that both `hydra-cloud` and `local-folder` modes must remain isolated.

- [ ] **Step 5: Version and release notes.**

  Set `package.json` version to `4.1.2-local.1`. Create
  `docs/releases/4.1.2-local.1.md` containing:

  ```markdown
  # 4.1.2-local.1

  Upstream base: hydralauncher/hydra `b9e125aede149c68cb8a358fb6b1a136ff897e94` (4.1.1 line).

  - Local folder is a Cloud Save V2 backend and works without a Hydra account.
  - Hydra Cloud retains its original account and subscription requirements.
  - Existing 3.9.x `.tar` backups are preserved for manual recovery only.
  - The release never switches storage backend automatically.
  ```

- [ ] **Step 6: Build the release artifact.**

  Run the platform-appropriate build from the clean integration worktree:

  ```powershell
  yarn build:win
  ```

  Expected: Electron build and Windows packaging complete; record the exact
  `dist` artifact names and checksums. If signing credentials are unavailable,
  produce unsigned artifacts and state that exact limitation.

- [ ] **Step 7: Commit, replace the release branch, tag, and publish only verified contents.**

  Run:

  ```powershell
  $releasePaths = @('package.json', 'docs/releases', 'docs/superpowers', 'docs/architecture')
  if (Test-Path AGENTS.md) { $releasePaths += 'AGENTS.md' }
  git add -- $releasePaths
  git commit -m "release: 4.1.2-local.1"
  git switch -c codex/archive-main-pre-4.1.1 main
  git switch main
  git reset --hard codex/local-cloud-save-v4
  git tag -a v4.1.2-local.1 -m "Hydra 4.1.2-local.1"
  git push --force-with-lease origin main
  git push origin v4.1.2-local.1
  ```

  Expected: only after all prior acceptance, review, and build gates pass, the
  fork's `main` and annotated tag point to the verified release commit. The
  pre-upgrade history remains at `codex/archive-main-pre-4.1.1`; the hard reset
  changes no working-tree file because `main` is clean at this gate. Create a
  GitHub release from that tag if authenticated publishing access is present;
  otherwise hand off the verified tag and artifacts without claiming a hosted
  release.

## Plan self-review

### Spec coverage

- Upstream 4.1.1 baseline and fork version are covered by Tasks 1 and 8.
- Anonymous Local folder, paid Hydra preservation, and no implicit fallback are
  covered by Tasks 2, 4, and 6.
- The shared V2 flow and transport-only substitution are covered by Tasks 3 and
  4.
- Atomic local state, hash verification, incomplete-sync handling, and conflict
  detection are covered by Task 3 and verified in Task 8.
- Backend-scoped anchors and automatic synchronization are covered by Task 5.
- Legacy configuration migration and manual-only `.tar` fallback are covered by
  Task 7.
- UI, translations, evidence, two independent reviews, docs, build, release,
  and residual integration reporting are covered by Tasks 6 and 8.

### Placeholder scan

The plan contains no unassigned implementation markers. Every new interface,
test command, storage path, release value, and failure condition is defined in
the task that introduces it.

### Type consistency

`CloudSaveStorageKind`, `CloudSaveStorageConfig`, `CloudSaveStorage.scope`,
`CloudSaveStorage`, `CloudSavePreparedSnapshot`, `CloudSavePreparedSnapshotFile`,
`CloudSavePreparedBlobTransfer`, `LocalBlobMaterialization`, `LegacyLocalArtifact`, and the
storage-aware access action are introduced before their consumers. Backend scope
is consistently named `scope` and is supplied to anchors and automatic-sync
settings in Task 5.
