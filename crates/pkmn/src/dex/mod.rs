mod handlers;
mod source;

use std::collections::HashMap;
use std::fmt;
use std::hash::{BuildHasherDefault, Hasher};

use serde::{Deserialize, Serialize};

pub use handlers::{
    AbilityData, Condition, ConditionSource, Handler, HandlerMask, HandlerSource, ItemData,
};
pub use source::{
    AbilitySource, Accuracy, CallsMove, ClearSideConditionsSource, DexSource, Grounded, ItemEffect,
    ItemSource, MoveFlags, MoveSource, Multihit, NatureSource, PseudoWeatherSource, ScreenSource,
    SecondarySource, SelfEffectSource, SelfSwitch, SideConditionSource, SpeciesSource,
    SwitchInBoostsSource, SwitchInDamageSource, SwitchInStatusSource, TerrainMoveModifierSource,
    TerrainSource, TypeSource, WeatherDefenseBoostSource, WeatherSource,
};

use crate::stats::{Boosts, MODIFIER_SCALE, Nature, Stat, StatTable};

pub const MAX_TYPES: usize = 32;

macro_rules! id_type {
    ($(#[$meta:meta])* $name:ident($repr:ty)) => {
        $(#[$meta])*
        #[derive(Clone, Copy, Debug, PartialEq, Eq, Hash, PartialOrd, Ord, Serialize, Deserialize)]
        #[serde(transparent)]
        pub struct $name(pub $repr);

        impl $name {
            #[must_use]
            pub fn index(self) -> usize {
                usize::from(self.0)
            }

            fn from_index(index: usize) -> Option<Self> {
                <$repr>::try_from(index).ok().map(Self)
            }
        }
    };
}

id_type!(TypeId(u8));
id_type!(WeatherId(u8));
id_type!(NatureId(u8));
id_type!(SpeciesId(u16));
id_type!(MoveId(u16));
id_type!(AbilityId(u16));
id_type!(ItemId(u16));
id_type!(SideConditionId(u8));
id_type!(TerrainId(u8));
id_type!(PseudoWeatherId(u8));

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(from = "(u16, u16)", into = "(u16, u16)")]
pub struct Fraction {
    pub numerator: u16,
    pub denominator: u16,
}

impl From<(u16, u16)> for Fraction {
    fn from((numerator, denominator): (u16, u16)) -> Self {
        Self {
            numerator,
            denominator,
        }
    }
}

impl From<Fraction> for (u16, u16) {
    fn from(fraction: Fraction) -> Self {
        (fraction.numerator, fraction.denominator)
    }
}

impl Fraction {
    #[must_use]
    pub fn to_modifier(self) -> u32 {
        u32::from(self.numerator) * MODIFIER_SCALE / u32::from(self.denominator)
    }

    #[must_use]
    pub fn of_rounded(self, value: u32) -> u32 {
        let numerator = u64::from(value) * u64::from(self.numerator) * 2;
        let denominator = u64::from(self.denominator) * 2;
        crate::stats::saturate_u32((numerator + u64::from(self.denominator)) / denominator)
    }

    #[must_use]
    pub fn of_floored(self, value: u32) -> u32 {
        crate::stats::saturate_u32(
            u64::from(value) * u64::from(self.numerator) / u64::from(self.denominator),
        )
    }

    #[must_use]
    pub fn covers(self, value: u16, total: u16) -> bool {
        u32::from(value) * u32::from(self.denominator)
            <= u32::from(total) * u32::from(self.numerator)
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash, Serialize, Deserialize)]
pub enum Status {
    #[serde(rename = "brn")]
    Burn,
    #[serde(rename = "par")]
    Paralysis,
    #[serde(rename = "psn")]
    Poison,
    #[serde(rename = "tox")]
    Toxic,
    #[serde(rename = "slp")]
    Sleep,
    #[serde(rename = "frz")]
    Freeze,
}

impl Status {
    pub const ALL: [Self; 6] = [
        Self::Burn,
        Self::Paralysis,
        Self::Poison,
        Self::Toxic,
        Self::Sleep,
        Self::Freeze,
    ];

    #[must_use]
    pub fn id(self) -> &'static str {
        match self {
            Self::Burn => "brn",
            Self::Paralysis => "par",
            Self::Poison => "psn",
            Self::Toxic => "tox",
            Self::Sleep => "slp",
            Self::Freeze => "frz",
        }
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum VolatileStatus {
    Confusion,
    Flinch,
    Protect,
    Substitute,
    #[serde(rename = "lockedmove")]
    LockedMove,
    #[serde(rename = "followme")]
    FollowMe,
    #[serde(rename = "helpinghand")]
    HelpingHand,
    #[serde(rename = "leechseed")]
    LeechSeed,
    Taunt,
    Encore,
    Disable,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub enum MoveCategory {
    Physical,
    Special,
    Status,
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
pub enum MoveTarget {
    #[default]
    #[serde(rename = "normal")]
    Normal,
    #[serde(rename = "self")]
    User,
    #[serde(rename = "foeSide")]
    FoeSide,
    #[serde(rename = "allySide")]
    AllySide,
    #[serde(rename = "allAdjacentFoes")]
    AllAdjacentFoes,
    #[serde(rename = "allAdjacent")]
    AllAdjacent,
    #[serde(rename = "randomNormal")]
    RandomNormal,
    #[serde(rename = "adjacentAlly")]
    AdjacentAlly,
}

impl MoveTarget {
    #[must_use]
    pub fn needs_choice(self) -> bool {
        matches!(self, Self::Normal | Self::AdjacentAlly)
    }

    #[must_use]
    pub fn hits_others(self) -> bool {
        matches!(
            self,
            Self::Normal | Self::AllAdjacentFoes | Self::AllAdjacent | Self::RandomNormal
        )
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct HitRange {
    pub min: u8,
    pub max: u8,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Recoil {
    DamageDealt(Fraction),
    Struggle,
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct MoveEffect {
    pub boosts: Option<Boosts>,
    pub status: Option<Status>,
    pub volatile_status: Option<VolatileStatus>,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Secondary {
    pub chance: Option<u8>,
    pub effect: MoveEffect,
    pub self_boosts: Option<Boosts>,
}

#[derive(Clone, Debug)]
pub struct TypeData {
    pub name: String,
    pub status_immunities: Vec<Status>,
    pub weather_immunities: Vec<WeatherId>,
    pub thaws_frozen_targets: bool,
    pub prankster_immune: bool,
}

#[derive(Clone, Debug)]
pub struct PseudoWeatherData {
    pub name: String,
    pub duration: u8,
    pub reverses_speed: bool,
    pub ends_when_repeated: bool,
    pub residual_order: Option<u8>,
    pub residual_sub_order: u8,
}

#[derive(Clone, Debug)]
pub struct WeatherData {
    pub name: String,
    pub duration: u8,
    pub damage_modifiers: Vec<(TypeId, u32)>,
    pub residual_damage: Option<Fraction>,
    pub defense_boosts: Vec<WeatherDefenseBoost>,
    pub prevents_statuses: Vec<Status>,
}

#[derive(Clone, Copy, Debug)]
pub struct WeatherDefenseBoost {
    pub type_id: TypeId,
    pub stat: Stat,
    pub modifier: u32,
}

#[derive(Clone, Debug)]
pub struct TerrainData {
    pub name: String,
    pub duration: u8,
    pub grounded_type: TypeId,
    pub base_power_modifiers: Vec<(TypeId, u32)>,
    pub target_base_power_modifiers: Vec<(TypeId, u32)>,
    pub residual_heal: Option<Fraction>,
    pub prevents_statuses: Vec<Status>,
    pub prevents_volatiles: Vec<VolatileStatus>,
    pub blocks_priority: bool,
    pub move_base_power_modifiers: Vec<(MoveId, u32, Grounded)>,
}

#[derive(Clone, Debug, Default)]
pub struct Charge {
    pub boosts: Option<Boosts>,
    pub skipped_in: Vec<WeatherId>,
    pub semi_invulnerable: bool,
}

#[derive(Clone, Debug, Default)]
pub struct Clears {
    pub user: Vec<SideConditionId>,
    pub target: Vec<SideConditionId>,
    pub terrain: bool,
    pub user_volatiles: Vec<VolatileStatus>,
}

#[derive(Clone, Debug)]
pub struct SideConditionData {
    pub name: String,
    pub duration: Option<u8>,
    pub switch_in_damage: Option<SwitchInDamage>,
    pub switch_in_status: Option<SwitchInStatus>,
    pub switch_in_boosts: Option<SwitchInBoosts>,
    pub screen: Option<Screen>,
    pub residual_sub_order: u8,
    pub residual_order: Option<u8>,
    pub blocks_spread_moves: bool,
}

impl SideConditionData {
    #[must_use]
    pub fn max_layers(&self) -> u8 {
        let damage = self
            .switch_in_damage
            .as_ref()
            .map_or(1, |damage| damage.layers.len());
        let status = self
            .switch_in_status
            .as_ref()
            .map_or(1, |status| status.layers.len());
        u8::try_from(damage.max(status)).unwrap_or(u8::MAX)
    }
}

#[derive(Clone, Debug)]
pub struct SwitchInStatus {
    pub layers: Vec<Status>,
    pub grounded_type: Option<TypeId>,
    pub absorbed_by: Option<TypeId>,
    pub ignored_by: Vec<TypeId>,
}

#[derive(Clone, Debug)]
pub struct SwitchInBoosts {
    pub boosts: Boosts,
    pub grounded_type: Option<TypeId>,
}

#[derive(Clone, Debug)]
pub struct SwitchInDamage {
    pub layers: Vec<Fraction>,
    pub type_id: Option<TypeId>,
    pub grounded_type: Option<TypeId>,
}

#[derive(Clone, Copy, Debug)]
pub struct Screen {
    pub category: MoveCategory,
    pub modifier: u32,
    pub doubles_modifier: u32,
}

#[derive(Clone, Debug)]
pub struct NatureData {
    pub name: String,
    pub nature: Option<Nature>,
}

#[derive(Clone, Debug)]
pub struct SpeciesData {
    pub name: String,
    pub primary_type: TypeId,
    pub secondary_type: Option<TypeId>,
    pub base_stats: StatTable,
    pub learnset: Option<Vec<(MoveId, Vec<LearnSource>)>>,
    pub abilities: Option<Vec<AbilityId>>,
    pub prevo: Option<SpeciesId>,
    pub evo_level: Option<u8>,
}

impl SpeciesData {
    #[must_use]
    pub fn learn_sources(&self, move_id: MoveId) -> Option<&[LearnSource]> {
        let Some(learnset) = &self.learnset else {
            return Some(&[]);
        };
        learnset
            .binary_search_by_key(&move_id, |(id, _)| *id)
            .ok()
            .map(|index| learnset[index].1.as_slice())
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct LearnSource {
    pub generation: u8,
    pub method: LearnMethod,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum LearnMethod {
    LevelUp(u8),
    Machine,
    Tutor,
    Egg,
    Event,
}

impl LearnSource {
    fn parse(source: &str, owner: &str) -> Result<Self, DexError> {
        let invalid = || {
            DexError::invalid(
                owner,
                "learnset sources look like 9L15, 9M, 9T, 9E, or 9S0, for generations 1 to 9",
            )
        };
        let split = source
            .find(|character: char| !character.is_ascii_digit())
            .ok_or_else(invalid)?;
        let (generation, rest) = source.split_at(split);
        let generation: u8 = generation.parse().map_err(|_| invalid())?;
        if !(1..=9).contains(&generation) {
            return Err(invalid());
        }
        let mut characters = rest.chars();
        let letter = characters.next().ok_or_else(invalid)?;
        let detail = characters.as_str();
        let method = match (letter, detail) {
            ('L', level) => match level.parse::<u8>() {
                Ok(level @ 1..=100) => LearnMethod::LevelUp(level),
                _ => return Err(invalid()),
            },
            ('M', "") => LearnMethod::Machine,
            ('T', "") => LearnMethod::Tutor,
            ('E', "") => LearnMethod::Egg,
            ('S', index) if index.parse::<u32>().is_ok() => LearnMethod::Event,
            _ => return Err(invalid()),
        };
        Ok(Self { generation, method })
    }
}

#[derive(Clone, Debug)]
pub struct MoveData {
    pub id: MoveId,
    pub name: String,
    pub move_type: Option<TypeId>,
    pub category: MoveCategory,
    pub base_power: u16,
    pub accuracy: Option<u8>,
    pub pp: u8,
    pub priority: i8,
    pub target: MoveTarget,
    pub crit_ratio: u8,
    pub multihit: HitRange,
    pub drain: Option<Fraction>,
    pub recoil: Option<Recoil>,
    pub flags: MoveFlags,
    pub ignore_immunity: bool,
    pub primary: MoveEffect,
    pub weather: Option<WeatherId>,
    pub heal: Option<Fraction>,
    pub self_boosts: Option<Boosts>,
    pub secondaries: Vec<Secondary>,
    pub side_condition: Option<SideConditionId>,
    pub stalling_move: bool,
    pub self_switch: bool,
    pub copies_volatiles: bool,
    pub item_effect: Option<ItemEffect>,
    pub force_switch: bool,
    pub terrain: Option<TerrainId>,
    pub charge: Option<Charge>,
    pub clears: Clears,
    pub self_volatile: Option<VolatileStatus>,
    pub substitute_blocks_boosts: bool,
    pub calls: Option<CallsMove>,
    pub sleep_usable: bool,
    pub guard: bool,
    pub pseudo_weather: Option<PseudoWeatherId>,
    pub fails_unless_target_attacks: bool,
    pub fails_against_type: Option<TypeId>,
}

impl MoveData {
    #[must_use]
    pub fn is_damaging(&self) -> bool {
        self.category != MoveCategory::Status
    }
}

pub type TypeModifier = Option<i8>;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
enum Matchup {
    Neutral,
    SuperEffective,
    NotVeryEffective,
    NoEffect,
}

#[derive(Clone, Debug)]
pub struct Dex {
    types: Vec<TypeData>,
    matchups: Vec<Matchup>,
    weathers: Vec<WeatherData>,
    natures: Vec<NatureData>,
    species: Vec<SpeciesData>,
    moves: Vec<MoveData>,
    abilities: Vec<AbilityData>,
    items: Vec<ItemData>,
    side_conditions: Vec<SideConditionData>,
    terrains: Vec<TerrainData>,
    pseudo_weathers: Vec<PseudoWeatherData>,
    type_ids: NameMap<TypeId>,
    weather_ids: NameMap<WeatherId>,
    nature_ids: NameMap<NatureId>,
    species_ids: NameMap<SpeciesId>,
    move_ids: NameMap<MoveId>,
    ability_ids: NameMap<AbilityId>,
    item_ids: NameMap<ItemId>,
    side_condition_ids: NameMap<SideConditionId>,
    terrain_ids: NameMap<TerrainId>,
    pseudo_weather_ids: NameMap<PseudoWeatherId>,
    struggle: MoveId,
}

#[derive(Clone, Copy, Debug)]
struct FnvHasher(u64);

impl Default for FnvHasher {
    fn default() -> Self {
        Self(0xcbf2_9ce4_8422_2325)
    }
}

impl Hasher for FnvHasher {
    fn finish(&self) -> u64 {
        self.0
    }

    fn write(&mut self, bytes: &[u8]) {
        for &byte in bytes {
            self.0 = (self.0 ^ u64::from(byte)).wrapping_mul(0x0100_0000_01b3);
        }
    }
}

type NameMap<Id> = HashMap<String, Id, BuildHasherDefault<FnvHasher>>;

const INLINE_ID_LENGTH: usize = 64;

fn lookup<Id: Copy>(ids: &NameMap<Id>, name: &str) -> Option<Id> {
    let mut buffer = [0_u8; INLINE_ID_LENGTH];
    let mut length = 0;
    for byte in name.bytes().filter(u8::is_ascii_alphanumeric) {
        if length == INLINE_ID_LENGTH {
            return ids.get(&to_id(name)).copied();
        }
        buffer[length] = byte.to_ascii_lowercase();
        length += 1;
    }
    let key = std::str::from_utf8(&buffer[..length]).ok()?;
    ids.get(key).copied()
}

#[must_use]
pub fn to_id(name: &str) -> String {
    name.chars()
        .filter(char::is_ascii_alphanumeric)
        .map(|character| character.to_ascii_lowercase())
        .collect()
}

impl Dex {
    #[doc = "# Errors\nReturns an error if the JSON cannot be decoded or the resulting dex fails validation."]
    pub fn from_json(json: &str) -> Result<Self, DexError> {
        let source: DexSource = serde_json::from_str(json).map_err(DexError::Json)?;
        Self::from_source(&source)
    }

    #[doc = "# Errors\nReturns an error for invalid dex entries or unresolved references."]
    pub fn from_source(source: &DexSource) -> Result<Self, DexError> {
        let mut dex = Self {
            types: Vec::new(),
            matchups: Vec::new(),
            weathers: Vec::new(),
            natures: Vec::new(),
            species: Vec::new(),
            moves: Vec::new(),
            abilities: Vec::new(),
            items: Vec::new(),
            side_conditions: Vec::new(),
            terrains: Vec::new(),
            pseudo_weathers: Vec::new(),
            type_ids: NameMap::default(),
            weather_ids: NameMap::default(),
            nature_ids: NameMap::default(),
            species_ids: NameMap::default(),
            move_ids: NameMap::default(),
            ability_ids: NameMap::default(),
            item_ids: NameMap::default(),
            side_condition_ids: NameMap::default(),
            terrain_ids: NameMap::default(),
            pseudo_weather_ids: NameMap::default(),
            struggle: MoveId(0),
        };
        if source.types.len() > MAX_TYPES {
            return Err(DexError::TooMany("types"));
        }
        for type_source in &source.types {
            let id = TypeId::from_index(dex.type_ids.len()).ok_or(DexError::TooMany("types"))?;
            insert_unique(&mut dex.type_ids, "type", &type_source.name, id)?;
        }
        for weather in &source.weathers {
            dex.compile_weather(weather)?;
        }
        dex.compile_type_chart(&source.types)?;
        for nature in &source.natures {
            dex.compile_nature(nature)?;
        }
        for species in &source.species {
            dex.compile_species(species)?;
        }
        for condition in &source.side_conditions {
            dex.compile_side_condition(condition)?;
        }
        for terrain in &source.terrains {
            dex.compile_terrain(terrain)?;
        }
        for pseudo_weather in &source.pseudo_weathers {
            dex.compile_pseudo_weather(pseudo_weather)?;
        }
        for move_source in &source.moves {
            dex.compile_move(move_source)?;
        }
        dex.struggle = match dex.move_ids.get("struggle") {
            Some(&id) => id,
            None => dex.compile_move(&built_in_struggle())?,
        };
        for (index, species) in source.species.iter().enumerate() {
            dex.compile_learnset(index, species)?;
        }
        for (index, terrain) in source.terrains.iter().enumerate() {
            dex.compile_terrain_moves(index, terrain)?;
        }
        for (index, species) in source.species.iter().enumerate() {
            dex.compile_evolution(index, species)?;
        }
        for ability in &source.abilities {
            let id =
                AbilityId::from_index(dex.abilities.len()).ok_or(DexError::TooMany("abilities"))?;
            insert_unique(&mut dex.ability_ids, "ability", &ability.name, id)?;
            let (handlers, mask) = dex.compile_handlers(&ability.handlers, &ability.name)?;
            dex.abilities.push(AbilityData {
                name: ability.name.clone(),
                handlers,
                mask,
            });
        }
        for item in &source.items {
            let id = ItemId::from_index(dex.items.len()).ok_or(DexError::TooMany("items"))?;
            insert_unique(&mut dex.item_ids, "item", &item.name, id)?;
            let (handlers, mask) = dex.compile_handlers(&item.handlers, &item.name)?;
            dex.items.push(ItemData {
                name: item.name.clone(),
                consumable: item.consumable,
                handlers,
                mask,
            });
        }
        for (index, species) in source.species.iter().enumerate() {
            dex.compile_species_abilities(index, species)?;
        }
        Ok(dex)
    }

    fn compile_evolution(&mut self, index: usize, source: &SpeciesSource) -> Result<(), DexError> {
        let Some(prevo) = &source.prevo else {
            return Ok(());
        };
        let id = lookup(&self.species_ids, prevo).ok_or_else(|| DexError::UnknownReference {
            kind: "species",
            name: prevo.clone(),
            referenced_by: source.name.clone(),
        })?;
        self.species[index].prevo = Some(id);
        let mut current = Some(id);
        for _ in 0..=self.species.len() {
            match current {
                None => return Ok(()),
                Some(step) if step.index() == index => break,
                Some(step) => current = self.species[step.index()].prevo,
            }
        }
        Err(DexError::invalid(&source.name, "its evolution line loops"))
    }

    fn compile_species_abilities(
        &mut self,
        index: usize,
        source: &SpeciesSource,
    ) -> Result<(), DexError> {
        let Some(abilities) = &source.abilities else {
            return Ok(());
        };
        if abilities
            .keys()
            .any(|slot| !matches!(slot.as_str(), "0" | "1" | "H" | "S"))
        {
            return Err(DexError::invalid(
                &source.name,
                "ability slots are 0, 1, H, and S",
            ));
        }
        let resolved = abilities
            .values()
            .map(|name| {
                lookup(&self.ability_ids, name).ok_or_else(|| DexError::UnknownReference {
                    kind: "ability",
                    name: name.clone(),
                    referenced_by: source.name.clone(),
                })
            })
            .collect::<Result<Vec<_>, _>>()?;
        self.species[index].abilities = Some(resolved);
        Ok(())
    }

    fn compile_type_chart(&mut self, sources: &[TypeSource]) -> Result<(), DexError> {
        let count = sources.len();
        self.matchups = vec![Matchup::Neutral; count * count];
        for (defender, source) in sources.iter().enumerate() {
            let mut status_immunities = Vec::new();
            let mut weather_immunities = Vec::new();
            let mut prankster_immune = false;
            for (key, &code) in &source.damage_taken {
                if code > 3 {
                    return Err(DexError::invalid(
                        &source.name,
                        format!("damageTaken {key} must be 0, 1, 2, or 3"),
                    ));
                }
                if let Some(attacker) = lookup(&self.type_ids, key) {
                    self.matchups[attacker.index() * count + defender] = match code {
                        1 => Matchup::SuperEffective,
                        2 => Matchup::NotVeryEffective,
                        3 => Matchup::NoEffect,
                        _ => Matchup::Neutral,
                    };
                } else if let Some(status) =
                    Status::ALL.into_iter().find(|status| status.id() == key)
                {
                    if code == 3 {
                        status_immunities.push(status);
                    }
                } else if let Some(weather) = lookup(&self.weather_ids, key) {
                    if code == 3 {
                        weather_immunities.push(weather);
                    }
                } else if key == "prankster" {
                    prankster_immune = code == 3;
                } else {
                    return Err(DexError::UnknownReference {
                        kind: "type, status, weather, or prankster",
                        name: key.clone(),
                        referenced_by: source.name.clone(),
                    });
                }
            }
            self.types.push(TypeData {
                name: source.name.clone(),
                status_immunities,
                weather_immunities,
                thaws_frozen_targets: source.thaws_frozen_targets,
                prankster_immune,
            });
        }
        Ok(())
    }

    fn compile_weather(&mut self, source: &WeatherSource) -> Result<(), DexError> {
        let id = WeatherId::from_index(self.weathers.len()).ok_or(DexError::TooMany("weathers"))?;
        insert_unique(&mut self.weather_ids, "weather", &source.name, id)?;
        if source.duration == 0 {
            return Err(DexError::invalid(
                &source.name,
                "must last at least one turn",
            ));
        }
        let damage_modifiers = source
            .damage_modifiers
            .iter()
            .map(|(type_name, &modifier)| {
                Ok((
                    self.resolve_type(type_name, &source.name)?,
                    validate_fraction(modifier, &source.name)?.to_modifier(),
                ))
            })
            .collect::<Result<_, DexError>>()?;
        if let Some(fraction) = source.residual_damage {
            validate_fraction(fraction, &source.name)?;
        }
        let defense_boosts = source
            .defense_boosts
            .iter()
            .map(|boost| {
                if !matches!(boost.stat, Stat::Defense | Stat::SpecialDefense) {
                    return Err(DexError::invalid(&source.name, "can only boost def or spd"));
                }
                Ok(WeatherDefenseBoost {
                    type_id: self.resolve_type(&boost.type_name, &source.name)?,
                    stat: boost.stat,
                    modifier: validate_fraction(boost.modifier, &source.name)?.to_modifier(),
                })
            })
            .collect::<Result<_, _>>()?;
        self.weathers.push(WeatherData {
            name: source.name.clone(),
            duration: source.duration,
            damage_modifiers,
            residual_damage: source.residual_damage,
            defense_boosts,
            prevents_statuses: source.prevents_statuses.clone(),
        });
        Ok(())
    }

    fn compile_pseudo_weather(&mut self, source: &PseudoWeatherSource) -> Result<(), DexError> {
        let id = PseudoWeatherId::from_index(self.pseudo_weathers.len())
            .ok_or(DexError::TooMany("pseudo-weathers"))?;
        insert_unique(
            &mut self.pseudo_weather_ids,
            "pseudo-weather",
            &source.name,
            id,
        )?;
        if source.duration == 0 {
            return Err(DexError::invalid(
                &source.name,
                "must last at least one turn",
            ));
        }
        self.pseudo_weathers.push(PseudoWeatherData {
            name: source.name.clone(),
            duration: source.duration,
            reverses_speed: source.reverses_speed,
            ends_when_repeated: source.ends_when_repeated,
            residual_order: source.residual_order,
            residual_sub_order: source.residual_sub_order,
        });
        Ok(())
    }

    fn compile_terrain(&mut self, source: &TerrainSource) -> Result<(), DexError> {
        let id = TerrainId::from_index(self.terrains.len()).ok_or(DexError::TooMany("terrains"))?;
        insert_unique(&mut self.terrain_ids, "terrain", &source.name, id)?;
        let name = source.name.as_str();
        if source.duration == 0 {
            return Err(DexError::invalid(name, "must last at least one turn"));
        }
        let modifiers = |table: &std::collections::BTreeMap<String, Fraction>| {
            table
                .iter()
                .map(|(type_name, &modifier)| {
                    Ok((
                        self.resolve_type(type_name, name)?,
                        validate_fraction(modifier, name)?.to_modifier(),
                    ))
                })
                .collect::<Result<Vec<_>, DexError>>()
        };
        if source
            .prevents_volatiles
            .iter()
            .any(|volatile| *volatile != VolatileStatus::Confusion)
        {
            return Err(DexError::invalid(
                name,
                "preventsVolatiles supports only confusion",
            ));
        }
        let terrain = TerrainData {
            name: source.name.clone(),
            duration: source.duration,
            grounded_type: self.resolve_type(&source.grounded_type, name)?,
            base_power_modifiers: modifiers(&source.base_power_modifiers)?,
            target_base_power_modifiers: modifiers(&source.target_base_power_modifiers)?,
            residual_heal: source
                .residual_heal
                .map(|fraction| validate_fraction(fraction, name))
                .transpose()?,
            prevents_statuses: source.prevents_statuses.clone(),
            prevents_volatiles: source.prevents_volatiles.clone(),
            blocks_priority: source.blocks_priority,
            move_base_power_modifiers: Vec::new(),
        };
        self.terrains.push(terrain);
        Ok(())
    }

    fn compile_side_condition(&mut self, source: &SideConditionSource) -> Result<(), DexError> {
        let id = SideConditionId::from_index(self.side_conditions.len())
            .ok_or(DexError::TooMany("side conditions"))?;
        insert_unique(
            &mut self.side_condition_ids,
            "side condition",
            &source.name,
            id,
        )?;
        let name = source.name.as_str();
        if source.duration == Some(0) {
            return Err(DexError::invalid(name, "must last at least one turn"));
        }
        let switch_in_damage = match &source.switch_in_damage {
            None => None,
            Some(damage) => {
                if damage.layers.is_empty() {
                    return Err(DexError::invalid(
                        name,
                        "switchInDamage needs at least one layer",
                    ));
                }
                for &fraction in &damage.layers {
                    validate_fraction(fraction, name)?;
                }
                let resolve = |type_name: Option<&str>| {
                    type_name
                        .map(|type_name| self.resolve_type(type_name, name))
                        .transpose()
                };
                Some(SwitchInDamage {
                    layers: damage.layers.clone(),
                    type_id: resolve(damage.type_name.as_deref())?,
                    grounded_type: resolve(damage.grounded_type.as_deref())?,
                })
            }
        };
        let resolve_type = |type_name: Option<&str>| {
            type_name
                .map(|type_name| self.resolve_type(type_name, name))
                .transpose()
        };
        let switch_in_status = match &source.switch_in_status {
            None => None,
            Some(status) => {
                if status.layers.is_empty() {
                    return Err(DexError::invalid(
                        name,
                        "switchInStatus needs at least one layer",
                    ));
                }
                Some(SwitchInStatus {
                    layers: status.layers.clone(),
                    grounded_type: resolve_type(status.grounded_type.as_deref())?,
                    absorbed_by: resolve_type(status.absorbed_by.as_deref())?,
                    ignored_by: status
                        .ignored_by
                        .iter()
                        .map(|type_name| self.resolve_type(type_name, name))
                        .collect::<Result<_, _>>()?,
                })
            }
        };
        let switch_in_boosts = match &source.switch_in_boosts {
            None => None,
            Some(boosts) if boosts.boosts.is_empty() => {
                return Err(DexError::invalid(
                    name,
                    "switchInBoosts needs at least one non-zero stage",
                ));
            }
            Some(boosts) => Some(SwitchInBoosts {
                boosts: boosts.boosts,
                grounded_type: resolve_type(boosts.grounded_type.as_deref())?,
            }),
        };
        let screen = match &source.damage_modifier {
            None => None,
            Some(screen) => Some(Screen {
                category: screen.category,
                modifier: validate_fraction(screen.modifier, name)?.to_modifier(),
                doubles_modifier: validate_fraction(
                    screen.doubles_modifier.unwrap_or(screen.modifier),
                    name,
                )?
                .to_modifier(),
            }),
        };
        self.side_conditions.push(SideConditionData {
            name: source.name.clone(),
            duration: source.duration,
            switch_in_damage,
            switch_in_status,
            switch_in_boosts,
            screen,
            residual_sub_order: source.residual_sub_order,
            residual_order: source.residual_order,
            blocks_spread_moves: source.blocks_spread_moves,
        });
        Ok(())
    }

    fn compile_nature(&mut self, source: &NatureSource) -> Result<(), DexError> {
        let id = NatureId::from_index(self.natures.len()).ok_or(DexError::TooMany("natures"))?;
        insert_unique(&mut self.nature_ids, "nature", &source.name, id)?;
        let nature = match (source.plus, source.minus) {
            (None, None) => None,
            (Some(plus), Some(minus)) if plus == minus => None,
            (Some(plus), Some(minus)) if plus != Stat::Hp && minus != Stat::Hp => {
                Some(Nature { plus, minus })
            }
            _ => {
                return Err(DexError::invalid(
                    &source.name,
                    "needs both plus and minus (not HP), or neither",
                ));
            }
        };
        self.natures.push(NatureData {
            name: source.name.clone(),
            nature,
        });
        Ok(())
    }

    fn compile_species(&mut self, source: &SpeciesSource) -> Result<(), DexError> {
        let id = SpeciesId::from_index(self.species.len()).ok_or(DexError::TooMany("species"))?;
        insert_unique(&mut self.species_ids, "species", &source.name, id)?;
        let types = source
            .types
            .iter()
            .map(|type_name| self.resolve_type(type_name, &source.name))
            .collect::<Result<Vec<_>, _>>()?;
        let (primary_type, secondary_type) = match types.as_slice() {
            [primary] => (*primary, None),
            [primary, secondary] if primary != secondary => (*primary, Some(*secondary)),
            _ => {
                return Err(DexError::invalid(
                    &source.name,
                    "must have one type or two different types",
                ));
            }
        };
        if source.base_stats.min() == 0 {
            return Err(DexError::invalid(
                &source.name,
                "every base stat must be at least 1",
            ));
        }
        self.species.push(SpeciesData {
            name: source.name.clone(),
            primary_type,
            secondary_type,
            base_stats: source.base_stats,
            learnset: None,
            abilities: None,
            prevo: None,
            evo_level: source.evo_level,
        });
        Ok(())
    }

    fn compile_terrain_moves(
        &mut self,
        index: usize,
        source: &TerrainSource,
    ) -> Result<(), DexError> {
        let modifiers = source
            .move_base_power_modifiers
            .iter()
            .map(|entry| {
                let move_id = lookup(&self.move_ids, &entry.move_name).ok_or_else(|| {
                    DexError::UnknownReference {
                        kind: "move",
                        name: entry.move_name.clone(),
                        referenced_by: source.name.clone(),
                    }
                })?;
                let modifier = validate_fraction(entry.modifier, &source.name)?.to_modifier();
                Ok((move_id, modifier, entry.grounded))
            })
            .collect::<Result<Vec<_>, DexError>>()?;
        self.terrains[index].move_base_power_modifiers = modifiers;
        Ok(())
    }

    fn compile_learnset(&mut self, index: usize, source: &SpeciesSource) -> Result<(), DexError> {
        let Some(learnset) = &source.learnset else {
            return Ok(());
        };
        let mut compiled = learnset
            .iter()
            .map(|(move_name, sources)| {
                let move_id = lookup(&self.move_ids, move_name).ok_or_else(|| {
                    DexError::UnknownReference {
                        kind: "move",
                        name: move_name.clone(),
                        referenced_by: source.name.clone(),
                    }
                })?;
                if sources.is_empty() {
                    return Err(DexError::invalid(
                        &source.name,
                        "each learnset move needs at least one source",
                    ));
                }
                let sources = sources
                    .iter()
                    .map(|learned| LearnSource::parse(learned, &source.name))
                    .collect::<Result<Vec<_>, _>>()?;
                Ok((move_id, sources))
            })
            .collect::<Result<Vec<_>, DexError>>()?;
        compiled.sort_unstable_by_key(|(move_id, _)| *move_id);
        if compiled.windows(2).any(|pair| pair[0].0 == pair[1].0) {
            return Err(DexError::invalid(
                &source.name,
                "its learnset names a move twice",
            ));
        }
        self.species[index].learnset = Some(compiled);
        Ok(())
    }

    fn compile_move(&mut self, source: &MoveSource) -> Result<MoveId, DexError> {
        let id = MoveId::from_index(self.moves.len()).ok_or(DexError::TooMany("moves"))?;
        insert_unique(&mut self.move_ids, "move", &source.name, id)?;
        let name = source.name.as_str();
        let move_type = match source.type_name.as_deref() {
            None | Some("???") => None,
            Some(type_name) => Some(self.resolve_type(type_name, name)?),
        };
        let damaging = source.category != MoveCategory::Status;
        let multihit = validate_move_shape(source)?;
        let primary = MoveEffect {
            boosts: validate_boosts(source.boosts, name)?,
            status: source.status,
            volatile_status: source.volatile_status,
        };
        let weather = source
            .weather
            .as_deref()
            .map(|weather_name| self.resolve_weather(weather_name, name))
            .transpose()?;
        let secondaries = source
            .secondaries
            .iter()
            .map(|secondary| compile_secondary(secondary, name))
            .collect::<Result<_, DexError>>()?;
        let self_boosts = validate_boosts(
            source.self_effect.as_ref().and_then(|effect| effect.boosts),
            name,
        )?;
        self.moves.push(MoveData {
            id,
            name: source.name.clone(),
            move_type,
            category: source.category,
            base_power: source.base_power,
            accuracy: source.accuracy.0,
            pp: source.pp,
            priority: source.priority,
            target: source.target,
            crit_ratio: source.crit_ratio,
            multihit,
            drain: source.drain,
            recoil: if source.struggle_recoil {
                Some(Recoil::Struggle)
            } else {
                source.recoil.map(Recoil::DamageDealt)
            },
            flags: source.flags,
            ignore_immunity: source.ignore_immunity.unwrap_or(!damaging),
            primary,
            weather,
            heal: source.heal,
            self_boosts,
            secondaries,
            side_condition: resolve_optional(
                &self.side_condition_ids,
                "side condition",
                source.side_condition.as_deref(),
                name,
            )?,
            stalling_move: source.stalling_move,
            self_switch: source.self_switch != SelfSwitch::No,
            copies_volatiles: source.self_switch == SelfSwitch::CopyVolatile,
            item_effect: source.item_effect,
            force_switch: source.force_switch,
            terrain: resolve_optional(
                &self.terrain_ids,
                "terrain",
                source.terrain.as_deref(),
                name,
            )?,
            pseudo_weather: resolve_optional(
                &self.pseudo_weather_ids,
                "pseudo-weather",
                source.pseudo_weather.as_deref(),
                name,
            )?,
            fails_unless_target_attacks: source.fails_unless_target_attacks,
            fails_against_type: resolve_optional(
                &self.type_ids,
                "type",
                source.fails_against_type.as_deref(),
                name,
            )?,
            charge: self.compile_charge(source)?,
            clears: self.compile_clears(source)?,
            self_volatile: source
                .self_effect
                .as_ref()
                .and_then(|effect| effect.volatile_status),
            substitute_blocks_boosts: source.substitute_blocks_boosts,
            calls: source.calls,
            sleep_usable: source.sleep_usable,
            guard: source.guard,
        });
        Ok(id)
    }

    fn compile_charge(&self, source: &MoveSource) -> Result<Option<Charge>, DexError> {
        if !source.flags.charge {
            return Ok(None);
        }
        Ok(Some(Charge {
            boosts: validate_boosts(source.charge_boosts, &source.name)?,
            skipped_in: source
                .charge_skipped_in
                .iter()
                .map(|weather| self.resolve_weather(weather, &source.name))
                .collect::<Result<_, _>>()?,
            semi_invulnerable: source.semi_invulnerable,
        }))
    }

    fn compile_clears(&self, source: &MoveSource) -> Result<Clears, DexError> {
        let names = |names: &[String]| {
            names
                .iter()
                .map(|condition| {
                    resolve(
                        &self.side_condition_ids,
                        "side condition",
                        condition,
                        &source.name,
                    )
                })
                .collect::<Result<Vec<_>, _>>()
        };
        let lists = source.clear_side_conditions.clone().unwrap_or_default();
        Ok(Clears {
            user: names(&lists.user)?,
            target: names(&lists.target)?,
            terrain: source.clear_terrain,
            user_volatiles: source.clear_user_volatiles.clone(),
        })
    }

    fn resolve_type(&self, name: &str, referenced_by: &str) -> Result<TypeId, DexError> {
        resolve(&self.type_ids, "type", name, referenced_by)
    }

    fn resolve_weather(&self, name: &str, referenced_by: &str) -> Result<WeatherId, DexError> {
        resolve(&self.weather_ids, "weather", name, referenced_by)
    }

    #[must_use]
    pub fn type_data(&self, id: TypeId) -> &TypeData {
        &self.types[id.index()]
    }

    #[must_use]
    pub fn weather(&self, id: WeatherId) -> &WeatherData {
        &self.weathers[id.index()]
    }

    #[must_use]
    pub fn nature(&self, id: NatureId) -> &NatureData {
        &self.natures[id.index()]
    }

    #[must_use]
    pub fn species(&self, id: SpeciesId) -> &SpeciesData {
        &self.species[id.index()]
    }

    pub fn all_moves(&self) -> impl Iterator<Item = &MoveData> {
        self.moves.iter()
    }

    #[must_use]
    pub fn move_data(&self, id: MoveId) -> &MoveData {
        &self.moves[id.index()]
    }

    #[must_use]
    pub fn terrain(&self, id: TerrainId) -> &TerrainData {
        &self.terrains[id.index()]
    }

    #[must_use]
    pub fn pseudo_weather(&self, id: PseudoWeatherId) -> &PseudoWeatherData {
        &self.pseudo_weathers[id.index()]
    }

    #[must_use]
    pub fn pseudo_weather_id(&self, name: &str) -> Option<PseudoWeatherId> {
        lookup(&self.pseudo_weather_ids, name)
    }

    #[must_use]
    pub fn pseudo_weather_count(&self) -> usize {
        self.pseudo_weathers.len()
    }

    #[must_use]
    pub fn terrain_id(&self, name: &str) -> Option<TerrainId> {
        lookup(&self.terrain_ids, name)
    }

    #[must_use]
    pub fn terrain_count(&self) -> usize {
        self.terrains.len()
    }

    #[must_use]
    pub fn side_condition(&self, id: SideConditionId) -> &SideConditionData {
        &self.side_conditions[id.index()]
    }

    #[must_use]
    pub fn side_condition_id(&self, name: &str) -> Option<SideConditionId> {
        lookup(&self.side_condition_ids, name)
    }

    #[must_use]
    pub fn side_condition_count(&self) -> usize {
        self.side_conditions.len()
    }

    #[must_use]
    pub fn ability(&self, id: AbilityId) -> &AbilityData {
        &self.abilities[id.index()]
    }

    #[must_use]
    pub fn item(&self, id: ItemId) -> &ItemData {
        &self.items[id.index()]
    }

    #[must_use]
    pub fn type_id(&self, name: &str) -> Option<TypeId> {
        lookup(&self.type_ids, name)
    }

    #[must_use]
    pub fn weather_id(&self, name: &str) -> Option<WeatherId> {
        lookup(&self.weather_ids, name)
    }

    #[must_use]
    pub fn nature_id(&self, name: &str) -> Option<NatureId> {
        lookup(&self.nature_ids, name)
    }

    #[must_use]
    pub fn species_id(&self, name: &str) -> Option<SpeciesId> {
        lookup(&self.species_ids, name)
    }

    #[must_use]
    pub fn move_id(&self, name: &str) -> Option<MoveId> {
        lookup(&self.move_ids, name)
    }

    #[must_use]
    pub fn ability_id(&self, name: &str) -> Option<AbilityId> {
        lookup(&self.ability_ids, name)
    }

    #[must_use]
    pub fn item_id(&self, name: &str) -> Option<ItemId> {
        lookup(&self.item_ids, name)
    }

    #[must_use]
    pub fn struggle(&self) -> MoveId {
        self.struggle
    }

    #[must_use]
    pub fn type_count(&self) -> usize {
        self.types.len()
    }

    #[must_use]
    pub fn weather_count(&self) -> usize {
        self.weathers.len()
    }

    #[must_use]
    pub fn nature_count(&self) -> usize {
        self.natures.len()
    }

    #[must_use]
    pub fn species_count(&self) -> usize {
        self.species.len()
    }

    #[must_use]
    pub fn move_count(&self) -> usize {
        self.moves.len()
    }

    #[must_use]
    pub fn ability_count(&self) -> usize {
        self.abilities.len()
    }

    #[must_use]
    pub fn item_count(&self) -> usize {
        self.items.len()
    }

    #[must_use]
    pub fn type_modifier(
        &self,
        attacking: TypeId,
        defending: impl IntoIterator<Item = TypeId>,
    ) -> TypeModifier {
        let mut modifier = 0;
        for defender in defending {
            match self.matchups[attacking.index() * self.types.len() + defender.index()] {
                Matchup::Neutral => {}
                Matchup::SuperEffective => modifier += 1,
                Matchup::NotVeryEffective => modifier -= 1,
                Matchup::NoEffect => return None,
            }
        }
        Some(modifier)
    }
}

fn built_in_struggle() -> MoveSource {
    MoveSource {
        name: "Struggle".to_owned(),
        type_name: None,
        category: MoveCategory::Physical,
        base_power: 50,
        accuracy: Accuracy(None),
        pp: 1,
        priority: 0,
        target: MoveTarget::RandomNormal,
        crit_ratio: 1,
        multihit: None,
        drain: None,
        recoil: None,
        struggle_recoil: true,
        flags: MoveFlags {
            contact: true,
            protect: true,
            charge: false,
            bypasssub: false,
            metronome: false,
            nosleeptalk: true,
            failcopycat: true,
            failencore: true,
        },
        ignore_immunity: None,
        boosts: None,
        status: None,
        volatile_status: None,
        weather: None,
        heal: None,
        self_effect: None,
        secondaries: Vec::new(),
        side_condition: None,
        stalling_move: false,
        self_switch: SelfSwitch::No,
        item_effect: None,
        force_switch: false,
        terrain: None,
        charge_boosts: None,
        charge_skipped_in: Vec::new(),
        semi_invulnerable: false,
        clear_side_conditions: None,
        clear_terrain: false,
        substitute_blocks_boosts: false,
        calls: None,
        sleep_usable: false,
        guard: false,
        pseudo_weather: None,
        fails_unless_target_attacks: false,
        fails_against_type: None,
        clear_user_volatiles: Vec::new(),
    }
}

fn validate_move_shape(source: &MoveSource) -> Result<HitRange, DexError> {
    let name = source.name.as_str();
    let damaging = source.category != MoveCategory::Status;
    validate_move_effects(source, damaging)?;
    let targets_side = matches!(source.target, MoveTarget::FoeSide | MoveTarget::AllySide);
    if targets_side != source.side_condition.is_some() || (targets_side && damaging) {
        return Err(DexError::invalid(
            name,
            "a sideCondition needs a foeSide or allySide status move, and those need one",
        ));
    }
    if damaging && source.base_power == 0 {
        return Err(DexError::invalid(name, "damaging moves need basePower"));
    }
    if !damaging
        && (source.base_power > 0
            || source.multihit.is_some()
            || source.drain.is_some()
            || source.recoil.is_some()
            || source.struggle_recoil)
    {
        return Err(DexError::invalid(
            name,
            "status moves cannot have basePower, multihit, drain, or recoil",
        ));
    }
    if source.pp == 0 {
        return Err(DexError::invalid(name, "needs at least 1 PP"));
    }
    if source
        .accuracy
        .0
        .is_some_and(|accuracy| accuracy == 0 || accuracy > 100)
    {
        return Err(DexError::invalid(
            name,
            "accuracy must be true or between 1 and 100",
        ));
    }
    let multihit = match source.multihit {
        None => HitRange { min: 1, max: 1 },
        Some(Multihit::Fixed(hits)) => HitRange {
            min: hits,
            max: hits,
        },
        Some(Multihit::Range(min, max)) => HitRange { min, max },
    };
    if multihit.min == 0 || multihit.min > multihit.max {
        return Err(DexError::invalid(
            name,
            "multihit must be a count or [min, max] with 1 <= min <= max",
        ));
    }
    for fraction in [source.drain, source.recoil, source.heal]
        .into_iter()
        .flatten()
    {
        validate_fraction(fraction, name)?;
    }
    Ok(multihit)
}

fn validate_move_effects(source: &MoveSource, damaging: bool) -> Result<(), DexError> {
    let name = source.name.as_str();
    let self_volatile = source
        .self_effect
        .as_ref()
        .and_then(|effect| effect.volatile_status);
    if self_volatile.is_some_and(|volatile| volatile != VolatileStatus::LockedMove)
        || (self_volatile.is_some() && !damaging)
    {
        return Err(DexError::invalid(
            name,
            "self.volatileStatus supports only lockedmove, on damaging moves",
        ));
    }
    let primary_or_secondary_lock = source.volatile_status == Some(VolatileStatus::LockedMove)
        || source
            .secondaries
            .iter()
            .any(|secondary| secondary.volatile_status == Some(VolatileStatus::LockedMove));
    let follow_me = source.volatile_status == Some(VolatileStatus::FollowMe);
    let helping_hand = source.volatile_status == Some(VolatileStatus::HelpingHand);
    if (follow_me && (damaging || source.target != MoveTarget::User))
        || (helping_hand && (damaging || source.target != MoveTarget::AdjacentAlly))
    {
        return Err(DexError::invalid(
            name,
            "followme needs a status move at the user, helpinghand one at an adjacentAlly",
        ));
    }
    let seeds_elsewhere = source
        .secondaries
        .iter()
        .any(|secondary| secondary.volatile_status == Some(VolatileStatus::LeechSeed));
    if seeds_elsewhere || (source.volatile_status == Some(VolatileStatus::LeechSeed) && damaging) {
        return Err(DexError::invalid(
            name,
            "leechseed is only a status move's primary volatileStatus",
        ));
    }
    if source.guard && (damaging || source.side_condition.is_none()) {
        return Err(DexError::invalid(
            name,
            "guard needs a status move that sets a sideCondition",
        ));
    }
    if primary_or_secondary_lock {
        return Err(DexError::invalid(
            name,
            "lockedmove can only be a self.volatileStatus",
        ));
    }
    if source.calls.is_some() && (damaging || source.target != MoveTarget::User) {
        return Err(DexError::invalid(
            name,
            "a calling move must be a status move that targets its user",
        ));
    }
    if source.substitute_blocks_boosts && (damaging || source.boosts.is_none()) {
        return Err(DexError::invalid(
            name,
            "substituteBlocksBoosts needs a status move with boosts",
        ));
    }
    if damaging && source.terrain.is_some() {
        return Err(DexError::invalid(
            name,
            "only status moves can set a terrain",
        ));
    }
    let charge_only = source.charge_boosts.is_some()
        || !source.charge_skipped_in.is_empty()
        || source.semi_invulnerable;
    if charge_only && !source.flags.charge {
        return Err(DexError::invalid(
            name,
            "chargeBoosts, chargeSkippedIn, and semiInvulnerable need flags.charge",
        ));
    }
    if source.flags.charge && !damaging {
        return Err(DexError::invalid(
            name,
            "flags.charge needs a damaging move",
        ));
    }
    Ok(())
}

fn compile_secondary(secondary: &SecondarySource, owner: &str) -> Result<Secondary, DexError> {
    handlers::validate_chance(secondary.chance, owner)?;
    Ok(Secondary {
        chance: secondary.chance,
        effect: MoveEffect {
            boosts: validate_boosts(secondary.boosts, owner)?,
            status: secondary.status,
            volatile_status: secondary.volatile_status,
        },
        self_boosts: validate_boosts(
            secondary
                .self_effect
                .as_ref()
                .and_then(|effect| effect.boosts),
            owner,
        )?,
    })
}

fn validate_boosts(boosts: Option<Boosts>, owner: &str) -> Result<Option<Boosts>, DexError> {
    match boosts {
        Some(boosts) if boosts.is_empty() => Err(DexError::invalid(
            owner,
            "boosts need at least one non-zero stage",
        )),
        other => Ok(other),
    }
}

fn validate_fraction(fraction: Fraction, owner: &str) -> Result<Fraction, DexError> {
    if fraction.denominator == 0 || fraction.numerator == 0 {
        return Err(DexError::invalid(
            owner,
            "fractions need a non-zero numerator and denominator",
        ));
    }
    Ok(fraction)
}

fn resolve_optional<Id: Copy>(
    ids: &NameMap<Id>,
    kind: &'static str,
    name: Option<&str>,
    referenced_by: &str,
) -> Result<Option<Id>, DexError> {
    name.map(|name| resolve(ids, kind, name, referenced_by))
        .transpose()
}

fn resolve<Id: Copy>(
    ids: &NameMap<Id>,
    kind: &'static str,
    name: &str,
    referenced_by: &str,
) -> Result<Id, DexError> {
    lookup(ids, name).ok_or_else(|| DexError::UnknownReference {
        kind,
        name: name.to_owned(),
        referenced_by: referenced_by.to_owned(),
    })
}

fn insert_unique<Id: Copy>(
    ids: &mut NameMap<Id>,
    kind: &'static str,
    name: &str,
    id: Id,
) -> Result<(), DexError> {
    let key = to_id(name);
    if key.is_empty() {
        return Err(DexError::invalid(
            name,
            "names need at least one letter or digit",
        ));
    }
    if ids.insert(key, id).is_some() {
        return Err(DexError::DuplicateName {
            kind,
            name: name.to_owned(),
        });
    }
    Ok(())
}

#[derive(Debug)]
pub enum DexError {
    Json(serde_json::Error),
    DuplicateName {
        kind: &'static str,
        name: String,
    },
    UnknownReference {
        kind: &'static str,
        name: String,
        referenced_by: String,
    },
    InvalidValue {
        entry: String,
        reason: String,
    },
    TooMany(&'static str),
}

impl DexError {
    fn invalid(entry: &str, reason: impl Into<String>) -> Self {
        Self::InvalidValue {
            entry: entry.to_owned(),
            reason: reason.into(),
        }
    }
}

impl fmt::Display for DexError {
    fn fmt(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::Json(error) => write!(formatter, "invalid content JSON: {error}"),
            Self::DuplicateName { kind, name } => {
                write!(formatter, "the {kind} name {name:?} is used more than once")
            }
            Self::UnknownReference {
                kind,
                name,
                referenced_by,
            } => write!(
                formatter,
                "{referenced_by:?} references unknown {kind} {name:?}"
            ),
            Self::InvalidValue { entry, reason } => write!(formatter, "{entry:?} {reason}"),
            Self::TooMany(kind) => write!(formatter, "there are too many {kind}"),
        }
    }
}

impl std::error::Error for DexError {
    fn source(&self) -> Option<&(dyn std::error::Error + 'static)> {
        match self {
            Self::Json(error) => Some(error),
            _ => None,
        }
    }
}
