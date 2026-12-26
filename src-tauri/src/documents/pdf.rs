//! Basic PDF text extraction on top of lopdf.
//!
//! Only selectable text is read — there is no OCR, so scanned pages simply
//! contribute nothing. Everything is capped: the input size is limited by
//! the caller, each page's decompressed content has its own bound, and the
//! returned text never exceeds the file size limit, so a crafted PDF cannot
//! exhaust memory on a low-end phone.

use std::collections::HashMap;

use lopdf::content::{Content, Operation};
use lopdf::{Dictionary, Document, Object, ObjectId};

use super::{DocumentError, MAX_FILE_BYTES};

/// Largest extracted text returned, matching the file size limit.
const MAX_TEXT_BYTES: usize = MAX_FILE_BYTES as usize;
/// Largest decompressed content accepted for one page.
const MAX_PAGE_CONTENT_BYTES: usize = 8 * 1024 * 1024;
/// Largest decompressed ToUnicode CMap accepted for one font.
const MAX_CMAP_BYTES: usize = 1024 * 1024;
/// Most character mappings parsed from one CMap.
const MAX_CMAP_ENTRIES: usize = 100_000;

/// Extracts the selectable text of a PDF held in memory.
pub fn extract(bytes: &[u8]) -> Result<String, DocumentError> {
    if !bytes.starts_with(b"%PDF-") {
        return Err(DocumentError::ReadFailed);
    }
    let document = match Document::load_mem(bytes) {
        Ok(document) => document,
        Err(_) => {
            return Err(if mentions_encryption(bytes) {
                DocumentError::EncryptedPdf
            } else {
                DocumentError::ReadFailed
            });
        }
    };
    if document.is_encrypted() || document.trailer.has(b"Encrypt") {
        return Err(DocumentError::EncryptedPdf);
    }

    let pages = document.get_pages();
    if pages.is_empty() {
        return Err(DocumentError::ReadFailed);
    }

    let mut text = String::new();
    for (_, page_id) in pages {
        extract_page(&document, page_id, &mut text);
        if text.len() >= MAX_TEXT_BYTES {
            break;
        }
        text.push_str("\n\n");
    }
    truncate_to_cap(&mut text);

    let text = text.trim().to_owned();
    if text.is_empty() {
        Err(DocumentError::NoTextFound)
    } else {
        Ok(text)
    }
}

/// The Encrypt entry sits in the trailer at the end of the file. This is
/// only a fallback for files lopdf could not load at all.
fn mentions_encryption(bytes: &[u8]) -> bool {
    let tail = &bytes[bytes.len().saturating_sub(8192)..];
    tail.windows(b"/Encrypt".len()).any(|w| w == b"/Encrypt")
}

fn truncate_to_cap(text: &mut String) {
    if text.len() > MAX_TEXT_BYTES {
        let mut end = MAX_TEXT_BYTES;
        while !text.is_char_boundary(end) {
            end -= 1;
        }
        text.truncate(end);
    }
}

fn extract_page(document: &Document, page_id: ObjectId, out: &mut String) {
    // A page whose content will not decompress within the bound is skipped
    // rather than read without a limit.
    let Ok(content) = document.get_page_content_with_limit(page_id, MAX_PAGE_CONTENT_BYTES)
    else {
        return;
    };
    let font_dicts = document.get_page_fonts(page_id).unwrap_or_default();

    let mut fonts: HashMap<Vec<u8>, Option<Font>> = HashMap::new();
    let mut current: Option<Vec<u8>> = None;
    let mut last_y: Option<f64> = None;

    for operation in Content::decode_iter(&content) {
        let Ok(operation) = operation else { break };
        if out.len() >= MAX_TEXT_BYTES {
            break;
        }
        match operation.operator.as_str() {
            "Tf" => {
                if let Some(Object::Name(name)) = operation.operands.first() {
                    current = Some(name.clone());
                    if !fonts.contains_key(name.as_slice()) {
                        let built = font_dicts
                            .get(name.as_slice())
                            .map(|dict| build_font(document, dict));
                        fonts.insert(name.clone(), built);
                    }
                }
            }
            "Tj" => show_text(&fonts, &current, operand_string(&operation, 0), out),
            "TJ" => show_array(&fonts, &current, &operation, out),
            "'" => {
                push_newline(out);
                show_text(&fonts, &current, operand_string(&operation, 0), out);
            }
            "\"" => {
                push_newline(out);
                let last = operation.operands.last().and_then(as_string);
                show_text(&fonts, &current, last, out);
            }
            "Td" | "TD" => {
                if operand_number(&operation, 1) != 0.0 {
                    push_newline(out);
                }
            }
            "Tm" => {
                let y = operand_number(&operation, 5);
                if last_y.is_some_and(|previous| previous != y) {
                    push_newline(out);
                }
                last_y = Some(y);
            }
            "T*" => push_newline(out),
            "BT" => last_y = None,
            _ => {}
        }
    }
}

