use sha2::{Digest, Sha256};

use std::io::{Cursor, Read};

use anyhow::Context as _;
use lambda_runtime::tracing;
use zip::{CompressionMethod, ZipArchive};

use crate::models::DocumentBomPart;

/// Largest upload read into memory. With [`MAX_DOCX_EXPANDED_BYTES`] it has to
/// fit the handler's 256 MB of memory.
pub(super) const MAX_COMPRESSED_DOCX_BYTES: u64 = 64 * 1024 * 1024;
const MAX_DOCX_ENTRIES: usize = 2_048;
const MAX_DOCX_ENTRY_BYTES: u64 = 64 * 1024 * 1024;
const MAX_DOCX_EXPANDED_BYTES: u64 = 128 * 1024 * 1024;
const MAX_DOCX_EXPANSION_RATIO: u64 = 200;
/// Smaller entries may expand by any ratio: a blank embedded bitmap shrinks a
/// thousandfold and is harmless, the total still bounds it.
const DOCX_EXPANSION_RATIO_FLOOR_BYTES: u64 = 16 * 1024 * 1024;

const END_OF_CENTRAL_DIRECTORY: &[u8] = b"PK\x05\x06";
const END_RECORD_FIXED_BYTES: usize = 22;
const END_RECORD_SEARCH_BYTES: usize = END_RECORD_FIXED_BYTES + u16::MAX as usize;
const TOTAL_ENTRIES_OFFSET: usize = 10;
const ZIP64_ENTRY_COUNT: u16 = u16::MAX;
const ZIP64_LOCATOR: &[u8] = b"PK\x06\x07";
const ZIP64_LOCATOR_BYTES: usize = 20;
const ZIP64_LOCATOR_RECORD_OFFSET: usize = 8;
const ZIP64_END_RECORD: &[u8] = b"PK\x06\x06";
const ZIP64_TOTAL_ENTRIES_OFFSET: usize = 32;

#[derive(Clone, Copy)]
struct ArchiveLimits {
    max_compressed_bytes: u64,
    max_entries: usize,
    max_entry_bytes: u64,
    max_expanded_bytes: u64,
    max_expansion_ratio: u64,
    expansion_ratio_floor_bytes: u64,
}

impl ArchiveLimits {
    fn exceeds_ratio(&self, expanded: u64, compressed: u64) -> bool {
        expanded > self.expansion_ratio_floor_bytes
            && expanded > compressed.saturating_mul(self.max_expansion_ratio)
    }
}

const DOCX_LIMITS: ArchiveLimits = ArchiveLimits {
    max_compressed_bytes: MAX_COMPRESSED_DOCX_BYTES,
    max_entries: MAX_DOCX_ENTRIES,
    max_entry_bytes: MAX_DOCX_ENTRY_BYTES,
    max_expanded_bytes: MAX_DOCX_EXPANDED_BYTES,
    max_expansion_ratio: MAX_DOCX_EXPANSION_RATIO,
    expansion_ratio_floor_bytes: DOCX_EXPANSION_RATIO_FLOOR_BYTES,
};

#[tracing::instrument(skip(document_content))]
/// Create a list of document bom parts from a document key parts and a bucket.
pub fn unzip(document_content: &[u8]) -> Result<Vec<DocumentBomPart>, anyhow::Error> {
    unzip_with_limits(document_content, DOCX_LIMITS)
}

