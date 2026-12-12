use crate::{Card, OwnedCopy};
use serde::Serialize;
use std::collections::HashMap;
use uuid::Uuid;

#[derive(Debug, Serialize)]
pub struct Group {
    pub card: Card,
    pub variant: String,
    pub condition: String,
    pub folder: Option<String>,
    pub quantity: usize,
    pub copy_ids: Vec<Uuid>,
}

#[must_use]
pub fn group_copies(copies: Vec<OwnedCopy>) -> Vec<Group> {
    let mut groups: Vec<Group> = Vec::new();
    let mut positions = HashMap::new();
    for copy in copies {
        let key = (
            copy.card.provider.clone(),
            copy.card.language.clone(),
            copy.card.id.clone(),
            copy.variant.clone(),
            copy.condition.clone(),
            copy.folder.clone(),
        );
        let index = *positions.entry(key).or_insert_with(|| {
            groups.push(Group {
                card: copy.card.clone(),
                variant: copy.variant.clone(),
                condition: copy.condition.clone(),
                folder: copy.folder.clone(),
                quantity: 0,
                copy_ids: vec![],
            });
            groups.len() - 1
        });
        groups[index].quantity += 1;
        groups[index].copy_ids.push(copy.id);
    }
    groups
}
