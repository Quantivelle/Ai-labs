use std::fs::{self, File};
use std::io::Read;
use std::path::Path;

use super::{DocumentError, MAX_FILE_BYTES};

/// Reads a UTF-8 text file of at most `MAX_FILE_BYTES`.
pub fn read_text(path: &Path) -> Result<String, DocumentError> {
    // Check before opening: opening a pipe or device could wait forever.
    let metadata = fs::metadata(path)?;
    if !metadata.is_file() {
        return Err(DocumentError::ReadFailed);
    }
    if metadata.len() > MAX_FILE_BYTES {
        return Err(DocumentError::TooLarge);
    }

    // The file may grow after the check, so the read is limited as well.
    let mut bytes = Vec::new();
    File::open(path)?
        .take(MAX_FILE_BYTES + 1)
        .read_to_end(&mut bytes)?;
    if bytes.len() as u64 > MAX_FILE_BYTES {
        return Err(DocumentError::TooLarge);
    }

    let text = String::from_utf8(bytes).map_err(|_| DocumentError::NotUtf8)?;
    // Some Windows editors add an invisible byte order mark at the start.
    match text.strip_prefix('\u{feff}') {
        Some(rest) => Ok(rest.to_owned()),
        None => Ok(text),
    }
}

/// Reads a Markdown file and returns its source text, without formatting.
pub fn read_markdown(path: &Path) -> Result<String, DocumentError> {
    read_text(path)
}

/// PLACEHOLDER: PDF reading is not built yet.
pub fn read_pdf(_path: &Path) -> Result<String, DocumentError> {
    // TODO: Integrate `pdf-extract` or `lopdf` here, with the same size limit.
    // Damaged and encrypted files must return an error, not crash the app.
    Err(DocumentError::PdfNotReady)
}

#[cfg(test)]
mod tests {
    use std::path::PathBuf;

    use super::super::read_document;
    use super::*;

    const HINDI: &str = "# नमस्ते\n";

    /// A temporary folder that is deleted when the test ends.
    struct TempFolder(PathBuf);

    impl TempFolder {
        fn new(name: &str) -> Self {
            let unique_name = format!("ai-labs-{}-{name}", std::process::id());
            let folder = std::env::temp_dir().join(unique_name);
            fs::create_dir_all(&folder).unwrap();
            Self(folder)
        }

        fn file(&self, name: &str, content: &[u8]) -> PathBuf {
            let path = self.0.join(name);
            fs::write(&path, content).unwrap();
            path
        }
    }

    impl Drop for TempFolder {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.0);
        }
    }

    #[test]
    fn reads_text_and_markdown_with_the_file_name() {
        let folder = TempFolder::new("reads");
        for name in ["नोट्स.txt", "readme.md", "UPPER.MD", "long.markdown"] {
            let path = folder.file(name, HINDI.as_bytes());
            let document = read_document(&path).unwrap();
            assert_eq!(document.name, name);
            assert_eq!(document.text, HINDI);
        }
    }

    #[test]
    fn accepts_the_exact_limit_and_rejects_one_byte_more() {
        let folder = TempFolder::new("limit");
        let limit = MAX_FILE_BYTES as usize;

        let largest = folder.file("largest.txt", &vec![b'a'; limit]);
        assert_eq!(read_text(&largest).unwrap().len(), limit);

        let too_large = folder.file("too-large.txt", &vec![b'a'; limit + 1]);
        assert_eq!(read_text(&too_large), Err(DocumentError::TooLarge));
    }

    #[test]
    fn reads_an_empty_file_and_removes_the_byte_order_mark() {
        let folder = TempFolder::new("edges");
        assert_eq!(read_text(&folder.file("empty.txt", b"")).unwrap(), "");
        let marked = folder.file("marked.txt", b"\xEF\xBB\xBFhello");
        assert_eq!(read_text(&marked).unwrap(), "hello");
    }

    #[test]
    fn rejects_files_it_cannot_read() {
        let folder = TempFolder::new("rejects");
        let error = |name: &str, content: &[u8]| {
            let path = folder.file(name, content);
            read_document(&path).unwrap_err()
        };

        assert_eq!(error("a.png", b"x"), DocumentError::UnsupportedFormat);
        assert_eq!(error("a", b"x"), DocumentError::UnsupportedFormat);
        assert_eq!(error("a.pdf", b"%PDF-"), DocumentError::PdfNotReady);
        assert_eq!(error("a.txt", b"\xFF\xFE"), DocumentError::NotUtf8);

        let missing = folder.0.join("missing.txt");
        assert_eq!(read_document(&missing), Err(DocumentError::ReadFailed));

        let directory = folder.0.join("folder.txt");
        fs::create_dir(&directory).unwrap();
        assert_eq!(read_document(&directory), Err(DocumentError::ReadFailed));
    }
}
