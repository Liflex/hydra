import { useTranslation } from "react-i18next";

import { Button } from "@renderer/components";

import {
  CloudSavePanel,
  getCloudSaveStorageCopy,
  useCloudSaveV2,
} from "../../cloud-save-v2";

interface HydraCloudV2SettingsSectionProps {
  onSelectExecutable: () => void;
}

export function HydraCloudV2SettingsSection({
  onSelectExecutable,
}: Readonly<HydraCloudV2SettingsSectionProps>) {
  const { t } = useTranslation("game_details");
  const {
    overview,
    isAutomaticSyncEnabled,
    isRefreshing,
    isSyncing,
    isGameRunning,
    hasError,
    errorMessageKey,
    progress,
    hasExecutablePath,
    storageConfig,
    openStorageSettings,
    openFileBrowser,
    runCloudSaveOperation,
    setAutomaticSyncEnabled,
    requestConflictResolution,
  } = useCloudSaveV2();
  const storageCopy = getCloudSaveStorageCopy(
    storageConfig?.kind ?? "hydra-cloud"
  );

  return (
    <div className="game-options-modal__cloud-panel game-options-modal__cloud-panel--v2">
      <div className="game-options-modal__panel-header">
        <h2>{t(storageCopy.modalTitleKey)}</h2>
        <p>{t(storageCopy.modalDescriptionKey)}</p>
      </div>

      <div className="game-options-modal__panel-header">
        <h3>{t("cloud_save_v2_storage_title")}</h3>
        <p>
          {!storageConfig
            ? t("cloud_save_storage_loading")
            : storageConfig.kind === "local-folder"
              ? t("cloud_save_v2_storage_local_description", {
                  path: storageConfig.localRoot,
                })
              : t("cloud_save_v2_storage_hydra_description")}
        </p>
        <div className="game-options-modal__panel-actions">
          <Button
            theme="outline"
            disabled={isSyncing}
            onClick={openStorageSettings}
          >
            {t("cloud_save_storage_settings")}
          </Button>
        </div>
      </div>

      <CloudSavePanel
        showLaunchConflictWarning={false}
        overview={overview}
        isLoading={isRefreshing}
        isSyncing={isSyncing}
        isGameRunning={isGameRunning}
        hasExecutablePath={hasExecutablePath}
        storageKind={storageConfig?.kind ?? "hydra-cloud"}
        storageRoot={storageConfig?.localRoot ?? undefined}
        isAutomaticSyncEnabled={isAutomaticSyncEnabled}
        hasError={hasError}
        errorMessageKey={errorMessageKey}
        progress={progress}
        onSync={() => void runCloudSaveOperation()}
        onOpenFileBrowser={openFileBrowser}
        onSelectExecutable={onSelectExecutable}
        onOpenStorageSettings={openStorageSettings}
        onAutomaticSyncChange={setAutomaticSyncEnabled}
        onResolveConflict={requestConflictResolution}
      />
    </div>
  );
}
