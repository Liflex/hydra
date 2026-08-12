export type StartupResumeKind = "idle" | "http" | "torrent";

interface StartupPythonRpcInput {
  resumeKind: StartupResumeKind;
  seedingDownloadCount: number;
}

/**
 * The torrent RPC is an opt-in background service. HTTP-only resumes are
 * handled by the in-process downloader and must not start it on app launch.
 */
export const shouldStartPythonRpcAtStartup = ({
  resumeKind,
  seedingDownloadCount,
}: StartupPythonRpcInput) =>
  resumeKind === "torrent" || seedingDownloadCount > 0;

interface PythonRpcPollInput {
  hasActiveDownload: boolean;
  isUsingJsDownloader: boolean;
  isRpcRunning: boolean;
}

export const shouldPollPythonRpc = ({
  hasActiveDownload,
  isUsingJsDownloader,
  isRpcRunning,
}: PythonRpcPollInput) =>
  hasActiveDownload && !isUsingJsDownloader && isRpcRunning;
