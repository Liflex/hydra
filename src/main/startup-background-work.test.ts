import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  shouldPollPythonRpc,
  shouldStartPythonRpcAtStartup,
} from "./startup-background-work.js";

describe("startup background work", () => {
  it("does not start the Python torrent service for an idle library or an HTTP resume", () => {
    assert.equal(
      shouldStartPythonRpcAtStartup({
        resumeKind: "idle",
        seedingDownloadCount: 0,
      }),
      false
    );
    assert.equal(
      shouldStartPythonRpcAtStartup({
        resumeKind: "http",
        seedingDownloadCount: 0,
      }),
      false
    );
  });

  it("starts the Python torrent service only for a torrent resume or active seeding", () => {
    assert.equal(
      shouldStartPythonRpcAtStartup({
        resumeKind: "torrent",
        seedingDownloadCount: 0,
      }),
      true
    );
    assert.equal(
      shouldStartPythonRpcAtStartup({
        resumeKind: "idle",
        seedingDownloadCount: 1,
      }),
      true
    );
  });

  it("does not poll or spawn the Python service when no torrent task owns it", () => {
    assert.equal(
      shouldPollPythonRpc({
        hasActiveDownload: false,
        isUsingJsDownloader: false,
        isRpcRunning: false,
      }),
      false
    );
    assert.equal(
      shouldPollPythonRpc({
        hasActiveDownload: true,
        isUsingJsDownloader: true,
        isRpcRunning: false,
      }),
      false
    );
    assert.equal(
      shouldPollPythonRpc({
        hasActiveDownload: true,
        isUsingJsDownloader: false,
        isRpcRunning: true,
      }),
      true
    );
  });
});
