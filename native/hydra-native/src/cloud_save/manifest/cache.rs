use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::{Arc, OnceLock};
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use anyhow::{Context, Result};
use tokio::fs;
use tokio::sync::Mutex;

use super::indexer::build_manifest_index;
use super::lookup::ManifestLookupIndex;
use super::types::ManifestIndex;
use crate::constants::MANIFEST_INDEX_VERSION;

const MANIFEST_CACHE_TTL_MS: i64 = 24 * 60 * 60 * 1000;
const MANIFEST_HTTP_TIMEOUT_SECS: u64 = 30;
const RAW_MANIFEST_FILE_NAME: &str = "cloud-save-manifest.yaml";
const INDEX_FILE_NAME: &str = "cloud-save-manifest-index.json";

type ManifestCache = Arc<Mutex<Option<Arc<ManifestLookupIndex>>>>;
type ManifestCaches = Mutex<HashMap<PathBuf, ManifestCache>>;

static CACHE_LOCKS: OnceLock<ManifestCaches> = OnceLock::new();
static HTTP_CLIENT: OnceLock<reqwest::Client> = OnceLock::new();

fn http_client() -> &'static reqwest::Client {
    HTTP_CLIENT.get_or_init(|| {
        crate::cloud_save::http::ensure_crypto_provider();

        reqwest::Client::builder()
            .timeout(Duration::from_secs(MANIFEST_HTTP_TIMEOUT_SECS))
            .build()
            .expect("Failed to build cloud save manifest HTTP client")
    })
}

fn now_ms() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis() as i64
}

fn is_index_expired(index: &ManifestIndex, current_time: i64) -> bool {
    index.fetched_at + MANIFEST_CACHE_TTL_MS <= current_time
}

async fn cache_for(key: PathBuf) -> ManifestCache {
    let caches = CACHE_LOCKS.get_or_init(|| Mutex::new(HashMap::new()));
    let mut caches = caches.lock().await;
    caches
        .entry(key)
        .or_insert_with(|| Arc::new(Mutex::new(None)))
        .clone()
}

fn raw_manifest_path(user_data_path: &Path) -> PathBuf {
    user_data_path.join(RAW_MANIFEST_FILE_NAME)
}

fn ludusavi_manifest_path(user_data_path: &Path, source_url: &str) -> PathBuf {
    let filename = source_url
        .strip_suffix(".yaml")
        .unwrap_or(source_url)
        .replace([':', '/'], "_");
    user_data_path
        .join("ludusavi")
        .join(format!("manifest-{filename}.yaml"))
}

fn index_path(user_data_path: &Path) -> PathBuf {
    user_data_path.join(INDEX_FILE_NAME)
}

async fn read_index(path: &Path) -> Option<ManifestIndex> {
    let content = fs::read_to_string(path).await.ok()?;
    let index: ManifestIndex = serde_json::from_str(&content).ok()?;
    (index.version == MANIFEST_INDEX_VERSION).then_some(index)
}

async fn raw_manifest_fetched_at(path: &Path) -> Option<i64> {
    let modified = fs::metadata(path).await.ok()?.modified().ok()?;
    Some(
        modified
            .duration_since(UNIX_EPOCH)
            .unwrap_or_default()
            .as_millis() as i64,
    )
}

async fn remove_cache_file(path: &Path) -> Result<()> {
    match fs::remove_file(path).await {
        Ok(()) => Ok(()),
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(()),
        Err(error) => Err(error)
            .with_context(|| format!("Failed to remove stale cache file {}", path.display())),
    }
}

async fn write_atomically(path: &Path, content: &[u8]) -> Result<()> {
    let parent = path
        .parent()
        .with_context(|| format!("Invalid manifest cache path: {}", path.display()))?;
    fs::create_dir_all(parent)
        .await
        .with_context(|| format!("Failed to create cache directory {}", parent.display()))?;
    let temp_path = path.with_extension(format!("{}.{}.tmp", std::process::id(), now_ms()));
    if let Err(error) = fs::write(&temp_path, content).await {
        return Err(error).with_context(|| {
            format!(
                "Failed to write temporary cache file {}",
                temp_path.display()
            )
        });
    }
    if let Err(error) = fs::rename(&temp_path, path).await {
        let _ = fs::remove_file(&temp_path).await;
        return Err(error).with_context(|| {
            format!(
                "Failed to replace cache file {} with {}",
                path.display(),
                temp_path.display()
            )
        });
    }
    Ok(())
}

async fn write_index(path: &Path, index: &ManifestIndex) -> Result<()> {
    let content = serde_json::to_vec_pretty(index)
        .with_context(|| format!("Failed to serialize manifest index for {}", path.display()))?;
    write_atomically(path, &content).await
}

async fn download_manifest(source_url: &str) -> Result<String> {
    let response = http_client()
        .get(source_url)
        .send()
        .await
        .with_context(|| format!("Failed to download cloud save manifest from {source_url}"))?
        .error_for_status()
        .with_context(|| format!("Cloud save manifest request failed for {source_url}"))?;

    response
        .text()
        .await
        .with_context(|| format!("Failed to read cloud save manifest body from {source_url}"))
}

