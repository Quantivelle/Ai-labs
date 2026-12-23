//! Core document reading, shared by desktop and Android.

mod read;

use std::io;
use std::path::Path;

use serde::Serialize;

/// Largest file the app reads, to protect devices with little memory.
pub const MAX_FILE_BYTES: u64 = 5 * 1024 * 1024;

/// File types offered in the file picker.
pub const PICKER_EXTENSIONS: &[&str] = &["txt", "md", "markdown"];

#[derive(Debug, PartialEq, Eq, Serialize)]
pub struct Document {
    pub name: String,
    pub text: String,
}

/// Sent to the UI as a code such as `too_large`. The UI owns the wording.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum DocumentError {
    TooLarge,
    UnsupportedFormat,
    UnsupportedLocation,
    PdfNotReady,
    NotUtf8,
    ReadFailed,
}

impl From<io::Error> for DocumentError {
    fn from(error: io::Error) -> Self {
        // Log only the kind, because a full path can contain private names.
        log::warn!("Could not read a document: {}", error.kind());
        Self::ReadFailed
    }
}

/// Reads a document, choosing the reader from the file extension.
pub fn read_document(path: &Path) -> Result<Document, DocumentError> {
    let extension = path
        .extension()
        .map(|extension| extension.to_string_lossy().to_lowercase());

    let text = match extension.as_deref() {
        Some("txt") => read::read_text(path)?,
        Some("md" | "markdown") => read::read_markdown(path)?,
        Some("pdf") => read::read_pdf(path)?,
        _ => return Err(DocumentError::UnsupportedFormat),
    };

    let name = path
        .file_name()
        .map(|name| name.to_string_lossy().into_owned())
        .unwrap_or_default();

    Ok(Document { name, text })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn errors_use_the_codes_the_ui_expects() {
        // Keep in step with src/lib/commands/documents.ts.
        let codes = [
            (DocumentError::TooLarge, "too_large"),
            (DocumentError::UnsupportedFormat, "unsupported_format"),
            (DocumentError::UnsupportedLocation, "unsupported_location"),
            (DocumentError::PdfNotReady, "pdf_not_ready"),
            (DocumentError::NotUtf8, "not_utf8"),
            (DocumentError::ReadFailed, "read_failed"),
        ];
        for (error, code) in codes {
            assert_eq!(serde_json::to_value(error).unwrap(), code);
        }
    }
}