fn unzip_with_limits(
    document_content: &[u8],
    limits: ArchiveLimits,
) -> Result<Vec<DocumentBomPart>, anyhow::Error> {
    if u64::try_from(document_content.len())? > limits.max_compressed_bytes {
        anyhow::bail!("DOCX exceeds the compressed byte limit");
    }
    if declared_entry_count(document_content).is_some_and(|count| {
        usize::try_from(count).map_or(true, |count| count > limits.max_entries)
    }) {
        anyhow::bail!("DOCX exceeds the entry count limit");
    }

    let reader = Cursor::new(document_content);
    let mut zip = ZipArchive::new(reader)?;
    if zip.len() > limits.max_entries {
        anyhow::bail!("DOCX exceeds the entry count limit");
    }

    let mut declared_expanded_bytes = 0u64;
    for index in 0..zip.len() {
        let file = zip.by_index(index)?;
        if !file.is_file() {
            continue;
        }
        if !matches!(
            file.compression(),
            CompressionMethod::Stored | CompressionMethod::Deflated
        ) {
            anyhow::bail!("DOCX entry uses an unsupported compression method");
        }
        if file.size() > limits.max_entry_bytes
            || limits.exceeds_ratio(file.size(), file.compressed_size())
        {
            anyhow::bail!("DOCX entry exceeds its resource limit");
        }
        declared_expanded_bytes = declared_expanded_bytes
            .checked_add(file.size())
            .context("DOCX expanded size overflow")?;
        if declared_expanded_bytes > limits.max_expanded_bytes {
            anyhow::bail!("DOCX exceeds the expanded byte limit");
        }
    }

    let mut document_bom_parts: Vec<DocumentBomPart> = Vec::new();
    let mut expanded_bytes = 0u64;

    for index in 0..zip.len() {
        let file = zip.by_index(index)?;
        if !file.is_file() {
            continue;
        }
        let path = file.name()?.into_owned();
        let compressed_size = file.compressed_size();
        let remaining_bytes = limits.max_expanded_bytes.saturating_sub(expanded_bytes);
        let read_limit = limits
            .max_entry_bytes
            .min(remaining_bytes)
            .saturating_add(1);
        let capacity = usize::try_from(file.size().min(read_limit.saturating_sub(1)))
            .context("DOCX entry size exceeds usize")?;
        let mut file_contents = Vec::with_capacity(capacity);
        file.take(read_limit).read_to_end(&mut file_contents)?;

        let entry_bytes = u64::try_from(file_contents.len()).context("DOCX entry size")?;
        if entry_bytes > limits.max_entry_bytes
            || entry_bytes > remaining_bytes
            || limits.exceeds_ratio(entry_bytes, compressed_size)
        {
            anyhow::bail!("DOCX entry exceeds its resource limit");
        }
        expanded_bytes += entry_bytes;

        let mut hasher = Sha256::new();
        hasher.update(&file_contents);
        let result = hasher.finalize();
        let sha_hash = format!("{:x}", result);

        document_bom_parts.push(DocumentBomPart {
            sha: sha_hash,
            path,
            content: file_contents,
        });
    }

    Ok(document_bom_parts)
}

fn declared_entry_count(bytes: &[u8]) -> Option<u64> {
    let tail_start = bytes.len().saturating_sub(END_RECORD_SEARCH_BYTES);
    let tail = bytes.get(tail_start..)?;
    let record_start = tail
        .windows(END_OF_CENTRAL_DIRECTORY.len())
        .rposition(|window| window == END_OF_CENTRAL_DIRECTORY)?;

    let count_start = record_start.checked_add(TOTAL_ENTRIES_OFFSET)?;
    let count = u16::from_le_bytes(read_array(tail, count_start)?);
    if count != ZIP64_ENTRY_COUNT {
        return Some(u64::from(count));
    }
    let end_record = tail_start.checked_add(record_start)?;
    Some(zip64_entry_count(bytes, end_record).unwrap_or(u64::from(count)))
}

fn zip64_entry_count(bytes: &[u8], end_record: usize) -> Option<u64> {
    let locator = end_record.checked_sub(ZIP64_LOCATOR_BYTES)?;
    if bytes.get(locator..locator.checked_add(4)?)? != ZIP64_LOCATOR {
        return None;
    }
    let record = usize::try_from(u64::from_le_bytes(read_array(
        bytes,
        locator.checked_add(ZIP64_LOCATOR_RECORD_OFFSET)?,
    )?))
    .ok()?;
    if bytes.get(record..record.checked_add(4)?)? != ZIP64_END_RECORD {
        return None;
    }
    Some(u64::from_le_bytes(read_array(
        bytes,
        record.checked_add(ZIP64_TOTAL_ENTRIES_OFFSET)?,
    )?))
}

fn read_array<const N: usize>(bytes: &[u8], start: usize) -> Option<[u8; N]> {
    bytes.get(start..start.checked_add(N)?)?.try_into().ok()
}

#[cfg(test)]
mod tests {
    use std::io::{Cursor, Write};

    use crate::service::document::*;

    use super::{ArchiveLimits, unzip_with_limits};

    fn archive(entries: &[(&str, &[u8])], compressed: bool) -> Vec<u8> {
        let mut zip = zip::ZipWriter::new(Cursor::new(Vec::new()));
        let method = if compressed {
            zip::CompressionMethod::Deflated
        } else {
            zip::CompressionMethod::Stored
        };
        for (path, content) in entries {
            zip.start_file::<_, ()>(
                *path,
                zip::write::FileOptions::default().compression_method(method),
            )
            .unwrap();
            zip.write_all(content).unwrap();
        }
        zip.finish().unwrap().into_inner()
    }

    fn limits() -> ArchiveLimits {
        ArchiveLimits {
            max_compressed_bytes: 1_024,
            max_entries: 2,
            max_entry_bytes: 16,
            max_expanded_bytes: 24,
            max_expansion_ratio: 4,
            expansion_ratio_floor_bytes: 0,
        }
    }

