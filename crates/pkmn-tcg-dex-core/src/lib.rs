pub mod grouping;
pub mod identification;

use anyhow::{Context, Result, bail, ensure};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq)]
pub struct Card {
    pub provider: String,
    pub id: String,
    pub language: String,
    pub name: String,
    pub set_id: String,
    pub set_name: String,
    pub number: String,
    pub description: String,
    pub moves: Vec<String>,
    pub variants: Vec<String>,
    pub image_url: Option<String>,
}

impl Card {
    #[doc = "# Errors\nReturns an error if any required card identity field is blank."]
    pub fn validate(&self) -> Result<()> {
        for value in [
            &self.provider,
            &self.id,
            &self.language,
            &self.name,
            &self.set_id,
            &self.number,
        ] {
            ensure!(
                !value.trim().is_empty(),
                "Card identity fields cannot be empty"
            );
        }
        Ok(())
    }
}

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq)]
pub struct OwnedCopy {
    pub id: Uuid,
    pub card: Card,
    pub variant: String,
    pub condition: String,
    pub folder: Option<String>,
    pub notes: String,
}

impl OwnedCopy {
    #[doc = "# Errors\nReturns an error if the card or its copy metadata fails validation."]
    pub fn new(
        card: Card,
        variant: String,
        condition: String,
        folder: Option<String>,
        notes: String,
    ) -> Result<Self> {
        let copy = Self {
            id: Uuid::new_v4(),
            card,
            variant,
            condition,
            folder,
            notes,
        };
        copy.validate()?;
        Ok(copy)
    }

    #[doc = "# Errors\nReturns an error for invalid card identity or missing variant, language, condition or folder text."]
    pub fn validate(&self) -> Result<()> {
        self.card.validate()?;
        ensure!(!self.variant.trim().is_empty(), "Variant cannot be empty");
        ensure!(
            self.card.variants.contains(&self.variant),
            "Variant is not available for this card"
        );
        ensure!(
            !self.condition.trim().is_empty(),
            "Condition cannot be empty"
        );
        ensure!(
            self.folder.as_ref().is_none_or(|f| !f.trim().is_empty()),
            "Folder cannot be blank"
        );
        Ok(())
    }
}

pub trait Catalog {
    fn provider(&self) -> &str;
    #[doc = "# Errors\nReturns an error if the provider cannot resolve the requested card."]
    fn lookup(&self, language: &str, id: &str) -> Result<Card>;
    #[doc = "# Errors\nReturns an error if the provider cannot search the catalog or does not support identification."]
    fn find(
        &self,
        _language: &str,
        _query: &identification::Identification,
    ) -> Result<Vec<identification::Candidate>> {
        bail!("This catalog does not support identification")
    }
}

pub trait CollectionStore {
    #[doc = "# Errors\nReturns an error if the card cannot be persisted in the cache."]
    fn cache(&mut self, card: &Card) -> Result<()>;
    #[doc = "# Errors\nReturns an error if the cache cannot be queried or the stored card is invalid."]
    fn cached(&self, provider: &str, language: &str, id: &str) -> Result<Option<Card>>;
    #[doc = "# Errors\nReturns an error if cached cards cannot be read or decoded."]
    fn cached_cards(&self, provider: &str, language: &str) -> Result<Vec<Card>>;
    #[doc = "# Errors\nReturns an error if the local identification search fails."]
    fn find_cached(
        &self,
        provider: &str,
        language: &str,
        query: &identification::Identification,
    ) -> Result<Vec<identification::Candidate>> {
        let cards = self.cached_cards(provider, language)?;
        query.select_page(cards.into_iter().map(|card| Ok(card.into())))
    }
    #[doc = "# Errors\nReturns an error if the copy cannot be stored."]
    fn add(&mut self, copy: &OwnedCopy) -> Result<()>;
    #[doc = "# Errors\nReturns an error if the collection cannot be read or decoded."]
    fn copies(&self) -> Result<Vec<OwnedCopy>>;
    #[doc = "# Errors\nReturns an error if the copy cannot be moved to the requested folder."]
    fn move_copy(&mut self, id: &str, folder: Option<&str>) -> Result<()>;
    #[doc = "# Errors\nReturns an error if the specified copy cannot be removed."]
    fn remove(&mut self, id: &str) -> Result<()>;
}

