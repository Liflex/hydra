# Local Cloud Save V2

Cloud Save V2 has two mutually exclusive global storage backends:

- `local-folder` stores snapshots below the user-selected root and works
  without a Hydra account.
- `hydra-cloud` uses the upstream service and retains its authentication and
  active-subscription checks.

The selected `CloudSaveStorageConfig` is resolved once for every cloud-save
operation. Its backend scope is part of the identity for anchors, custom
paths, pending deletion state, automatic-sync settings, and launch guards.
Local and Hydra operations never fall back into one another. Changing the
selected local folder changes the scope; it does not copy, import, or modify
the old self-hosted `.tar` artifacts.

The selector is global because the storage configuration is global. It is
available under `Settings → Cloud saves`, including while signed out. A
supported game's save control shows the selected backend and links to that
global setting; game panels own only game-specific sync, conflict, and
automatic-sync choices.

## Windows startup policy for fork builds

Fork versions containing `-local.` keep Chromium sandboxing enabled for every
application-owned window that uses the typed preload bridge, and do not contact
the official Hydra update channel. The externally hosted authentication view is
isolated from that bridge and has its own window configuration. The Python
torrent process is started only for a resumed torrent or active seed; an idle
or HTTP-only library does not start or poll it. Its persisted auth state is
hydrated before any download resumes, while remote profile refreshes run in the
background.

CommonRedist installers are not downloaded at application start. They remain
available only through the existing game-preflight flow. A Windows installer
must still be Authenticode-signed and pass antivirus assessment before public
publication.
