use std::time::{SystemTime, UNIX_EPOCH};

use digest::Digest;
use sha2::Sha256;

use super::FileSystem;
use crate::domain::{
    completion::BundleFile,
    models::{BundleRoot, UnzipError},
    ports::FsRepo,
};

const SIGNED_BYTES: &[u8] =
    include_bytes!("../../../../src-tauri/src/desktop_update/desktop/test/fixtures/update.txt");
const SIGNATURE: &str =
    include_str!("../../../../src-tauri/src/desktop_update/desktop/test/fixtures/update.txt.sig");
const PUBLIC_KEY: &str =
    include_str!("../../../../src-tauri/src/desktop_update/desktop/test/fixtures/updater.pub");

fn checksum(bytes: &[u8]) -> String {
    format!("{:x}", Sha256::digest(bytes))
}

#[tokio::test]
async fn embedded_selection_persists_when_the_cache_directory_does_not_exist() {
    let unique = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap()
        .as_nanos();
    let test_dir = std::env::temp_dir().join(format!(
        "macro-embedded-bundle-root-{}-{unique}",
        std::process::id()
    ));
    let cache_dir = test_dir.join("cache");
    assert!(!cache_dir.exists());

    let result = BundleRoot::Embedded.persist(&cache_dir, &FileSystem).await;
    let (restored, _) = BundleRoot::load(&cache_dir, &FileSystem).await;
    if test_dir.exists() {
        std::fs::remove_dir_all(&test_dir).unwrap();
    }

    result.expect("persisting an embedded selection must create the missing cache directory");
    assert!(matches!(restored, BundleRoot::Embedded));
}

#[tokio::test]
async fn bundle_files_are_listed_recursively_and_their_sizes_read() {
    let unique = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap()
        .as_nanos();
    let dir = std::env::temp_dir().join(format!(
        "macro-bundle-files-{}-{unique}",
        std::process::id()
    ));
    std::fs::create_dir_all(dir.join("assets/fonts")).unwrap();
    std::fs::write(dir.join("index.html"), "<html></html>").unwrap();
    std::fs::write(dir.join("assets/fonts/inter.woff2"), "font").unwrap();

    let listed = FileSystem.list_files(&dir).await;
    let sizes = FileSystem
        .file_sizes(
            &dir,
            vec![
                "assets/fonts/inter.woff2".into(),
                "assets/missing.js".into(),
            ],
        )
        .await;
    std::fs::remove_dir_all(&dir).unwrap();

    let mut listed = listed.unwrap();
    listed.sort_by(|a, b| a.path.cmp(&b.path));
    assert_eq!(
        listed,
        vec![
            BundleFile {
                path: "assets/fonts/inter.woff2".into(),
                size: 4,
            },
            BundleFile {
                path: "index.html".into(),
                size: 13,
            },
        ]
    );
    assert_eq!(sizes, vec![Ok(4), Err(std::io::ErrorKind::NotFound)]);
}

#[tokio::test]
async fn archive_signature_rejects_origin_bytes_with_a_matching_checksum() {
    let unique = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap()
        .as_nanos();
    let path = std::env::temp_dir().join(format!(
        "rox-bundle-signature-{}-{unique}",
        std::process::id()
    ));
    std::fs::write(&path, SIGNED_BYTES).unwrap();

    FileSystem
        .verify_archive(&path, &checksum(SIGNED_BYTES), SIGNATURE.trim(), PUBLIC_KEY.trim())
        .await
        .unwrap();

    let altered = b"origin-controlled replacement";
    std::fs::write(&path, altered).unwrap();
    let result = FileSystem
        .verify_archive(&path, &checksum(altered), SIGNATURE.trim(), PUBLIC_KEY.trim())
        .await;
    std::fs::remove_file(path).unwrap();

    assert!(matches!(result, Err(UnzipError::SignatureInvalid)));
}