fn as_string(object: &Object) -> Option<&[u8]> {
    match object {
        Object::String(bytes, _) => Some(bytes),
        _ => None,
    }
}

fn operand_string(operation: &Operation, index: usize) -> Option<&[u8]> {
    operation.operands.get(index).and_then(as_string)
}

fn operand_number(operation: &Operation, index: usize) -> f64 {
    match operation.operands.get(index) {
        Some(Object::Integer(value)) => *value as f64,
        Some(Object::Real(value)) => *value,
        _ => 0.0,
    }
}

fn show_text(
    fonts: &HashMap<Vec<u8>, Option<Font>>,
    current: &Option<Vec<u8>>,
    bytes: Option<&[u8]>,
    out: &mut String,
) {
    let Some(bytes) = bytes else { return };
    let font = current
        .as_ref()
        .and_then(|name| fonts.get(name.as_slice()))
        .and_then(|font| font.as_ref());
    match font {
        Some(font) => font.decode_into(bytes, out),
        None => decode_winansi(bytes, out),
    }
}

fn show_array(
    fonts: &HashMap<Vec<u8>, Option<Font>>,
    current: &Option<Vec<u8>>,
    operation: &Operation,
    out: &mut String,
) {
    let Some(Object::Array(items)) = operation.operands.first() else {
        return;
    };
    for item in items {
        match item {
            Object::String(bytes, _) => show_text(fonts, current, Some(bytes), out),
            // A large negative adjustment is the gap between two words.
            Object::Integer(value) if *value < -200 => push_space(out),
            Object::Real(value) if *value < -200.0 => push_space(out),
            _ => {}
        }
    }
}

fn push_newline(out: &mut String) {
    if !out.is_empty() && !out.ends_with('\n') {
        out.push('\n');
    }
}

fn push_space(out: &mut String) {
    if !out.is_empty() && !out.ends_with([' ', '\n']) {
        out.push(' ');
    }
}

struct Font {
    to_unicode: Option<ToUnicode>,
    kind: FontKind,
}

enum FontKind {
    /// One-byte codes, with optional glyph-name overrides.
    Simple { differences: HashMap<u8, String> },
    /// Two-byte Identity codes used directly as characters.
    Identity,
    /// A CMap we cannot map to Unicode without a ToUnicode table.
    Undecodable,
}

impl Font {
    fn decode_into(&self, bytes: &[u8], out: &mut String) {
        if let Some(cmap) = &self.to_unicode {
            cmap.decode_into(bytes, out);
            return;
        }
        match &self.kind {
            FontKind::Simple { differences } => decode_simple(bytes, differences, out),
            FontKind::Identity => {
                for pair in bytes.chunks_exact(2) {
                    let code = u16::from_be_bytes([pair[0], pair[1]]);
                    if let Some(ch) = char::from_u32(u32::from(code)) {
                        out.push(ch);
                    }
                }
            }
            FontKind::Undecodable => {}
        }
    }
}