async fn refresh_cached_manifest(
    raw_file: PathBuf,
    index_file: PathBuf,
    source_url: String,
) {
    let result = async {
        let raw_yaml = download_manifest(&source_url).await?;
        let fresh = build_manifest_index(&raw_yaml, &source_url, now_ms())?;
        write_atomically(&raw_file, raw_yaml.as_bytes()).await?;
        write_index(&index_file, &fresh).await
    }
    .await;

    // The locally cached manifest remains a safe source of save-path metadata
    // if a background refresh is unavailable. The next application session can
    // retry without blocking local Cloud Save status or sync.
    let _ = result;
}

async fn load_index(user_data_path: &Path, source_url: &str) -> Result<ManifestIndex> {
    let current_time = now_ms();
    let index_file = index_path(user_data_path);
    let raw_file = raw_manifest_path(user_data_path);
    let stored_index = read_index(&index_file).await;
    let has_matching_disk_index = stored_index
        .as_ref()
        .is_some_and(|index| index.source_url == source_url);
    let disk_index = stored_index
        .clone()
        .filter(|index| index.source_url == source_url);
    let fallback = disk_index.clone();

    if let Some(index) = &disk_index {
        if !is_index_expired(index, current_time) {
            return Ok(index.clone());
        }
    }

    let cached_manifest = match fs::read_to_string(&raw_file).await {
        Ok(raw_yaml) if has_matching_disk_index || stored_index.is_none() => {
            Some((raw_yaml, raw_file.clone()))
        }
        _ => fs::read_to_string(ludusavi_manifest_path(user_data_path, source_url))
            .await
            .ok()
            .map(|raw_yaml| (raw_yaml, ludusavi_manifest_path(user_data_path, source_url))),
    };

    if let Some((raw_yaml, cache_source)) = cached_manifest {
        let fetched_at = raw_manifest_fetched_at(&cache_source)
            .await
            .unwrap_or(current_time);
        if let Ok(rebuilt) = build_manifest_index(&raw_yaml, source_url, fetched_at) {
            if cache_source != raw_file {
                let _ = write_atomically(&raw_file, raw_yaml.as_bytes()).await;
            }
            let _ = write_index(&index_file, &rebuilt).await;
            if is_index_expired(&rebuilt, current_time) {
                tokio::spawn(refresh_cached_manifest(
                    raw_file.clone(),
                    index_file.clone(),
                    source_url.to_string(),
                ));
            }
            // A valid cache takes precedence over a network refresh. Save-path
            // metadata must not make a local Cloud Save operation wait online.
            return Ok(rebuilt);
        }
    }

    let fresh_result = async {
        let raw_yaml = download_manifest(source_url).await?;
        let fresh = build_manifest_index(&raw_yaml, source_url, now_ms())?;
        if !has_matching_disk_index {
            remove_cache_file(&raw_file).await?;
            remove_cache_file(&index_file).await?;
        }
        write_atomically(&raw_file, raw_yaml.as_bytes()).await?;
        write_index(&index_file, &fresh).await?;
        Ok::<ManifestIndex, anyhow::Error>(fresh)
    }
    .await;

    fresh_result.or_else(|error| fallback.ok_or(error))
}

pub async fn get_manifest_index(
    user_data_path: &Path,
    source_url: &str,
) -> Result<Arc<ManifestLookupIndex>> {
    let cache = cache_for(user_data_path.to_path_buf()).await;
    let mut cached = cache.lock().await;

    if let Some(index) = cached.as_ref() {
        if index.manifest.source_url == source_url && !is_index_expired(&index.manifest, now_ms()) {
            return Ok(Arc::clone(index));
        }
    }

    let fallback = cached
        .as_ref()
        .filter(|index| index.manifest.source_url == source_url)
        .map(Arc::clone);
    let index = load_index(user_data_path, source_url)
        .await
        .map(ManifestLookupIndex::new)
        .map(Arc::new)
        .or_else(|error| fallback.ok_or(error))?;
    *cached = Some(Arc::clone(&index));
    Ok(index)
}

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::tempdir;

    const TEST_MANIFEST: &str = r#"
"123":
  files:
    <home>/Saved Games/Test:
      tags: []
"#;

    #[tokio::test]
    async fn adopts_ludusavi_cache_without_an_index_before_attempting_network() {
        let cache_directory = tempdir().unwrap();
        let source_url = "http://127.0.0.1:9/manifest.yaml";
        let legacy_directory = cache_directory.path().join("ludusavi");
        fs::create_dir_all(&legacy_directory).await.unwrap();
        fs::write(
            legacy_directory.join("manifest-http___127.0.0.1_9_manifest.yaml"),
            TEST_MANIFEST,
        )
        .await
        .unwrap();

        assert!(build_manifest_index(TEST_MANIFEST, source_url, 0).is_ok());
        assert_eq!(
            ludusavi_manifest_path(cache_directory.path(), source_url),
            legacy_directory.join("manifest-http___127.0.0.1_9_manifest.yaml")
        );

        let index = load_index(cache_directory.path(), source_url).await.unwrap();

        assert!(index.games.contains_key("123"));
        assert!(fs::metadata(raw_manifest_path(cache_directory.path()))
            .await
            .is_ok());
    }
}
