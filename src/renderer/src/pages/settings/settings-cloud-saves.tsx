import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";

import { Button } from "@renderer/components";
import { useToast, useUserDetails } from "@renderer/hooks";
import type { CloudSaveStorageConfig } from "@types";

import "./settings-cloud-saves.scss";

export function SettingsCloudSaves() {
  const { t } = useTranslation("settings");
  const { hasActiveSubscription } = useUserDetails();
  const { showErrorToast } = useToast();
  const [storageConfig, setStorageConfig] =
    useState<CloudSaveStorageConfig | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isChanging, setIsChanging] = useState(false);

  const refreshStorageConfig = useCallback(async () => {
    setIsLoading(true);
    try {
      setStorageConfig(await window.electron.getCloudSaveStorageConfig());
    } catch {
      setStorageConfig(null);
      showErrorToast(
        t("cloud_save_storage_error"),
        t("cloud_save_storage_error_description")
      );
    } finally {
      setIsLoading(false);
    }
  }, [showErrorToast, t]);

  useEffect(() => {
    void refreshStorageConfig();
  }, [refreshStorageConfig]);

  const selectLocalFolder = useCallback(async () => {
    setIsChanging(true);
    try {
      const config = await window.electron.selectLocalCloudSaveFolder();
      if (config) setStorageConfig(config);
    } catch {
      showErrorToast(
        t("cloud_save_storage_error"),
        t("cloud_save_storage_error_description")
      );
      await refreshStorageConfig();
    } finally {
      setIsChanging(false);
    }
  }, [refreshStorageConfig, showErrorToast, t]);

  const useHydraCloud = useCallback(async () => {
    setIsChanging(true);
    try {
      setStorageConfig(await window.electron.useHydraCloudSaveStorage());
    } catch {
      showErrorToast(
        t("cloud_save_storage_error"),
        t("cloud_save_storage_error_description")
      );
      await refreshStorageConfig();
    } finally {
      setIsChanging(false);
    }
  }, [refreshStorageConfig, showErrorToast, t]);

  const isLocalFolder = storageConfig?.kind === "local-folder";

  return (
    <div className="settings-context-panel settings-cloud-saves">
      <section className="settings-context-panel__group">
        <div className="settings-cloud-saves__intro">
          <h3>{t("cloud_save_storage_title")}</h3>
          <p>{t("cloud_save_storage_description")}</p>
        </div>

        <article
          className={`settings-cloud-saves__option ${isLocalFolder ? "settings-cloud-saves__option--selected" : ""}`}
        >
          <div>
            <h4>{t("cloud_save_storage_local_folder")}</h4>
            <p>
              {isLocalFolder && storageConfig?.localRoot
                ? t("cloud_save_storage_local_folder_selected", {
                    path: storageConfig.localRoot,
                  })
                : t("cloud_save_storage_local_folder_description")}
            </p>
          </div>
          <Button
            theme={isLocalFolder ? "outline" : "primary"}
            disabled={isLoading || isChanging}
            onClick={() => void selectLocalFolder()}
          >
            {isLocalFolder
              ? t("cloud_save_storage_change_folder")
              : t("cloud_save_storage_choose_folder")}
          </Button>
        </article>

        <article
          className={`settings-cloud-saves__option ${storageConfig?.kind === "hydra-cloud" ? "settings-cloud-saves__option--selected" : ""}`}
        >
          <div>
            <h4>{t("cloud_save_storage_hydra_cloud")}</h4>
            <p>
              {hasActiveSubscription
                ? t("cloud_save_storage_hydra_cloud_description")
                : t("cloud_save_storage_hydra_cloud_unavailable")}
            </p>
          </div>
          {hasActiveSubscription && isLocalFolder && (
            <Button
              theme="outline"
              disabled={isLoading || isChanging}
              onClick={() => void useHydraCloud()}
            >
              {t("cloud_save_storage_use_hydra")}
            </Button>
          )}
        </article>
      </section>
    </div>
  );
}