fn build_font(document: &Document, dict: &Dictionary) -> Font {
    let to_unicode = dict
        .get(b"ToUnicode")
        .ok()
        .and_then(|object| resolve(document, object))
        .and_then(|object| match object {
            Object::Stream(stream) => {
                stream.decompressed_content_with_limit(MAX_CMAP_BYTES).ok()
            }
            _ => None,
        })
        .and_then(|bytes| parse_cmap(&bytes));

    let kind = if name_string(document, dict, b"Subtype").as_deref() == Some("Type0") {
        if matches!(
            name_string(document, dict, b"Encoding").as_deref(),
            Some("Identity-H" | "Identity-V")
        ) {
            FontKind::Identity
        } else {
            FontKind::Undecodable
        }
    } else {
        FontKind::Simple {
            differences: parse_differences(document, dict),
        }
    };

    Font { to_unicode, kind }
}

fn resolve<'a>(document: &'a Document, object: &'a Object) -> Option<&'a Object> {
    let mut current = object;
    for _ in 0..5 {
        match current {
            Object::Reference(id) => current = document.get_object(*id).ok()?,
            _ => return Some(current),
        }
    }
    Some(current)
}

fn name_string(document: &Document, dict: &Dictionary, key: &[u8]) -> Option<String> {
    dict.get(key)
        .ok()
        .and_then(|object| resolve(document, object))
        .and_then(|object| match object {
            Object::Name(name) => Some(String::from_utf8_lossy(name).into_owned()),
            _ => None,
        })
}

fn parse_differences(document: &Document, dict: &Dictionary) -> HashMap<u8, String> {
    let mut differences = HashMap::new();
    let Some(encoding) = dict
        .get(b"Encoding")
        .ok()
        .and_then(|object| resolve(document, object))
    else {
        return differences;
    };
    let Object::Dictionary(encoding) = encoding else {
        return differences;
    };
    let Some(Object::Array(items)) = encoding
        .get(b"Differences")
        .ok()
        .and_then(|object| resolve(document, object))
    else {
        return differences;
    };

    let mut code: u32 = 0;
    for item in items {
        match item {
            Object::Integer(value) if (0..=255).contains(value) => code = *value as u32,
            Object::Name(name) => {
                if code <= u32::from(u8::MAX)
                    && let Ok(name) = std::str::from_utf8(name)
                    && let Some(text) = glyph_name(name)
                {
                    differences.insert(code as u8, text);
                }
                code += 1;
            }
            _ => {}
        }
    }
    differences
}

struct ToUnicode {
    map: HashMap<Vec<u8>, String>,
    lengths: Vec<usize>,
}

impl ToUnicode {
    fn decode_into(&self, bytes: &[u8], out: &mut String) {
        let mut index = 0;
        while index < bytes.len() {
            let mut matched: Option<(usize, &String)> = None;
            for &length in &self.lengths {
                if index + length <= bytes.len() {
                    if let Some(text) = self.map.get(&bytes[index..index + length]) {
                        matched = Some((length, text));
                        break;
                    }
                }
            }
            match matched {
                Some((length, text)) => {
                    out.push_str(text);
                    index += length;
                }
                None => index += self.lengths.last().copied().unwrap_or(1),
            }
        }
    }
}

#[derive(Clone, Copy, PartialEq, Eq)]
enum CmapSection {
    Codespace,
    BfChar,
    BfRange,
}

fn parse_cmap(bytes: &[u8]) -> Option<ToUnicode> {
    let text = String::from_utf8_lossy(bytes);
    let mut map: HashMap<Vec<u8>, String> = HashMap::new();
    let mut lengths: Vec<usize> = Vec::new();
    let mut section: Option<CmapSection> = None;

    for line in text.lines() {
        let line = line.trim();
        if line.contains("begincodespacerange") {
            section = Some(CmapSection::Codespace);
            continue;
        }
        if line.contains("beginbfchar") {
            section = Some(CmapSection::BfChar);
            continue;
        }
        if line.contains("beginbfrange") {
            section = Some(CmapSection::BfRange);
            continue;
        }
        if line.contains("endcodespacerange")
            || line.contains("endbfchar")
            || line.contains("endbfrange")
        {
            section = None;
            continue;
        }
        match section {
            Some(CmapSection::Codespace) => {
                for code in hex_codes(line) {
                    if !code.is_empty() && !lengths.contains(&code.len()) {
                        lengths.push(code.len());
                    }
                }
            }
            Some(CmapSection::BfChar) => {
                let mut codes = hex_codes(line).into_iter();
                while let (Some(src), Some(dst)) = (codes.next(), codes.next()) {
                    if map.len() >= MAX_CMAP_ENTRIES {
                        break;
                    }
                    map.insert(src, dst_string(&dst));
                }
            }
            Some(CmapSection::BfRange) => parse_bfrange(line, &mut map),
            None => {}
        }
    }

    if map.is_empty() {
        return None;
    }
    if lengths.is_empty() {
        lengths.push(map.keys().next().map_or(1, Vec::len));
    }
    lengths.sort_by(|a, b| b.cmp(a));
    lengths.dedup();
    Some(ToUnicode { map, lengths })
}

