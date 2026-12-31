use std::path::{Path, PathBuf};

use rootcause::{Report, report};

/// A file an extracted bundle contains, relative to the bundle root.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct BundleFile {
    /// Path relative to the bundle root.
    pub path: PathBuf,
    /// Size in bytes when the bundle was extracted.
    pub size: u64,
}

/// The record written beside a bundle directory once its archive is fully
/// extracted and validated.
///
/// It names the bundle build and lists every file the extraction produced, so
/// startup can tell a bundle that lost files since (to storage cleanup, for
/// example) from an intact one. The format is `signed <key id>`, the build,
/// `files <count>`, then one `<size> <path>` line per file. Older records are
/// deliberately rejected because they do not prove native-anchored publisher
/// verification happened before extraction.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) struct CompletionRecord {
    pub(crate) signature_key_id: String,
    pub(crate) bundle_build: u64,
    pub(crate) files: Vec<BundleFile>,
}

const SIGNED_PREFIX: &str = "signed ";
const FILES_PREFIX: &str = "files ";

impl CompletionRecord {
    /// Build a record listing `files`, which must be representable one per line.
    pub(crate) fn new(
        signature_key_id: String,
        bundle_build: u64,
        files: Vec<BundleFile>,
    ) -> Result<Self, Report> {
        if signature_key_id.is_empty() || signature_key_id.contains(['\n', '\r']) {
            return Err(report!("bundle signature key id cannot be recorded"));
        }
        for file in &files {
            let Some(path) = file.path.to_str() else {
                return Err(report!("bundle file {:?} is not valid UTF-8", file.path));
            };
            if path.is_empty() || path.contains(['\n', '\r']) {
                return Err(report!("bundle file {path:?} cannot be recorded"));
            }
        }
        Ok(Self {
            signature_key_id,
            bundle_build,
            files,
        })
    }

    /// Render the record in its on-disk format.
    pub(crate) fn render(&self) -> String {
        let mut out = format!(
            "{SIGNED_PREFIX}{}\n{}\n{FILES_PREFIX}{}\n",
            self.signature_key_id,
            self.bundle_build,
            self.files.len()
        );
        for file in &self.files {
            out.push_str(&format!("{} {}\n", file.size, file.path.display()));
        }
        out
    }

    /// Parse a record, returning `None` when it is malformed or truncated.
    pub(crate) fn parse(contents: &str) -> Option<Self> {
        let listed = contents.strip_suffix('\n')?;
        let mut lines = listed.split('\n');
        let signature_key_id = lines.next()?.strip_prefix(SIGNED_PREFIX)?.to_string();
        if signature_key_id.is_empty() {
            return None;
        }
        let bundle_build = lines.next()?.parse().ok()?;

        // The count guards against a record cut short while it was written:
        // a shorter list would leave the missing files unchecked.
        let count: usize = lines.next()?.strip_prefix(FILES_PREFIX)?.parse().ok()?;
        let mut files = Vec::new();
        for line in lines {
            let (size, path) = line.split_once(' ')?;
            if path.is_empty() {
                return None;
            }
            files.push(BundleFile {
                path: Path::new(path).to_path_buf(),
                size: size.parse().ok()?,
            });
        }
        if files.len() != count {
            return None;
        }

        Some(Self {
            signature_key_id,
            bundle_build,
            files,
        })
    }
}

#[cfg(test)]
mod test;
