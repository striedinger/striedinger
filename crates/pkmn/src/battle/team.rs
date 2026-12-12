use std::fmt;

use serde::{Deserialize, Deserializer, Serialize};

use super::state::{
    GameType, MAX_ACTIVE, MAX_MOVES, MoveSlot, Pokemon, Side, SideId, StatusState, TeraType,
    Volatiles,
};
use crate::dex::{Dex, HandlerMask, LearnMethod};
use crate::stats::{Boosts, MAX_EV, MAX_IV, MAX_TOTAL_EVS, StatTable, calculate_stats};

pub const MAX_TEAM_SIZE: usize = 6;

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct PokemonSet {
    #[serde(default)]
    pub name: Option<String>,
    pub species: String,
    #[serde(default)]
    pub item: Option<String>,
    #[serde(default)]
    pub ability: Option<String>,
    pub moves: Vec<String>,
    #[serde(default)]
    pub nature: Option<String>,
    #[serde(default)]
    pub evs: StatTable,
    #[serde(default = "max_ivs", deserialize_with = "deserialize_ivs")]
    pub ivs: StatTable,
    #[serde(default = "default_level")]
    pub level: u8,
    #[serde(default)]
    pub tera_type: Option<String>,
}

impl PokemonSet {
    #[must_use]
    pub fn new(species: &str, moves: &[&str]) -> Self {
        Self {
            name: None,
            species: species.to_owned(),
            item: None,
            ability: None,
            moves: moves.iter().map(|&name| name.to_owned()).collect(),
            nature: None,
            evs: StatTable::default(),
            ivs: max_ivs(),
            level: default_level(),
            tera_type: None,
        }
    }

    #[must_use]
    pub fn with_ability(mut self, ability: &str) -> Self {
        self.ability = Some(ability.to_owned());
        self
    }

    #[must_use]
    pub fn with_item(mut self, item: &str) -> Self {
        self.item = Some(item.to_owned());
        self
    }

    #[doc = "# Errors\nReturns the first team validation error for this set and dex."]
    pub fn validate(&self, dex: &Dex) -> Result<(), TeamErrorReason> {
        let pokemon = self.build(dex)?;
        let species = dex.species(pokemon.species);
        if let (Some(allowed), Some(ability)) = (&species.abilities, pokemon.ability)
            && !allowed.contains(&ability)
        {
            return Err(TeamErrorReason::IllegalAbility(
                self.ability.clone().unwrap_or_default(),
            ));
        }
        if let Some(level) = species.evo_level
            && self.level < level
        {
            return Err(TeamErrorReason::BelowEvolutionLevel(level));
        }
        for (name, (_, move_slot)) in self.moves.iter().zip(pokemon.moves()) {
            let line = std::iter::successors(Some(species), |stage| {
                stage.prevo.map(|prevo| dex.species(prevo))
            });
            let mut known = line
                .filter_map(|stage| stage.learn_sources(move_slot.id))
                .peekable();
            if known.peek().is_none() {
                return Err(TeamErrorReason::CannotLearn(name.clone()));
            }
            let earliest_level = known
                .flatten()
                .map(|source| match source.method {
                    LearnMethod::LevelUp(level) => level,
                    LearnMethod::Machine
                    | LearnMethod::Tutor
                    | LearnMethod::Egg
                    | LearnMethod::Event => 1,
                })
                .min();
            if let Some(level) = earliest_level
                && level > self.level
            {
                return Err(TeamErrorReason::LearnedAtLevel {
                    name: name.clone(),
                    level,
                });
            }
        }
        Ok(())
    }