fn parse_bfrange(line: &str, map: &mut HashMap<Vec<u8>, String>) {
    let codes = hex_codes(line);
    if codes.len() < 3 || codes[0].is_empty() || codes[0].len() != codes[1].len() {
        return;
    }
    let (Some(first), Some(last)) = (code_to_usize(&codes[0]), code_to_usize(&codes[1])) else {
        return;
    };
    if last < first {
        return;
    }
    let width = codes[0].len();
    if line.contains('[') {
        for (offset, dst) in codes[2..].iter().enumerate() {
            if map.len() >= MAX_CMAP_ENTRIES || first + offset > last {
                break;
            }
            map.insert(usize_to_code(first + offset, width), dst_string(dst));
        }
    } else {
        if last - first + 1 > MAX_CMAP_ENTRIES {
            return;
        }
        for offset in 0..=(last - first) {
            if map.len() >= MAX_CMAP_ENTRIES {
                break;
            }
            if let Some(text) = dst_string_at(&codes[2], offset) {
                map.insert(usize_to_code(first + offset, width), text);
            }
        }
    }
}

fn code_to_usize(bytes: &[u8]) -> Option<usize> {
    if bytes.is_empty() || bytes.len() > 4 {
        return None;
    }
    let mut value = 0usize;
    for &byte in bytes {
        value = (value << 8) | usize::from(byte);
    }
    Some(value)
}

fn usize_to_code(mut value: usize, len: usize) -> Vec<u8> {
    let mut bytes = vec![0u8; len];
    for slot in bytes.iter_mut().rev() {
        *slot = (value & 0xFF) as u8;
        value >>= 8;
    }
    bytes
}

fn hex_codes(line: &str) -> Vec<Vec<u8>> {
    let bytes = line.as_bytes();
    let mut codes = Vec::new();
    let mut index = 0;
    while index < bytes.len() {
        if bytes[index] == b'<' {
            if bytes.get(index + 1) == Some(&b'<') {
                index += 2;
                continue;
            }
            let start = index + 1;
            let mut end = start;
            while end < bytes.len() && bytes[end] != b'>' {
                end += 1;
            }
            if end < bytes.len() {
                if let Some(code) = parse_hex(&bytes[start..end]) {
                    codes.push(code);
                }
                index = end + 1;
                continue;
            }
        }
        index += 1;
    }
    codes
}

fn parse_hex(text: &[u8]) -> Option<Vec<u8>> {
    let mut digits: Vec<u8> = text
        .iter()
        .copied()
        .filter(|byte| byte.is_ascii_hexdigit())
        .collect();
    if digits.len() % 2 == 1 {
        digits.push(b'0');
    }
    let mut out = Vec::with_capacity(digits.len() / 2);
    let mut index = 0;
    while index < digits.len() {
        let hi = char::from(digits[index]).to_digit(16)?;
        let lo = char::from(digits[index + 1]).to_digit(16)?;
        out.push(((hi << 4) | lo) as u8);
        index += 2;
    }
    Some(out)
}

fn utf16_units(bytes: &[u8]) -> Vec<u16> {
    bytes
        .chunks_exact(2)
        .map(|pair| u16::from_be_bytes([pair[0], pair[1]]))
        .collect()
}

fn units_to_string(units: &[u16]) -> String {
    String::from_utf16(units).unwrap_or_else(|_| String::from_utf16_lossy(units))
}

