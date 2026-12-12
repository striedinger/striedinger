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
