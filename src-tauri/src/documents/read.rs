use std::fs::{self, File};
use std::io::{self, Read};
use std::path::Path;

use super::{DocumentError, MAX_FILE_BYTES};

/// Opens a normal file. Opening a pipe or device could wait forever.
pub fn open_regular_file(path: &Path) -> io::Result<File> {
    if !fs::metadata(path)?.is_file() {
        return Err(io::Error::from(io::ErrorKind::InvalidInput));
    }
    File::open(path)
}

/// Reads UTF-8 text of at most `MAX_FILE_BYTES`.
pub fn read_text(file: File) -> Result<String, DocumentError> {
    if file.metadata()?.len() > MAX_FILE_BYTES {
        return Err(DocumentError::TooLarge);
    }

    // The size can be unknown, as with some Android cloud files, or can change
    // after the check, so the read is limited as well.
    let mut bytes = Vec::new();
    file.take(MAX_FILE_BYTES + 1).read_to_end(&mut bytes)?;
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
pub fn read_markdown(file: File) -> Result<String, DocumentError> {
    read_text(file)
}

/// PLACEHOLDER: PDF reading is not built yet.
pub fn read_pdf() -> Result<String, DocumentError> {
    // TODO: Integrate `pdf-extract` or `lopdf` here, with the same size limit.
    // Damaged and encrypted files must return an error, not crash the app.
    Err(DocumentError::PdfNotReady)
}

#[cfg(test)]
mod tests {
    use std::path::PathBuf;

    use super::super::{read_document, read_path};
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
            let document = read_path(&path).unwrap();
            assert_eq!(document.name, name);
            assert_eq!(document.text, HINDI);
        }
    }

    #[test]
    fn accepts_the_exact_limit_and_rejects_one_byte_more() {
        let folder = TempFolder::new("limit");
        let limit = MAX_FILE_BYTES as usize;

        let largest = folder.file("largest.txt", &vec![b'a'; limit]);
        let text = read_text(File::open(largest).unwrap()).unwrap();
        assert_eq!(text.len(), limit);

        let too_large = folder.file("too-large.txt", &vec![b'a'; limit + 1]);
        let result = read_text(File::open(too_large).unwrap());
        assert_eq!(result, Err(DocumentError::TooLarge));
    }

    #[test]
    fn reads_an_empty_file_and_removes_the_byte_order_mark() {
        let folder = TempFolder::new("edges");
        let empty = folder.file("empty.txt", b"");
        assert_eq!(read_text(File::open(empty).unwrap()).unwrap(), "");
        let marked = folder.file("marked.txt", b"\xEF\xBB\xBFhello");
        assert_eq!(read_text(File::open(marked).unwrap()).unwrap(), "hello");
    }

    #[test]
    fn rejects_files_it_cannot_read() {
        let folder = TempFolder::new("rejects");
        let error = |name: &str, content: &[u8]| {
            let path = folder.file(name, content);
            read_path(&path).unwrap_err()
        };

        assert_eq!(error("a.png", b"x"), DocumentError::UnsupportedFormat);
        assert_eq!(error("a", b"x"), DocumentError::UnsupportedFormat);
        assert_eq!(error("a.pdf", b"%PDF-"), DocumentError::PdfNotReady);
        assert_eq!(error("a.txt", b"\xFF\xFE"), DocumentError::NotUtf8);

        let missing = folder.0.join("missing.txt");
        assert_eq!(read_path(&missing), Err(DocumentError::ReadFailed));

        let directory = folder.0.join("folder.txt");
        fs::create_dir(&directory).unwrap();
        assert_eq!(read_path(&directory), Err(DocumentError::ReadFailed));
    }

    #[test]
    fn does_not_open_unsupported_files() {
        for name in ["photo.png", "book.pdf", ""] {
            let result = read_document(name.to_owned(), || panic!("must not open"));
            assert!(result.is_err());
        }
    }

    /// Returns a file without a known size, as some Android cloud files are.
    #[cfg(unix)]
    fn streamed_file(content: Vec<u8>) -> File {
        use std::io::Write;
        use std::os::fd::OwnedFd;

        let (reader, mut writer) = io::pipe().unwrap();
        std::thread::spawn(move || {
            // Writing fails when the reader stops at the limit. That is expected.
            let _ = writer.write_all(&content);
        });
        File::from(OwnedFd::from(reader))
    }

    #[cfg(unix)]
    #[test]
    fn reads_a_stream_and_keeps_the_given_name() {
        let open = || Ok(streamed_file(HINDI.as_bytes().to_vec()));
        let document = read_document("नोट्स.md".to_owned(), open).unwrap();
        assert_eq!(document.name, "नोट्स.md");
        assert_eq!(document.text, HINDI);
    }

    #[cfg(unix)]
    #[test]
    fn limits_a_stream_without_a_known_size() {
        let file = streamed_file(vec![b'a'; MAX_FILE_BYTES as usize + 1]);
        assert_eq!(file.metadata().unwrap().len(), 0);
        assert_eq!(read_text(file), Err(DocumentError::TooLarge));
    }

    #[test]
    fn reports_a_failed_open_as_a_read_error() {
        let open = || Err(io::Error::from(io::ErrorKind::PermissionDenied));
        let result = read_document("a.txt".to_owned(), open);
        assert_eq!(result, Err(DocumentError::ReadFailed));
    }
}