fn dst_string(bytes: &[u8]) -> String {
    if bytes.len() >= 2 && bytes.len().is_multiple_of(2) {
        units_to_string(&utf16_units(bytes))
    } else {
        bytes.iter().map(|&byte| char::from(byte)).collect()
    }
}

fn dst_string_at(bytes: &[u8], offset: usize) -> Option<String> {
    if bytes.len() == 1 {
        let offset = u32::try_from(offset).ok()?;
        return char::from_u32(u32::from(bytes[0]) + offset).map(|ch| ch.to_string());
    }
    if bytes.len() < 2 || bytes.len() % 2 == 1 {
        return None;
    }
    let mut units = utf16_units(bytes);
    let last = units.last_mut()?;
    let shifted = u32::from(*last) + u32::try_from(offset).ok()?;
    if shifted > 0xFFFF {
        return None;
    }
    *last = shifted as u16;
    Some(units_to_string(&units))
}

fn decode_simple(bytes: &[u8], differences: &HashMap<u8, String>, out: &mut String) {
    for &byte in bytes {
        if let Some(text) = differences.get(&byte) {
            out.push_str(text);
        } else if let Some(ch) = winansi_char(byte) {
            out.push(ch);
        }
    }
}

fn decode_winansi(bytes: &[u8], out: &mut String) {
    for &byte in bytes {
        if let Some(ch) = winansi_char(byte) {
            out.push(ch);
        }
    }
}

fn winansi_char(byte: u8) -> Option<char> {
    match byte {
        0x09 => Some('\t'),
        0x0A => Some('\n'),
        0x0D => Some('\r'),
        0x20..=0x7E => Some(char::from(byte)),
        0xA0..=0xFF => char::from_u32(u32::from(byte)),
        0x80..=0x9F => Some(WINANSI_HIGH[usize::from(byte - 0x80)]),
        _ => None,
    }
}

/// Windows-1252 printable characters for the 0x80-0x9F range.
const WINANSI_HIGH: [char; 32] = [
    '€', '\u{0081}', '‚', 'ƒ', '„', '…', '†', '‡',
    'ˆ', '‰', 'Š', '‹', 'Œ', '\u{008D}', 'Ž', '\u{008F}',
    '\u{0090}', '‘', '’', '“', '”', '•', '–', '—',
    '˜', '™', 'š', '›', 'œ', '\u{009D}', 'ž', 'Ÿ',
];

fn glyph_name(name: &str) -> Option<String> {
    if name.len() == 1 {
        return Some(name.to_string());
    }
    if let Some(text) = named_glyph(name) {
        return Some(text.to_string());
    }
    if let Some(hex) = name.strip_prefix("uni") {
        if hex.len() >= 4
            && hex.len().is_multiple_of(4)
            && hex.bytes().all(|byte| byte.is_ascii_hexdigit())
        {
            let mut text = String::new();
            let mut index = 0;
            while index < hex.len() {
                if let Ok(value) = u32::from_str_radix(&hex[index..index + 4], 16) {
                    if let Some(ch) = char::from_u32(value) {
                        text.push(ch);
                    }
                }
                index += 4;
            }
            if !text.is_empty() {
                return Some(text);
            }
        }
    }
    if let Some(hex) = name.strip_prefix('u')
        && (4..=6).contains(&hex.len())
        && hex.bytes().all(|byte| byte.is_ascii_hexdigit())
        && let Ok(value) = u32::from_str_radix(hex, 16)
        && let Some(ch) = char::from_u32(value)
    {
        return Some(ch.to_string());
    }
    None
}