    #[test]
    fn test_unzipping_docx_file() {
        // Load file into Vec<u8>
        let filename = "fixtures/documents/simple_test.docx";
        let bytes = match load_file_into_vec(filename) {
            Ok(bytes) => bytes,
            Err(e) => panic!("unable to load file into vec {:?}", e),
        };

        let result = unzip(&bytes).unwrap();
        assert_eq!(result.len(), 9);
        let result_sha_paths: Vec<(&str, &str)> = result
            .iter()
            .map(|x| (x.sha.as_str(), x.path.as_str()))
            .collect();

        let expected_results: Vec<(&str, &str)> = vec![
            (
                "3f9af055bad60df35048352a876cf9087fe31caff17bd54e91d9e199187663a6",
                "word/numbering.xml",
            ),
            (
                "3e3c890f63189f99fa50f9ea41b1091bc6c1bf68a8b3192550750fd783e92a67",
                "word/settings.xml",
            ),
            (
                "2b0faa4babb89ade4e36a9c4e7b11d079e3338c420d3ee529f8bca4c0b759e09",
                "word/fontTable.xml",
            ),
            (
                "c76e511b60a9d6f24a805dd09e9766e1ccf89154c5cafe53daaca0b05c0354d6",
                "word/styles.xml",
            ),
            (
                "698dc19f251cc603b671fab8f0ed65084d7c3d6268629809ef3bb2b8d5cddaee",
                "word/document.xml",
            ),
            (
                "2f88ba313d7d77c73d3737c12338686a29f13f029e69a783e026da83a7dd891c",
                "word/_rels/document.xml.rels",
            ),
            (
                "1cc87395d4a229f21c23af406724de12dd9454071925f983e4b648a7b2be8cc5",
                "_rels/.rels",
            ),
            (
                "b2295d3198893d2c03f5e584c749a15751b798aefdcd9bee2889f13903d68cb2",
                "word/theme/theme1.xml",
            ),
            (
                "9d7f255ed84faae5156ffbc07a2ecad62329996649f4f9c4320095f131d5a2bd",
                "[Content_Types].xml",
            ),
        ];
        assert_eq!(result_sha_paths, expected_results);
    }

    #[test]
    fn accepts_an_archive_within_every_limit() {
        let bytes = archive(&[("first.xml", b"1234"), ("second.xml", b"5678")], false);

        let parts = unzip_with_limits(&bytes, limits()).unwrap();

        assert_eq!(parts.len(), 2);
        assert_eq!(parts[0].content, b"1234");
        assert_eq!(parts[1].content, b"5678");
    }

    #[test]
    fn rejects_an_archive_with_too_many_entries() {
        let bytes = archive(
            &[("first.xml", b""), ("second.xml", b""), ("third.xml", b"")],
            false,
        );

        assert!(unzip_with_limits(&bytes, limits()).is_err());
    }

    #[test]
    fn rejects_an_archive_over_the_total_expanded_limit() {
        let bytes = archive(
            &[
                ("first.xml", b"1234567890123"),
                ("second.xml", b"abcdefghijklm"),
            ],
            false,
        );

        assert!(unzip_with_limits(&bytes, limits()).is_err());
    }

    #[test]
    fn rejects_an_entry_over_the_per_entry_limit() {
        let bytes = archive(&[("word/document.xml", b"12345678901234567")], false);

        assert!(unzip_with_limits(&bytes, limits()).is_err());
    }

    #[test]
    fn rejects_an_archive_over_the_compressed_limit() {
        let bytes = archive(&[("word/document.xml", b"content")], false);
        let compressed_limits = ArchiveLimits {
            max_compressed_bytes: u64::try_from(bytes.len()).unwrap() - 1,
            ..limits()
        };

        assert!(unzip_with_limits(&bytes, compressed_limits).is_err());
    }

    #[test]
    fn rejects_an_entry_over_the_expansion_ratio() {
        let content = [b'a'; 1_024];
        let bytes = archive(&[("word/document.xml", &content)], true);
        let ratio_limits = ArchiveLimits {
            max_compressed_bytes: 2_048,
            max_entries: 1,
            max_entry_bytes: 2_048,
            max_expanded_bytes: 2_048,
            max_expansion_ratio: 4,
            expansion_ratio_floor_bytes: 0,
        };

        assert!(unzip_with_limits(&bytes, ratio_limits).is_err());

        let small_entries_are_exempt = ArchiveLimits {
            expansion_ratio_floor_bytes: 1_024,
            ..ratio_limits
        };
        assert!(unzip_with_limits(&bytes, small_entries_are_exempt).is_ok());
    }
}
