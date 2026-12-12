use serde::{Deserialize, Serialize};

use super::{
    Dex, DexError, Fraction, MoveCategory, Status, TerrainId, TypeId, WeatherId, validate_fraction,
};
use crate::stats::{Boosts, Stat};

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub enum HandlerSource {
    ModifyStat {
        stat: Stat,
        modifier: Fraction,
        #[serde(default)]
        conditions: Vec<ConditionSource>,
    },
    BasePower {
        modifier: Fraction,
        #[serde(default)]
        conditions: Vec<ConditionSource>,
    },
    ModifyDamage {
        modifier: Fraction,
        #[serde(default)]
        conditions: Vec<ConditionSource>,
    },
    SourceModifyDamage {
        modifier: Fraction,
        #[serde(default)]
        conditions: Vec<ConditionSource>,
    },
    ModifyStab {
        modifier: Fraction,
        #[serde(default, rename = "teraModifier")]
        tera_modifier: Option<Fraction>,
    },
    IgnoreBurnPenalty,
    Immunity(String),
    Absorb {
        #[serde(rename = "type")]
        type_name: String,
        #[serde(default)]
        heal: Option<Fraction>,
        #[serde(default)]
        boosts: Option<Boosts>,
    },
    StatusImmunity(Status),
    StartWeather(String),
    StartFoeBoosts(Boosts),
    StartTerrain(String),
    ContactStatus {
        #[serde(default)]
        chance: Option<u8>,
        status: Status,
    },
    ContactDamage(Fraction),
    ResidualHeal(Fraction),
    ResidualBoosts(Boosts),
    ChoiceLock,
    DisableStatusMoves,
    EndureFromFull,
    HealAtThreshold {
        threshold: Fraction,
        amount: Fraction,
    },
    CureStatus,
    AfterMoveRecoil(Fraction),
    ModifyPriority {
        amount: i8,
        #[serde(default)]
        conditions: Vec<ConditionSource>,
        #[serde(default)]
        prankster: bool,
    },
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub enum ConditionSource {
    MoveType(String),
    Category(MoveCategory),
    HpAtMost(Fraction),
    FullHp,
    Statused,
    Weather(String),
    SuperEffective,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub enum Handler {
    ModifyStat {
        stat: Stat,
        modifier: u32,
        conditions: Vec<Condition>,
    },
    BasePower {
        modifier: u32,
        conditions: Vec<Condition>,
    },
    ModifyDamage {
        modifier: u32,
        conditions: Vec<Condition>,
    },
    SourceModifyDamage {
        modifier: u32,
        conditions: Vec<Condition>,
    },
    ModifyStab {
        modifier: u32,
        tera_modifier: u32,
    },
    IgnoreBurnPenalty,
    Immunity(TypeId),
    Absorb {
        move_type: TypeId,
        heal: Option<Fraction>,
        boosts: Option<Boosts>,
    },
    StatusImmunity(Status),
    StartWeather(WeatherId),
    StartFoeBoosts(Boosts),
    StartTerrain(TerrainId),
    ContactStatus {
        chance: Option<u8>,
        status: Status,
    },
    ContactDamage(Fraction),
    ResidualHeal(Fraction),
    ResidualBoosts(Boosts),
    ChoiceLock,
    DisableStatusMoves,
    EndureFromFull,
    HealAtThreshold {
        threshold: Fraction,
        amount: Fraction,
    },
    CureStatus,
    AfterMoveRecoil(Fraction),
    ModifyPriority {
        amount: i8,
        conditions: Vec<Condition>,
        prankster: bool,
    },
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct HandlerMask(u32);

impl HandlerMask {
    pub const MODIFY_SPEED: Self = Self(1 << 0);
    pub const MODIFY_STAT: Self = Self(1 << 1);
    pub const BASE_POWER: Self = Self(1 << 2);
    pub const MODIFY_DAMAGE: Self = Self(1 << 3);
    pub const SOURCE_MODIFY_DAMAGE: Self = Self(1 << 4);
    pub const ATTACK_RULES: Self = Self(1 << 5);
    pub const TRY_HIT: Self = Self(1 << 6);
    pub const STATUS_IMMUNITY: Self = Self(1 << 7);
    pub const START: Self = Self(1 << 8);
    pub const DAMAGING_HIT: Self = Self(1 << 9);
    pub const RESIDUAL: Self = Self(1 << 10);
    pub const CHOICE_LOCK: Self = Self(1 << 11);
    pub const DISABLE_STATUS_MOVES: Self = Self(1 << 12);
    pub const DAMAGE: Self = Self(1 << 13);
    pub const UPDATE: Self = Self(1 << 14);
    pub const AFTER_MOVE: Self = Self(1 << 15);
    pub const MODIFY_PRIORITY: Self = Self(1 << 16);

    #[must_use]
    pub fn intersects(self, other: Self) -> bool {
        self.0 & other.0 != 0
    }

    #[must_use]
    pub fn union(self, other: Self) -> Self {
        Self(self.0 | other.0)
    }
}

impl Handler {
    #[must_use]
    pub fn kind(&self) -> HandlerMask {
        match self {
            Self::ModifyStat {
                stat: Stat::Speed, ..
            } => HandlerMask::MODIFY_SPEED,
            Self::ModifyStat { .. } => HandlerMask::MODIFY_STAT,
            Self::BasePower { .. } => HandlerMask::BASE_POWER,
            Self::ModifyDamage { .. } => HandlerMask::MODIFY_DAMAGE,
            Self::SourceModifyDamage { .. } => HandlerMask::SOURCE_MODIFY_DAMAGE,
            Self::ModifyStab { .. } | Self::IgnoreBurnPenalty => HandlerMask::ATTACK_RULES,
            Self::Immunity(_) | Self::Absorb { .. } => HandlerMask::TRY_HIT,
            Self::StatusImmunity(_) => HandlerMask::STATUS_IMMUNITY,
            Self::StartWeather(_) | Self::StartFoeBoosts(_) | Self::StartTerrain(_) => {
                HandlerMask::START
            }
            Self::ContactStatus { .. } | Self::ContactDamage(_) => HandlerMask::DAMAGING_HIT,
            Self::ResidualHeal(_) | Self::ResidualBoosts(_) => HandlerMask::RESIDUAL,
            Self::ChoiceLock => HandlerMask::CHOICE_LOCK,
            Self::DisableStatusMoves => HandlerMask::DISABLE_STATUS_MOVES,
            Self::EndureFromFull => HandlerMask::DAMAGE,
            Self::HealAtThreshold { .. } | Self::CureStatus => HandlerMask::UPDATE,
            Self::AfterMoveRecoil(_) => HandlerMask::AFTER_MOVE,
            Self::ModifyPriority { .. } => HandlerMask::MODIFY_PRIORITY,
        }
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Condition {
    MoveType(TypeId),
    Category(MoveCategory),
    HpAtMost(Fraction),
    FullHp,
    Statused,
    Weather(WeatherId),
    SuperEffective,
}

#[derive(Clone, Debug)]
pub struct AbilityData {
    pub name: String,
    pub handlers: Vec<Handler>,
    pub mask: HandlerMask,
}

#[derive(Clone, Debug)]
pub struct ItemData {
    pub name: String,
    pub consumable: bool,
    pub handlers: Vec<Handler>,
    pub mask: HandlerMask,
}

impl Dex {
    pub(super) fn compile_handlers(
        &self,
        sources: &[HandlerSource],
        owner: &str,
    ) -> Result<(Vec<Handler>, HandlerMask), DexError> {
        let handlers: Vec<Handler> = sources
            .iter()
            .map(|source| self.compile_handler(source, owner))
            .collect::<Result<_, _>>()?;
        let mask = handlers
            .iter()
            .fold(HandlerMask::default(), |mask, handler| {
                mask.union(handler.kind())
            });
        Ok((handlers, mask))
    }

    fn compile_handler(&self, source: &HandlerSource, owner: &str) -> Result<Handler, DexError> {
        let modifier =
            |fraction: &Fraction| validate_fraction(*fraction, owner).map(Fraction::to_modifier);
        let conditions =
            |conditions: &[ConditionSource]| self.compile_conditions(conditions, owner);
        Ok(match source {
            HandlerSource::ModifyStat {
                stat,
                modifier: value,
                conditions: when,
            } => {
                if *stat == Stat::Hp {
                    return Err(DexError::invalid(owner, "modifyStat cannot change HP"));
                }
                Handler::ModifyStat {
                    stat: *stat,
                    modifier: modifier(value)?,
                    conditions: conditions(when)?,
                }
            }
            HandlerSource::BasePower {
                modifier: value,
                conditions: when,
            } => Handler::BasePower {
                modifier: modifier(value)?,
                conditions: conditions(when)?,
            },
            HandlerSource::ModifyDamage {
                modifier: value,
                conditions: when,
            } => Handler::ModifyDamage {
                modifier: modifier(value)?,
                conditions: conditions(when)?,
            },
            HandlerSource::SourceModifyDamage {
                modifier: value,
                conditions: when,
            } => Handler::SourceModifyDamage {
                modifier: modifier(value)?,
                conditions: conditions(when)?,
            },
            HandlerSource::ModifyStab {
                modifier: value,
                tera_modifier,
            } => Handler::ModifyStab {
                modifier: modifier(value)?,
                tera_modifier: modifier(tera_modifier.as_ref().unwrap_or(value))?,
            },
            HandlerSource::ModifyPriority {
                amount,
                conditions: when,
                prankster,
            } => self.compile_modify_priority(*amount, when, *prankster, owner)?,
            other => self.compile_effect_handler(other, owner)?,
        })
    }

    fn compile_effect_handler(
        &self,
        source: &HandlerSource,
        owner: &str,
    ) -> Result<Handler, DexError> {
        let fraction = |fraction: &Fraction| validate_fraction(*fraction, owner);
        let boosts = |boosts: &Boosts| {
            if boosts.is_empty() {
                Err(DexError::invalid(
                    owner,
                    "boosts need at least one non-zero stage",
                ))
            } else {
                Ok(*boosts)
            }
        };
        Ok(match source {
            HandlerSource::IgnoreBurnPenalty => Handler::IgnoreBurnPenalty,
            HandlerSource::Immunity(type_name) => {
                Handler::Immunity(self.resolve_type(type_name, owner)?)
            }
            HandlerSource::Absorb {
                type_name,
                heal,
                boosts: gained,
            } => Handler::Absorb {
                move_type: self.resolve_type(type_name, owner)?,
                heal: heal.as_ref().map(fraction).transpose()?,
                boosts: gained.as_ref().map(boosts).transpose()?,
            },
            HandlerSource::StatusImmunity(status) => Handler::StatusImmunity(*status),
            HandlerSource::StartWeather(weather_name) => {
                Handler::StartWeather(self.resolve_weather(weather_name, owner)?)
            }
            HandlerSource::StartFoeBoosts(value) => Handler::StartFoeBoosts(boosts(value)?),
            HandlerSource::StartTerrain(terrain) => Handler::StartTerrain(super::resolve(
                &self.terrain_ids,
                "terrain",
                terrain,
                owner,
            )?),
            HandlerSource::ContactStatus { chance, status } => {
                validate_chance(*chance, owner)?;
                Handler::ContactStatus {
                    chance: *chance,
                    status: *status,
                }
            }
            HandlerSource::ContactDamage(value) => Handler::ContactDamage(fraction(value)?),
            HandlerSource::ResidualHeal(value) => Handler::ResidualHeal(fraction(value)?),
            HandlerSource::ResidualBoosts(value) => Handler::ResidualBoosts(boosts(value)?),
            HandlerSource::ChoiceLock => Handler::ChoiceLock,
            HandlerSource::DisableStatusMoves => Handler::DisableStatusMoves,
            HandlerSource::EndureFromFull => Handler::EndureFromFull,
            HandlerSource::HealAtThreshold { threshold, amount } => Handler::HealAtThreshold {
                threshold: fraction(threshold)?,
                amount: fraction(amount)?,
            },
            HandlerSource::CureStatus => Handler::CureStatus,
            HandlerSource::AfterMoveRecoil(value) => Handler::AfterMoveRecoil(fraction(value)?),
            HandlerSource::ModifyStat { .. }
            | HandlerSource::BasePower { .. }
            | HandlerSource::ModifyDamage { .. }
            | HandlerSource::SourceModifyDamage { .. }
            | HandlerSource::ModifyStab { .. }
            | HandlerSource::ModifyPriority { .. } => self.compile_handler(source, owner)?,
        })
    }

    fn compile_modify_priority(
        &self,
        amount: i8,
        conditions: &[ConditionSource],
        prankster: bool,
        owner: &str,
    ) -> Result<Handler, DexError> {
        if amount == 0 {
            return Err(DexError::invalid(
                owner,
                "modifyPriority needs a non-zero amount",
            ));
        }
        Ok(Handler::ModifyPriority {
            amount,
            conditions: self.compile_conditions(conditions, owner)?,
            prankster,
        })
    }

    fn compile_conditions(
        &self,
        sources: &[ConditionSource],
        owner: &str,
    ) -> Result<Vec<Condition>, DexError> {
        sources
            .iter()
            .map(|source| {
                Ok(match source {
                    ConditionSource::MoveType(type_name) => {
                        Condition::MoveType(self.resolve_type(type_name, owner)?)
                    }
                    ConditionSource::Category(category) => Condition::Category(*category),
                    ConditionSource::HpAtMost(value) => {
                        Condition::HpAtMost(validate_fraction(*value, owner)?)
                    }
                    ConditionSource::FullHp => Condition::FullHp,
                    ConditionSource::Statused => Condition::Statused,
                    ConditionSource::Weather(weather_name) => {
                        Condition::Weather(self.resolve_weather(weather_name, owner)?)
                    }
                    ConditionSource::SuperEffective => Condition::SuperEffective,
                })
            })
            .collect()
    }
}

pub(super) fn validate_chance(chance: Option<u8>, owner: &str) -> Result<(), DexError> {
    if chance.is_some_and(|chance| chance == 0 || chance > 100) {
        return Err(DexError::invalid(
            owner,
            "chances must be between 1 and 100",
        ));
    }
    Ok(())
}