fn named_glyph(name: &str) -> Option<&'static str> {
    Some(match name {
        "space" => " ",
        "exclam" => "!",
        "quotedbl" => "\"",
        "numbersign" => "#",
        "dollar" => "$",
        "percent" => "%",
        "ampersand" => "&",
        "quotesingle" => "'",
        "parenleft" => "(",
        "parenright" => ")",
        "asterisk" => "*",
        "plus" => "+",
        "comma" => ",",
        "hyphen" => "-",
        "period" => ".",
        "slash" => "/",
        "zero" => "0",
        "one" => "1",
        "two" => "2",
        "three" => "3",
        "four" => "4",
        "five" => "5",
        "six" => "6",
        "seven" => "7",
        "eight" => "8",
        "nine" => "9",
        "colon" => ":",
        "semicolon" => ";",
        "less" => "<",
        "equal" => "=",
        "greater" => ">",
        "question" => "?",
        "at" => "@",
        "bracketleft" => "[",
        "backslash" => "\\",
        "bracketright" => "]",
        "asciicircum" => "^",
        "underscore" => "_",
        "grave" => "`",
        "braceleft" => "{",
        "bar" => "|",
        "braceright" => "}",
        "asciitilde" => "~",
        "bullet" => "•",
        "ellipsis" => "…",
        "endash" => "–",
        "emdash" => "—",
        "quoteleft" => "‘",
        "quoteright" => "’",
        "quotedblleft" => "“",
        "quotedblright" => "”",
        "quotesinglbase" => "‚",
        "quotedblbase" => "„",
        "dagger" => "†",
        "daggerdbl" => "‡",
        "perthousand" => "‰",
        "guilsinglleft" => "‹",
        "guilsinglright" => "›",
        "guillemotleft" => "«",
        "guillemotright" => "»",
        "Euro" => "€",
        "sterling" => "£",
        "yen" => "¥",
        "cent" => "¢",
        "currency" => "¤",
        "copyright" => "©",
        "registered" => "®",
        "trademark" => "™",
        "degree" => "°",
        "plusminus" => "±",
        "multiply" => "×",
        "divide" => "÷",
        "brokenbar" => "¦",
        "section" => "§",
        "paragraph" => "¶",
        "middot" => "·",
        "periodcentered" => "·",
        "cedilla" => "¸",
        "acute" => "´",
        "dieresis" => "¨",
        "macron" => "¯",
        "breve" => "˘",
        "caron" => "ˇ",
        "circumflex" => "ˆ",
        "dotaccent" => "˙",
        "hungarumlaut" => "˝",
        "ogonek" => "˛",
        "ring" => "˚",
        "tilde" => "˜",
        "minus" => "−",
        "fraction" => "⁄",
        "ff" => "ff",
        "fi" => "fi",
        "fl" => "fl",
        "ffi" => "ffi",
        "ffl" => "ffl",
        "onequarter" => "¼",
        "onehalf" => "½",
        "threequarters" => "¾",
        "onesuperior" => "¹",
        "twosuperior" => "²",
        "threesuperior" => "³",
        "ordmasculine" => "º",
        "ordfeminine" => "ª",
        "exclamdown" => "¡",
        "questiondown" => "¿",
        _ => return None,
    })
}

/// Builds a minimal PDF from numbered indirect objects, for tests.
#[cfg(test)]
pub(crate) fn fixture_pdf(objects: &[&[u8]], root: usize, trailer_extra: &str) -> Vec<u8> {
    let mut out: Vec<u8> = Vec::new();
    out.extend_from_slice(b"%PDF-1.4\n");
    let mut offsets = Vec::new();
    for (index, object) in objects.iter().enumerate() {
        offsets.push(out.len());
        out.extend_from_slice(format!("{} 0 obj\n", index + 1).as_bytes());
        out.extend_from_slice(object);
        out.extend_from_slice(b"\nendobj\n");
    }
    let xref_start = out.len();
    let count = objects.len() + 1;
    out.extend_from_slice(format!("xref\n0 {count}\n").as_bytes());
    out.extend_from_slice(b"0000000000 65535 f \n");
    for offset in &offsets {
        out.extend_from_slice(format!("{offset:010} 00000 n \n").as_bytes());
    }
    out.extend_from_slice(
        format!(
            "trailer\n<< /Size {count} /Root {root} 0 R {trailer_extra} >>\n\
             startxref\n{xref_start}\n%%EOF\n"
        )
        .as_bytes(),
    );
    out
}

#[cfg(test)]
fn stream_object(extra: &str, data: &[u8]) -> Vec<u8> {
    let mut object = format!("<< /Length {} {extra} >>\nstream\n", data.len()).into_bytes();
    object.extend_from_slice(data);
    object.extend_from_slice(b"\nendstream");
    object
}

