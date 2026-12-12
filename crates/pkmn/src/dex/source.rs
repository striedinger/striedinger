use std::collections::BTreeMap;

use serde::{Deserialize, Deserializer, Serialize};

use super::handlers::HandlerSource;
use super::{Fraction, MoveCategory, MoveTarget, Status, VolatileStatus};
use crate::stats::{Boosts, Stat, StatTable};

#[derive(Clone, Debug, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct DexSource {
    pub types: Vec<TypeSource>,
    #[serde(default)]
    pub weathers: Vec<WeatherSource>,
    #[serde(default)]
    pub natures: Vec<NatureSource>,
    pub species: Vec<SpeciesSource>,
    pub moves: Vec<MoveSource>,
    #[serde(default)]
    pub abilities: Vec<AbilitySource>,
    #[serde(default)]
    pub items: Vec<ItemSource>,
    #[serde(default)]
    pub side_conditions: Vec<SideConditionSource>,
    #[serde(default)]
    pub terrains: Vec<TerrainSource>,
    #[serde(default)]
    pub pseudo_weathers: Vec<PseudoWeatherSource>,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct PseudoWeatherSource {
    pub name: String,
    #[serde(default = "default_terrain_duration")]
    pub duration: u8,
    #[serde(default)]
    pub reverses_speed: bool,
    #[serde(default)]
    pub ends_when_repeated: bool,
    #[serde(default)]
    pub residual_order: Option<u8>,
    #[serde(default = "default_field_residual_sub_order")]
    pub residual_sub_order: u8,
}

fn default_field_residual_sub_order() -> u8 {
    5
}

