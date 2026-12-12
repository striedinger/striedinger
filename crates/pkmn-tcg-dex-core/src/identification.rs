use crate::{Card, Catalog, CollectionStore};
use anyhow::{Result, ensure};
use serde::{Deserialize, Serialize};

#[derive(Clone, Debug)]
pub struct Identification {
    pub name: Option<String>,
    pub set: Option<String>,
    pub number: Option<String>,
    pub page: u32,
}

impl Default for Identification {
    fn default() -> Self {
        Self {
            name: None,
            set: None,
            number: None,
            page: 1,
        }
    }
}

impl Identification {
    pub const PAGE_SIZE: usize = 20;

    #[doc = "# Errors\nReturns an error if the identifying fields do not describe a valid card search."]
    pub fn validate(&self) -> Result<()> {
        ensure!(
            self.page > 0 && self.page <= 10_000,
            "Page must be between 1 and 10000"
        );
        for value in [&self.name, &self.set, &self.number].into_iter().flatten() {
            ensure!(!value.trim().is_empty(), "Search fields cannot be blank");
        }
        ensure!(
            self.name.is_some() || (self.set.is_some() && self.number.is_some()),
            "Supply a name or both --set and --number"
        );
        ensure!(
            self.number.is_none() || self.set.is_some(),
            "Collector number requires --set"
        );
        Ok(())
    }

    #[must_use]
    pub fn matches(&self, candidate: &Candidate) -> bool {
        self.matcher()(candidate)
    }

    fn matcher(&self) -> impl Fn(&Candidate) -> bool {
        let name = self.name.as_ref().map(|name| name.trim().to_lowercase());
        let number = self.number.as_deref().map(normalize_number);
        move |candidate| {
            self.set.as_ref().is_none_or(|set| set == &candidate.set_id)
                && number.is_none_or(|n| n == normalize_number(&candidate.number))
                && name
                    .as_ref()
                    .is_none_or(|n| candidate.name.to_lowercase().contains(n))
        }
    }

    #[doc = "# Errors\nReturns an error for invalid search criteria or pagination."]
    pub fn select_page(
        &self,
        candidates: impl IntoIterator<Item = Result<Candidate>>,
    ) -> Result<Vec<Candidate>> {
        self.validate()?;
        let matches = self.matcher();
        let mut skip = (self.page as usize - 1) * Self::PAGE_SIZE;
        let mut page = Vec::new();
        for candidate in candidates {
            let candidate = candidate?;
            if !matches(&candidate) {
                continue;
            }
            if skip > 0 {
                skip -= 1;
                continue;
            }
            page.push(candidate);
            if page.len() == Self::PAGE_SIZE {
                break;
            }
        }
        Ok(page)
    }
}

#[must_use]
pub fn normalize_number(number: &str) -> &str {
    let number = number.split('/').next().unwrap_or_default().trim();
    if !number.is_empty() && number.bytes().all(|b| b.is_ascii_digit()) {
        let normalized = number.trim_start_matches('0');
        if normalized.is_empty() {
            "0"
        } else {
            normalized
        }
    } else {
        number
    }
}

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq)]
pub struct Candidate {
    pub id: String,
    pub name: String,
    pub set_id: String,
    pub number: String,
}

impl From<Card> for Candidate {
    fn from(card: Card) -> Self {
        Self {
            id: card.id,
            name: card.name,
            set_id: card.set_id,
            number: card.number,
        }
    }
}

#[doc = "# Errors\nReturns an error if catalog or cache access fails or the identification request is invalid."]
pub fn identify(
    catalog: &impl Catalog,
    store: &impl CollectionStore,
    language: &str,
    query: &Identification,
    offline: bool,
) -> Result<Vec<Candidate>> {
    query.validate()?;
    if !offline {
        return catalog.find(language, query);
    }
    store.find_cached(catalog.provider(), language, query)
}