/// A one-page PDF reading "Hello PDF", for tests in this and the read module.
#[cfg(test)]
pub(crate) fn simple_pdf() -> Vec<u8> {
    let content = stream_object("", b"BT /F1 24 Tf 100 700 Td (Hello PDF) Tj ET");
    let objects: [&[u8]; 5] = [
        b"<< /Type /Catalog /Pages 2 0 R >>",
        b"<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
        b"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] \
          /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>",
        b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica \
          /Encoding /WinAnsiEncoding >>",
        &content,
    ];
    fixture_pdf(&objects, 1, "")
}

#[cfg(test)]
mod tests {
    use std::io::Write;

    use flate2::write::ZlibEncoder;
    use flate2::Compression;

    use super::*;

    const WINANSI_FONT: &[u8] = b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica \
        /Encoding /WinAnsiEncoding >>";

    fn compressed(data: &[u8]) -> Vec<u8> {
        let mut encoder = ZlibEncoder::new(Vec::new(), Compression::default());
        encoder.write_all(data).unwrap();
        encoder.finish().unwrap()
    }

    fn one_page_pdf(font: &[u8], content: Vec<u8>, extra: &[&[u8]]) -> Vec<u8> {
        let mut objects: Vec<&[u8]> = vec![
            b"<< /Type /Catalog /Pages 2 0 R >>",
            b"<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
            b"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] \
              /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>",
            font,
            &content,
        ];
        objects.extend_from_slice(extra);
        fixture_pdf(&objects, 1, "")
    }

    #[test]
    fn extracts_literal_text() {
        let pdf = one_page_pdf(
            WINANSI_FONT,
            stream_object("", b"BT /F1 24 Tf 100 700 Td (Hello PDF) Tj ET"),
            &[],
        );
        assert_eq!(extract(&pdf).unwrap(), "Hello PDF");
    }

    #[test]
    fn extracts_arrays_breaks_and_compressed_streams() {
        let ops = r#"BT /F1 12 Tf 100 700 Td [(Hel) 30 (lo) -300 (World)] TJ T* \
            (Next line) Tj (Second) ' 1 2 (Third) " ET"#;
        let content = compressed(ops.as_bytes());
        let pdf = one_page_pdf(
            WINANSI_FONT,
            stream_object("/Filter /FlateDecode", &content),
            &[],
        );
        assert_eq!(
            extract(&pdf).unwrap(),
            "Hello World\nNext line\nSecond\nThird"
        );
    }

    #[test]
    fn maps_codes_through_tounicode() {
        let cmap = stream_object(
            "",
            b"/CIDInit /ProcSet findresource begin\n12 dict begin\nbegincmap\n\
              1 begincodespacerange\n<00> <FF>\nendcodespacerange\n\
              1 beginbfchar\n<41> <0042>\nendbfchar\n\
              1 beginbfrange\n<43> <45> <03B1>\nendbfrange\n\
              1 beginbfrange\n<46> <47> [<0048> <0049>]\nendbfrange\n\
              endcmap\nend\nend\n",
        );
        let font: &[u8] = b"<< /Type /Font /Subtype /TrueType /BaseFont /Fake \
            /Encoding /WinAnsiEncoding /ToUnicode 6 0 R >>";
        let pdf = one_page_pdf(
            font,
            stream_object("", b"BT /F1 12 Tf (ABCDEFG) Tj ET"),
            &[&cmap],
        );
        // A maps to B, B is unmapped, then a range and an array range.
        assert_eq!(extract(&pdf).unwrap(), "B\u{03b1}\u{03b2}\u{03b3}HI");
    }

