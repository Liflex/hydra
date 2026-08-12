import { useTranslation } from "react-i18next";

import { Button } from "@renderer/components";

import { CloudSavePanel, useCloudSaveV2 } from "../../cloud-save-v2";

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
    canUseHydraCloud,
    storageConfig,
    selectLocalCloudSaveFolder,
    switchToHydraCloudSaveStorage,
    openFileBrowser,
    runCloudSaveOperation,
    setAutomaticSyncEnabled,
    requestConflictResolution,
  } = useCloudSaveV2();

  return (
    <div className="game-options-modal__cloud-panel game-options-modal__cloud-panel--v2">
      <div className="game-options-modal__panel-header">
        <h2>{t("cloud_save_v2_modal_title")}</h2>
        <p>{t("cloud_save_v2_modal_description")}</p>
      </div>

      <div className="game-options-modal__panel-header">
        <h3>{t("cloud_save_v2_storage_title")}</h3>
        <p>
          {storageConfig?.kind === "local-folder"
            ? t("cloud_save_v2_storage_local_description", {
                path: storageConfig.localRoot,
              })
            : t("cloud_save_v2_storage_hydra_description")}
        </p>
        <div className="game-options-modal__panel-actions">
          <Button
            theme="outline"
            disabled={isSyncing}
            onClick={() => void selectLocalCloudSaveFolder()}
          >
            {t("cloud_save_v2_storage_choose_local")}
          </Button>
          {storageConfig?.kind === "local-folder" && canUseHydraCloud && (
            <Button
              theme="outline"
              disabled={isSyncing}
              onClick={() => void switchToHydraCloudSaveStorage()}
            >
              {t("cloud_save_v2_storage_use_hydra")}
            </Button>
          )}
        </div>
      </div>

      <CloudSavePanel
        showLaunchConflictWarning={false}
        overview={overview}
        isLoading={isRefreshing}
        isSyncing={isSyncing}
        isGameRunning={isGameRunning}
        hasExecutablePath={hasExecutablePath}
        isAutomaticSyncEnabled={isAutomaticSyncEnabled}
        hasError={hasError}
        errorMessageKey={errorMessageKey}
        progress={progress}
        onSync={() => void runCloudSaveOperation()}
        onOpenFileBrowser={openFileBrowser}
        onSelectExecutable={onSelectExecutable}
        onAutomaticSyncChange={setAutomaticSyncEnabled}
        onResolveConflict={requestConflictResolution}
      />
    </div>
  );
}