    #[doc = "# Errors\nReturns an error if the set is invalid or its entries cannot be resolved in the dex."]
    pub fn build(&self, dex: &Dex) -> Result<Pokemon, TeamErrorReason> {
        let species_id = dex
            .species_id(&self.species)
            .ok_or_else(|| TeamErrorReason::UnknownSpecies(self.species.clone()))?;
        if !(1..=100).contains(&self.level) {
            return Err(TeamErrorReason::Level(self.level));
        }
        if self.moves.is_empty() || self.moves.len() > MAX_MOVES {
            return Err(TeamErrorReason::MoveCount(self.moves.len()));
        }
        if self.ivs.max() > MAX_IV {
            return Err(TeamErrorReason::Iv);
        }
        if self.evs.max() > MAX_EV || self.evs.total() > MAX_TOTAL_EVS {
            return Err(TeamErrorReason::Ev);
        }
        let mut move_slots = [None; MAX_MOVES];
        for (slot, name) in self.moves.iter().enumerate() {
            let id = dex
                .move_id(name)
                .ok_or_else(|| TeamErrorReason::UnknownMove(name.clone()))?;
            if move_slots
                .iter()
                .flatten()
                .any(|known: &MoveSlot| known.id == id)
            {
                return Err(TeamErrorReason::DuplicateMove(name.clone()));
            }
            let max_pp = u8::try_from(u16::from(dex.move_data(id).pp) * 8 / 5).unwrap_or(u8::MAX);
            move_slots[slot] = Some(MoveSlot {
                id,
                pp: max_pp,
                max_pp,
            });
        }
        let ability = resolve_name(
            self.ability.as_deref(),
            |name| dex.ability_id(name),
            TeamErrorReason::UnknownAbility,
        )?;
        let item = resolve_name(
            self.item.as_deref(),
            |name| dex.item_id(name),
            TeamErrorReason::UnknownItem,
        )?;
        let nature = resolve_name(
            self.nature.as_deref(),
            |name| dex.nature_id(name),
            TeamErrorReason::UnknownNature,
        )?
        .and_then(|id| dex.nature(id).nature);
        let species = dex.species(species_id);
        let tera_type = match self.tera_type.as_deref() {
            Some(name) if name.eq_ignore_ascii_case("stellar") => TeraType::Stellar,
            Some(name) => TeraType::Type(
                dex.type_id(name)
                    .ok_or_else(|| TeamErrorReason::UnknownType(name.to_owned()))?,
            ),
            None => TeraType::Type(species.primary_type),
        };
        let stats = calculate_stats(
            &species.base_stats,
            &self.ivs,
            &self.evs,
            self.level,
            nature,
        );
        Ok(Pokemon {
            species: species_id,
            level: self.level,
            primary_type: species.primary_type,
            secondary_type: species.secondary_type,
            stats,
            hp: stats.hp,
            move_slots,
            ability,
            item,
            status: None,
            status_state: StatusState::default(),
            boosts: Boosts::default(),
            volatiles: Volatiles::default(),
            active_turns: 0,
            switched_in: 0,
            speed: u32::from(stats.speed),
            tera_type,
            terastallized: false,
            stellar_boosted_types: 0,
            mask: HandlerMask::default(),
        }
        .with_mask(dex))
    }
}

fn resolve_name<Id>(
    name: Option<&str>,
    find: impl Fn(&str) -> Option<Id>,
    unknown: fn(String) -> TeamErrorReason,
) -> Result<Option<Id>, TeamErrorReason> {
    name.map(|name| find(name).ok_or_else(|| unknown(name.to_owned())))
        .transpose()
}

fn default_level() -> u8 {
    100
}

fn max_ivs() -> StatTable {
    StatTable::uniform(MAX_IV)
}