    #[test]
    fn maps_two_byte_codes_through_tounicode() {
        let descendant: &[u8] = b"<< /Type /Font /Subtype /CIDFontType2 /BaseFont /Fake \
            /CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >> \
            /CIDToGIDMap /Identity >>";
        let cmap = stream_object(
            "",
            b"/CIDInit /ProcSet findresource begin\n12 dict begin\nbegincmap\n\
              1 begincodespacerange\n<0000> <FFFF>\nendcodespacerange\n\
              2 beginbfchar\n<0041> <03B1>\n<0042> <03B2>\nendbfchar\n\
              endcmap\nend\nend\n",
        );
        let font: &[u8] = b"<< /Type /Font /Subtype /Type0 /BaseFont /Fake \
            /Encoding /Identity-H /DescendantFonts [6 0 R] /ToUnicode 7 0 R >>";
        let content = stream_object("", b"BT /F1 12 Tf <00410042> Tj ET");
        let pdf = fixture_pdf(
            &[
                b"<< /Type /Catalog /Pages 2 0 R >>",
                b"<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
                b"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] \
                  /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>",
                font,
                &content,
                descendant,
                &cmap,
            ],
            1,
            "",
        );
        assert_eq!(extract(&pdf).unwrap(), "\u{03b1}\u{03b2}");
    }

    #[test]
    fn uses_difference_glyph_names() {
        let font: &[u8] = b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica \
            /Encoding << /BaseEncoding /WinAnsiEncoding \
            /Differences [65 /B /space /bullet] >> >>";
        let pdf = one_page_pdf(
            font,
            stream_object("", b"BT /F1 12 Tf (ABC) Tj ET"),
            &[],
        );
        assert_eq!(extract(&pdf).unwrap(), "B •");
    }

    #[test]
    fn reads_multiple_pages_in_order() {
        let first = stream_object("", b"BT /F1 12 Tf (Page one) Tj ET");
        let second = stream_object("", b"BT /F1 12 Tf (Page two) Tj ET");
        let pdf = fixture_pdf(
            &[
                b"<< /Type /Catalog /Pages 2 0 R >>",
                b"<< /Type /Pages /Kids [3 0 R 6 0 R] /Count 2 >>",
                b"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] \
                  /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>",
                WINANSI_FONT,
                &first,
                b"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] \
                  /Resources << /Font << /F1 4 0 R >> >> /Contents 7 0 R >>",
                &second,
            ],
            1,
            "",
        );
        assert_eq!(extract(&pdf).unwrap(), "Page one\n\nPage two");
    }

    #[test]
    fn reports_encrypted_pdfs() {
        let content = stream_object("", b"BT /F1 12 Tf (Secret) Tj ET");
        let encrypt: &[u8] = b"<< /Filter /Standard /V 1 /R 2 /O (owner) /U (user) /P -4 >>";
        let pdf = fixture_pdf(
            &[
                b"<< /Type /Catalog /Pages 2 0 R >>".as_slice(),
                b"<< /Type /Pages /Kids [3 0 R] /Count 1 >>".as_slice(),
                b"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] \
                  /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>"
                    .as_slice(),
                WINANSI_FONT,
                &content,
                encrypt,
            ],
            1,
            "/Encrypt 6 0 R",
        );
        assert_eq!(extract(&pdf), Err(DocumentError::EncryptedPdf));
    }

    #[test]
    fn reports_textless_pdfs() {
        let pdf = one_page_pdf(WINANSI_FONT, stream_object("", b"BT ET"), &[]);
        assert_eq!(extract(&pdf), Err(DocumentError::NoTextFound));
    }

    #[test]
    fn reports_corrupt_pdfs() {
        assert_eq!(
            extract(b"definitely not a pdf"),
            Err(DocumentError::ReadFailed)
        );
        assert_eq!(extract(b"%PDF-1.4\n"), Err(DocumentError::ReadFailed));
        assert_eq!(extract(b"%PDF-"), Err(DocumentError::ReadFailed));
    }

    #[test]
    fn stops_returned_text_at_the_cap() {
        let word = "x".repeat(1000);
        let mut ops = String::from("BT /F1 12 Tf ");
        for _ in 0..6000 {
            ops.push_str(&format!("({word}) Tj "));
        }
        let content = compressed(ops.as_bytes());
        let pdf = one_page_pdf(
            WINANSI_FONT,
            stream_object("/Filter /FlateDecode", &content),
            &[],
        );
        let text = extract(&pdf).unwrap();
        assert!(text.len() <= MAX_TEXT_BYTES);
        assert_eq!(text.len(), MAX_TEXT_BYTES);
        assert!(text.starts_with('x'));
    }
}
