# Local Cloud Save V2 on Hydra 4.1.1

## Status

Implemented for fork release `4.1.2-local.1` on 2026-08-12.

## Objective

Rebase the fork on `upstream/main` at `b9e125aede149c68cb8a358fb6b1a136ff897e94`
(Hydra 4.1.1 line) and provide a no-subscription local-folder storage backend
for Cloud Save V2. The local backend must be a safe alternative to Hydra Cloud,
not a second independent save-sync implementation.

The fork release is `4.1.2-local.1`.

## Non-goals

- Do not alter the paid Hydra Cloud protocol, its account/subscription rules, or
  its stored data.
- Do not silently choose a backend after an operation fails.
- Do not automatically restore, rewrite, or delete legacy `.tar` backups.
- Do not make the legacy archive format the write format for new backups.

## User-facing behavior

### Storage modes

The settings page exposes an explicit storage-mode selector:

- **Local folder**: choose a writable folder. It is usable without a Hydra
  account or subscription.
- **Hydra Cloud**: preserves upstream behavior. It is usable only when the
  user is signed in and has an active subscription.

An anonymous user can configure and use Local folder. An authenticated user
with a subscription can switch between either mode. An authenticated user
without a subscription can still use Local folder, while Hydra Cloud is shown
as unavailable.

The selected mode is never changed implicitly. A Hydra Cloud failure never
writes to Local folder, and a Local folder failure never falls back to Hydra
Cloud.

### Game page and sync

The existing Cloud Save V2 game UI, progress events, conflict UI, save-file
discovery, hashing, restore planning, restore verification, and operation gates
remain the primary flow. The UI names the active storage mode and omits sign-in
and paywall gates in Local folder mode.

Automatic synchronization runs before launch and after exit using the selected
backend. Its enabled setting, sync anchors, and conflict state are isolated by
backend identity. Switching mode therefore cannot apply a Hydra Cloud anchor to
a local-folder snapshot or vice versa.

When concurrent device changes are detected, neither side is overwritten. The
existing V2 conflict action asks the user to keep the local state or restore the
state in the selected folder.

## Architecture

### Storage abstraction

Introduce an internal Cloud Save storage abstraction at the boundary currently
occupied by Hydra API operations:

- `HydraCloudStorage` delegates to the existing API-backed snapshot operations
  and retains every upstream authentication/subscription check.
- `LocalFolderCloudStorage` implements the same snapshot lifecycle using the
  configured local folder and has no Hydra API dependency.

Core V2 services continue to own file scanning, snapshot construction,
aggregate hashes, path validation, conflict planning, restore target resolution,
download verification, mutation rollback, and IPC progress. Only list,
prepare/upload/commit, manifest retrieval, and blob download are dispatched to
the selected storage implementation.

The renderer does not write LevelDB directly. Settings and game actions use
typed IPC events handled in the main process.

### Local repository layout

Inside the chosen root, Local folder stores new data in the following isolated
hidden directory. The name and schema version are owned by the fork:

```text
<root>/.hydra-local-cloud/v1/
  blobs/sha256/<hash>
  games/<sha256([shop,objectId])>/state.json
  games/<sha256([shop,objectId])>/snapshots/<snapshot-id>/<version>.json
  staging/<operation-id>.json
  locks/<sha256([shop,objectId])>.lock
```

Blob files are identified by verified SHA-256 and snapshots are immutable.
`state.json` records the active snapshot and version for a game. Publishing a
snapshot stages blob and metadata writes, verifies the expected base version,
then atomically publishes the new state under a per-game lock. A stale base
version produces a V2 conflict; it cannot overwrite the active snapshot. Lock
files live outside removable game directories, refresh while held, and stale
locks expire conservatively after five minutes.

Partial staging data is never advertised as an active snapshot. Missing blobs,
invalid metadata, unexpected paths, or hash mismatches fail the operation
without restoring or deleting save files. Ambiguous state caused by eventually
consistent folder-sync software is surfaced as a conflict/error, not repaired
destructively.

## Legacy 3.9.x self-hosted data

On first start, migration detects the fork's legacy self-hosted configuration
and transfers its selected root to Local folder mode. It does not move files.
New V2 snapshots use `.hydra-local-cloud/v1`; legacy data remains under
`artifacts/<shop>/<objectId>/`.

Existing `.tar` archives remain untouched read-only recovery artifacts. This
minimal migration deliberately does not import, move, extract, or automatically
restore them; recovery remains an explicit manual task outside the V2 sync
flow. New archives are not created in the legacy format.

## Failure handling and observability

- The folder picker validates an absolute directory, read/write access, and the
  repository schema before setting Local folder mode.
- Losing access to the directory blocks local operations with an actionable
  error. It does not select another backend.
- Storage errors include game and backend identifiers in logs but do not expose
  absolute file paths in user-visible messages.
- A per-game operation gate prevents duplicate in-process operations. Version
  comparison and atomic publish guard against stale external state.
- A storage-mode change is rejected while a sync, restore, deletion, custom
  path publication, or pre-launch/post-exit guard is active. Consequently all
  transport calls in one operation use one selected backend.
- A local manifest is accepted only when its canonical V2 aggregate hash and
  every referenced blob both validate.

## Verification plan

The implementation must add or update focused tests for these risks:

1. Anonymous users can configure, open, and synchronize Local folder; Hydra
   Cloud still requires sign-in and subscription.
2. Local and Hydra modes keep automatic-sync settings and anchors isolated.
3. Local storage atomically publishes valid snapshots and rejects stale base
   versions, incomplete metadata, and hash mismatches.
4. A simultaneous or externally changed folder state produces a conflict rather
   than an automatic overwrite.
5. Legacy configuration migration preserves the selected path and leaves all
   legacy archive bytes in place.
6. Pre-launch and post-exit automatic sync use the active selected backend.

Run the selected upstream Cloud Save V2 test suite, local storage tests,
TypeScript type checks, relevant lint/format checks, and a build appropriate to
the target platform. For the UI, verify the anonymous Local folder state,
authenticated Hydra Cloud state, and conflict state in a running application
or equivalent visible environment.

## Release and integration

Implementation is based on `upstream/main` at the commit above, retaining the
official 4.1.1 behavior plus its newer `main` fix. The fork version, release
tag, and generated artifacts use `4.1.2-local.1` so they are visibly distinct
from official Hydra releases. The release notes must state the upstream base,
the new local backend, legacy recovery behavior, and any verification not run.

The worktree currently contains unrelated untracked files. They are outside
this scope and must not be staged, changed, or removed.
