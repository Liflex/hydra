# Local Cloud Save UX and Windows Startup Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use `superpowers:executing-plans` to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Expose the global Local folder choice, identify the selected backend
in supported games, and remove the Windows Electron sandbox bypass before a
security-gated release.

**Architecture:** The global Settings screen consumes only typed cloud-storage
IPC. The game V2 provider continues to own per-game sync state but routes
global storage changes to `Settings?tab=cloud_saves`. Windows startup keeps
Electron defaults rather than appending `--no-sandbox`.

**Tech Stack:** Electron 40, React 18, TypeScript, React Router, i18next,
`node:test`, electron-builder.

## Global Constraints

- Local folder is global and works without a Hydra account.
- Hydra Cloud still requires upstream authentication and subscription checks.
- Do not switch a backend implicitly or alter legacy `.tar` data.
- Do not disable, exclude, or bypass Kaspersky.
- No release publication until Kaspersky PDM assessment and Windows smoke pass.

---

### Task 1: Restore Electron's Windows sandbox default

**Files:**

- Create: `src/main/startup-command-line.ts`
- Create: `src/main/startup-command-line.test.ts`
- Modify: `src/main/index.ts`

**Interfaces:**

- Produces `getStartupCommandLineSwitches(platform: NodeJS.Platform): readonly
  [name: string, value?: string][]`.
- `src/main/index.ts` applies each returned switch with
  `app.commandLine.appendSwitch(name, value)` before Electron ready.

- [ ] **Step 1: Write the failing Windows regression test.**

  ```ts
  assert.deepEqual(getStartupCommandLineSwitches("win32"), []);
  ```

- [ ] **Step 2: Run the test and confirm it fails because the helper is absent.**

  ```powershell
  node --import ./scripts/register-ts-node.mjs --test src/main/startup-command-line.test.ts
  ```

- [ ] **Step 3: Implement the smallest platform policy.**

  ```ts
  export const getStartupCommandLineSwitches = (platform: NodeJS.Platform) =>
    platform === "linux"
      ? [["ozone-platform-hint", "auto"]] as const
      : [] as const;
  ```

  Replace the Windows `app.commandLine.appendSwitch("--no-sandbox")` call with
  the helper loop. Do not add a replacement Windows switch.

- [ ] **Step 4: Add the Linux preservation assertion and rerun the test.**

  ```ts
  assert.deepEqual(getStartupCommandLineSwitches("linux"), [
    ["ozone-platform-hint", "auto"],
  ]);
  ```

- [ ] **Step 5: Commit the isolated security hardening.**

  ```powershell
  git add src/main/startup-command-line.ts src/main/startup-command-line.test.ts src/main/index.ts
  git commit -m "fix(security): keep Electron sandbox enabled on Windows"
  ```

### Task 2: Add global Cloud Save storage settings

**Files:**

- Create: `src/renderer/src/pages/settings/settings-cloud-saves.tsx`
- Create: `src/renderer/src/pages/settings/settings-cloud-saves.scss`
- Modify: `src/renderer/src/context/settings/settings.context.tsx`
- Modify: `src/renderer/src/pages/settings/settings.tsx`
- Modify: `src/locales/en/translation.json`
- Modify: `src/locales/ru/translation.json`

**Interfaces:**

- Consumes `window.electron.getCloudSaveStorageConfig()`,
  `selectLocalCloudSaveFolder()`, and `useHydraCloudSaveStorage()`.
- Produces the `cloud_saves` Settings category and a read-only display of the
  selected `CloudSaveStorageConfig`.

- [ ] **Step 1: Add a failing pure category test.**

  Create a category helper or extend the Settings category test seam so that
  `cloud_saves` is accepted by the Settings query parameter and is independent
  of authentication.

- [ ] **Step 2: Run the test and confirm the pre-change category is rejected.**

  ```powershell
  node --import ./scripts/register-ts-node.mjs --test src/renderer/src/context/settings/settings.context.test.ts
  ```

- [ ] **Step 3: Implement the global selector.**

  The component loads config on mount, presents Local folder and Hydra Cloud,
  always exposes the Local picker, and exposes the Hydra switch only when
  `useUserDetails().hasActiveSubscription` is true. A cancelled picker keeps
  the previous state; a rejected IPC request shows an error toast and reloads
  config.

