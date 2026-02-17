<div align="center">

[<img src="https://raw.githubusercontent.com/hydralauncher/hydra/refs/heads/main/resources/icon.png" width="144"/>](https://github.com/hydralauncher/hydra)

  <h1 align="center">Hydra Launcher</h1>

  <p align="center">
    <strong>Fork of <a href="https://github.com/hydralauncher/hydra">Hydra Launcher</a> with Self-Hosted Cloud Saves</strong>
  </p>

[![release](https://img.shields.io/github/package-json/v/hydralauncher/hydra)](https://github.com/hydralauncher/hydra/releases)

</div>

---

## What makes this fork different?

### Self-Hosted Cloud Saves

**The original Hydra Launcher requires a paid Hydra Cloud subscription for cloud save sync.** This fork removes that limitation by allowing you to use **any folder** as your cloud storage.

**Why this matters:**
- **No subscription needed** - Use your existing cloud storage (Dropbox, Google Drive, OneDrive, Nextcloud, NAS, Syncthing, etc.)
- **Full data ownership** - Your saves are stored in a folder you control
- **Multi-device sync** - Share the folder across devices and your saves sync automatically
- **Seamless switching** - Can still use Hydra Cloud if you want

**How it works:**
1. Go to **Settings > Account**
2. Select **Self-Hosted** under Cloud Storage
3. Choose any folder (e.g., your Dropbox/GameSaves folder)
4. Game saves are now stored as `.tar` files in `<folder>/artifacts/<shop>/<game-id>/`

Each game has a `manifest.json` tracking all backups, making it easy for other Hydra instances to discover and restore saves.

---

## Build

**Prerequisites:**
- Node.js 18+
- Yarn
- Visual Studio Build Tools (Windows) - for native module compilation

```bash
yarn install
npm run build:win    # Windows
npm run build:mac    # macOS
npm run build:linux  # Linux
```

---

## License

MIT License - Same as upstream Hydra Launcher.