fn deserialize_ivs<'de, D: Deserializer<'de>>(deserializer: D) -> Result<StatTable, D::Error> {
    #[derive(Deserialize)]
    #[serde(deny_unknown_fields)]
    struct PartialIvs {
        hp: Option<u16>,
        atk: Option<u16>,
        def: Option<u16>,
        spa: Option<u16>,
        spd: Option<u16>,
        spe: Option<u16>,
    }
    let partial = PartialIvs::deserialize(deserializer)?;
    Ok(StatTable {
        hp: partial.hp.unwrap_or(MAX_IV),
        attack: partial.atk.unwrap_or(MAX_IV),
        defense: partial.def.unwrap_or(MAX_IV),
        special_attack: partial.spa.unwrap_or(MAX_IV),
        special_defense: partial.spd.unwrap_or(MAX_IV),
        speed: partial.spe.unwrap_or(MAX_IV),
    })
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct TeamError {
    pub side: SideId,
    pub slot: Option<usize>,
    pub reason: TeamErrorReason,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub enum TeamErrorReason {
    Empty,
    TooLarge(usize),
    UnknownSpecies(String),
    UnknownMove(String),
    UnknownAbility(String),
    UnknownItem(String),
    UnknownNature(String),
    UnknownType(String),
    MoveCount(usize),
    DuplicateMove(String),
    Level(u8),
    Iv,
    Ev,
    CannotLearn(String),
    IllegalAbility(String),
    BelowEvolutionLevel(u8),
    LearnedAtLevel { name: String, level: u8 },
}

impl fmt::Display for TeamError {
    fn fmt(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(formatter, "{:?} team", self.side)?;
        if let Some(slot) = self.slot {
            write!(formatter, " slot {slot}")?;
        }
        match &self.reason {
            TeamErrorReason::Empty => write!(formatter, " is empty"),
            TeamErrorReason::TooLarge(count) => {
                write!(
                    formatter,
                    " has {count} members; the limit is {MAX_TEAM_SIZE}"
                )
            }
            TeamErrorReason::UnknownSpecies(name) => {
                write!(formatter, ": unknown species {name:?}")
            }
            TeamErrorReason::UnknownMove(name) => write!(formatter, ": unknown move {name:?}"),
            TeamErrorReason::UnknownAbility(name) => {
                write!(formatter, ": unknown ability {name:?}")
            }
            TeamErrorReason::UnknownItem(name) => write!(formatter, ": unknown item {name:?}"),
            TeamErrorReason::UnknownNature(name) => write!(formatter, ": unknown nature {name:?}"),
            TeamErrorReason::UnknownType(name) => write!(formatter, ": unknown Tera type {name:?}"),
            TeamErrorReason::MoveCount(count) => {
                write!(formatter, " has {count} moves; it needs 1 to {MAX_MOVES}")
            }
            TeamErrorReason::DuplicateMove(name) => {
                write!(formatter, " lists {name:?} more than once")
            }
            TeamErrorReason::Level(level) => {
                write!(formatter, " has level {level}; it must be 1 to 100")
            }
            TeamErrorReason::Iv => write!(formatter, " has an IV above {MAX_IV}"),
            TeamErrorReason::Ev => write!(
                formatter,
                " has an EV above {MAX_EV} or more than {MAX_TOTAL_EVS} in total"
            ),
            TeamErrorReason::CannotLearn(name) => write!(formatter, " can't learn {name:?}"),
            TeamErrorReason::IllegalAbility(name) => {
                write!(formatter, " can't have the ability {name:?}")
            }
            TeamErrorReason::BelowEvolutionLevel(level) => {
                write!(formatter, " evolves at level {level}, above the set's")
            }
            TeamErrorReason::LearnedAtLevel { name, level } => {
                write!(formatter, " learns {name:?} only at level {level}")
            }
        }
    }
}

impl std::error::Error for TeamError {}

pub(crate) fn build_side(
    dex: &Dex,
    side: SideId,
    sets: &[PokemonSet],
    game_type: GameType,
) -> Result<Side, TeamError> {
    let team_error = |slot, reason| TeamError { side, slot, reason };
    if sets.is_empty() {
        return Err(team_error(None, TeamErrorReason::Empty));
    }
    if sets.len() > MAX_TEAM_SIZE {
        return Err(team_error(None, TeamErrorReason::TooLarge(sets.len())));
    }
    let team = sets
        .iter()
        .enumerate()
        .map(|(slot, set)| {
            set.build(dex)
                .map_err(|reason| team_error(Some(slot), reason))
        })
        .collect::<Result<_, _>>()?;
    let switch_order = (0..sets.len()).collect();
    let active = [0, 1, 2]
        .map(|index| (index < sets.len().min(game_type.active_per_side())).then_some(index));
    Ok(Side {
        team,
        active,
        conditions: Vec::new(),
        switch_flag: [false; MAX_ACTIVE],
        baton_pass: [false; MAX_ACTIVE],
        can_terastallize: true,
        switch_order,
    })
}
