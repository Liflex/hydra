import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";

const serviceDirectory = path.dirname(fileURLToPath(import.meta.url));

test("does not await the remote executable catalog while the process watcher module loads", async () => {
  const source = await fs.readFile(
    path.join(serviceDirectory, "process-watcher.ts"),
    "utf8"
  );

  assert.doesNotMatch(
    source,
    /export const gameExecutables = await getGameExecutables\(\);/
  );
});

test("does not await Steam discovery while achievement file helpers load", async () => {
  const source = await fs.readFile(
    path.join(serviceDirectory, "achievements", "find-achievement-files.ts"),
    "utf8"
  );

  assert.doesNotMatch(
    source,
    /const steamUserIds = await getSteamUsersIds\(\);/
  );
  assert.doesNotMatch(
    source,
    /const steamPath = await getSteamLocation\(\)\.catch\(\(\) => null\);/
  );
});
