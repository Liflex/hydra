# Local Cloud Save UX and Windows Startup Safety

## Status

Approved for implementation on 2026-08-13 after the local `4.1.2-local.4`
installer exposed three defects: hidden storage selection, a delayed first
window, and a Kaspersky PDM detection.

## Objective

Make the Local folder backend discoverable as a global choice, make each
supported game's save control state which backend it will use, and remove the
fork's Windows-wide Electron sandbox disablement. The release remains blocked
until a clean installer is assessed by Kaspersky; no AV exclusion is an
acceptance mechanism.

## User-facing behavior

### Global storage choice

`Settings` contains a `Cloud Saves` category for every user, including signed
out users. It shows the selected backend and, for Local folder, the configured
path and a folder chooser. Local folder has no account or subscription gate.

Hydra Cloud remains a global alternative only for a signed-in account with an
active subscription. Selecting it cannot be used to bypass the upstream
subscription check. Switching backend remains a global operation; no game
silently overrides it.

### Game controls

The V2 save control for a supported game shows both its sync state and the
selected backend (`Local folder` or `Hydra Cloud`). Its settings action opens
`Settings?tab=cloud_saves`. A signed-out user with the default Hydra Cloud
selection is sent to that global storage choice rather than to sign-in, so the
Local folder path is discoverable before account creation.

The per-game V2 panel owns only game-specific sync, conflict, and automatic
sync controls. It may identify the selected storage but never changes the
global storage configuration directly.

### Windows startup safety

The Windows main process must not add Electron's `--no-sandbox` command-line
switch. The current typed preload bridge is not compatible with Chromium's
renderer sandbox, so application-owned windows keep `sandbox: false` while
retaining context isolation and disabled Node integration. Enabling the
renderer sandbox requires a separate end-to-end preload migration and visual
smoke. This is not represented as a user preference. The externally hosted
authentication view is outside the preload bridge and is not part of this
policy.

The bundled Python torrent service starts only for a resumed torrent or an
active seed. It is neither started nor polled for an idle library or an
HTTP-only resume. The first window is created after local database, IPC, and
persisted-auth preparation; remote account/source refreshes, Gofile setup,
download recovery, and seed-folder checks run afterward, so an unavailable
resource cannot delay the first window. Automatic updates are disabled for
`-local.` fork versions; a fork must ship its own verified update channel before
that behavior can be enabled.

Windows no longer downloads CommonRedist installer files in the background at
application start. The existing game-preflight flow remains the only path that
can request those installers.

Kaspersky's `PDM:Trojan.Win32.Generic` alert is a security incident, not proof
of a false positive. The release candidate must be code-signed with a trusted
Authenticode certificate when one is available and must be resubmitted to
Kaspersky for analysis. A missing certificate or a repeated PDM detection
blocks publication and is reported rather than worked around with exclusions.

## Boundaries and invariants

- The persisted `CloudSaveStorageConfig` remains renderer-inaccessible except
  through typed IPC.
- Local and Hydra Cloud operations retain the existing selected-backend and
  scope isolation rules.
- No change imports, rewrites, or restores legacy `.tar` archives.
- No feature disables endpoint protection, creates a Kaspersky exclusion, or
  restores an object from quarantine.
- The work is limited to the Cloud Save renderer route, Windows startup and
  update policy, localization, tests, and release documentation.

## Acceptance evidence

1. Focused tests prove storage presentation and URL category selection.
2. Typecheck and renderer build pass.
3. A packaged Windows smoke confirms the main process starts without
   `--no-sandbox`, does not launch the Python torrent service for an idle
   library, and shows the global storage route plus the supported-game backend
   label.
4. Authenticode state and Kaspersky assessment are recorded. No published
   release is claimed clean until the PDM result is resolved.