#[doc = "# Errors\nReturns an error if the cache lookup fails, an offline card is missing or the provider cannot supply the card."]
pub fn preview(
    catalog: &impl Catalog,
    store: &mut impl CollectionStore,
    language: &str,
    id: &str,
    offline: bool,
) -> Result<Card> {
    if let Some(card) = store.cached(catalog.provider(), language, id)? {
        return Ok(card);
    }
    ensure!(!offline, "Card is not cached; run lookup online first");
    refresh(catalog, store, language, id)
}

#[doc = "# Errors\nReturns an error if fetching, validating or caching the provider response fails."]
pub fn refresh(
    catalog: &impl Catalog,
    store: &mut impl CollectionStore,
    language: &str,
    id: &str,
) -> Result<Card> {
    let card = catalog.lookup(language, id)?;
    card.validate()?;
    ensure!(
        card.provider == catalog.provider() && card.id == id && card.language == language,
        "Catalog returned a different card"
    );
    store.cache(&card)?;
    Ok(card)
}

#[derive(Default)]
pub struct Query {
    pub text: String,
    pub set: Option<String>,
    pub folder: Option<String>,
    pub language: Option<String>,
    pub variant: Option<String>,
    pub condition: Option<String>,
    pub descending: bool,
}

#[must_use]
pub fn search(mut copies: Vec<OwnedCopy>, query: &Query) -> Vec<OwnedCopy> {
    let needle = query.text.to_lowercase();
    copies.retain(|c| {
        query.set.as_ref().is_none_or(|s| s == &c.card.set_id)
            && query
                .folder
                .as_ref()
                .is_none_or(|f| Some(f) == c.folder.as_ref())
            && query
                .language
                .as_ref()
                .is_none_or(|l| l == &c.card.language)
            && query.variant.as_ref().is_none_or(|v| v == &c.variant)
            && query
                .condition
                .as_ref()
                .is_none_or(|condition| condition == &c.condition)
            && (needle.is_empty()
                || format!(
                    "{} {} {} {}",
                    c.card.name,
                    c.card.description,
                    c.card.moves.join(" "),
                    c.notes
                )
                .to_lowercase()
                .contains(&needle))
    });
    copies.sort_by_cached_key(|c| {
        (
            c.card.name.to_lowercase(),
            c.card.set_id.clone(),
            c.card.number.clone(),
            c.id,
        )
    });
    if query.descending {
        copies.reverse();
    }
    copies
}

#[doc = "# Errors\nReturns an error if the provider response lacks required card fields or has invalid identity data."]
pub fn normalize_tcgdex(language: &str, raw: &serde_json::Value) -> Result<Card> {
    let required = |value: &serde_json::Value| {
        value
            .as_str()
            .map(str::to_owned)
            .context("Incomplete catalog record")
    };
    let card = Card {
        provider: "tcgdex".into(),
        id: required(&raw["id"])?,
        language: language.into(),
        name: required(&raw["name"])?,
        set_id: required(&raw["set"]["id"])?,
        set_name: required(&raw["set"]["name"])?,
        number: required(&raw["localId"])?,
        description: raw["description"].as_str().unwrap_or_default().into(),
        moves: raw["attacks"]
            .as_array()
            .into_iter()
            .flatten()
            .map(|a| {
                format!(
                    "{} {}",
                    a["name"].as_str().unwrap_or_default(),
                    a["effect"].as_str().unwrap_or_default()
                )
            })
            .collect(),
        variants: raw["variants"]
            .as_object()
            .into_iter()
            .flatten()
            .filter(|(_, v)| v.as_bool() == Some(true))
            .map(|(k, _)| k.clone())
            .collect(),
        image_url: raw["image"].as_str().map(|s| format!("{s}/high.webp")),
    };
    card.validate()?;
    Ok(card)
}