- [ ] **Step 4: Add English and Russian copy.**

  Include `cloud_saves`, `cloud_save_storage_title`,
  `cloud_save_storage_local_folder`, `cloud_save_storage_hydra_cloud`,
  `cloud_save_storage_choose_folder`, `cloud_save_storage_change_folder`, and
  `cloud_save_storage_error` in both locale files.

- [ ] **Step 5: Run focused tests and typecheck.**

  ```powershell
  node --import ./scripts/register-ts-node.mjs --test src/renderer/src/context/settings/settings.context.test.ts
  yarn typecheck
  ```

### Task 3: Make supported game controls state the global backend

**Files:**

- Modify: `src/renderer/src/pages/game-details/cloud-save-v2/cloud-save-v2-context.tsx`
- Modify: `src/renderer/src/pages/game-details/cloud-save-v2/cloud-save-widget.tsx`
- Modify: `src/renderer/src/pages/game-details/cloud-save-v2/cloud-save-v2.scss`
- Modify: `src/renderer/src/pages/game-details/modals/game-options-modal/hydra-cloud-v2-section.tsx`
- Modify: `src/renderer/src/pages/game-details/cloud-save-v2/cloud-save-presentation.ts`
- Modify: `src/renderer/src/pages/game-details/cloud-save-v2/cloud-save-presentation.test.ts`

**Interfaces:**

- The widget receives `storageConfig` from `useCloudSaveV2()` and routes its
  settings action to `/settings?tab=cloud_saves`.
- `openManager()` routes an anonymous default-Hydra selection to that route;
  a Local selection remains directly usable.

- [ ] **Step 1: Write failing presentation tests.**

  Assert that Local folder maps to the Local label key and Hydra Cloud maps to
  the Hydra label key. Assert that an anonymous default-Hydra manager action
  returns `open-storage-settings`, not `sign-in`.

- [ ] **Step 2: Run the focused test and confirm it fails.**

  ```powershell
  node --import ./scripts/register-ts-node.mjs --test src/renderer/src/pages/game-details/cloud-save-v2/cloud-save-presentation.test.ts
  ```

- [ ] **Step 3: Implement the widget and route.**

  Render the backend label next to the existing sync state. Use sibling buttons
  rather than nesting a settings button inside the manager button. The game V2
  panel identifies the selected storage and links to global Settings; remove
  its folder picker and backend-switch controls.

- [ ] **Step 4: Rerun focused tests and the related access suite.**

  ```powershell
  node --import ./scripts/register-ts-node.mjs --test src/renderer/src/pages/game-details/cloud-save-v2/cloud-save-presentation.test.ts src/shared/cloud-save-access.test.ts
  yarn typecheck
  ```

### Task 4: Build and security gate the candidate

**Files:**

- Modify: `package.json`
- Modify: `docs/superpowers/release-notes/4.1.2-local.1.md` or create
  `docs/superpowers/release-notes/4.1.2-local.5.md`

- [ ] **Step 1: Increase the local patch version and run selected tests.**

  ```powershell
  yarn build
  node --import ./scripts/register-ts-node.mjs --test src/main/startup-command-line.test.ts src/shared/cloud-save-access.test.ts src/renderer/src/pages/game-details/cloud-save-v2/cloud-save-presentation.test.ts
  ```

- [ ] **Step 2: Build one local installer only.**

  ```powershell
  yarn build:win
  Get-FileHash .\dist\hydralauncher-4.1.2-local.5-setup.exe -Algorithm SHA256
  Get-AuthenticodeSignature .\dist\hydralauncher-4.1.2-local.5-setup.exe
  ```

- [ ] **Step 3: Perform security and visible acceptance.**

  Use an updated Kaspersky database to assess the installer and installed
  executable. Verify that no PDM detection or quarantine occurs, then verify
  the Settings route, Local folder selection while signed out, and the
  supported-game backend badge. If any PDM detection repeats, do not publish;
  submit the exact binary/hash to Kaspersky for reanalysis and record the
  block.
