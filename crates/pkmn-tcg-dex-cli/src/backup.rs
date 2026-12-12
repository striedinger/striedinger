use anyhow::{Result, ensure};
use pkmn_tcg_dex_core::OwnedCopy;
use serde::de::{DeserializeSeed, IgnoredAny, SeqAccess, Visitor};
use std::{
    fmt,
    io::{BufReader, BufWriter, Read, Write},
};

pub const MAX_BYTES: usize = 64 * 1024 * 1024;
pub const MAX_COPIES: usize = 100_000;

pub fn export(copies: &[OwnedCopy]) -> Result<()> {
    if !write_export(std::io::stdout().lock(), copies, MAX_BYTES, MAX_COPIES)? {
        eprintln!(
            "Warning: export exceeds import limits. Split it into JSON arrays of at most {MAX_BYTES} bytes and {MAX_COPIES} copies each before restoring."
        );
    }
    Ok(())
}

fn write_export(
    writer: impl Write,
    copies: &[OwnedCopy],
    max_bytes: usize,
    max_copies: usize,
) -> Result<bool> {
    let mut writer = BufWriter::new(writer);
    let mut record = Vec::new();
    let mut bytes = 2;
    writer.write_all(b"[")?;
    for (index, copy) in copies.iter().enumerate() {
        record.clear();
        if index > 0 {
            record.push(b',');
        }
        serde_json::to_writer(&mut record, copy)?;
        writer.write_all(&record)?;
        bytes += record.len();
    }
    writer.write_all(b"]")?;
    if bytes < max_bytes {
        writer.write_all(b"\n")?;
    }
    writer.flush()?;
    Ok(bytes <= max_bytes && copies.len() <= max_copies)
}

pub fn read_import(
    reader: impl Read,
    max_bytes: usize,
    max_copies: usize,
) -> Result<Vec<OwnedCopy>> {
    let mut bytes = Vec::new();
    BufReader::new(reader)
        .take(max_bytes as u64 + 1)
        .read_to_end(&mut bytes)?;
    ensure!(bytes.len() <= max_bytes, "Import exceeds {max_bytes} bytes");
    let mut deserializer = serde_json::Deserializer::from_slice(&bytes);
    let copies = LimitedCopies(max_copies).deserialize(&mut deserializer)?;
    deserializer.end()?;
    Ok(copies)
}

struct LimitedCopies(usize);

impl<'de> DeserializeSeed<'de> for LimitedCopies {
    type Value = Vec<OwnedCopy>;
    fn deserialize<D: serde::Deserializer<'de>>(
        self,
        deserializer: D,
    ) -> Result<Self::Value, D::Error> {
        deserializer.deserialize_seq(self)
    }
}

impl<'de> Visitor<'de> for LimitedCopies {
    type Value = Vec<OwnedCopy>;
    fn expecting(&self, formatter: &mut fmt::Formatter) -> fmt::Result {
        write!(formatter, "an array of at most {} owned copies", self.0)
    }
    fn visit_seq<A: SeqAccess<'de>>(self, mut seq: A) -> Result<Self::Value, A::Error> {
        let mut copies = Vec::new();
        while copies.len() < self.0 {
            match seq.next_element()? {
                Some(copy) => copies.push(copy),
                None => return Ok(copies),
            }
        }
        if seq.next_element::<IgnoredAny>()?.is_some() {
            return Err(serde::de::Error::custom(format!(
                "Import exceeds {} copies",
                self.0
            )));
        }
        Ok(copies)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn bounds_input_bytes_and_rejects_trailing_json() {
        assert!(
            read_import(&b"[]   "[..], 4, 2)
                .unwrap_err()
                .to_string()
                .contains("bytes")
        );
        assert!(read_import(&b"[] []"[..], 100, 2).is_err());
        assert_eq!(
            read_import(&b"[]"[..], 2, 0).unwrap(),
            [] as [pkmn_tcg_dex_core::OwnedCopy; 0]
        );
    }
    #[test]
    fn export_respects_exact_import_limits_and_preserves_oversize_data() -> Result<()> {
        let raw = serde_json::from_str(include_str!(
            "../../pkmn-tcg-dex-core/tests/fixtures/furret.json"
        ))?;
        let card = pkmn_tcg_dex_core::normalize_tcgdex("en", &raw)?;
        let copy = OwnedCopy::new(card, "normal".into(), "unknown".into(), None, "雪".into())?;
        let copies = [copy.clone(), copy];
        let size = serde_json::to_vec(&copies)?.len();
        for (bytes, limit, fits) in [
            (size + 1, 2, true),
            (size, 2, true),
            (size - 1, 2, false),
            (size + 1, 1, false),
        ] {
            let mut output = Vec::new();
            assert_eq!(write_export(&mut output, &copies, bytes, limit)?, fits);
            assert_eq!(read_import(output.as_slice(), bytes, limit).is_ok(), fits);
            assert_eq!(serde_json::from_slice::<Vec<OwnedCopy>>(&output)?, copies);
        }
        Ok(())
    }

    #[test]
    fn enforces_record_limit_during_parsing() {
        let raw = serde_json::from_str(include_str!(
            "../../pkmn-tcg-dex-core/tests/fixtures/furret.json"
        ))
        .unwrap();
        let card = pkmn_tcg_dex_core::normalize_tcgdex("en", &raw).unwrap();
        let copy =
            OwnedCopy::new(card, "normal".into(), "unknown".into(), None, String::new()).unwrap();
        let bytes = serde_json::to_vec(&vec![copy.clone(), copy]).unwrap();
        assert!(
            read_import(bytes.as_slice(), bytes.len(), 1)
                .unwrap_err()
                .to_string()
                .contains("exceeds 1 copies")
        );
        assert_eq!(
            read_import(bytes.as_slice(), bytes.len(), 2).unwrap().len(),
            2
        );
    }
}
