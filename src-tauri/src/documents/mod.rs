//! Core document reading, shared by desktop and Android.

mod pdf;
mod read;

use std::fs::File;
use std::io;
use std::path::Path;

use serde::Serialize;

/// Largest file the app reads, to protect devices with little memory.
pub const MAX_FILE_BYTES: u64 = 5 * 1024 * 1024;

/// File types offered in the file picker. `Format` makes the final decision.
#[cfg(not(target_os = "android"))]
pub const PICKER_TYPES: &[&str] = &["txt", "md", "markdown", "pdf"];

/// Android filters by MIME type, and some versions do not know Markdown or
/// PDFs. They report those as `application/octet-stream`, so that type must
/// be offered too.
#[cfg(target_os = "android")]
pub const PICKER_TYPES: &[&str] = &["text/*", "application/pdf", "application/octet-stream"];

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
    EncryptedPdf,
    NoTextFound,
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

#[derive(Debug, Clone, Copy)]
enum Format {
    Text,
    Markdown,
    Pdf,
}

impl Format {
    fn from_name(name: &str) -> Option<Self> {
        let extension = Path::new(name).extension()?.to_str()?.to_lowercase();
        match extension.as_str() {
            "txt" => Some(Self::Text),
            "md" | "markdown" => Some(Self::Markdown),
            "pdf" => Some(Self::Pdf),
            _ => None,
        }
    }
}

/// Reads a document from a normal file path.
pub fn read_path(path: &Path) -> Result<Document, DocumentError> {
    let name = path
        .file_name()
        .map(|name| name.to_string_lossy().into_owned())
        .unwrap_or_default();

    read_document(name, || read::open_regular_file(path))
}

/// Reads a document from any source, such as a path or an Android link.
///
/// The format is checked first, so `open` never runs for files with an
/// unsupported extension. A name with no extension is the one exception:
/// some Android pickers drop it, so the first bytes are checked for a PDF
/// header instead.
pub fn read_document(
    name: String,
    open: impl FnOnce() -> io::Result<File>,
) -> Result<Document, DocumentError> {
    let text = match Format::from_name(&name) {
        Some(Format::Text) => read::read_text(open()?)?,
        Some(Format::Markdown) => read::read_markdown(open()?)?,
        Some(Format::Pdf) => read::read_pdf(open()?)?,
        None if has_extension(&name) => return Err(DocumentError::UnsupportedFormat),
        None => read::read_maybe_pdf(open()?)?,
    };

    Ok(Document { name, text })
}

fn has_extension(name: &str) -> bool {
    Path::new(name)
        .extension()
        .is_some_and(|extension| !extension.is_empty())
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
            (DocumentError::EncryptedPdf, "encrypted_pdf"),
            (DocumentError::NoTextFound, "no_text_found"),
            (DocumentError::NotUtf8, "not_utf8"),
            (DocumentError::ReadFailed, "read_failed"),
        ];
        for (error, code) in codes {
            assert_eq!(serde_json::to_value(error).unwrap(), code);
        }
    }
}
