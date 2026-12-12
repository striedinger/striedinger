use anyhow::{Result, ensure};
use pkmn_tcg_dex_core::identification::{Candidate, Identification};
use pkmn_tcg_dex_core::{Card, CollectionStore, OwnedCopy};
use rusqlite::{Connection, params};
use std::path::Path;

pub struct SqliteStore {
    connection: Connection,
}

impl SqliteStore {
    #[doc = "# Errors\nReturns an error if SQLite cannot open the path or initialize the collection schema."]
    pub fn open(path: impl AsRef<Path>) -> Result<Self> {
        let mut connection = Connection::open(path)?;
        connection.busy_timeout(std::time::Duration::from_secs(5))?;
        let version: i64 = connection.query_row("PRAGMA user_version", [], |r| r.get(0))?;
        ensure!(version <= 1, "Database was created by a newer application");
        if version == 0 {
            let tx =
                connection.transaction_with_behavior(rusqlite::TransactionBehavior::Immediate)?;
            let version: i64 = tx.query_row("PRAGMA user_version", [], |r| r.get(0))?;
            ensure!(version <= 1, "Database was created by a newer application");
            if version == 0 {
                tx.execute_batch("
                CREATE TABLE cards (provider TEXT NOT NULL, language TEXT NOT NULL, id TEXT NOT NULL, data TEXT NOT NULL, PRIMARY KEY(provider, language, id));
                CREATE TABLE copies (id TEXT PRIMARY KEY NOT NULL, data TEXT NOT NULL);
                PRAGMA user_version = 1;")?;
            }
            tx.commit()?;
        }
        Ok(Self { connection })
    }

    #[doc = "# Errors\nReturns an error if validation fails or SQLite cannot commit all copies in one transaction."]
    pub fn import(&mut self, copies: &[OwnedCopy]) -> Result<()> {
        for copy in copies {
            copy.validate()?;
        }
        let tx = self.connection.transaction()?;
        {
            let mut lookup = tx.prepare("SELECT data FROM copies WHERE id=?1")?;
            let mut insert = tx.prepare("INSERT INTO copies(id,data) VALUES (?1,?2)")?;
            let mut cache = tx.prepare("INSERT INTO cards(provider,language,id,data) VALUES (?1,?2,?3,?4) ON CONFLICT DO NOTHING")?;
            for copy in copies {
                let id = copy.id.to_string();
                let existing: Option<String> = lookup.query_row([&id], |r| r.get(0)).optional()?;
                if let Some(existing) = existing {
                    ensure!(
                        serde_json::from_str::<OwnedCopy>(&existing)? == *copy,
                        "Import conflict for copy {}",
                        copy.id
                    );
                } else {
                    insert.execute(params![id, serde_json::to_string(copy)?])?;
                }
                let card = &copy.card;
                cache.execute(params![
                    card.provider,
                    card.language,
                    card.id,
                    serde_json::to_string(card)?
                ])?;
            }
        }
        tx.commit()?;
        Ok(())
    }
}

use rusqlite::OptionalExtension;
impl CollectionStore for SqliteStore {
    fn cache(&mut self, card: &Card) -> Result<()> {
        card.validate()?;
        self.connection.execute("INSERT INTO cards(provider,language,id,data) VALUES (?1,?2,?3,?4) ON CONFLICT DO UPDATE SET data=excluded.data", params![card.provider, card.language, card.id, serde_json::to_string(card)?])?;
        Ok(())
    }
    fn cached(&self, provider: &str, language: &str, id: &str) -> Result<Option<Card>> {
        let data: Option<String> = self
            .connection
            .query_row(
                "SELECT data FROM cards WHERE provider=?1 AND language=?2 AND id=?3",
                params![provider, language, id],
                |r| r.get(0),
            )
            .optional()?;
        data.map(|s| Ok(serde_json::from_str(&s)?)).transpose()
    }
    fn cached_cards(&self, provider: &str, language: &str) -> Result<Vec<Card>> {
        let mut stmt = self
            .connection
            .prepare("SELECT data FROM cards WHERE provider=?1 AND language=?2 ORDER BY id")?;
        let rows = stmt.query_map(params![provider, language], |r| r.get::<_, String>(0))?;
        rows.map(|row| Ok(serde_json::from_str(&row?)?)).collect()
    }
    fn find_cached(
        &self,
        provider: &str,
        language: &str,
        query: &Identification,
    ) -> Result<Vec<Candidate>> {
        let mut stmt = self
            .connection
            .prepare("SELECT data FROM cards WHERE provider=?1 AND language=?2 ORDER BY id")?;
        let rows = stmt.query_map(params![provider, language], |row| row.get::<_, String>(0))?;
        query.select_page(rows.map(|row| Ok(serde_json::from_str(&row?)?)))
    }
    fn add(&mut self, copy: &OwnedCopy) -> Result<()> {
        copy.validate()?;
        self.connection.execute(
            "INSERT INTO copies(id,data) VALUES (?1,?2)",
            params![copy.id.to_string(), serde_json::to_string(copy)?],
        )?;
        Ok(())
    }
    fn copies(&self) -> Result<Vec<OwnedCopy>> {
        let mut stmt = self
            .connection
            .prepare("SELECT data FROM copies ORDER BY id")?;
        let rows = stmt.query_map([], |r| r.get::<_, String>(0))?;
        rows.map(|r| Ok(serde_json::from_str(&r?)?)).collect()
    }
    fn move_copy(&mut self, id: &str, folder: Option<&str>) -> Result<()> {
        ensure!(
            folder.is_none_or(|s| !s.trim().is_empty()),
            "Folder cannot be blank"
        );
        let tx = self
            .connection
            .transaction_with_behavior(rusqlite::TransactionBehavior::Immediate)?;
        let data: String =
            tx.query_row("SELECT data FROM copies WHERE id=?1", [id], |r| r.get(0))?;
        let mut copy: OwnedCopy = serde_json::from_str(&data)?;
        copy.folder = folder.map(str::to_owned);
        let changed = tx.execute(
            "UPDATE copies SET data=?1 WHERE id=?2",
            params![serde_json::to_string(&copy)?, id],
        )?;
        ensure!(changed == 1, "Copy not found");
        tx.commit()?;
        Ok(())
    }
    fn remove(&mut self, id: &str) -> Result<()> {
        ensure!(
            self.connection
                .execute("DELETE FROM copies WHERE id=?1", [id])?
                == 1,
            "Copy not found"
        );
        Ok(())
    }
}
