<div align="center">

[<img src="https://raw.githubusercontent.com/hydralauncher/hydra/refs/heads/main/resources/icon.png" width="144"/>](https://github.com/hydralauncher/hydra)

  <h1 align="center">Hydra Launcher</h1>

  <p align="center">
    <strong>Game Launcher with Self-Hosted Cloud Saves</strong>
  </p>

  <p align="center">
    <a href="#readme-in-russian--readme-на-русском">README на русском</a> | <a href="https://github.com/hydralauncher/hydra">Original Hydra</a>
  </p>

[![release](https://img.shields.io/github/package-json/v/hydralauncher/hydra)](https://github.com/hydralauncher/hydra/releases)
[![license](https://img.shields.io/github/license/hydralauncher/hydra)](LICENSE)

</div>

---

## What makes this fork different?

### Self-Hosted Cloud Saves

**The original Hydra Launcher requires a paid Hydra Cloud subscription for cloud save sync.** This fork removes that limitation by allowing you to use **any folder** as your cloud storage.

<table>
<tr>
<td width="50%">

**Why this matters:**

- **No subscription needed** - Use your existing cloud storage
- **Full data ownership** - Your saves are stored in a folder you control
- **Multi-device sync** - Share the folder across devices
- **Seamless switching** - Can still use Hydra Cloud if you want

</td>
<td width="50%">

**Compatible with:**

- **Yandex.Disk** - Russian cloud storage
- **Google Drive** - 15GB free
- **Dropbox** - Reliable sync
- **OneDrive** - Windows integration
- **Nextcloud** - Self-hosted
- **Syncthing** - P2P sync
- **NAS** - Network storage

</td>
</tr>
</table>

### How to Setup

1. Go to **Settings > Account**
2. Under **Cloud Storage**, select **Self-Hosted**
3. Click **Select Folder** and choose your cloud sync folder
   - Example: `D:\Yandex.Disk\GameSaves`
4. Done! Now enable **Cloud Sync** on any game

### Automatic Sync

When you close a game with Cloud Sync enabled:

1. Hydra automatically creates a backup
2. Saves are packed into a `.tar` archive
3. Archive is saved to `<folder>/artifacts/<shop>/<game-id>/`
4. Your cloud storage (Yandex, Google, etc.) syncs it to the cloud

### Manual Backup/Restore

- **Download saves**: Game page > Cloud Save button > Download
- **Upload saves**: Game page > Cloud Save button > Upload
- **View backups**: All backups listed with timestamps

### Visual Indicator

Games with Cloud Sync enabled show a glowing purple cloud icon on their poster - easy to spot which games are protected!

---

## Build from Source

**Prerequisites:**
- Node.js 18+
- Yarn
- Visual Studio Build Tools (Windows)

```bash
yarn install
npx electron-vite build
npx electron-builder --win
```

Outputs:
- `dist/hydralauncher-*-setup.exe` - Installer
- `dist/hydralauncher-*-portable.exe` - Portable version

---

## License

MIT License - Same as upstream Hydra Launcher.

---

# README на русском

<div align="center">

<strong>Игровой лаунчер с локальными облачными сохранениями</strong>

<p>
  <a href="#self-hosted-cloud-saves">English version</a>
</p>

</div>

---

## В чём отличие от оригинала?

### Self-Hosted Cloud Saves (Локальные облачные сохранения)

**Оригинальный Hydra Launcher требует платную подписку Hydra Cloud для синхронизации сохранений.** Эта версия снимает это ограничение, позволяя использовать **любую папку** как облачное хранилище.

<table>
<tr>
<td width="50%">

**Преимущества:**

- **Без подписки** - Используйте ваше облачное хранилище
- **Полный контроль** - Сохранения в папке, которую вы контролируете
- **Синхронизация между устройствами** - Папка синхронизируется автоматически
- **Гибкость** - Можно вернуться на Hydra Cloud в любой момент

</td>
<td width="50%">

**Совместимо с:**

- **Яндекс.Диск** - Российское облако
- **Google Drive** - 15 ГБ бесплатно
- **Dropbox** - Надёжная синхронизация
- **OneDrive** - Интеграция с Windows
- **Nextcloud** - Свой сервер
- **Syncthing** - P2P синхронизация
- **NAS** - Сетевое хранилище

</td>
</tr>
</table>

### Как настроить

1. Откройте **Настройки > Аккаунт**
2. В разделе **Cloud Storage** выберите **Self-Hosted**
3. Нажмите **Select Folder** и выберите папку синхронизации
   - Пример: `D:\Yandex.Disk\GameSaves`
4. Готово! Теперь включите **Cloud Sync** на любой игре

### Автоматическая синхронизация

Когда вы закрываете игру с включенным Cloud Sync:

1. Hydra автоматически создаёт резервную копию
2. Сохранения упаковываются в архив `.tar`
3. Архив сохраняется в `<папка>/artifacts/<магазин>/<id-игры>/`
4. Ваше облако (Яндекс, Google и т.д.) синхронизирует его

### Ручное управление

- **Скачать сохранения**: Страница игры > кнопка Cloud Save > Download
- **Загрузить сохранения**: Страница игры > кнопка Cloud Save > Upload
- **Просмотр бэкапов**: Все резервные копии с временными метками

### Визуальный индикатор

Игры с включенным Cloud Sync отображаются со светящимся фиолетовым значком облака на постере - легко увидеть, какие игры защищены!

---

## Сборка из исходного кода

**Требования:**
- Node.js 18+
- Yarn
- Visual Studio Build Tools (Windows)

```bash
yarn install
npx electron-vite build
npx electron-builder --win
```

Результаты сборки:
- `dist/hydralauncher-*-setup.exe` - Установщик
- `dist/hydralauncher-*-portable.exe` - Портативная версия

---

## Лицензия

MIT License - Такая же как у оригинального Hydra Launcher.