#[derive(Clone, Debug, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct ClearSideConditionsSource {
    #[serde(default)]
    pub user: Vec<String>,
    #[serde(default)]
    pub target: Vec<String>,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct TerrainSource {
    pub name: String,
    #[serde(default = "default_terrain_duration")]
    pub duration: u8,
    pub grounded_type: String,
    #[serde(default)]
    pub base_power_modifiers: BTreeMap<String, Fraction>,
    #[serde(default)]
    pub target_base_power_modifiers: BTreeMap<String, Fraction>,
    #[serde(default)]
    pub residual_heal: Option<Fraction>,
    #[serde(default)]
    pub prevents_statuses: Vec<Status>,
    #[serde(default)]
    pub prevents_volatiles: Vec<VolatileStatus>,
    #[serde(default)]
    pub blocks_priority: bool,
    #[serde(default)]
    pub move_base_power_modifiers: Vec<TerrainMoveModifierSource>,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct TerrainMoveModifierSource {
    #[serde(rename = "move")]
    pub move_name: String,
    pub modifier: Fraction,
    pub grounded: Grounded,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum Grounded {
    User,
    Target,
}

fn default_terrain_duration() -> u8 {
    5
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct SideConditionSource {
    pub name: String,
    #[serde(default)]
    pub duration: Option<u8>,
    #[serde(default)]
    pub switch_in_damage: Option<SwitchInDamageSource>,
    #[serde(default)]
    pub switch_in_status: Option<SwitchInStatusSource>,
    #[serde(default)]
    pub switch_in_boosts: Option<SwitchInBoostsSource>,
    #[serde(default)]
    pub damage_modifier: Option<ScreenSource>,
    #[serde(default = "default_side_residual_sub_order")]
    pub residual_sub_order: u8,
    #[serde(default)]
    pub residual_order: Option<u8>,
    #[serde(default)]
    pub blocks_spread_moves: bool,
}

fn default_side_residual_sub_order() -> u8 {
    4
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct SwitchInDamageSource {
    pub layers: Vec<Fraction>,
    #[serde(default, rename = "type")]
    pub type_name: Option<String>,
    #[serde(default)]
    pub grounded_type: Option<String>,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct SwitchInStatusSource {
    pub layers: Vec<Status>,
    #[serde(default)]
    pub grounded_type: Option<String>,
    #[serde(default)]
    pub absorbed_by: Option<String>,
    #[serde(default)]
    pub ignored_by: Vec<String>,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct SwitchInBoostsSource {
    pub boosts: Boosts,
    #[serde(default)]
    pub grounded_type: Option<String>,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct ScreenSource {
    pub category: MoveCategory,
    pub modifier: Fraction,
    #[serde(default)]
    pub doubles_modifier: Option<Fraction>,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct TypeSource {
    pub name: String,
    #[serde(default)]
    pub damage_taken: BTreeMap<String, u8>,
    #[serde(default)]
    pub thaws_frozen_targets: bool,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct WeatherSource {
    pub name: String,
    #[serde(default = "default_weather_duration")]
    pub duration: u8,
    #[serde(default)]
    pub damage_modifiers: BTreeMap<String, Fraction>,
    #[serde(default)]
    pub residual_damage: Option<Fraction>,
    #[serde(default)]
    pub defense_boosts: Vec<WeatherDefenseBoostSource>,
    #[serde(default)]
    pub prevents_statuses: Vec<Status>,
}

fn default_weather_duration() -> u8 {
    5
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct WeatherDefenseBoostSource {
    #[serde(rename = "type")]
    pub type_name: String,
    pub stat: Stat,
    pub modifier: Fraction,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct NatureSource {
    pub name: String,
    #[serde(default)]
    pub plus: Option<Stat>,
    #[serde(default)]
    pub minus: Option<Stat>,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct SpeciesSource {
    pub name: String,
    pub types: Vec<String>,
    pub base_stats: StatTable,
    #[serde(default)]
    pub learnset: Option<BTreeMap<String, Vec<String>>>,
    #[serde(default)]
    pub abilities: Option<BTreeMap<String, String>>,
    #[serde(default)]
    pub prevo: Option<String>,
    #[serde(default)]
    pub evo_level: Option<u8>,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct MoveSource {
    pub name: String,
    #[serde(rename = "type")]
    pub type_name: Option<String>,
    pub category: MoveCategory,
    #[serde(default)]
    pub base_power: u16,
    pub accuracy: Accuracy,
    pub pp: u8,
    #[serde(default)]
    pub priority: i8,
    #[serde(default)]
    pub target: MoveTarget,
    #[serde(default = "default_crit_ratio")]
    pub crit_ratio: u8,
    #[serde(default)]
    pub multihit: Option<Multihit>,
    #[serde(default)]
    pub drain: Option<Fraction>,
    #[serde(default)]
    pub recoil: Option<Fraction>,
    #[serde(default)]
    pub struggle_recoil: bool,
    #[serde(default)]
    pub flags: MoveFlags,
    #[serde(default)]
    pub ignore_immunity: Option<bool>,
    #[serde(default)]
    pub boosts: Option<Boosts>,
    #[serde(default)]
    pub status: Option<Status>,
    #[serde(default)]
    pub volatile_status: Option<VolatileStatus>,
    #[serde(default)]
    pub weather: Option<String>,
    #[serde(default)]
    pub heal: Option<Fraction>,
    #[serde(default, rename = "self")]
    pub self_effect: Option<SelfEffectSource>,
    #[serde(default)]
    pub secondaries: Vec<SecondarySource>,
    #[serde(default)]
    pub side_condition: Option<String>,
    #[serde(default)]
    pub stalling_move: bool,
    #[serde(default)]
    pub self_switch: SelfSwitch,
    #[serde(default)]
    pub item_effect: Option<ItemEffect>,
    #[serde(default)]
    pub force_switch: bool,
    #[serde(default)]
    pub terrain: Option<String>,
    #[serde(default)]
    pub pseudo_weather: Option<String>,
    #[serde(default)]
    pub fails_unless_target_attacks: bool,
    #[serde(default)]
    pub fails_against_type: Option<String>,
    #[serde(default)]
    pub clear_user_volatiles: Vec<VolatileStatus>,
    #[serde(default)]
    pub charge_boosts: Option<Boosts>,
    #[serde(default)]
    pub charge_skipped_in: Vec<String>,
    #[serde(default)]
    pub semi_invulnerable: bool,
    #[serde(default)]
    pub clear_side_conditions: Option<ClearSideConditionsSource>,
    #[serde(default)]
    pub clear_terrain: bool,
    #[serde(default)]
    pub substitute_blocks_boosts: bool,
    #[serde(default)]
    pub calls: Option<CallsMove>,
    #[serde(default)]
    pub sleep_usable: bool,
    #[serde(default)]
    pub guard: bool,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum ItemEffect {
    KnockOff,
    Swap,
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub enum SelfSwitch {
    #[default]
    No,
    Yes,
    CopyVolatile,
}

impl Serialize for SelfSwitch {
    fn serialize<S: serde::Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        match self {
            Self::No => serializer.serialize_bool(false),
            Self::Yes => serializer.serialize_bool(true),
            Self::CopyVolatile => serializer.serialize_str("copyvolatile"),
        }
    }
}

impl<'de> Deserialize<'de> for SelfSwitch {
    fn deserialize<D: Deserializer<'de>>(deserializer: D) -> Result<Self, D::Error> {
        #[derive(Deserialize)]
        #[serde(untagged)]
        enum Written {
            Switches(bool),
            Kind(String),
        }
        match Written::deserialize(deserializer)? {
            Written::Switches(false) => Ok(Self::No),
            Written::Switches(true) => Ok(Self::Yes),
            Written::Kind(kind) if kind == "copyvolatile" => Ok(Self::CopyVolatile),
            Written::Kind(kind) => Err(serde::de::Error::custom(format!(
                "selfSwitch must be true, false, or \"copyvolatile\", not {kind:?}"
            ))),
        }
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum CallsMove {
    Random,
    OwnMove,
    LastMove,
}

fn default_crit_ratio() -> u8 {
    1
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(untagged)]
pub enum Multihit {
    Fixed(u8),
    Range(u8, u8),
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct MoveFlags {
    #[serde(default, deserialize_with = "deserialize_flag")]
    pub contact: bool,
    #[serde(default, deserialize_with = "deserialize_flag")]
    pub protect: bool,
    #[serde(default, deserialize_with = "deserialize_flag")]
    pub charge: bool,
    #[serde(default, deserialize_with = "deserialize_flag")]
    pub bypasssub: bool,
    #[serde(default, deserialize_with = "deserialize_flag")]
    pub metronome: bool,
    #[serde(default, deserialize_with = "deserialize_flag")]
    pub nosleeptalk: bool,
    #[serde(default, deserialize_with = "deserialize_flag")]
    pub failcopycat: bool,
    #[serde(default, deserialize_with = "deserialize_flag")]
    pub failencore: bool,
}

#[derive(Clone, Debug, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct SelfEffectSource {
    #[serde(default)]
    pub boosts: Option<Boosts>,
    #[serde(default)]
    pub volatile_status: Option<VolatileStatus>,
}

#[derive(Clone, Debug, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct SecondarySource {
    #[serde(default)]
    pub chance: Option<u8>,
    #[serde(default)]
    pub boosts: Option<Boosts>,
    #[serde(default)]
    pub status: Option<Status>,
    #[serde(default)]
    pub volatile_status: Option<VolatileStatus>,
    #[serde(default, rename = "self")]
    pub self_effect: Option<SelfEffectSource>,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct AbilitySource {
    pub name: String,
    #[serde(default)]
    pub handlers: Vec<HandlerSource>,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct ItemSource {
    pub name: String,
    #[serde(default)]
    pub consumable: bool,
    #[serde(default)]
    pub handlers: Vec<HandlerSource>,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Accuracy(pub Option<u8>);

impl Serialize for Accuracy {
    fn serialize<S: serde::Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        match self.0 {
            Some(percent) => serializer.serialize_u8(percent),
            None => serializer.serialize_bool(true),
        }
    }
}

impl<'de> Deserialize<'de> for Accuracy {
    fn deserialize<D: Deserializer<'de>>(deserializer: D) -> Result<Self, D::Error> {
        #[derive(Deserialize)]
        #[serde(untagged)]
        enum Written {
            AlwaysHits(bool),
            Percent(u8),
        }
        match Written::deserialize(deserializer)? {
            Written::AlwaysHits(true) => Ok(Self(None)),
            Written::AlwaysHits(false) => Err(serde::de::Error::custom(
                "accuracy must be true or a percentage",
            )),
            Written::Percent(percent) => Ok(Self(Some(percent))),
        }
    }
}

fn deserialize_flag<'de, D: Deserializer<'de>>(deserializer: D) -> Result<bool, D::Error> {
    #[derive(Deserialize)]
    #[serde(untagged)]
    enum Flag {
        Bool(bool),
        Number(u8),
    }
    Ok(match Flag::deserialize(deserializer)? {
        Flag::Bool(value) => value,
        Flag::Number(value) => value != 0,
    })
}
