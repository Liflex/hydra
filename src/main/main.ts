import { downloadsSublevel } from "./level/sublevels/downloads";
import { orderBy } from "lodash-es";
import { Downloader } from "@shared";
import { levelKeys, db } from "./level";
import { refreshGlobalTrackersUrlCache } from "@main/helpers";
import { type Download, type UserPreferences } from "../types";
import path from "node:path";
import fs from "node:fs";
import {
  SystemPath,
  TorBoxClient,
  RealDebridClient,
  PremiumizeClient,
  AllDebridClient,
  DownloadManager,
  HydraApi,
  uploadGamesBatch,
  startMainLoop,
  Ludusavi,
  Lock,
  DeckyPlugin,
  DownloadSourcesChecker,
  DownloadOrchestrator,
  SSEClient,
  Wine,
  WindowManager,
  logger,
  migrateCloudSaveAutomaticSyncDefaults,
  initializeGameExecutables,
} from "@main/services";
import { migrateDownloadSources } from "./helpers/migrate-download-sources";
import { getDirSize } from "./services/download/helpers";
import { GofileApi } from "./services/hosters";
import { clearLegacyAchievementPersistence } from "./level/clear-legacy-achievements";
import { shouldStartPythonRpcAtStartup } from "./startup-background-work";
import { initializeSteamAchievementLookup } from "./services/achievements/find-achievement-files";

const hasMissingSeedFiles = async (download: Download): Promise<boolean> => {
  if (!download.folderName) return false;

  const downloadTargetPath = path.join(
    download.downloadPath,
    download.folderName
  );

  if (!fs.existsSync(downloadTargetPath)) {
    return true;
  }

  const expectedSize = download.selectedFilesSize ?? download.fileSize ?? 0;

  if (expectedSize <= 0) {
    return false;
  }

  const currentSize = await getDirSize(downloadTargetPath);
  return currentSize < expectedSize;
};

/**
 * Remote account refreshes are not a prerequisite for opening the local app.
 * Keep them out of the critical startup path so an unavailable API cannot
 * hold the first window hostage.
 */
const initializeRemoteServices = async () => {
  void HydraApi.refreshUserData().catch((error) => {
    logger.warn("[Startup] Remote user refresh failed", error);
  });
  uploadGamesBatch();
  void migrateDownloadSources();

  const { syncDownloadSourcesFromApi } = await import("./services/user");
  void syncDownloadSourcesFromApi();

  void DownloadSourcesChecker.checkForChanges();

  if (HydraApi.isLoggedIn()) {
    SSEClient.connect();
  }
};

/**
 * Complete only the local prerequisites required before creating the first
 * window. Network work and download recovery deliberately happen later.
 */
export const prepareAppState = async (): Promise<UserPreferences | null> => {
  await Lock.acquireLock();
  await clearLegacyAchievementPersistence();
  await migrateCloudSaveAutomaticSyncDefaults();

  const userPreferences = await db.get<string, UserPreferences | null>(
    levelKeys.userPreferences,
    {
      valueEncoding: "json",
    }
  );

  Wine.syncUserPreferences(userPreferences);

  await import("./events");

  if (userPreferences?.realDebridApiToken) {
    RealDebridClient.authorize(userPreferences.realDebridApiToken);
  }

  if (userPreferences?.premiumizeApiToken) {
    PremiumizeClient.authorize(userPreferences.premiumizeApiToken);
  }

  if (userPreferences?.allDebridApiToken) {
    AllDebridClient.authorize(userPreferences.allDebridApiToken);
  }

  if (userPreferences?.torBoxApiToken) {
    TorBoxClient.authorize(userPreferences.torBoxApiToken);
  }

  Ludusavi.copyConfigFileToUserData();
  Ludusavi.copyBinaryToUserData();

  if (process.platform === "linux") {
    DeckyPlugin.checkAndUpdateIfOutdated();
  }

  // Hydrate the local Axios/auth state before resuming any authenticated
  // download. This does not perform a network request.
  await HydraApi.setupApi();

  return userPreferences;
};

/**
 * May touch the network, walk game folders, or launch an auxiliary download
 * process. It must be scheduled only after the first window is created.
 */
export const finishStartup = async (
  userPreferences: UserPreferences | null
) => {
  // Optional discovery may touch the network, registry, and filesystem. The
  // first window has already been presented when this runs.
  void initializeGameExecutables();
  void initializeSteamAchievementLookup();

  GofileApi.initialize();

  if (
    userPreferences?.appendGlobalTrackersUrl &&
    userPreferences?.globalTrackersUrl
  ) {
    refreshGlobalTrackersUrlCache().catch((err) =>
      logger.warn("Failed to refresh global tracker URL cache on startup", err)
    );
  }

  void initializeRemoteServices().catch((error) => {
    logger.error("[Startup] Remote service initialization failed", error);
  });

  const downloadToResume =
    await DownloadOrchestrator.bootstrapDownloadsOnStartup();
  const normalizedDownloads = await downloadsSublevel
    .values()
    .all()
    .then((games) => orderBy(games, "timestamp", "desc"));

  const downloadsToSeed: Download[] = [];

  for (const game of normalizedDownloads) {
    if (
      !game.shouldSeed ||
      game.downloader !== Downloader.Torrent ||
      game.progress !== 1 ||
      game.status !== "seeding" ||
      game.uri === null
    ) {
      continue;
    }

    if (!(await hasMissingSeedFiles(game))) {
      downloadsToSeed.push(game);
      continue;
    }

    const gameKey = levelKeys.game(game.shop, game.objectId);
    const expectedSize = game.selectedFilesSize ?? game.fileSize ?? 0;
    let progress = game.progress;

    if (game.folderName) {
      const downloadTargetPath = path.join(game.downloadPath, game.folderName);
      const currentSize = fs.existsSync(downloadTargetPath)
        ? await getDirSize(downloadTargetPath)
        : 0;
      progress =
        expectedSize > 0
          ? Math.min(currentSize / expectedSize, 1)
          : game.progress;
    }

    await downloadsSublevel.put(gameKey, {
      ...game,
      status: "paused",
      shouldSeed: false,
      queued: false,
      pinnedToHero: false,
      progress,
    });

    logger.warn(
      `[Startup] Seed files missing for ${gameKey}; seeding was disabled`
    );
  }

  // The bundled torrent process starts only when a torrent needs it. Keeping
  // it off for an idle or HTTP-only library avoids an unnecessary child
  // process, listener and launch delay.
  const isTorrent = downloadToResume?.downloader === Downloader.Torrent;
  const hasHttpDownloadToResume = Boolean(downloadToResume && !isTorrent);
  const resumeKind = downloadToResume
    ? isTorrent
      ? "torrent"
      : "http"
    : "idle";
  if (
    shouldStartPythonRpcAtStartup({
      resumeKind,
      seedingDownloadCount: downloadsToSeed.length,
    })
  ) {
    await DownloadManager.startRPC(
      isTorrent ? downloadToResume : undefined,
      downloadsToSeed
    );
  }

  if (hasHttpDownloadToResume && downloadToResume) {
    await DownloadManager.startDownload(downloadToResume).catch((err) => {
      // If resume fails, just log it - user can manually retry
      logger.error("Failed to auto-resume download:", err);
    });
  }

  WindowManager.sendDownloadsUpdated();

  startMainLoop();

  SystemPath.checkIfPathsAreAvailable();
};

/**
 * Compatibility entry point for callers that deliberately need the whole
 * startup sequence to finish before continuing.
 */
export const loadState = async () => {
  const userPreferences = await prepareAppState();
  await finishStartup(userPreferences);
};
