//! Core document reading, shared by desktop and Android.
//!
//! PLACEHOLDER: these functions do not read files yet. Each one returns
//! `DocumentError::NotImplemented`, and the UI does not call them.
//!
//! TODO: Before these are exposed as Tauri commands, add a file size limit and
//! run them in the background with progress and cancel.

use std::fmt;
use std::path::Path;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum DocumentError {
    NotImplemented,
}

impl fmt::Display for DocumentError {
    fn fmt(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::NotImplemented => {
                write!(formatter, "Reading this file type is not available yet.")
            }
        }
    }
}

impl std::error::Error for DocumentError {}

/// Reads a plain text file.
pub fn read_text(_path: &Path) -> Result<String, DocumentError> {
    // TODO: Read with `std::fs`; no crate is needed for UTF-8. Decide how to
    // handle other encodings, which may need `encoding_rs`.
    Err(DocumentError::NotImplemented)
}

/// Reads a Markdown file and returns its source text.
pub fn read_markdown(_path: &Path) -> Result<String, DocumentError> {
    // TODO: Reuse `read_text`. If Rust should also parse the Markdown,
    // integrate `pulldown-cmark` here.
    Err(DocumentError::NotImplemented)
}

/// Extracts selectable text from a PDF. Scanned pages contain no text.
pub fn read_pdf(_path: &Path) -> Result<String, DocumentError> {
    // TODO: Integrate `pdf-extract` or `lopdf` here. Damaged and encrypted
    // files must return an error and must not crash the app.
    Err(DocumentError::NotImplemented)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn placeholders_report_that_they_are_not_implemented() {
        let path = Path::new("example");

        assert_eq!(read_text(path), Err(DocumentError::NotImplemented));
        assert_eq!(read_markdown(path), Err(DocumentError::NotImplemented));
        assert_eq!(read_pdf(path), Err(DocumentError::NotImplemented));
    }
}
