import { GearIcon } from "@primer/octicons-react";
import { useTranslation } from "react-i18next";

import type { CloudSaveSyncProgressPayload } from "@types";

import { CloudSaveStatusIcon } from "./cloud-save-status-icon";
import {
  getCloudSavePresentation,
  getCloudSaveStorageCopy,
  getCloudSaveStoragePresentationKey,
} from "./cloud-save-presentation";
import { useCloudSaveV2 } from "./cloud-save-v2-context";
import "./cloud-save-v2.scss";

const getProgressPercentage = (
  progress: CloudSaveSyncProgressPayload | null
) => {
  if (!progress) return 0;
  if (progress.stage === "completed") return 100;
  if (progress.totalFiles <= 0) return 0;

  const percentage = (progress.processedFiles / progress.totalFiles) * 100;
  return Math.min(100, Math.max(0, percentage));
};

export function CloudSaveWidget() {
  const { t } = useTranslation("game_details");
  const {
    overview,
    isRefreshing,
    isSyncing,
    hasError,
    progress,
    hasExecutablePath,
    canUseCloudSaves,
    openManager,
    openStorageSettings,
    storageConfig,
  } = useCloudSaveV2();

  const isChecking = hasExecutablePath && isRefreshing && !overview;
  const presentation = getCloudSavePresentation({
    canUseCloudSaves,
    hasExecutablePath,
    isChecking,
    isSyncing,
    hasError,
    hasUnconfiguredCustomPaths:
      (overview?.unconfiguredCustomPathCount ?? 0) > 0,
    state: overview?.state ?? null,
    progressStage: isSyncing ? (progress?.stage ?? null) : null,
  });
  const progressPercentage = getProgressPercentage(progress);
  const showSyncProgress =
    presentation.labelKey === "cloud_save_v2_syncing" && isSyncing;

  const storageLabelKey = getCloudSaveStoragePresentationKey(
    storageConfig?.kind ?? null
  );
  const storageCopy = getCloudSaveStorageCopy(
    storageConfig?.kind ?? "hydra-cloud"
  );

  return (
    <div className="cloud-save-v2__widget">
      <button
        type="button"
        className={`game-details__cloud-sync-button cloud-save-v2__trigger cloud-save-v2__trigger--${presentation.tone}`}
        onClick={openManager}
        title={t(storageCopy.widgetLabelKey)}
      >
        <CloudSaveStatusIcon
          icon={presentation.icon}
          isLocalStorage={storageCopy.isLocal}
        />
        <span className="cloud-save-v2__trigger-copy">
          <span>
            {storageCopy.isLocal && presentation.labelKey === "cloud_save"
              ? t(storageCopy.widgetLabelKey)
              : t(presentation.labelKey)}
          </span>
          <small>{t(storageLabelKey)}</small>
        </span>
        {showSyncProgress && (
          <span
            aria-hidden="true"
            className="cloud-save-v2__sync-progress-bar"
            style={{ width: `${progressPercentage}%` }}
          />
        )}
      </button>
      <button
        type="button"
        className="game-details__cloud-sync-button cloud-save-v2__settings"
        onClick={openStorageSettings}
        title={t("cloud_save_storage_settings")}
        aria-label={t("cloud_save_storage_settings")}
      >
        <GearIcon size={16} />
      </button>
    </div>
  );
}
